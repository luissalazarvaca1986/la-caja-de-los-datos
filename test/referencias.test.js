// Pruebas del capítulo 6: claves primarias, claves foráneas y nombres de
// tabla, hechos cumplir al guardar.
//
// Cada guardia lleva al lado su contraejemplo (lección 29 del taller): lo que
// IndexedDB acepta solo, y que el juego tiene que rechazar.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";

import { generarDDL } from "../src/sql/ddl.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";
import { prepararFila, guardarFila } from "../src/almacen/guardar.js";
import { comprobarNombresDeTabla } from "../src/almacen/referencias.js";
import { leerFila } from "../src/almacen/leer.js";

const modelo = JSON.parse(readFileSync(new URL("../modelo/modelo.json", import.meta.url), "utf8"));

const abrir = (fabrica, nombre) => new Promise((ok, mal) => {
  const p = fabrica.open(nombre);
  p.onsuccess = () => ok(p.result);
  p.onerror = () => mal(p.error);
});

async function baseDelJuego() {
  const fabrica = new IDBFactory();
  const tablas = await crearTablas(fabrica, "juego", generarDDL(modelo));
  const db = await abrir(fabrica, "juego");
  const tabla = (n) => tablas.find(t => t.nombre === n);
  const guardar = (n, fila) => guardarFila(db, tabla(n), fila, { modelo });
  return { db, tabla, guardar };
}

const ponerSinComprobar = (db, almacen, objeto) => new Promise((ok, mal) => {
  const tx = db.transaction(almacen, "readwrite");
  tx.objectStore(almacen).put(objeto);
  tx.oncomplete = ok;
  tx.onerror = () => mal(tx.error);
});

const contar = (db, almacen) => new Promise((ok) => {
  const p = db.transaction(almacen).objectStore(almacen).count();
  p.onsuccess = () => ok(p.result);
});

const borrar = (db, almacen, clave) => new Promise((ok) => {
  const tx = db.transaction(almacen, "readwrite");
  tx.objectStore(almacen).delete(clave);
  tx.oncomplete = ok;
});

// Un ransomware con sus cuatro rasgos de catálogo, para poder crear misiones.
async function conSospechoso(guardar) {
  await guardar("familia", { nombre: "prueba" });
  await guardar("vector_entrada", { nombre: "prueba" });
  await guardar("lenguaje", { nombre: "prueba" });
  await guardar("moneda_rescate", { codigo: "XMR", nombre: "prueba" });
  return guardar("ransomware", { alias: "Atenea", descripcion: "—", familia_id: 1, vector_id: 1,
                                 lenguaje_id: 1, moneda_id: 1, extension_cifrado: ".egida" });
}

// --- Claves foráneas: el contraejemplo, y la guardia ------------------------

test("IndexedDB guarda, sin quejarse, una misión de un analista que no existe", async () => {
  const { db } = await baseDelJuego();
  await ponerSinComprobar(db, "mision", { id: 1, analista_id: 99, ransomware_id: 99,
                                          inicio: "2026-12-04 09:00:00", viajes_usados: 0 });
  assert.equal(await contar(db, "analista"), 0);
  assert.equal(await contar(db, "mision"), 1);       // una misión huérfana
  db.close();
});

test("la misma misión, por el camino del juego, se rechaza; con su analista, pasa", async () => {
  const { db, guardar } = await baseDelJuego();
  await conSospechoso(guardar);
  await assert.rejects(guardar("mision", { analista_id: 99, ransomware_id: 1 }),
    /mision\.analista_id = 99: no hay ninguna fila de «analista» con ese id/);
  assert.equal(await contar(db, "mision"), 0);       // el rechazo no deja nada a medias

  await guardar("analista", { alias: "Ana", fecha_alta: "2026-12-04" });
  const m = await guardar("mision", { analista_id: 1, ransomware_id: 1 });
  assert.equal(m.id, 1);
  assert.equal(await contar(db, "mision"), 1);
  db.close();
});

test("cada clave foránea se comprueba: el analista existe, el ransomware no", async () => {
  const { db, guardar } = await baseDelJuego();
  await guardar("analista", { alias: "Ana", fecha_alta: "2026-12-04" });
  await assert.rejects(guardar("mision", { analista_id: 1, ransomware_id: 7 }),
    /mision\.ransomware_id = 7: no hay ninguna fila de «ransomware»/);
  db.close();
});

test("una clave foránea en NULL no se comprueba, como en SQL", async () => {
  // En el modelo todas las claves foráneas son NOT NULL; esta base es de prueba.
  const fabrica = new IDBFactory();
  const tablas = await crearTablas(fabrica, "b", `
    CREATE TABLE padre (id INTEGER PRIMARY KEY);
    CREATE TABLE hijo (id INTEGER PRIMARY KEY, padre_id INTEGER REFERENCES padre (id))`);
  const db = await abrir(fabrica, "b");
  const hijo = tablas.find(t => t.nombre === "hijo");
  await guardarFila(db, hijo, { padre_id: null }, { modelo });
  await assert.rejects(guardarFila(db, hijo, { padre_id: 5 }, { modelo }), /no hay ninguna fila de «padre»/);
  assert.equal(await contar(db, "hijo"), 1);
  db.close();
});

// --- Uno a uno: la clave foránea UNIQUE -------------------------------------

