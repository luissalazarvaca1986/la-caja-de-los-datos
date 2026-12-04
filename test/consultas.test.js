// Pruebas del capítulo 10: el intérprete SQL del juego.
//
// Cada propiedad que el capítulo afirma tiene aquí su prueba, y cada guardia
// su contraejemplo (lecciones 29 y 42: se comprueba qué devuelve o qué error
// da, no solo que devuelva o que falle).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";

import { generarDDL } from "../src/sql/ddl.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";
import { guardarFila } from "../src/almacen/guardar.js";
import { ejecutarSQL } from "../src/almacen/sentencias.js";
import { analizarConsulta } from "../src/sql/consulta.js";

const modelo = JSON.parse(readFileSync(new URL("../modelo/modelo.json", import.meta.url), "utf8"));

// Una base con datos: tres familias (Delta sin sospechosos), tres ransomware,
// una misión con dos protecciones a horas distintas.
async function base() {
  const fabrica = new IDBFactory();
  const tablas = await crearTablas(fabrica, "juego", generarDDL(modelo), [], { modelo });
  const db = await new Promise((ok) => { const p = fabrica.open("juego"); p.onsuccess = () => ok(p.result); });
  const g = (n, fila) => guardarFila(db, tablas.find(t => t.nombre === n), fila, { modelo });
  for (const nombre of ["Alfa", "Gamma", "Delta"]) await g("familia", { nombre });
  await g("vector_entrada", { nombre: "Escritorio remoto expuesto" });
  await g("lenguaje", { nombre: "C" });
  await g("moneda_rescate", { codigo: "ETH", nombre: "Ether" });
  const r = (alias, familia_id, extension_cifrado) => g("ransomware", { alias, descripcion: "—",
    familia_id, vector_id: 1, lenguaje_id: 1, moneda_id: 1, extension_cifrado });
  await r("Atenea", 1, ".estigia");
  await r("Hestia", 2, ".ambrosia");
  await r("Hera", 2, ".egida");
  await g("analista", { alias: "Ana", fecha_alta: "2026-12-04" });
  await g("mision", { analista_id: 1, ransomware_id: 1 });
  await g("proteccion", { mision_id: 1, tabla: "familia", protegida_en: "2026-12-04 09:30:00" });
  await g("proteccion", { mision_id: 1, tabla: "lenguaje", protegida_en: "2026-12-04 11:15:00" });
  const sql = (texto) => ejecutarSQL(db, texto, { reloj: new Date(2026, 11, 4, 12, 0, 0) });
  return { db, sql };
}

// --- 1. FROM: el producto cartesiano -------------------------------------------

test("varias tablas en el FROM: el producto cartesiano, N·M filas", async () => {
  const { db, sql } = await base();
  assert.deepEqual((await sql("SELECT COUNT(*) FROM ransomware, familia")).filas, [[9]]);
  db.close();
});

test("FROM a, b WHERE c da las mismas filas que a INNER JOIN b ON c", async () => {
  const { db, sql } = await base();
  const conWhere = await sql(`SELECT r.alias, f.nombre FROM ransomware r, familia f
                              WHERE r.familia_id = f.id ORDER BY r.alias`);
  const conJoin = await sql(`SELECT r.alias, f.nombre FROM ransomware r
                             INNER JOIN familia f ON r.familia_id = f.id ORDER BY r.alias`);
  assert.deepEqual(conWhere.filas, [["Atenea", "Alfa"], ["Hera", "Gamma"], ["Hestia", "Gamma"]]);
  assert.deepEqual(conJoin.filas, conWhere.filas);
  db.close();
});

test("LEFT JOIN: la familia sin sospechosos sale, con nulos a la derecha", async () => {
  const { db, sql } = await base();
  const r = await sql(`SELECT f.nombre, r.alias FROM familia f
                       LEFT JOIN ransomware r ON r.familia_id = f.id ORDER BY f.nombre, r.alias`);
  assert.deepEqual(r.filas, [["Alfa", "Atenea"], ["Delta", null], ["Gamma", "Hera"], ["Gamma", "Hestia"]]);
  db.close();
});

test("en un LEFT JOIN, la condición en el ON no es lo mismo que en el WHERE", async () => {
  const { db, sql } = await base();
  const enOn = await sql(`SELECT f.nombre, r.alias FROM familia f LEFT JOIN ransomware r
                          ON r.familia_id = f.id AND r.alias = 'Atenea' ORDER BY f.nombre`);
  const enWhere = await sql(`SELECT f.nombre, r.alias FROM familia f LEFT JOIN ransomware r
                             ON r.familia_id = f.id WHERE r.alias = 'Atenea' ORDER BY f.nombre`);
  assert.deepEqual(enOn.filas, [["Alfa", "Atenea"], ["Delta", null], ["Gamma", null]]);
  assert.deepEqual(enWhere.filas, [["Alfa", "Atenea"]]);
  db.close();
});

