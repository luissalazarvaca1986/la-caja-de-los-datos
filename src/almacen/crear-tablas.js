// Ejecutar CREATE TABLE sobre IndexedDB.
//
// IndexedDB no tiene tablas: tiene almacenes de objetos (object stores). Cada
// CREATE TABLE crea un almacén con el mismo nombre, cuya clave es la columna
// PRIMARY KEY. Lo que IndexedDB no sabe hacer ---tipos, NOT NULL, UNIQUE,
// REFERENCES--- lo hará cumplir el juego al guardar (capítulos 5 y 6).
// Capítulo 4; el capítulo 8 explica IndexedDB por dentro.

import { analizarCrearTablas } from "../sql/crear-tabla.js";
import { ErrorSQL } from "../sql/lexico.js";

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
// implementación en memoria.
export async function crearTablas(fabrica, nombreBase, ddl, existentes = []) {
  const tablas = analizarCrearTablas(ddl);
  comprobarReferencias(tablas, existentes);

  // Solo se crean almacenes dentro de una «actualización de versión»: hay que
  // abrir la base con una versión mayor que la actual.
  const actual = await esperar(fabrica.open(nombreBase));
  const version = actual.version;
  actual.close();

  const peticion = fabrica.open(nombreBase, version + 1);
  peticion.onupgradeneeded = () => {
    const db = peticion.result;
    for (const t of tablas) {
      if (db.objectStoreNames.contains(t.nombre)) throw new ErrorSQL(`La tabla «${t.nombre}» ya existe`);
      db.createObjectStore(t.nombre, { keyPath: t.campos.find(c => c.pk).nombre });
    }
  };
  const db = await esperar(peticion);
  db.close();
  return tablas;
}
