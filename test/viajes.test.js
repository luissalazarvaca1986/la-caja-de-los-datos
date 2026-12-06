// Pruebas del capítulo 7, §7.4: mision.viajes_usados, guardado a conciencia.
//
// La guardia (registrarViaje + viajesCoherentes) con su contraejemplo
// (lección 29 del taller): un viaje guardado por otro camino deja el dato
// repetido contradiciendo a los viajes, y la comprobación lo ve.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory } from "fake-indexeddb";

import { generarDDL } from "../src/sql/ddl.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";
import { guardarFila } from "../src/almacen/guardar.js";
import { registrarViaje, viajesCoherentes } from "../src/almacen/viajes.js";

const modelo = JSON.parse(readFileSync(new URL("../modelo/modelo.json", import.meta.url), "utf8"));

async function misionEnCurso() {
  const fabrica = new IDBFactory();
  const tablas = await crearTablas(fabrica, "juego", generarDDL(modelo));
  const db = await new Promise((ok) => { const p = fabrica.open("juego"); p.onsuccess = () => ok(p.result); });
  const tabla = (n) => tablas.find(t => t.nombre === n);
  const guardar = (n, fila) => guardarFila(db, tabla(n), fila, { modelo });
  await guardar("familia", { nombre: "Alfa" });
  await guardar("vector_entrada", { nombre: "Escritorio remoto expuesto" });
  await guardar("lenguaje", { nombre: "C" });
  await guardar("moneda_rescate", { codigo: "ETH", nombre: "Ether" });
  await guardar("ransomware", { alias: "Atenea", descripcion: "—", familia_id: 1, vector_id: 1,
                                lenguaje_id: 1, moneda_id: 1, extension_cifrado: ".estigia" });
  await guardar("analista", { alias: "Ana", fecha_alta: "2026-12-04" });
  await guardar("mision", { analista_id: 1, ransomware_id: 1 });
  const viaje = (numero, destino) => ({ mision_id: 1, numero, tabla_origen: "analista",
                                        tabla_destino: destino, tabla_virus: destino, acertado: true });
  return { db, tabla, guardar, viaje };
}

test("registrarViaje guarda el viaje y suma uno a viajes_usados, y los dos coinciden", async () => {
  const { db, tabla, viaje } = await misionEnCurso();
  assert.deepEqual(await viajesCoherentes(db, 1), { guardado: 0, contados: 0, coinciden: true });
  await registrarViaje(db, tabla("viaje"), viaje(1, "mision"), { modelo });
  await registrarViaje(db, tabla("viaje"), viaje(2, "ransomware"), { modelo });
  assert.deepEqual(await viajesCoherentes(db, 1), { guardado: 2, contados: 2, coinciden: true });
  db.close();
});

test("contraejemplo: un viaje guardado por otro camino deja viajes_usados atrás", async () => {
  const { db, guardar, viaje } = await misionEnCurso();
  await guardar("viaje", viaje(1, "mision"));          // válido para guardarFila
  assert.deepEqual(await viajesCoherentes(db, 1), { guardado: 0, contados: 1, coinciden: false });
  db.close();
});

test("el número de viaje tiene que ser el siguiente", async () => {
  const { db, tabla, viaje } = await misionEnCurso();
  await assert.rejects(registrarViaje(db, tabla("viaje"), viaje(2, "mision"), { modelo }),
    /el siguiente viaje de la misión 1 es el 1/);
  assert.equal((await viajesCoherentes(db, 1)).contados, 0);
  db.close();
});

test("si el viaje no se puede guardar, viajes_usados no cambia: o las dos cosas o ninguna", async () => {
  const { db, tabla, viaje } = await misionEnCurso();
  await registrarViaje(db, tabla("viaje"), { ...viaje(1, "mision"), id: 7 }, { modelo });
  // Mismo id: el almacén rechaza el viaje, y la suma no debe quedar hecha.
  // Tiene que rechazar con un error de verdad, no con null (en Chromium,
  // tx.error aún es null cuando llega el evento error: capítulo 8).
  await assert.rejects(registrarViaje(db, tabla("viaje"), { ...viaje(2, "mision"), id: 7 }, { modelo }),
    (e) => e instanceof Error && e.name === "ConstraintError");
  assert.deepEqual(await viajesCoherentes(db, 1), { guardado: 1, contados: 1, coinciden: true });
  db.close();
});

test("un nombre de tabla mal escrito se rechaza antes de tocar nada", async () => {
  const { db, tabla, viaje } = await misionEnCurso();
  await assert.rejects(registrarViaje(db, tabla("viaje"), viaje(1, "misiom"), { modelo }),
    /el modelo no tiene esa tabla/);
  assert.equal((await viajesCoherentes(db, 1)).guardado, 0);
  db.close();
});