// --- 2. WHERE y los nulos -------------------------------------------------------

test("= NULL no encuentra nada: la comparación es desconocida; IS NULL sí", async () => {
  const { db, sql } = await base();
  assert.deepEqual((await sql("SELECT id FROM mision WHERE fin = NULL")).filas, []);
  assert.deepEqual((await sql("SELECT id FROM mision WHERE fin IS NULL")).filas, [[1]]);
  assert.deepEqual((await sql("SELECT id FROM mision WHERE NOT (fin = NULL)")).filas, []);
  db.close();
});

test("NOT IN con un nulo en la lista no devuelve nada", async () => {
  const { db, sql } = await base();
  assert.deepEqual((await sql("SELECT alias FROM ransomware WHERE id NOT IN (1, 2) ORDER BY alias")).filas, [["Hera"]]);
  assert.deepEqual((await sql("SELECT alias FROM ransomware WHERE id NOT IN (1, NULL)")).filas, []);
  db.close();
});

test("LIKE: % es cualquier secuencia; _ un carácter", async () => {
  const { db, sql } = await base();
  assert.deepEqual((await sql("SELECT alias FROM ransomware WHERE alias LIKE 'He%' ORDER BY alias")).filas,
    [["Hera"], ["Hestia"]]);
  assert.deepEqual((await sql("SELECT alias FROM ransomware WHERE alias LIKE 'H_ra'")).filas, [["Hera"]]);
  db.close();
});

// --- 3. Agregados y grupos ------------------------------------------------------

test("GROUP BY y HAVING: familias con más de un sospechoso", async () => {
  const { db, sql } = await base();
  const r = await sql(`SELECT f.nombre, COUNT(*) AS cuantos FROM ransomware r
                       INNER JOIN familia f ON r.familia_id = f.id
                       GROUP BY f.nombre HAVING COUNT(*) > 1`);
  assert.deepEqual(r, { columnas: ["nombre", "cuantos"], filas: [["Gamma", 2]] });
  db.close();
});

test("sin filas, COUNT da 0 y SUM da nulo, no cero", async () => {
  const { db, sql } = await base();
  assert.deepEqual((await sql("SELECT COUNT(*), SUM(id), AVG(id) FROM familia WHERE id > 99")).filas,
    [[0, null, null]]);
  db.close();
});

test("COUNT(*) cuenta filas; COUNT(columna), solo las que no son nulas", async () => {
  const { db, sql } = await base();
  assert.deepEqual((await sql("SELECT COUNT(*), COUNT(fin) FROM mision")).filas, [[1, 0]]);
  db.close();
});

test("una columna fuera del GROUP BY y de los agregados es un error", async () => {
  const { db, sql } = await base();
  await assert.rejects(sql("SELECT alias, COUNT(*) FROM ransomware"),
    /«alias» tiene que estar en el GROUP BY o dentro de un agregado/);
  await assert.rejects(sql("SELECT alias FROM ransomware WHERE COUNT(*) > 1"),
    /No se puede usar COUNT en WHERE/);
  db.close();
});

// --- 4-8. Salida, DISTINCT, ORDER BY, LIMIT -------------------------------------

test("sin DISTINCT, SQL devuelve las filas repetidas; con DISTINCT, no", async () => {
  const { db, sql } = await base();
  assert.deepEqual((await sql("SELECT familia_id FROM ransomware ORDER BY familia_id")).filas, [[1], [2], [2]]);
  assert.deepEqual((await sql("SELECT DISTINCT familia_id FROM ransomware ORDER BY familia_id")).filas, [[1], [2]]);
  db.close();
});

test("ORDER BY DESC y LIMIT; y por un alias de la salida", async () => {
  const { db, sql } = await base();
  assert.deepEqual((await sql("SELECT alias FROM ransomware ORDER BY alias DESC LIMIT 2")).filas,
    [["Hestia"], ["Hera"]]);
  assert.deepEqual((await sql(`SELECT f.nombre AS familia, COUNT(*) AS n FROM ransomware r
                               INNER JOIN familia f ON r.familia_id = f.id
                               GROUP BY f.nombre ORDER BY n DESC`)).filas, [["Gamma", 2], ["Alfa", 1]]);
  db.close();
});

test("aritmética: la división es exacta (PostgreSQL truncaría 7 / 2); por cero, error", async () => {
  const { db, sql } = await base();
  assert.deepEqual((await sql("SELECT 7 / 2, 2 + 3 * 4, -(7 - 10) FROM analista")).filas, [[3.5, 14, 3]]);
  await assert.rejects(sql("SELECT 1 / 0 FROM analista"), /División por cero/);
  db.close();
});

// --- Lo que no admite, y los errores de nombres ---------------------------------

