// Pruebas del capítulo 5: tipos, longitudes, nulos, valores por omisión y
// UNIQUE, hechos cumplir al guardar.
//
// Cada guardia lleva al lado su contraejemplo (lección 29 del taller): lo que
// IndexedDB acepta solo, y que el juego tiene que rechazar.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";

import { generarDDL } from "../src/sql/ddl.js";
import { analizarCrearTablas } from "../src/sql/crear-tabla.js";
import { comprobarValor, longitud, evaluarOmision, ErrorDato } from "../src/sql/tipos.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";
import { prepararFila, guardarFila } from "../src/almacen/guardar.js";

const modelo = JSON.parse(readFileSync(new URL("../modelo/modelo.json", import.meta.url), "utf8"));
const reloj = new Date(2026, 11, 4, 9, 5, 7);           // 2026-12-04 09:05:07, hora local

// Perséfone, con la tilde en sus dos escrituras Unicode.
const PERSEFONE_NFC = "Perséfone";                // é como un solo carácter
const PERSEFONE_NFD = "Perséfone";               // e + tilde combinante

async function baseDelJuego() {
  const fabrica = new IDBFactory();
  const tablas = await crearTablas(fabrica, "juego", generarDDL(modelo));
  const db = await new Promise((ok, mal) => {
    const p = fabrica.open("juego");
    p.onsuccess = () => ok(p.result);
    p.onerror = () => mal(p.error);
  });
  return { db, tabla: (n) => tablas.find(t => t.nombre === n) };
}

const guardar = (db, tabla, fila) => guardarFila(db, tabla, fila, { modelo });

const ponerSinComprobar = (db, almacen, objeto) => new Promise((ok, mal) => {
  const tx = db.transaction(almacen, "readwrite");
  tx.objectStore(almacen).put(objeto);
  tx.oncomplete = ok;
  tx.onerror = () => mal(tx.error);
});

// --- El contraejemplo de todo el capítulo: IndexedDB no mira los tipos -----

test("IndexedDB guarda, sin quejarse, una fila que no cumple su CREATE TABLE", async () => {
  const { db } = await baseDelJuego();
  // fecha_alta es DATE NOT NULL; alias es VARCHAR(30). Nada de esto se cumple.
  await ponerSinComprobar(db, "analista", { id: 1, alias: "x".repeat(500), fecha_alta: 42, sobra: true });
  db.close();
});

test("la misma fila, por el camino del juego, se rechaza", async () => {
  const { db, tabla } = await baseDelJuego();
  await assert.rejects(guardar(db, tabla("analista"), { id: 1, alias: "x".repeat(500), fecha_alta: "2026-12-04" }),
    /el texto tiene 500 caracteres y caben 30/);
  await assert.rejects(guardar(db, tabla("analista"), { id: 1, alias: "Ana", fecha_alta: 42 }),
    /esperaba una fecha 'AAAA-MM-DD'/);
  await assert.rejects(guardar(db, tabla("analista"), { id: 1, alias: "Ana", fecha_alta: "2026-12-04", sobra: true }),
    /no tiene «sobra»/);
  db.close();
});

// --- Longitudes: el texto se cuenta en caracteres, no con .length ----------

test("Perséfone mide 9 caracteres en sus dos escrituras, aunque .length diga 9 y 10", () => {
  assert.equal(PERSEFONE_NFC.length, 9);
  assert.equal(PERSEFONE_NFD.length, 10);
  assert.equal(longitud(PERSEFONE_NFC), 9);
  assert.equal(longitud(PERSEFONE_NFD), 9);
  assert.equal(longitud("\u{1F512}"), 1);              // un candado: .length dice 2
});

test("un VARCHAR(9) admite Perséfone escrita de cualquiera de las dos formas", () => {
  assert.equal(comprobarValor("VARCHAR(9)", PERSEFONE_NFD), PERSEFONE_NFC);
  assert.throws(() => comprobarValor("VARCHAR(8)", PERSEFONE_NFC), /tiene 9 caracteres y caben 8/);
});

test("CHAR(n) rellena con espacios; VARCHAR(n) guarda el texto tal cual", () => {
  assert.equal(comprobarValor("CHAR(3)", "BT"), "BT ");
  assert.equal(comprobarValor("VARCHAR(3)", "BT"), "BT");
});

