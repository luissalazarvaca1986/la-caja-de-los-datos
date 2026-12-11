// Pruebas del capítulo 13: el motor abre la base y la vista recibe datos.
//
// Cada guardia con su contraejemplo (lección 29): la primera vez el motor
// crea la base desde el modelo; las siguientes, no vuelve a leer el modelo.
// Lo que devuelve sale de la base, aunque el archivo diga otra cosa.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";

import { crearMotor } from "../src/motor/motor.js";

const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), "utf8");
const ddl = leer("../modelo/modelo.sql");
const modelo = JSON.parse(leer("../modelo/modelo.json"));

// Un «cargar» que cuenta cuántas veces lo llaman.
function contador(datos = { ddl, modelo }) {
  const c = { veces: 0 };
  c.cargar = async () => { c.veces++; return datos; };
  return c;
}

const abrir = (fabrica, nombre, version) => new Promise((ok, mal) => {
  const p = version ? fabrica.open(nombre, version) : fabrica.open(nombre);
  p.onsuccess = () => ok(p.result);
  p.onerror = () => mal(p.error);
  p.onblocked = () => mal(new Error("bloqueada"));
});

test("la primera vez, el motor crea la base desde el modelo", async () => {
  const fabrica = new IDBFactory();
  const c = contador();
  const datos = await crearMotor(fabrica, { cargar: c.cargar }).arrancar();
  assert.equal(c.veces, 1);
  assert.equal(datos.tablas.length, 17);
  assert.equal(datos.problemas, 0);
  const viaje = datos.tablas.find(t => t.nombre === "viaje");
  assert.equal(viaje.descripcion, modelo.viaje.descripcion);
  assert.equal(viaje.columnas, modelo.viaje.campos.length);
  assert.deepEqual(viaje.campos, modelo.viaje.campos);
  assert.deepEqual(viaje.relaciones, modelo.viaje.relaciones);
});

test("la segunda vez no vuelve a leer el modelo: la base ya existe", async () => {
  const fabrica = new IDBFactory();
  await crearMotor(fabrica, { cargar: contador().cargar }).arrancar();
  const c = contador();
  const datos = await crearMotor(fabrica, { cargar: c.cargar }).arrancar();
  assert.equal(c.veces, 0);
  assert.equal(datos.tablas.length, 17);
});

test("lo que ve la vista sale de la base, no del archivo", async () => {
  const fabrica = new IDBFactory();
  await crearMotor(fabrica, { cargar: contador().cargar }).arrancar();
  // El archivo cambia después de crear la base: el motor no lo lee.
  const otro = structuredClone(modelo);
  otro.viaje.descripcion = "Otra cosa";
  const datos = await crearMotor(fabrica, { cargar: contador({ ddl, modelo: otro }).cargar }).arrancar();
  assert.equal(datos.tablas.find(t => t.nombre === "viaje").descripcion, modelo.viaje.descripcion);
  // Contraejemplo: en una base nueva, el mismo archivo sí cuenta.
  const nueva = await crearMotor(new IDBFactory(), { cargar: contador({ ddl, modelo: otro }).cargar }).arrancar();
  assert.equal(nueva.tablas.find(t => t.nombre === "viaje").descripcion, "Otra cosa");
});

test("la vista recibe datos planos: ni conexiones ni almacenes", async () => {
  const datos = await crearMotor(new IDBFactory(), { cargar: contador().cargar }).arrancar();
  assert.deepEqual(JSON.parse(JSON.stringify(datos)), datos);
  assert.deepEqual(Object.keys(datos).sort(),
    ["banco", "detalles", "enCurso", "migracion", "persistente", "problemas", "tablas"]);
});

test("al arrancar, una base que no cumple su modelo se nota", async () => {
  const fabrica = new IDBFactory();
  await crearMotor(fabrica, { cargar: contador().cargar }).arrancar();
  // Una fila guardada saltándose al juego: alias demasiado largo.
  const db = await abrir(fabrica, "la-caja-de-los-datos");
  await new Promise((ok, mal) => {
    const tx = db.transaction("analista", "readwrite");
    tx.objectStore("analista").put({ id: 1, alias: "x".repeat(500), fecha_alta: "2026-12-06" });
    tx.oncomplete = ok; tx.onerror = () => mal(tx.error);
  });
  db.close();
  const datos = await crearMotor(fabrica, { cargar: contador().cargar }).arrancar();
  assert.equal(datos.problemas, 1);
});

test("si otra pestaña cambia la versión, el motor no la bloquea", async () => {
  const fabrica = new IDBFactory();
  await crearMotor(fabrica, { cargar: contador().cargar }).arrancar();
  const db = await abrir(fabrica, "la-caja-de-los-datos");
  const version = db.version;
  db.close();
  // Un motor con su conexión abierta, como una pestaña con el juego.
  await crearMotor(fabrica, { cargar: contador().cargar }).arrancar();
  const otra = await abrir(fabrica, "la-caja-de-los-datos", version + 1);
  assert.equal(otra.version, version + 1);
  otra.close();
});
