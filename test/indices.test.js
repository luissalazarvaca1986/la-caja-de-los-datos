// Pruebas del capítulo 12: los índices del modelo.
//
// CREATE INDEX en el intérprete, los dos índices que el modelo declara, y la
// guardia del índice único (mision_id, tabla) de proteccion con su
// contraejemplo (lección 29 del taller): la misma tabla en otra misión sí se
// puede proteger; en la misma, no, aunque se escriba saltándose a
// protegerTabla.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
globalThis.IDBKeyRange ??= IDBKeyRange;   // en el navegador ya existe

import { analizarCrearTablas, analizarDDL } from "../src/sql/crear-tabla.js";
import { generarDDL } from "../src/sql/ddl.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";
import { guardarFila } from "../src/almacen/guardar.js";
import { ejecutarSQL } from "../src/almacen/sentencias.js";
import { protegerTabla, proteccionesCoherentes } from "../src/almacen/proteccion.js";

const modelo = JSON.parse(readFileSync(new URL("../modelo/modelo.json", import.meta.url), "utf8"));
const reloj = new Date(2026, 11, 5, 10, 30, 0);
const abrir = (fabrica, nombre) => new Promise((ok, mal) => {
  const p = fabrica.open(nombre);
  p.onsuccess = () => ok(p.result);
  p.onerror = () => mal(p.error);
});
const pedir = (p) => new Promise((ok, mal) => { p.onsuccess = () => ok(p.result); p.onerror = () => mal(p.error); });

// --- CREATE INDEX en el intérprete ------------------------------------------

test("el DDL generado lleva los índices del modelo, y analizado los devuelve", () => {
  const tablas = analizarCrearTablas(generarDDL(modelo));
  for (const t of tablas)
    assert.deepEqual(t.indices ?? [], modelo[t.nombre].indices ?? [], t.nombre);
  const conIndices = tablas.filter(t => t.indices).map(t => t.nombre).sort();
  // Capítulo 12: proteccion y viaje; capítulo 15: pista (las pistas de cada
  // viaje); capítulo 17: respuesta (reconstruir la misión entera).
  assert.deepEqual(conIndices, ["pista", "proteccion", "respuesta", "viaje"]);
});

test("CREATE INDEX y CREATE UNIQUE INDEX, simple y compuesto", () => {
  const { tablas, indices } = analizarDDL(`
    CREATE TABLE t (id INTEGER PRIMARY KEY, a INTEGER, b VARCHAR(5));
    CREATE INDEX t_a ON t (a);
    create unique index t_a_b on t (a, b);`);
  assert.equal(tablas.length, 1);
  assert.deepEqual(indices, [
    { nombre: "t_a", tabla: "t", campos: ["a"] },
    { nombre: "t_a_b", tabla: "t", campos: ["a", "b"], unico: true },
  ]);
});

const rechaza = (sql, patron) => assert.throws(() => analizarCrearTablas(sql), patron);
const T = "CREATE TABLE t (id INTEGER PRIMARY KEY, a INTEGER, c CHAR(3) UNIQUE);";

test("rechaza un índice sobre una columna que no existe", () =>
  rechaza(`${T} CREATE INDEX t_x ON t (x);`, /«x», que no es una columna de «t»/));

test("rechaza una columna repetida en el índice", () =>
  rechaza(`${T} CREATE INDEX t_aa ON t (a, a);`, /«a» está repetida en el índice/));

test("rechaza dos índices con el mismo nombre, también el que crea UNIQUE", () => {
  rechaza(`${T} CREATE INDEX t_a ON t (a); CREATE INDEX t_a ON t (id);`, /ya tiene un índice llamado «t_a»/);
  rechaza(`${T} CREATE INDEX c ON t (a);`, /ya tiene un índice llamado «c»/);
});

test("rechaza un índice de una tabla que no existe", async () => {
  rechaza("CREATE INDEX t_a ON t (a);", /«t», que no está en este texto/);
  await assert.rejects(crearTablas(new IDBFactory(), "b", "CREATE INDEX t_a ON t (a);"),
    /«t», que no existe/);
});

// --- Los índices en IndexedDB -------------------------------------------------

test("crea en IndexedDB los índices del modelo: el simple y el compuesto único", async () => {
  const fabrica = new IDBFactory();
  await crearTablas(fabrica, "juego", generarDDL(modelo));
  const db = await abrir(fabrica, "juego");
  const tx = db.transaction(["viaje", "proteccion"]);
  const v = tx.objectStore("viaje").index("viaje_mision");
  assert.equal(v.keyPath, "mision_id");
  assert.equal(v.unique, false);
  const p = tx.objectStore("proteccion").index("proteccion_mision_tabla");
  assert.deepEqual(p.keyPath, ["mision_id", "tabla"]);
  assert.equal(p.unique, true);
  db.close();
});