test("lo que sobra de una longitud se recorta solo si son espacios", () => {
  assert.equal(comprobarValor("VARCHAR(3)", "ETH   "), "ETH");
  assert.throws(() => comprobarValor("VARCHAR(3)", "ETHX"), /tiene 4 caracteres y caben 3/);
});

// --- Números, booleanos, fechas --------------------------------------------

test("SMALLINT e INTEGER: enteros dentro de su rango", () => {
  assert.equal(comprobarValor("SMALLINT", 32767), 32767);
  assert.throws(() => comprobarValor("SMALLINT", 32768), /no cabe en SMALLINT/);
  assert.equal(comprobarValor("INTEGER", 32768), 32768);
  assert.throws(() => comprobarValor("INTEGER", 2147483648), /no cabe en INTEGER/);
  assert.throws(() => comprobarValor("INTEGER", 1.5), /esperaba un entero/);
  assert.throws(() => comprobarValor("INTEGER", "7"), /esperaba un entero y recibí el texto «7»/);
});

test("DECIMAL(p,s): no más de s decimales ni de p-s cifras enteras", () => {
  assert.equal(comprobarValor("DECIMAL(5,2)", 123.45), 123.45);
  assert.throws(() => comprobarValor("DECIMAL(5,2)", 1234.5), /no cabe en DECIMAL\(5,2\)/);
  assert.throws(() => comprobarValor("DECIMAL(5,2)", 1.234), /no cabe/);
});

test("BOOLEAN: true o false, y nada que se le parezca", () => {
  assert.equal(comprobarValor("BOOLEAN", false), false);
  assert.throws(() => comprobarValor("BOOLEAN", 0), /esperaba true o false/);
  assert.throws(() => comprobarValor("BOOLEAN", "true"), /esperaba true o false/);
});

test("DATE y TIMESTAMP: con su formato y una fecha que exista", () => {
  assert.equal(comprobarValor("DATE", "2024-02-29"), "2024-02-29");
  assert.throws(() => comprobarValor("DATE", "2026-02-29"), /esperaba una fecha/);
  assert.equal(comprobarValor("TIMESTAMP", "2026-12-04 23:59:59"), "2026-12-04 23:59:59");
  assert.throws(() => comprobarValor("TIMESTAMP", "2026-12-04 24:00:00"), /esperaba una fecha y hora/);
  assert.throws(() => comprobarValor("TIMESTAMP", new Date()), /recibí un objeto Date/);
});

// --- NULL y DEFAULT ---------------------------------------------------------

test("una misión nueva toma sus valores por omisión y deja en NULL lo que no sabe", () => {
  const fila = prepararFila(modelo.mision, { id: 1, analista_id: 1, ransomware_id: 3 }, reloj);
  assert.deepEqual(fila, {
    id: 1, analista_id: 1, ransomware_id: 3,
    inicio: "2026-12-04 09:05:07",   // DEFAULT CURRENT_TIMESTAMP
    fin: null,                       // la misión no ha terminado
    viajes_usados: 0,                // DEFAULT 0
    tabla_virus: null,               // el virus todavía no ha saltado (capítulo 15)
    resultado: null,                 // todavía no hay resultado
  });
});

test("NOT NULL: falta un valor obligatorio sin DEFAULT", () => {
  assert.throws(() => prepararFila(modelo.mision, { id: 1, analista_id: 1 }, reloj),
    /mision\.ransomware_id es NOT NULL y no tiene valor/);
});

test("un null explícito no toma el DEFAULT, y choca con NOT NULL", () => {
  assert.throws(() => prepararFila(modelo.mision, { id: 1, analista_id: 1, ransomware_id: 3, viajes_usados: null }, reloj),
    /mision\.viajes_usados es NOT NULL/);
});

test("el DEFAULT se escribe en el SQL y se lee de vuelta igual", () => {
  const [t] = analizarCrearTablas(`
    CREATE TABLE t (id INTEGER PRIMARY KEY, n SMALLINT NOT NULL DEFAULT 0,
                    estado VARCHAR(10) DEFAULT 'en curso', hecho BOOLEAN DEFAULT FALSE)`);
  assert.deepEqual(t.campos.map(c => c.omision), [undefined, "0", "'en curso'", "FALSE"]);
  assert.equal(evaluarOmision("'en curso'"), "en curso");
});

