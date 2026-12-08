// Pruebas del capítulo 17: la misión entera como un documento.
//
// Las dos formas de construirlo (con los índices del modelo y con el JOIN
// del intérprete) tienen que dar el mismo objeto, y ese objeto tiene que
// contar lo mismo que las tablas. Los contraejemplos (lección 29): una
// misión sin viajes y un viaje sin pistas, que un INNER JOIN haría
// desaparecer sin ningún error; y una base de la versión 1 del modelo, que
// no tenía el índice de las respuestas.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
globalThis.IDBKeyRange ??= IDBKeyRange;   // en el navegador ya existe

import { crearMotor } from "../src/motor/motor.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";
import { generarDDL } from "../src/sql/ddl.js";
import { conSemilla } from "../src/partida/azar.js";
import { ejecutarSQL } from "../src/almacen/sentencias.js";
import { jugarAlAzar } from "../tools/jugar-al-azar.js";
import { documentoDesdeTablas, documentoDesdeSQL } from "../src/partida/documento.js";

const leer = (r) => readFileSync(new URL(r, import.meta.url), "utf8");
const ddl = leer("../modelo/modelo.sql");
const modelo = JSON.parse(leer("../modelo/modelo.json"));
const { version } = JSON.parse(leer("../modelo/version.json"));
const sospechosos = JSON.parse(leer("../datos/sospechosos.json"));
const retos = JSON.parse(leer("../datos/retos.json")).retos;
const NOMBRE = "la-caja-de-los-datos";

const abrir = (fabrica) => new Promise((ok, mal) => {
  const p = fabrica.open(NOMBRE);
  p.onsuccess = () => ok(p.result);
  p.onerror = () => mal(p.error);
});
const todas = (db, al) => new Promise((ok) => {
  const p = db.transaction(al).objectStore(al).getAll();
  p.onsuccess = () => ok(p.result);
});

function motor(fabrica, semilla) {
  return crearMotor(fabrica, {
    cargar: async () => ({ ddl, modelo }),
    cargarVersion: async () => ({ version }),
    cargarContenido: async () => ({ sospechosos, retos }),
    azar: conSemilla(semilla),
    reloj: () => new Date(2026, 11, 8, 12, 0, 0),
  });
}

// Misiones jugadas al azar (tools/jugar-al-azar.js); la última, sin viajes.
async function jugarVarias(fabrica, n, semilla = 1) {
  const m = motor(fabrica, semilla);
  await m.arrancar();
  const leerCulpable = async (id) => {
    const db = await abrir(fabrica);
    const mision = (await todas(db, "mision")).find(x => x.id === id);
    db.close();
    return mision.ransomware_id;
  };
  await jugarAlAzar(m, n, conSemilla(semilla + 100), { leerCulpable, sinViajes: true });
  return abrir(fabrica);
}

test("las dos formas dan el mismo documento, misión por misión", async () => {
  const db = await jugarVarias(new IDBFactory(), 8);
  const misiones = await todas(db, "mision");
  assert.equal(misiones.length, 8);
  for (const { id } of misiones)
    assert.deepEqual(await documentoDesdeSQL(db, id), await documentoDesdeTablas(db, id), `misión ${id}`);
});

test("el documento cuenta lo mismo que las tablas", async () => {
  const db = await jugarVarias(new IDBFactory(), 8);
  const [viajes, pistas, respuestas, protecciones, ordenes] = await Promise.all(
    ["viaje", "pista", "respuesta", "proteccion", "orden_captura"].map(t => todas(db, t)));
  const docs = await Promise.all((await todas(db, "mision")).map(m => documentoDesdeTablas(db, m.id)));
  const suma = (f) => docs.reduce((n, d) => n + f(d), 0);
  assert.equal(suma(d => d.viajes.length), viajes.length);
  assert.equal(suma(d => d.viajes.reduce((n, v) => n + v.pistas.length, 0)), pistas.length);
  assert.equal(suma(d => d.viajes.filter(v => v.respuesta).length), respuestas.length);
  assert.equal(suma(d => d.protecciones.length), protecciones.length);
  assert.equal(suma(d => (d.orden ? 1 : 0)), ordenes.length);
  assert.ok(ordenes.length > 0, "hay al menos una orden de captura que comparar");
  for (const d of docs) assert.equal(d.viajes.length, d.viajes_usados, `misión ${d.id}`);
});

test("contraejemplo: la misión sin viajes y el viaje sin pistas siguen en el documento", async () => {
  const db = await jugarVarias(new IDBFactory(), 8);
  const misiones = await todas(db, "mision");
  const ultima = misiones.at(-1).id;
  const vacia = await documentoDesdeSQL(db, ultima);
  assert.ok(vacia, "un INNER JOIN con viaje la haría desaparecer");
  assert.deepEqual(vacia.viajes, []);
  // Un viaje sin pistas: en el juego no se da (cada viaje deja al menos la
  // pista de ruta), así que se fabrica borrando las de uno. Con INNER JOIN
  // con pista, ese viaje se perdería sin ningún error.
  const viaje = (await todas(db, "viaje"))[0];
  await ejecutarSQL(db, `DELETE FROM pista WHERE viaje_id = ${viaje.id}`);
  const d = await documentoDesdeSQL(db, viaje.mision_id);
  assert.deepEqual(d.viajes.find(x => x.id === viaje.id).pistas, []);
  assert.deepEqual(d, await documentoDesdeTablas(db, viaje.mision_id));
});

test("una misión que no existe no tiene documento", async () => {
  const db = await jugarVarias(new IDBFactory(), 2);
  assert.equal(await documentoDesdeTablas(db, 999), null);
  assert.equal(await documentoDesdeSQL(db, 999), null);
});

test("una base de la versión 1 se pone al día: gana el índice de las respuestas y conserva la partida", async () => {
  const viejo = JSON.parse(leer("./datos/modelo-cap16.json"));
  const fabrica = new IDBFactory();
  const v1 = crearMotor(fabrica, {
    cargar: async () => ({ ddl: generarDDL(viejo), modelo: viejo }),
    cargarVersion: async () => ({ version: 1 }),
    cargarContenido: async () => ({ sospechosos, retos }),
    azar: conSemilla(3), reloj: () => new Date(2026, 11, 8, 12, 0, 0),
  });
  await v1.arrancar();
  let e = await v1.nuevaMision();
  for (let i = 0; i < 3; i++)
    e = (await v1.viajar(e.id, e.pendiente.destinos[0], e.pendiente.reto.opciones[0].id)).estado;
  // Contraejemplo: en la versión 1 el índice no existe.
  let db = await abrir(fabrica);
  assert.throws(() => db.transaction("respuesta").objectStore("respuesta").index("respuesta_viaje"),
                { name: "NotFoundError" });
  db.close();

  const datos = await motor(fabrica, 3).arrancar();
  assert.deepEqual([datos.migracion.de, datos.migracion.a], [1, version]);
  assert.ok(datos.migracion.cambios.some(c => c.includes("respuesta_viaje")), datos.migracion.cambios.join("; "));
  assert.equal(datos.problemas, 0);
  db = await abrir(fabrica);
  const doc = await documentoDesdeTablas(db, e.id);
  assert.equal(doc.viajes.length, 3);
  assert.ok(doc.viajes.every(v => v.respuesta), "cada viaje trae su respuesta, por el índice nuevo");
  assert.deepEqual(await documentoDesdeSQL(db, e.id), doc);
});
