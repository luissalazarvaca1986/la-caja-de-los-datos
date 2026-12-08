// El catálogo: la base que se describe a sí misma. Capítulo 9.
//
// Al crear la base, crearTablas guarda en el almacén CATALOGO un documento
// por tabla, copiado de modelo.json: nombre, columnas con su tipo y sus
// marcas, relaciones y columnas que nombran tablas. Este módulo lo lee y lo
// usa para auditar la base entera: comprobar que lo guardado cumple el
// modelo, aunque alguien lo haya guardado saltándose al juego.

import { CATALOGO, VERSION } from "./crear-tablas.js";
import { prepararFila } from "./guardar.js";
import { comprobarNombresDeTabla } from "./referencias.js";

const pedir = (peticion) => new Promise((resolver, rechazar) => {
  peticion.onsuccess = () => resolver(peticion.result);
  peticion.onerror = () => rechazar(peticion.error);
});

// Devuelve el catálogo como un objeto { tabla: documento }, con la misma
// forma que modelo.json. El documento de la versión no es una tabla: se deja
// fuera (capítulo 16).
export async function leerCatalogo(db) {
  const tx = db.transaction(CATALOGO, "readonly");
  const documentos = await pedir(tx.objectStore(CATALOGO).getAll());
  return Object.fromEntries(documentos.filter(d => d.nombre !== VERSION).map(d => [d.nombre, d]));
}

// La versión del modelo que dice el catálogo. Una base creada antes del
// capítulo 16 no la tiene: es la versión 0.
export async function leerVersion(db) {
  const tx = db.transaction(CATALOGO, "readonly");
  const doc = await pedir(tx.objectStore(CATALOGO).get(VERSION));
  return doc?.version ?? 0;
}

// Recorre todas las tablas del catálogo y devuelve la lista de problemas:
// { tabla, clave, problema }. Una lista vacía es una base que cumple.
export async function auditarBase(db) {
  const catalogo = await leerCatalogo(db);
  const nombres = Object.keys(catalogo);
  // Todas las lecturas se piden de una vez, en una sola transacción de
  // lectura, y se esperan al final: esperar entre una y otra podría dejar que
  // la transacción terminara a medias.
  const tx = db.transaction(nombres, "readonly");
  const pedidas = nombres.map(n => Promise.all([
    pedir(tx.objectStore(n).getAll()),
    pedir(tx.objectStore(n).getAllKeys()),
  ]));
  const filas = {};
  const claves = {};
  (await Promise.all(pedidas)).forEach(([f, k], i) => {
    filas[nombres[i]] = f;
    claves[nombres[i]] = new Set(k);
  });

  const problemas = [];
  const anotar = (tabla, fila, problema) => {
    const pk = catalogo[tabla].campos.find(c => c.pk).nombre;
    problemas.push({ tabla, clave: fila[pk], problema });
  };
  for (const n of nombres) {
    const tabla = catalogo[n];
    for (const fila of filas[n]) {
      // Tipos, longitudes, nulos, columnas de más: lo que comprueba guardar.
      let lista;
      try { lista = prepararFila(tabla, fila); }
      catch (e) { anotar(n, fila, e.message); continue; }
      // Guardada tal como el juego la habría guardado (texto normalizado,
      // DEFAULT puestos): si no, alguien la guardó por otro camino.
      for (const c of tabla.campos)
        if (lista[c.nombre] !== fila[c.nombre] && !c.pk)
          anotar(n, fila,
                 `${n}.${c.nombre} no está como la guardaría el juego`);
      // Claves foráneas.
      for (const r of tabla.relaciones) {
        const v = fila[r.campo];
        if (v !== null && v !== undefined && !claves[r.tabla].has(v))
          anotar(n, fila, `${n}.${r.campo} = ${v}: no existe en «${r.tabla}»`);
      }
      // Nombres de tabla.
      try { comprobarNombresDeTabla(catalogo, tabla, fila); }
      catch (e) { anotar(n, fila, e.message); }
    }
    // UNIQUE, comparando el texto ya normalizado: IndexedDB compara unidad a
    // unidad y no ve dos escrituras de la misma palabra (capítulo 5).
    for (const c of tabla.campos.filter(c => c.unico)) {
      const vistos = new Map();
      for (const fila of filas[n]) {
        const v = fila[c.nombre];
        if (v === null || v === undefined) continue;
        const clave = typeof v === "string" ? v.normalize("NFC") : v;
        if (vistos.has(clave))
          anotar(n, fila, `${n}.${c.nombre} repite «${clave}»`);
        else vistos.set(clave, true);
      }
    }
  }
  return problemas;
}
