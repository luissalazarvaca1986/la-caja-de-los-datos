// Poner al día una base que ya existe. Capítulo 16.
//
// El catálogo se copia de modelo.json al crear la base (capítulo 9). Si
// después el modelo cambia ---y cambió en los capítulos 12, 14 y 15---, la
// base de quien ya jugó se queda con el catálogo viejo. Por eso el modelo
// lleva un número de versión (modelo/version.json, decisión del autor del
// 2026-12-08) y el catálogo guarda la suya.
//
// Si la de la base es menor, se pone al día de golpe, al arrancar: es la
// migración «ansiosa» (eager) de Hillenbrand et al. (2021), frente a la
// «perezosa», que pondría al día cada fila al leerla. Todo ocurre en una sola
// transacción de actualización de versión, la única que puede crear y quitar
// almacenes e índices (IndexedDB, §2.7.3): si algo no se puede migrar, se
// aborta y la base se queda exactamente como estaba, con su versión vieja.
//
// Qué hace, comparando la base con el DDL y el modelo nuevos:
//   - crea los almacenes que faltan, y los propios del juego (el expediente);
//   - crea los índices que faltan, y quita los que el modelo ya no declara;
//   - recorre cada fila: la columna nueva toma su DEFAULT, o NULL; si es
//     NOT NULL y no tiene DEFAULT, no hay valor que ponerle y se rechaza;
//   - quita un almacén que el modelo ya no tiene, si está vacío;
//   - reescribe el catálogo y su versión.
// Una columna que el modelo quita y que tiene datos también se rechaza: la
// migración no tira datos por su cuenta.

import { analizarDDL } from "../sql/crear-tabla.js";
import { evaluarOmision } from "../sql/tipos.js";
import { CATALOGO, VERSION, crearAlmacen, crearIndice, indicesDe } from "./crear-tablas.js";

export class ErrorMigracion extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorMigracion";
  }
}

const esperar = (peticion) => new Promise((resolver, rechazar) => {
  peticion.onsuccess = () => resolver(peticion.result);
  peticion.onerror = () => rechazar(peticion.error);
});

const mismaRuta = (indice, ruta) =>
  JSON.stringify(indice.campos.length === 1 ? indice.campos[0] : indice.campos) === JSON.stringify(ruta);

