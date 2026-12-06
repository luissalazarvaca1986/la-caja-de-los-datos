// Pruebas del capítulo 9: el catálogo dentro de la base, y la auditoría.
//
// Cada guardia con su contraejemplo (lección 29): una base guardada por el
// camino del juego no tiene problemas; cada fila guardada saltándose al juego
// aparece en la auditoría con el problema concreto (lección 42: no basta con
// que haya problemas, hay que ver cuáles).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";

import { generarDDL } from "../src/sql/ddl.js";
import { analizarCrearTablas } from "../src/sql/crear-tabla.js";
import { crearTablas, CATALOGO } from "../src/almacen/crear-tablas.js";
import { guardarFila } from "../src/almacen/guardar.js";
import { leerCatalogo, auditarBase } from "../src/almacen/catalogo.js";

const modelo = JSON.parse(readFileSync(new URL("../modelo/modelo.json", import.meta.url), "utf8"));

async function baseConCatalogo() {
  const fabrica = new IDBFactory();
  const tablas = await crearTablas(fabrica, "juego", generarDDL(modelo), [], { modelo });
  const db = await new Promise((ok) => { const p = fabrica.open("juego"); p.onsuccess = () => ok(p.result); });
  const tabla = (n) => tablas.find(t => t.nombre === n);
  const guardar = (n, fila) => guardarFila(db, tabla(n), fila, { modelo });
  const poner = (almacen, objeto) => new Promise((ok, mal) => {
    const tx = db.transaction(almacen, "readwrite");
    tx.objectStore(almacen).put(objeto);
    tx.oncomplete = ok; tx.onerror = () => mal(tx.error);
  });
  return { db, guardar, poner };
}

async function partidaSana(guardar) {
  await guardar("familia", { nombre: "Alfa" });
  await guardar("vector_entrada", { nombre: "Escritorio remoto expuesto" });
  await guardar("lenguaje", { nombre: "C" });
  await guardar("moneda_rescate", { codigo: "ETH", nombre: "Ether" });
  await guardar("ransomware", { alias: "Perséfone", descripcion: "—", familia_id: 1, vector_id: 1,
                                lenguaje_id: 1, moneda_id: 1, extension_cifrado: ".estigia" });
  await guardar("analista", { alias: "Ana", fecha_alta: "2026-12-04" });
  await guardar("mision", { analista_id: 1, ransomware_id: 1 });
  await guardar("proteccion", { mision_id: 1, tabla: "ransomware", protegida_en: "2026-12-04 10:00:00" });
}

const problemas = async (db) => (await auditarBase(db)).map(p => `${p.tabla}#${p.clave}: ${p.problema}`);

// --- El catálogo -------------------------------------------------------------

test("la base guarda su propio catálogo: un documento por tabla, igual que el modelo", async () => {
  const { db } = await baseConCatalogo();
  assert.equal(db.objectStoreNames.length, 18);                 // 17 tablas + el catálogo
  assert.ok(db.objectStoreNames.contains(CATALOGO));
  assert.deepEqual(await leerCatalogo(db), modelo);
  db.close();
});

test("el catálogo no es una tabla del modelo: no sale en el mapa ni en el DDL", () => {
  assert.equal(Object.hasOwn(modelo, CATALOGO), false);
  assert.equal(generarDDL(modelo).includes(CATALOGO), false);
});

test("ningún CREATE TABLE del juego puede crear una tabla que se llame como el catálogo", () => {
  assert.throws(() => analizarCrearTablas(`CREATE TABLE ${CATALOGO} (id INTEGER PRIMARY KEY)`));
});

test("crearTablas rechaza una tabla que el modelo no tiene", async () => {
  await assert.rejects(
    crearTablas(new IDBFactory(), "b", "CREATE TABLE intrusa (id INTEGER PRIMARY KEY)", [], { modelo }),
    /La tabla «intrusa» no está en el modelo/);
});

// --- La auditoría: la guardia y sus contraejemplos ----------------------------

test("una base guardada por el camino del juego pasa la auditoría sin problemas", async () => {
  const { db, guardar } = await baseConCatalogo();
  await partidaSana(guardar);
  assert.deepEqual(await problemas(db), []);
  db.close();
});

test("contraejemplo: la fila absurda guardada a mano aparece en la auditoría", async () => {
  const { db, guardar, poner } = await baseConCatalogo();
  await partidaSana(guardar);
  await poner("analista", { id: 9, alias: "x".repeat(500), fecha_alta: "2026-12-04" });
  assert.deepEqual(await problemas(db),
    ["analista#9: analista.alias: el texto tiene 500 caracteres y caben 30"]);
  db.close();
});

test("contraejemplo: la misión huérfana y la tabla «ransomwar»", async () => {
  const { db, guardar, poner } = await baseConCatalogo();
  await partidaSana(guardar);
  await poner("mision", { id: 5, analista_id: 99, ransomware_id: 1, inicio: "2026-12-04 09:00:00",
                          fin: null, viajes_usados: 0, tabla_virus: null, resultado: null });
  await poner("proteccion", { id: 6, mision_id: 1, tabla: "ransomwar", protegida_en: "2026-12-04 10:00:00" });
  assert.deepEqual(await problemas(db), [
    "mision#5: mision.analista_id = 99: no existe en «analista»",
    "proteccion#6: proteccion.tabla = «ransomwar»: el modelo no tiene esa tabla",
  ]);
  db.close();
});

test("contraejemplo: la Perséfone sin normalizar, que además repite un alias UNIQUE", async () => {
  const { db, guardar, poner } = await baseConCatalogo();
  await partidaSana(guardar);
  await poner("ransomware", { id: 2, alias: "Perséfone".normalize("NFD"), descripcion: "—", familia_id: 1,
                              vector_id: 1, lenguaje_id: 1, moneda_id: 1, extension_cifrado: ".egida" });
  assert.deepEqual(await problemas(db), [
    "ransomware#2: ransomware.alias no está como la guardaría el juego",
    "ransomware#2: ransomware.alias repite «Perséfone»",
  ]);
  db.close();
});

test("contraejemplo: una misión guardada sin su DEFAULT", async () => {
  const { db, guardar, poner } = await baseConCatalogo();
  await partidaSana(guardar);
  await poner("mision", { id: 7, analista_id: 1, ransomware_id: 1, inicio: "2026-12-04 09:00:00",
                          fin: null, tabla_virus: null, resultado: null });   // falta viajes_usados
  assert.deepEqual(await problemas(db),
    ["mision#7: mision.viajes_usados no está como la guardaría el juego"]);
  db.close();
});