test("lo que el intérprete no admite lo rechaza diciendo qué es", () => {
  assert.throws(() => analizarConsulta("SELECT * FROM a RIGHT JOIN b ON a.id = b.id"), /no admite RIGHT/);
  assert.throws(() => analizarConsulta("SELECT * FROM a WHERE id IN (SELECT id FROM b)"), /no admite subconsultas/);
  assert.throws(() => analizarConsulta("SELECT CASE FROM a"), /no admite CASE/);
  assert.throws(() => analizarConsulta("SELECT upper(alias) FROM a"), /no admite la función upper/);
  assert.throws(() => analizarConsulta("DROP TABLE a"), /no admite «DROP» como sentencia/);
});

test("columnas y tablas que no existen, y nombres ambiguos", async () => {
  const { db, sql } = await base();
  await assert.rejects(sql("SELECT x FROM ransomware"), /Ninguna tabla del FROM tiene «x»/);
  await assert.rejects(sql("SELECT * FROM fantasma"), /La tabla «fantasma» no existe/);
  await assert.rejects(sql("SELECT id FROM ransomware, familia"), /«id» es ambigua/);
  db.close();
});

// --- INSERT, UPDATE, DELETE -----------------------------------------------------

test("INSERT pone los DEFAULT y pasa las comprobaciones del juego", async () => {
  const { db, sql } = await base();
  assert.deepEqual(await sql("INSERT INTO mision (analista_id, ransomware_id) VALUES (1, 2)"), { afectadas: 1 });
  assert.deepEqual((await sql("SELECT viajes_usados, inicio FROM mision WHERE id = 2")).filas,
    [[0, "2026-12-04 12:00:00"]]);
  await assert.rejects(sql("INSERT INTO mision (analista_id, ransomware_id) VALUES (99, 2)"),
    /mision\.analista_id = 99: no hay ninguna fila de «analista»/);
  db.close();
});

test("un INSERT de varias filas es todo o nada", async () => {
  const { db, sql } = await base();
  await assert.rejects(sql("INSERT INTO familia (nombre) VALUES ('Épsilon'), ('Alfa')"), /repite/);
  assert.deepEqual((await sql("SELECT COUNT(*) FROM familia")).filas, [[3]]);   // ni Épsilon
  db.close();
});

test("UPDATE cambia las filas del WHERE; si una no cumple el modelo, no cambia ninguna", async () => {
  const { db, sql } = await base();
  assert.deepEqual(await sql("UPDATE mision SET viajes_usados = viajes_usados + 1 WHERE id = 1"), { afectadas: 1 });
  assert.deepEqual((await sql("SELECT viajes_usados FROM mision")).filas, [[1]]);
  await assert.rejects(sql("UPDATE familia SET nombre = 'una familia con un nombre larguísimo'"),
    /tiene 36 caracteres y caben 25/);
  assert.deepEqual((await sql("SELECT nombre FROM familia ORDER BY id")).filas, [["Alfa"], ["Gamma"], ["Delta"]]);
  await assert.rejects(sql("UPDATE familia SET id = 9"), /no admite cambiar la clave primaria/);
  db.close();
});

test("el reto del autor: borrar lo que entró después de una fecha y hora", async () => {
  const { db, sql } = await base();
  assert.deepEqual(await sql("DELETE FROM proteccion WHERE protegida_en > '2026-12-04 10:00:00'"),
    { afectadas: 1 });
  assert.deepEqual((await sql("SELECT tabla FROM proteccion")).filas, [["familia"]]);
  db.close();
});

test("una fecha mal escrita en el WHERE es un error, no un resultado equivocado", async () => {
  const { db, sql } = await base();
  // '2026-12-4 10:00' se compararía como texto y borraría lo que no debe.
  await assert.rejects(sql("DELETE FROM proteccion WHERE protegida_en > '2026-12-4 10:00'"),
    /esperaba una fecha y hora 'AAAA-MM-DD HH:MM:SS'/);
  assert.deepEqual((await sql("SELECT COUNT(*) FROM proteccion")).filas, [[2]]);
  db.close();
});

test("DELETE de una fila a la que otra señala: se rechaza (NO ACTION) y no borra nada", async () => {
  const { db, sql } = await base();
  await assert.rejects(sql("DELETE FROM familia WHERE nombre = 'Gamma'"),
    /No se puede borrar familia 2: la fila 2 de «ransomware» la señala con familia_id/);
  assert.deepEqual((await sql("SELECT COUNT(*) FROM familia")).filas, [[3]]);
  // Delta no la señala nadie: esa sí se puede borrar.
  assert.deepEqual(await sql("DELETE FROM familia WHERE nombre = 'Delta'"), { afectadas: 1 });
  db.close();
});

test("DELETE sin WHERE borra todas las filas de la tabla", async () => {
  const { db, sql } = await base();
  assert.deepEqual(await sql("DELETE FROM proteccion"), { afectadas: 2 });
  assert.deepEqual((await sql("SELECT COUNT(*) FROM proteccion")).filas, [[0]]);
  db.close();
});