// Pone al día la base «nombre» a la versión «version» del modelo. «propios»
// son los almacenes del juego que no son tablas: { nombre: opciones }.
// Devuelve { de, a, cambios }, con un texto por cada cambio hecho.
export async function migrarBase(fabrica, nombre, { ddl, modelo, version, propios = {}, reloj = new Date() }) {
  const { tablas, indices } = analizarDDL(ddl);
  for (const i of indices) {
    const { tabla, ...definicion } = i;
    (tablas.find(t => t.nombre === tabla).indices ??= []).push(definicion);
  }
  const porNombre = new Map(tablas.map(t => [t.nombre, t]));

  const actual = await esperar(fabrica.open(nombre));
  const versionBase = actual.version;
  actual.close();

  const cambios = [];
  let fallo = null;
  let de = 0;
  const peticion = fabrica.open(nombre, versionBase + 1);
  peticion.onupgradeneeded = () => {
    const db = peticion.result;
    const tx = peticion.transaction;
    // Un error dentro de la actualización la aborta; se guarda el primero
    // para rechazar con él y no con un AbortError que no explica nada.
    const rechazar = (mensaje) => {
      if (fallo) return;
      fallo = new ErrorMigracion(mensaje);
      tx.abort();
    };
    const catalogo = tx.objectStore(CATALOGO);
    catalogo.get(VERSION).onsuccess = (e) => { de = e.target.result?.version ?? 0; };

    // Almacenes e índices: se pueden decidir sin leer ninguna fila.
    for (const t of tablas) {
      if (!db.objectStoreNames.contains(t.nombre)) {
        crearAlmacen(db, t);
        cambios.push(`tabla nueva: ${t.nombre}`);
        continue;
      }
      const almacen = tx.objectStore(t.nombre);
      const quiere = indicesDe(t);
      for (const nombreIndice of [...almacen.indexNames]) {
        const i = quiere.find(q => q.nombre === nombreIndice);
        const viejo = almacen.index(nombreIndice);
        if (!i || !mismaRuta(i, viejo.keyPath) || !!i.unico !== viejo.unique) {
          almacen.deleteIndex(nombreIndice);
          cambios.push(`índice quitado: ${t.nombre}.${nombreIndice}`);
        }
      }
      for (const i of quiere)
        if (!almacen.indexNames.contains(i.nombre)) {
          // Si un índice único encuentra dos filas iguales, la actualización
          // entera se aborta con ConstraintError.
          crearIndice(almacen, i);
          cambios.push(`índice nuevo: ${t.nombre}.${i.nombre}`);
        }
    }
    for (const [propio, opciones] of Object.entries(propios))
      if (!db.objectStoreNames.contains(propio)) {
        db.createObjectStore(propio, opciones);
        cambios.push(`almacén nuevo: ${propio}`);
      }

    // Almacenes que el modelo ya no tiene: solo se quitan vacíos.
    for (const n of [...db.objectStoreNames]) {
      if (n.startsWith("@") || porNombre.has(n)) continue;
      tx.objectStore(n).count().onsuccess = (e) => {
        if (e.target.result > 0)
          return rechazar(`La tabla «${n}» ya no está en el modelo y tiene ${e.target.result} filas`);
        db.deleteObjectStore(n);
        cambios.push(`tabla quitada: ${n}`);
      };
    }

    // Las filas, una por una, con un cursor por tabla.
    for (const t of tablas) {
      const conocidas = new Set(t.campos.map(c => c.nombre));
      let puestas = 0;
      const cursor = tx.objectStore(t.nombre).openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) {
          if (puestas) cambios.push(`${t.nombre}: ${puestas} filas puestas al día`);
          return;
        }
        const fila = { ...c.value };
        let cambiada = false;
        for (const campo of t.campos) {
          if (fila[campo.nombre] !== undefined) continue;
          const valor = campo.omision !== undefined
            ? evaluarOmision(campo.omision, reloj) : null;
          if (valor === null && (campo.obligatorio || campo.pk))
            return rechazar(`${t.nombre}.${campo.nombre} es nueva, NOT NULL y `
              + `sin DEFAULT, y la tabla tiene filas: no hay valor que ponerles`);
          fila[campo.nombre] = valor;
          cambiada = true;
        }
        for (const k of Object.keys(fila)) {
          if (conocidas.has(k)) continue;
          if (fila[k] !== null)
            return rechazar(`${t.nombre}.${k} ya no está en el modelo y tiene datos`);
          delete fila[k];
          cambiada = true;
        }
        if (cambiada) { c.update(fila); puestas++; }
        c.continue();
      };
    }

    // El catálogo, entero, con su versión nueva. Antes se compara con el
    // viejo: en IndexedDB no hay columnas, así que una columna nueva solo se
    // nota aquí y en las filas.
    catalogo.getAll().onsuccess = (e) => {
      const viejo = new Map(e.target.result.filter(d => d.nombre !== VERSION).map(d => [d.nombre, d]));
      for (const t of tablas) {
        const antes = new Map((viejo.get(t.nombre)?.campos ?? []).map(c => [c.nombre, JSON.stringify(c)]));
        if (!viejo.has(t.nombre)) continue;
        for (const c of modelo[t.nombre].campos)
          if (!antes.has(c.nombre)) cambios.push(`columna nueva: ${t.nombre}.${c.nombre}`);
          else if (antes.get(c.nombre) !== JSON.stringify(c)) cambios.push(`columna cambiada: ${t.nombre}.${c.nombre}`);
        for (const n of antes.keys())
          if (!modelo[t.nombre].campos.some(c => c.nombre === n)) cambios.push(`columna quitada: ${t.nombre}.${n}`);
      }
    };
    catalogo.clear();
    for (const t of tablas) catalogo.put(modelo[t.nombre]);
    catalogo.put({ nombre: VERSION, version });
  };
  try {
    const db = await esperar(peticion);
    db.close();
  } catch (e) {
    throw fallo ?? e;
  }
  return { de, a: version, cambios };
}
