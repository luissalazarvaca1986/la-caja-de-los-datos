// Pruebas del capítulo 11: proteger una tabla sin que quede a medias.
//
// La guardia (protegerTabla + proteccionesCoherentes) con su contraejemplo
// (lección 29 del taller): la misma protección hecha en dos transacciones
// deja, si la segunda falla, un viaje acertado sin su protección, y la
// comprobación lo ve.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
globalThis.IDBKeyRange ??= IDBKeyRange;   // en el navegador ya existe

import { generarDDL } from "../src/sql/ddl.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";
import { guardarFila } from "../src/almacen/guardar.js";
import { registrarViaje, viajesCoherentes } from "../src/almacen/viajes.js";
import { protegerTabla, proteccionesCoherentes } from "../src/almacen/proteccion.js";

const modelo = JSON.parse(readFileSync(new URL("../modelo/modelo.json", import.meta.url), "utf8"));
const reloj = new Date(2026, 11, 5, 10, 30, 0);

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
  const viaje = (numero, destino, acertado = true) =>
    ({ mision_id: 1, numero, tabla_origen: "analista", tabla_destino: destino,
     tabla_virus: destino, acertado });
  const proteger = (v) => protegerTabla(db, { viaje: tabla("viaje"), proteccion: tabla("proteccion") },
                                        v, { modelo, reloj });
  const contar = (almacen) => new Promise((ok) => {
    const p = db.transaction(almacen).objectStore(almacen).count();
    p.onsuccess = () => ok(p.result);
  });
  return { db, fabrica, tabla, guardar, viaje, proteger, contar };
}

test("protegerTabla guarda el viaje, la protección y la suma, y todo coincide", async () => {
  const { db, viaje, proteger, contar } = await misionEnCurso();
  const { viaje: v, proteccion: p } = await proteger(viaje(1, "ransomware"));
  assert.equal(v.id, 1);
  assert.deepEqual(p, { id: 1, mision_id: 1, tabla: "ransomware", protegida_en: "2026-12-05 10:30:00" });
  assert.equal(await contar("proteccion"), 1);
  assert.deepEqual(await viajesCoherentes(db, 1), { guardado: 1, contados: 1, coinciden: true });
  assert.deepEqual(await proteccionesCoherentes(db, 1), { sinProteger: [], sinViaje: [], coinciden: true });
  db.close();
});

test("si el viaje no se puede guardar, ni la suma ni la protección quedan: o las tres o ninguna", async () => {
  const { db, viaje, proteger, contar } = await misionEnCurso();
  await proteger({ ...viaje(1, "ransomware"), id: 7 });
  // Mismo id de viaje: el almacén rechaza la segunda escritura. La primera
  // (la suma) y la tercera (la protección) tienen que deshacerse con ella.
  await assert.rejects(proteger({ ...viaje(2, "familia"), id: 7 }),
    (e) => e instanceof Error && e.name === "ConstraintError");
  assert.equal(await contar("proteccion"), 1);
  assert.deepEqual(await viajesCoherentes(db, 1), { guardado: 1, contados: 1, coinciden: true });
  assert.deepEqual(await proteccionesCoherentes(db, 1), { sinProteger: [], sinViaje: [], coinciden: true });
  db.close();
});

test("una tabla ya protegida no se protege otra vez, y no se escribe nada", async () => {
  const { db, viaje, proteger, contar } = await misionEnCurso();
  await proteger(viaje(1, "ransomware"));
  await assert.rejects(proteger(viaje(2, "ransomware")),
    /La tabla «ransomware» ya está protegida en la misión 1/);
  assert.equal(await contar("proteccion"), 1);
  assert.equal(await contar("viaje"), 1);
  assert.equal((await viajesCoherentes(db, 1)).guardado, 1);
  db.close();
});

test("un viaje no acertado no protege nada", async () => {
  const { db, viaje, proteger, contar } = await misionEnCurso();
  await assert.rejects(proteger(viaje(1, "ransomware", false)), /Solo un viaje acertado/);
  assert.equal(await contar("viaje"), 0);
  db.close();
});

test("contraejemplo: en dos transacciones, cerrar entre las dos deja un viaje acertado sin proteger", async () => {
  const { db, fabrica, tabla, viaje } = await misionEnCurso();
  // Primera transacción: el viaje y la suma (capítulo 7).
  await registrarViaje(db, tabla("viaje"), viaje(1, "ransomware"), { modelo });
  // El jugador cierra la pestaña antes de la segunda.
  db.close();
  await assert.rejects(
    guardarFila(db, tabla("proteccion"),
      { mision_id: 1, tabla: "ransomware", protegida_en: "2026-12-05 10:30:00" }, { modelo }),
    (e) => e.name === "InvalidStateError");
  // Al volver, la base cuenta un viaje acertado que no protegió nada.
  const otra = await new Promise((ok) => { const p = fabrica.open("juego"); p.onsuccess = () => ok(p.result); });
  assert.deepEqual(await viajesCoherentes(otra, 1), { guardado: 1, contados: 1, coinciden: true });
  assert.deepEqual(await proteccionesCoherentes(otra, 1),
    { sinProteger: ["ransomware"], sinViaje: [], coinciden: false });
  otra.close();
});

test("una transacción no sobrevive a esperar otra cosa: TransactionInactiveError", async () => {
  const { db } = await misionEnCurso();
  const tx = db.transaction("mision", "readwrite");
  const misiones = tx.objectStore("mision");
  // Esperar algo que no es la base. Con setImmediate y no con setTimeout:
  // fake-indexeddb desactiva la transacción con un setImmediate, y en Node el
  // orden entre setTimeout(0) y setImmediate no está garantizado (falló 3 de
  // 40 veces el 2026-12-06). En Chromium se comprueba con setTimeout, como en
  // el libro (tex/fuentes/comprobar_en_chromium.mjs).
  await new Promise((ok) => setImmediate(ok));
  assert.throws(() => misiones.put({ id: 1 }), (e) => e.name === "TransactionInactiveError");
  db.close();
});
