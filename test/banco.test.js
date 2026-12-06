// Pruebas del capítulo 14: el banco de arte, catalogado en la base.
//
// Cada guardia con su contraejemplo (lección 29): el banco entra en la base
// al arrancar, una sola vez cada fila; crece con una línea nueva sin tocar el
// código; la base rechaza dos imágenes para la misma tabla (UNIQUE) y un
// nombre de tabla que no existe, pero no dos imágenes sin tabla; y si el
// banco no se puede leer, el juego arranca igual.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";

import { crearMotor } from "../src/motor/motor.js";
import { ejecutarSQL } from "../src/almacen/sentencias.js";

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), "utf8");
const ddl = leer("../modelo/modelo.sql");
const modelo = JSON.parse(leer("../modelo/modelo.json"));
const banco = JSON.parse(leer("../datos/assets.json"));
const cargar = async () => ({ ddl, modelo });
const motor = (fabrica, filas = banco) =>
  crearMotor(fabrica, { cargar, cargarBanco: async () => structuredClone(filas) });

const abrir = (fabrica) => new Promise((ok, mal) => {
  const p = fabrica.open("la-caja-de-los-datos");
  p.onsuccess = () => ok(p.result); p.onerror = () => mal(p.error);
});
async function filasDeAsset(fabrica) {
  const db = await abrir(fabrica);
  const filas = await new Promise((ok) => {
    const p = db.transaction("asset").objectStore("asset").getAll();
    p.onsuccess = () => ok(p.result);
  });
  db.close();
  return filas;
}

test("el banco del repositorio: cada archivo existe y cada tabla tiene imagen", () => {
  for (const f of banco) assert.ok(existsSync(new URL(`../${f.ruta}`, import.meta.url)), f.ruta);
  const ilustradas = banco.filter(f => f.tabla).map(f => f.tabla).sort();
  assert.deepEqual(ilustradas, Object.keys(modelo).sort());
});

test("al arrancar, el banco entra en la base y cada tabla trae su imagen", async () => {
  const fabrica = new IDBFactory();
  const datos = await motor(fabrica).arrancar();
  assert.deepEqual(datos.banco, { nuevas: banco.length, rechazadas: [] });
  assert.equal((await filasDeAsset(fabrica)).length, banco.length);
  const viaje = datos.tablas.find(t => t.nombre === "viaje");
  assert.deepEqual(viaje.imagen, { ruta: "assets/tablas/viaje.svg", ancho: 24, alto: 24 });
  assert.equal(datos.tablas.filter(t => t.imagen).length, 17);
  assert.equal(datos.problemas, 0);
});

test("el segundo arranque no duplica nada", async () => {
  const fabrica = new IDBFactory();
  await motor(fabrica).arrancar();
  const datos = await motor(fabrica).arrancar();
  assert.deepEqual(datos.banco, { nuevas: 0, rechazadas: [] });
  assert.equal((await filasDeAsset(fabrica)).length, banco.length);
});

test("crecer sin tocar el juego: una línea nueva en el banco, una fila nueva", async () => {
  const fabrica = new IDBFactory();
  await motor(fabrica).arrancar();
  const mas = [...banco, { ruta: "assets/estados/alerta.svg", tipo: "svg", ancho: 24, alto: 24 }];
  const datos = await motor(fabrica, mas).arrancar();
  assert.deepEqual(datos.banco, { nuevas: 1, rechazadas: [] });
  assert.equal((await filasDeAsset(fabrica)).length, banco.length + 1);
});

test("dos imágenes para la misma tabla: la base rechaza la segunda (UNIQUE)", async () => {
  const fabrica = new IDBFactory();
  const otra = { ruta: "assets/tablas/viaje-2.svg", tipo: "svg", ancho: 24, alto: 24, tabla: "viaje" };
  const datos = await motor(fabrica, [...banco, otra]).arrancar();
  assert.equal(datos.banco.nuevas, banco.length);
  assert.deepEqual(datos.banco.rechazadas.map(r => r.ruta), ["assets/tablas/viaje-2.svg"]);
  assert.equal(datos.tablas.find(t => t.nombre === "viaje").imagen.ruta, "assets/tablas/viaje.svg");
  // Contraejemplo: dos imágenes sin tabla sí caben (los nulos no chocan).
  assert.ok(banco.filter(f => !f.tabla).length >= 2);
});

test("una imagen para una tabla que no existe: rechazada, y el juego arranca", async () => {
  const fabrica = new IDBFactory();
  const mala = { ruta: "assets/tablas/ransomwar.svg", tipo: "svg", ancho: 24, alto: 24, tabla: "ransomwar" };
  const datos = await motor(fabrica, [...banco, mala]).arrancar();
  assert.equal(datos.banco.rechazadas.length, 1);
  assert.match(datos.banco.rechazadas[0].motivo, /ransomwar/);
  assert.equal(datos.tablas.length, 17);
});

test("si el banco no se puede leer, el juego arranca igual y lo dice", async () => {
  const fabrica = new IDBFactory();
  const datos = await crearMotor(fabrica, { cargar, cargarBanco: async () => { throw new Error("404"); } }).arrancar();
  assert.equal(datos.tablas.length, 17);
  assert.deepEqual(datos.banco.rechazadas, [{ ruta: "datos/assets.json", motivo: "404" }]);
  assert.equal(datos.tablas.filter(t => t.imagen).length, 0);
});

test("de la fila a la imagen, en SQL: el intérprete del juego encuentra la ruta", async () => {
  const fabrica = new IDBFactory();
  await motor(fabrica).arrancar();
  const db = await abrir(fabrica);
  const r = await ejecutarSQL(db, "SELECT ruta, ancho, alto FROM asset WHERE tabla = 'viaje'");
  db.close();
  assert.deepEqual(r.columnas, ["ruta", "ancho", "alto"]);
  assert.deepEqual(r.filas, [["assets/tablas/viaje.svg", 24, 24]]);
});