test("un índice nuevo sobre una tabla con datos se rellena con lo que ya había", async () => {
  const fabrica = new IDBFactory();
  const [t] = await crearTablas(fabrica, "b",
    "CREATE TABLE t (id INTEGER PRIMARY KEY, a INTEGER NOT NULL);");
  let db = await abrir(fabrica, "b");
  for (const a of [1, 1, 2]) await guardarFila(db, t, { a }, { modelo: { t } });
  db.close();
  await crearTablas(fabrica, "b", "CREATE INDEX t_a ON t (a);", [t]);
  db = await abrir(fabrica, "b");
  const indice = db.transaction("t").objectStore("t").index("t_a");
  assert.equal(await pedir(indice.count(1)), 2);
  db.close();
});

test("un índice único sobre datos repetidos no se crea: ConstraintError, y la base no cambia", async () => {
  const fabrica = new IDBFactory();
  const [t] = await crearTablas(fabrica, "b",
    "CREATE TABLE t (id INTEGER PRIMARY KEY, a INTEGER NOT NULL);");
  let db = await abrir(fabrica, "b");
  for (const a of [1, 1, 2]) await guardarFila(db, t, { a }, { modelo: { t } });
  const version = db.version;
  db.close();
  await assert.rejects(crearTablas(fabrica, "b", "CREATE UNIQUE INDEX t_a ON t (a);", [t]),
    (e) => e.name === "AbortError" || e.name === "ConstraintError");
  db = await abrir(fabrica, "b");
  assert.equal(db.version, version);
  assert.deepEqual([...db.transaction("t").objectStore("t").indexNames], []);
  db.close();
});

// --- La guardia del índice único de proteccion ------------------------------------

async function dosMisiones() {
  const fabrica = new IDBFactory();
  const tablas = await crearTablas(fabrica, "juego", generarDDL(modelo), [], { modelo });
  const db = await abrir(fabrica, "juego");
  const tabla = (n) => tablas.find(t => t.nombre === n);
  const guardar = (n, fila) => guardarFila(db, tabla(n), fila, { modelo, reloj });
  await guardar("familia", { nombre: "Alfa" });
  await guardar("vector_entrada", { nombre: "Escritorio remoto expuesto" });
  await guardar("lenguaje", { nombre: "C" });
  await guardar("moneda_rescate", { codigo: "ETH", nombre: "Ether" });
  await guardar("ransomware", { alias: "Atenea", descripcion: "—", familia_id: 1, vector_id: 1,
                                lenguaje_id: 1, moneda_id: 1, extension_cifrado: ".estigia" });
  await guardar("analista", { alias: "Ana", fecha_alta: "2026-12-04" });
  await guardar("mision", { analista_id: 1, ransomware_id: 1 });
  await guardar("mision", { analista_id: 1, ransomware_id: 1 });
  const proteger = (mision_id, numero, destino) => protegerTabla(db,
    { viaje: tabla("viaje"), proteccion: tabla("proteccion") },
    { mision_id, numero, tabla_origen: "analista", tabla_destino: destino,
      tabla_virus: destino, acertado: true },
    { modelo, reloj });
  return { db, guardar, proteger };
}

test("la misma tabla se puede proteger en dos misiones distintas", async () => {
  const { db, proteger } = await dosMisiones();
  await proteger(1, 1, "ransomware");
  await proteger(2, 1, "ransomware");
  assert.deepEqual(await proteccionesCoherentes(db, 1), { sinProteger: [], sinViaje: [], coinciden: true });
  assert.deepEqual(await proteccionesCoherentes(db, 2), { sinProteger: [], sinViaje: [], coinciden: true });
  db.close();
});

test("el índice único rechaza la segunda protección escrita por otro camino: guardarFila", async () => {
  const { db, guardar, proteger } = await dosMisiones();
  await proteger(1, 1, "ransomware");
  await assert.rejects(guardar("proteccion", { mision_id: 1, tabla: "ransomware",
                                               protegida_en: "2026-12-05 11:00:00" }),
    /proteccion: la fila repite la clave primaria, una columna UNIQUE o un índice único/);
  db.close();
});

test("el índice único rechaza la segunda protección escrita por otro camino: un INSERT", async () => {
  const { db, proteger } = await dosMisiones();
  await proteger(1, 1, "ransomware");
  await assert.rejects(ejecutarSQL(db,
    "INSERT INTO proteccion (mision_id, tabla, protegida_en) VALUES (1, 'ransomware', '2026-12-05 11:00:00')"),
    /proteccion: la fila repite la clave primaria, una columna UNIQUE o un índice único/);
  // La misma sentencia para la otra misión sí entra.
  assert.deepEqual(await ejecutarSQL(db,
    "INSERT INTO proteccion (mision_id, tabla, protegida_en) VALUES (2, 'ransomware', '2026-12-05 11:00:00')"),
    { afectadas: 1 });
  db.close();
});

test("proteccionesCoherentes lee solo las protecciones de su misión", async () => {
  const { db, guardar, proteger } = await dosMisiones();
  await proteger(1, 1, "ransomware");
  // Una protección suelta en la misión 2: no tiene que verse desde la 1.
  await guardar("proteccion", { mision_id: 2, tabla: "familia", protegida_en: "2026-12-05 11:00:00" });
  assert.deepEqual(await proteccionesCoherentes(db, 1), { sinProteger: [], sinViaje: [], coinciden: true });
  assert.deepEqual(await proteccionesCoherentes(db, 2), { sinProteger: [], sinViaje: ["familia"], coinciden: false });
  db.close();
});
