// Pruebas de los retos (capítulo 10, §10.4).
//
// Decisión del autor (2026-12-03): toda opción de todo reto se ejecuta en las
// pruebas; la correcta tiene que dar lo esperado, y las incorrectas, no.
// Los retos los aprobó el autor el 2026-12-09, los ocho tal cual.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";

import { generarDDL } from "../src/sql/ddl.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";
import { guardarFila } from "../src/almacen/guardar.js";
import { ejecutarSQL } from "../src/almacen/sentencias.js";
import { auditarBase } from "../src/almacen/catalogo.js";

const leer = (r) => JSON.parse(readFileSync(new URL(r, import.meta.url), "utf8"));
const modelo = leer("../modelo/modelo.json");
const sospechosos = leer("../datos/sospechosos.json");
const { retos } = leer("../datos/retos.json");

let numero = 0;
async function baseConSospechosos() {
  const fabrica = new IDBFactory();
  const nombre = `retos-${++numero}`;
  const tablas = await crearTablas(fabrica, nombre, generarDDL(modelo), [], { modelo });
  const db = await new Promise((ok) => { const p = fabrica.open(nombre); p.onsuccess = () => ok(p.result); });
  const tabla = (n) => tablas.find(t => t.nombre === n);
  for (const n of ["familia", "vector_entrada", "lenguaje", "moneda_rescate", "ransomware"])
    for (const fila of sospechosos[n]) await guardarFila(db, tabla(n), fila, { modelo });
  return { db, tabla };
}

async function ejecutar(reto, texto) {
  const { db } = await baseConSospechosos();
  try {
    for (const s of reto.comprobacion.preparar ?? []) await ejecutarSQL(db, s);
    const r = await ejecutarSQL(db, texto);
    const filas = reto.comprobacion.despues ? (await ejecutarSQL(db, reto.comprobacion.despues)).filas : r.filas;
    return { filas };
  } catch (e) {
    return { error: e.message };
  } finally { db.close(); }
}

test("los sospechosos importados de la nota pasan la auditoría del juego", async () => {
  const { db } = await baseConSospechosos();
  assert.equal(sospechosos.ransomware.length, 10);
  assert.deepEqual(await auditarBase(db), []);
  db.close();
});

test("cada reto tiene exactamente una opción correcta, y cabe en las tablas del modelo", async () => {
  const { db, tabla } = await baseConSospechosos();
  for (const [i, reto] of retos.entries()) {
    assert.equal(reto.opciones.filter(o => o.correcta).length, 1, reto.pregunta.enunciado);
    const c = await guardarFila(db, tabla("concepto"), reto.concepto, { modelo });
    const p = await guardarFila(db, tabla("pregunta"), { concepto_id: c.id, ...reto.pregunta }, { modelo });
    for (const o of reto.opciones)
      await guardarFila(db, tabla("opcion"), { pregunta_id: p.id, ...o }, { modelo });
    assert.equal(p.id, i + 1);
  }
  assert.deepEqual(await auditarBase(db), []);
  db.close();
});

for (const reto of retos.filter(r => r.pregunta.tipo === "sentencia")) {
  test(`reto: ${reto.pregunta.enunciado}`, async () => {
    for (const o of reto.opciones) {
      const r = await ejecutar(reto, o.texto);
      if (o.correcta)
        assert.deepEqual(r, { filas: reto.comprobacion.esperado }, `la correcta: ${o.texto}`);
      else
        assert.notDeepEqual(r, { filas: reto.comprobacion.esperado }, `una incorrecta da lo esperado: ${o.texto}`);
    }
  });
}
