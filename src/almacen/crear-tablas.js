// Ejecutar CREATE TABLE sobre IndexedDB.
//
// IndexedDB no tiene tablas: tiene almacenes de objetos (object stores). Cada
// CREATE TABLE crea un almacén con el mismo nombre, cuya clave es la columna
// PRIMARY KEY, y un índice único por cada columna UNIQUE: IndexedDB rechaza
// por sí mismo la escritura que repetiría su valor. Lo que IndexedDB no sabe
// hacer ---tipos, longitudes, NOT NULL, DEFAULT--- lo hace cumplir el juego al
// guardar (almacen/guardar.js, capítulo 5), y REFERENCES también
// (almacen/referencias.js, capítulo 6).
// Capítulo 4; el capítulo 8 explica IndexedDB por dentro, y el 12, los
// índices.

import { analizarCrearTablas } from "../sql/crear-tabla.js";
import { ErrorSQL } from "../sql/lexico.js";

// El almacén del catálogo (capítulo 9). Su nombre empieza por «@», y el
// intérprete solo acepta nombres de tabla que empiezan por letra o guion
// bajo: ningún CREATE TABLE del juego puede crear uno que choque con él.
export const CATALOGO = "@catalogo";

const esperar = (peticion) => new Promise((resolver, rechazar) => {
  peticion.onsuccess = () => resolver(peticion.result);
  peticion.onerror = () => rechazar(peticion.error);
});

// Comprueba lo que se puede comprobar antes de tocar la base: que no se crea
// dos veces la misma tabla y que cada REFERENCES señala a una tabla que ya
// existe (antes en el mismo texto o en la base) y a su clave primaria.
export function comprobarReferencias(tablas, existentes = []) {
  const conocidas = new Map(existentes.map(t => [t.nombre, t]));
  for (const t of tablas) {
    if (conocidas.has(t.nombre)) throw new ErrorSQL(`La tabla «${t.nombre}» ya existe`);
    for (const r of t.relaciones) {
      const destino = r.tabla === t.nombre ? t : conocidas.get(r.tabla);
      if (!destino) throw new ErrorSQL(`«${t.nombre}.${r.campo}» hace REFERENCES a «${r.tabla}», que no existe todavía`);
      const clave = destino.campos.find(c => c.pk);
      if (clave.nombre !== r.campoDestino)
        throw new ErrorSQL(`«${t.nombre}.${r.campo}» hace REFERENCES a «${r.tabla}.${r.campoDestino}», que no es su clave primaria`);
    }
    conocidas.set(t.nombre, t);
  }
}

// Ejecuta el texto DDL en la base «nombreBase». Devuelve las definiciones
// creadas. «fabrica» es indexedDB en el navegador; en las pruebas, una
// implementación en memoria. Si se le da el modelo, guarda además en el
// almacén del catálogo un documento por tabla creada, copiado del modelo, en
// la misma transacción que crea los almacenes (capítulo 9).
export async function crearTablas(fabrica, nombreBase, ddl,
                                  existentes = [], { modelo } = {}) {
  const tablas = analizarCrearTablas(ddl);
  comprobarReferencias(tablas, existentes);
  if (modelo)
    for (const t of tablas)
      if (!Object.hasOwn(modelo, t.nombre))
        throw new ErrorSQL(`La tabla «${t.nombre}» no está en el modelo`);

  // Solo se crean almacenes dentro de una «actualización de versión»: hay que
  // abrir la base con una versión mayor que la actual.
  const actual = await esperar(fabrica.open(nombreBase));
  const version = actual.version;
  actual.close();

  const peticion = fabrica.open(nombreBase, version + 1);
  peticion.onupgradeneeded = () => {
    const db = peticion.result;
    for (const t of tablas) {
      if (db.objectStoreNames.contains(t.nombre))
        throw new ErrorSQL(`La tabla «${t.nombre}» ya existe`);
      // Clave primaria entera: el generador de claves de IndexedDB pone la que
      // no venga (empieza en 1, es de cada almacén y nunca baja). Capítulo 6.
      const pk = t.campos.find(c => c.pk);
      const almacen = db.createObjectStore(t.nombre, {
        keyPath: pk.nombre,
        autoIncrement: pk.tipo === "INTEGER" || pk.tipo === "SMALLINT",
      });
      for (const c of t.campos.filter(c => c.unico))
        almacen.createIndex(c.nombre, c.nombre, { unique: true });
    }
    if (modelo) {
      const catalogo = db.objectStoreNames.contains(CATALOGO)
        ? peticion.transaction.objectStore(CATALOGO)
        : db.createObjectStore(CATALOGO, { keyPath: "nombre" });
      for (const t of tablas) catalogo.put(modelo[t.nombre]);
    }
  };
  const db = await esperar(peticion);
  db.close();
  return tablas;
}