test("uno a uno: una misión no puede tener dos órdenes de captura", async () => {
  const { db, guardar } = await baseDelJuego();
  await conSospechoso(guardar);
  await guardar("analista", { alias: "Ana", fecha_alta: "2026-12-04" });
  await guardar("mision", { analista_id: 1, ransomware_id: 1 });
  const orden = { mision_id: 1, ransomware_id: 1, emitida_en: "2026-12-04 10:00:00" };
  await guardar("orden_captura", orden);
  await assert.rejects(guardar("orden_captura", orden), /repite la clave primaria, una columna UNIQUE o un índice único/);
  db.close();
});

// --- La clave primaria la pone el generador de claves -----------------------

test("el generador de claves empieza en 1, es de cada tabla y no baja al borrar", async () => {
  const { db, guardar } = await baseDelJuego();
  assert.equal((await guardar("analista", { alias: "Ana", fecha_alta: "2026-12-04" })).id, 1);
  assert.equal((await guardar("analista", { alias: "Beto", fecha_alta: "2026-12-04" })).id, 2);
  assert.equal((await guardar("familia", { nombre: "prueba" })).id, 1);   // otra tabla, otro generador
  await borrar(db, "analista", 2);
  assert.equal((await guardar("analista", { alias: "Caro", fecha_alta: "2026-12-04" })).id, 3);
  // Una clave puesta a mano adelanta el generador.
  await guardar("analista", { id: 10, alias: "Dani", fecha_alta: "2026-12-04" });
  assert.equal((await guardar("analista", { alias: "Eva", fecha_alta: "2026-12-04" })).id, 11);
  db.close();
});

test("la clave primaria que no viene se deja al generador; un NULL escrito a mano, no", () => {
  const fila = prepararFila(modelo.analista, { alias: "Ana", fecha_alta: "2026-12-04" });
  assert.equal("id" in fila, false);
  assert.throws(() => prepararFila(modelo.analista, { id: null, alias: "Ana", fecha_alta: "2026-12-04" }),
    /analista\.id es NOT NULL/);
});

test("la clave primaria repetida se sigue rechazando", async () => {
  const { db, guardar } = await baseDelJuego();
  await guardar("analista", { id: 1, alias: "Ana", fecha_alta: "2026-12-04" });
  await assert.rejects(guardar("analista", { id: 1, alias: "Beto", fecha_alta: "2026-12-04" }), /repite/);
  db.close();
});

// --- Nombres de tabla: referencias que ningún REFERENCES vigila -------------

test("el modelo marca las columnas que nombran tablas", () => {
  // Capítulo 6: viaje y proteccion; capítulo 14: asset; capítulo 15: dónde
  // está el virus, en mision y en cada viaje.
  assert.deepEqual(modelo.viaje.nombranTablas, ["tabla_origen", "tabla_destino", "tabla_virus"]);
  assert.deepEqual(modelo.proteccion.nombranTablas, ["tabla"]);
  assert.deepEqual(modelo.asset.nombranTablas, ["tabla"]);
  assert.deepEqual(modelo.mision.nombranTablas, ["tabla_virus"]);
  for (const t of Object.values(modelo))
    for (const c of t.nombranTablas ?? [])
      assert.ok(t.campos.some(campo => campo.nombre === c), `${t.nombre}.${c}`);
});

test("IndexedDB guarda, sin quejarse, una protección de una tabla que no existe", async () => {
  const { db } = await baseDelJuego();
  await ponerSinComprobar(db, "proteccion", { id: 1, mision_id: 1, tabla: "ransomwar",
                                              protegida_en: "2026-12-04 10:00:00" });
  assert.equal(await contar(db, "proteccion"), 1);
  db.close();
});

test("por el camino del juego, un nombre de tabla tiene que estar en el modelo", async () => {
  const { db, guardar } = await baseDelJuego();
  await conSospechoso(guardar);
  await guardar("analista", { alias: "Ana", fecha_alta: "2026-12-04" });
  await guardar("mision", { analista_id: 1, ransomware_id: 1 });
  const proteccion = (tabla) => ({ mision_id: 1, tabla, protegida_en: "2026-12-04 10:00:00" });
  await assert.rejects(guardar("proteccion", proteccion("ransomwar")),
    /proteccion\.tabla = «ransomwar»: el modelo no tiene esa tabla/);
  await guardar("proteccion", proteccion("ransomware"));
  const viaje = { mision_id: 1, numero: 1, tabla_origen: "analista", tabla_destino: "ransomwar",
                  tabla_virus: "familia", acertado: false };
  await assert.rejects(guardar("viaje", viaje), /viaje\.tabla_destino = «ransomwar»/);
  await guardar("viaje", { ...viaje, tabla_destino: "ransomware" });
  db.close();
});

test("un nombre de tabla se compara tal cual: «Ransomware» no es «ransomware»", () => {
  assert.throws(() => comprobarNombresDeTabla(modelo, modelo.proteccion, { tabla: "Ransomware" }),
    /el modelo no tiene esa tabla/);
  // Ni se deja engañar por lo que todo objeto de JavaScript trae de serie.
  assert.throws(() => comprobarNombresDeTabla(modelo, modelo.proteccion, { tabla: "toString" }),
    /el modelo no tiene esa tabla/);
});

// --- Leer una fila por su clave (capítulo 8) --------------------------------


test("leerFila devuelve la fila guardada, y undefined si la clave no existe", async () => {
  const { db, guardar } = await baseDelJuego();
  const guardada = await guardar("analista", { alias: "Ana", fecha_alta: "2026-12-04" });
  assert.deepEqual(await leerFila(db, "analista", guardada.id),
                   { id: 1, alias: "Ana", fecha_alta: "2026-12-04" });
  assert.equal(await leerFila(db, "analista", 2), undefined);
  db.close();
});
