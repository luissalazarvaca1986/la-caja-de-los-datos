// Pruebas del CREATE TABLE del intérprete (capítulo 4).
//
// La guardia principal: el DDL generado desde modelo.json, analizado otra vez,
// devuelve exactamente el modelo. Y al lado, los contraejemplos que la guardia
// tiene que rechazar (lección 29 del taller: una guardia que nunca ha cazado
// nada no es una guardia).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";

import { analizarCrearTablas } from "../src/sql/crear-tabla.js";
import { generarDDL, ordenarPorDependencias } from "../src/sql/ddl.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";

const modelo = JSON.parse(readFileSync(new URL("../modelo/modelo.json", import.meta.url), "utf8"));
const sinDescripcion = ({ descripcion, ...resto }) => resto;
const porCampo = (rs) => [...rs].sort((a, b) => a.campo.localeCompare(b.campo));

test("el DDL generado desde el modelo, analizado, devuelve el modelo", () => {
  const tablas = analizarCrearTablas(generarDDL(modelo));
  assert.equal(tablas.length, Object.keys(modelo).length);
  for (const t of tablas) {
    const esperada = sinDescripcion(modelo[t.nombre]);
    assert.deepEqual(t.campos, esperada.campos, t.nombre);
    assert.deepEqual(porCampo(t.relaciones), porCampo(esperada.relaciones), t.nombre);
  }
});

test("cada tabla se crea después de las tablas a las que hace REFERENCES", () => {
  const orden = ordenarPorDependencias(modelo);
  for (const [i, nombre] of orden.entries())
    for (const r of modelo[nombre].relaciones)
      assert.ok(orden.indexOf(r.tabla) < i, `${nombre} -> ${r.tabla}`);
});

test("el archivo modelo.sql del repositorio está al día con modelo.json", () => {
  const archivo = readFileSync(new URL("../modelo/modelo.sql", import.meta.url), "utf8");
  assert.ok(archivo.endsWith(generarDDL(modelo)), "regenera con: npm run ddl");
});

test("crea en IndexedDB un almacén por tabla, con la clave primaria como clave", async () => {
  const fabrica = new IDBFactory();
  const tablas = await crearTablas(fabrica, "juego", generarDDL(modelo));
  const db = await new Promise((ok, mal) => {
    const p = fabrica.open("juego");
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
  assert.deepEqual([...db.objectStoreNames].sort(), Object.keys(modelo).sort());
  const tx = db.transaction([...db.objectStoreNames]);
  for (const t of tablas)
    assert.equal(tx.objectStore(t.nombre).keyPath, t.campos.find(c => c.pk).nombre);
  db.close();
});

test("una sentencia del modelo se lee con todas sus restricciones", () => {
  const [t] = analizarCrearTablas(`
    CREATE TABLE moneda_rescate (
      id INTEGER PRIMARY KEY,
      codigo CHAR(3) NOT NULL UNIQUE,
      nombre VARCHAR(30) NOT NULL
    );`);
  assert.deepEqual(t, {
    nombre: "moneda_rescate",
    campos: [
      { nombre: "id", tipo: "INTEGER", pk: true },
      { nombre: "codigo", tipo: "CHAR(3)", obligatorio: true, unico: true },
      { nombre: "nombre", tipo: "VARCHAR(30)", obligatorio: true },
    ],
    relaciones: [],
  });
});

// --- Contraejemplos: lo que el intérprete tiene que rechazar ---------------

const rechaza = (sql, patron) => assert.throws(() => analizarCrearTablas(sql), patron);

test("rechaza un tipo que el modelo no admite", () =>
  rechaza("CREATE TABLE t (id INTEGER PRIMARY KEY, x FLOAT)", /No admito el tipo «FLOAT»/));

test("rechaza un VARCHAR sin longitud", () =>
  rechaza("CREATE TABLE t (id INTEGER PRIMARY KEY, x VARCHAR)", /Esperaba «\(»/));

test("rechaza una tabla sin clave primaria, o con dos", () => {
  rechaza("CREATE TABLE t (x INTEGER)", /exactamente una columna PRIMARY KEY \(tiene 0\)/);
  rechaza("CREATE TABLE t (a INTEGER PRIMARY KEY, b INTEGER PRIMARY KEY)", /\(tiene 2\)/);
});

test("rechaza una columna repetida", () =>
  rechaza("CREATE TABLE t (id INTEGER PRIMARY KEY, id TEXT)", /está repetida/));

test("rechaza lo que no es una restricción admitida", () =>
  rechaza("CREATE TABLE t (id INTEGER PRIMARY KEY, x INTEGER DEFAULT 0)", /No admito «DEFAULT»/));

test("rechaza un DECIMAL con más escala que precisión", () =>
  rechaza("CREATE TABLE t (id INTEGER PRIMARY KEY, x DECIMAL(2,5))", /s no puede ser mayor que p/));

test("rechaza un REFERENCES a una tabla que no existe todavía", async () => {
  await assert.rejects(
    crearTablas(new IDBFactory(), "b", "CREATE TABLE hijo (id INTEGER PRIMARY KEY, padre_id INTEGER REFERENCES padre (id))"),
    /hace REFERENCES a «padre», que no existe todavía/);
});

test("rechaza un REFERENCES a una columna que no es la clave primaria", async () => {
  await assert.rejects(
    crearTablas(new IDBFactory(), "b", `
      CREATE TABLE padre (id INTEGER PRIMARY KEY, nombre TEXT);
      CREATE TABLE hijo (id INTEGER PRIMARY KEY, padre_nombre TEXT REFERENCES padre (nombre));`),
    /que no es su clave primaria/);
});

test("rechaza crear dos veces la misma tabla", async () => {
  const fabrica = new IDBFactory();
  const [padre] = await crearTablas(fabrica, "b", "CREATE TABLE padre (id INTEGER PRIMARY KEY)");
  await assert.rejects(
    crearTablas(fabrica, "b", "CREATE TABLE padre (id INTEGER PRIMARY KEY)", [padre]),
    /ya existe/);
});
