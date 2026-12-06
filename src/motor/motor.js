// El motor: la única parte del juego que habla con la base. Capítulo 13.
//
// El contrato con la vista (§13.3):
//   - La vista le pide cosas al motor y recibe datos planos: objetos, listas,
//     textos y números. Nunca una conexión, una transacción ni un almacén.
//   - El motor responde con lo que hay en la base, no con lo que hay en los
//     archivos: la base es la fuente de verdad de la partida (autor,
//     2026-12-05). modelo.sql y modelo.json solo se leen para crearla, la
//     primera vez que se abre el juego en ese navegador.
//   - Si algo falla, el motor rechaza con un error que se puede enseñar.

import { crearTablas, CATALOGO } from "../almacen/crear-tablas.js";
import { leerCatalogo, auditarBase } from "../almacen/catalogo.js";

export const NOMBRE_BASE = "la-caja-de-los-datos";

const esperar = (peticion) => new Promise((resolver, rechazar) => {
  peticion.onsuccess = () => resolver(peticion.result);
  peticion.onerror = () => rechazar(peticion.error);
});

// Abre la base del juego. Si todavía no tiene catálogo, es la primera vez:
// pide el DDL y el modelo a «cargar» y crea las tablas con su catálogo.
async function abrirBase(fabrica, nombre, cargar) {
  let db = await esperar(fabrica.open(nombre));
  if (!db.objectStoreNames.contains(CATALOGO)) {
    db.close();
    const { ddl, modelo } = await cargar();
    await crearTablas(fabrica, nombre, ddl, [], { modelo });
    db = await esperar(fabrica.open(nombre));
  }
  // Si otra pestaña necesita cambiar la versión de la base, esta conexión se
  // cierra para no bloquearla (IndexedDB, §2.1.1 y §2.7.3).
  db.onversionchange = () => db.close();
  return db;
}

// «fabrica» es indexedDB en el navegador; en las pruebas, una implementación
// en memoria. «cargar» devuelve { ddl, modelo }: en el navegador, los pide al
// servidor; en las pruebas, los lee del disco.
export function crearMotor(fabrica, { cargar, nombre = NOMBRE_BASE }) {
  let db = null;
  return {
    // Primera petición de la vista: qué tablas tiene la base y si cumple su
    // modelo. Las tablas salen del catálogo guardado en la base.
    async arrancar() {
      db ??= await abrirBase(fabrica, nombre, cargar);
      const catalogo = await leerCatalogo(db);
      const problemas = await auditarBase(db);
      return {
        tablas: Object.values(catalogo).map(t => ({
          nombre: t.nombre,
          descripcion: t.descripcion,
          columnas: t.campos.length,
        })),
        problemas: problemas.length,
      };
    },
  };
}