test("un DEFAULT que no cabe en su columna se rechaza al crear la tabla", () => {
  assert.throws(() => analizarCrearTablas("CREATE TABLE t (id INTEGER PRIMARY KEY, n SMALLINT DEFAULT 40000)"),
    /El DEFAULT de «n» no cabe en SMALLINT/);
  assert.throws(() => analizarCrearTablas("CREATE TABLE t (id INTEGER PRIMARY KEY, c CHAR(3) DEFAULT 'EURO')"),
    /no cabe en CHAR\(3\)/);
  assert.throws(() => analizarCrearTablas("CREATE TABLE t (id INTEGER PRIMARY KEY, n INTEGER DEFAULT CURRENT_TIMESTAMP)"),
    /no cabe en INTEGER/);
});

// --- UNIQUE: lo vigila IndexedDB, si el texto llega normalizado -------------

test("UNIQUE: dos ransomware no pueden llamarse igual", async () => {
  const { db, tabla } = await baseDelJuego();
  const t = tabla("ransomware");
  const fila = (id, alias) => ({ id, alias, descripcion: "—", familia_id: 1, vector_id: 1,
                                 lenguaje_id: 1, moneda_id: 1, extension_cifrado: ".estigia" });
  // Sus cuatro rasgos de catálogo tienen que existir (capítulo 6).
  await guardar(db, tabla("familia"), { id: 1, nombre: "prueba" });
  await guardar(db, tabla("vector_entrada"), { id: 1, nombre: "prueba" });
  await guardar(db, tabla("lenguaje"), { id: 1, nombre: "prueba" });
  await guardar(db, tabla("moneda_rescate"), { id: 1, codigo: "XMR", nombre: "prueba" });
  await guardar(db, t, fila(1, PERSEFONE_NFC));
  await assert.rejects(guardar(db, t, fila(2, PERSEFONE_NFC)), /repite la clave primaria, una columna UNIQUE o un índice único/);
  // La misma Perséfone escrita con la tilde descompuesta: también se rechaza,
  // porque el juego normaliza antes de guardar.
  await assert.rejects(guardar(db, t, fila(2, PERSEFONE_NFD)), /repite/);
  // La clave primaria repetida, también.
  await assert.rejects(guardar(db, t, fila(1, "Atenea")), /repite/);
  db.close();
});

test("contraejemplo: sin normalizar, IndexedDB admite dos Perséfone en una columna UNIQUE", async () => {
  const { db } = await baseDelJuego();
  await ponerSinComprobar(db, "ransomware", { id: 1, alias: PERSEFONE_NFC });
  await ponerSinComprobar(db, "ransomware", { id: 2, alias: PERSEFONE_NFD });   // no falla
  const cuantas = await new Promise((ok) => {
    const p = db.transaction("ransomware").objectStore("ransomware").index("alias").count();
    p.onsuccess = () => ok(p.result);
  });
  assert.equal(cuantas, 2);
  db.close();
});

test("UNIQUE admite varias filas sin valor: un NULL no choca con otro", async () => {
  // En el modelo todas las columnas UNIQUE son NOT NULL; esta tabla es de prueba.
  const fabrica = new IDBFactory();
  const [t] = await crearTablas(fabrica, "b", "CREATE TABLE t (id INTEGER PRIMARY KEY, apodo VARCHAR(10) UNIQUE)");
  const db = await new Promise((ok) => { const p = fabrica.open("b"); p.onsuccess = () => ok(p.result); });
  await guardar(db, t, { id: 1 });
  await guardar(db, t, { id: 2 });
  await assert.rejects(guardar(db, t, { id: 3, apodo: "x" }).then(() => guardar(db, t, { id: 4, apodo: "x" })), /repite/);
  db.close();
});

test("ErrorDato es el error de los datos, distinto del error de SQL", () => {
  assert.throws(() => comprobarValor("SMALLINT", 1e6), ErrorDato);
});
