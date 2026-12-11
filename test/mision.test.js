// Pruebas del capítulo 15: partidas enteras, guardadas en la base.
//
// Para jugar a propósito bien o mal, la prueba hace lo que la vista no puede:
// lee en la base dónde está el virus (mision.tabla_virus) y cuál es la opción
// correcta (opcion.correcta). Cada final, con su mensaje literal; cada caso
// del cuadro de un viaje; y las guardias, con su contraejemplo (lección 29).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
globalThis.IDBKeyRange ??= IDBKeyRange;   // en el navegador ya existe

import { crearMotor } from "../src/motor/motor.js";
import { conSemilla } from "../src/partida/azar.js";
import { viajesCoherentes } from "../src/almacen/viajes.js";
import { proteccionesCoherentes } from "../src/almacen/proteccion.js";
import { auditarBase } from "../src/almacen/catalogo.js";
import { ejecutarSQL } from "../src/almacen/sentencias.js";

const leer = (r) => readFileSync(new URL(r, import.meta.url), "utf8");
const ddl = leer("../modelo/modelo.sql");
const modelo = JSON.parse(leer("../modelo/modelo.json"));
const sospechosos = JSON.parse(leer("../datos/sospechosos.json"));
const retos = JSON.parse(leer("../datos/retos.json")).retos;
const VICTORIA = "Ransomware identificado y contenido. Excelente trabajo";
const DERROTA = "Tus datos han sido cifrados, Fin del Juego";

function preparar(semilla = 1, fabrica = new IDBFactory()) {
  const motor = crearMotor(fabrica, {
    cargar: async () => ({ ddl, modelo }),
    cargarContenido: async () => ({ sospechosos, retos }),
    azar: conSemilla(semilla),
    reloj: () => new Date(2026, 11, 6, 12, 0, 0),
  });
  const abrir = () => new Promise((ok) => { const p = fabrica.open("la-caja-de-los-datos"); p.onsuccess = () => ok(p.result); });
  // La trampa de la prueba: lo que la vista nunca recibe.
  const secreto = async (id) => {
    const db = await abrir();
    const get = (al, k) => new Promise((ok) => { const p = db.transaction(al).objectStore(al).get(k); p.onsuccess = () => ok(p.result); });
    const todas = (al) => new Promise((ok) => { const p = db.transaction(al).objectStore(al).getAll(); p.onsuccess = () => ok(p.result); });
    const m = await get("mision", id);
    const opciones = await todas("opcion");
    db.close();
    return { virus: m.tabla_virus, culpable: m.ransomware_id, correcta: new Set(opciones.filter(o => o.correcta).map(o => o.id)) };
  };
  return { motor, abrir, secreto, fabrica };
}

// Un viaje elegido: a la tabla correcta o no, con el reto bien o mal.
async function jugar(p, estado, { tabla, reto }) {
  const s = await p.secreto(estado.id);
  const destino = tabla ? s.virus : estado.pendiente.destinos.find(d => d !== s.virus);
  const opcion = estado.pendiente.reto.opciones.find(o => s.correcta.has(o.id) === reto).id;
  return p.motor.viajar(estado.id, destino, opcion);
}

async function empezar(semilla) {
  const p = preparar(semilla);
  await p.motor.arrancar();
  return { p, estado: await p.motor.nuevaMision() };
}

test("una misión nueva: diez viajes, la pista, tres destinos y un reto", async () => {
  const { estado } = await empezar(1);
  assert.deepEqual(estado.viajes, { usados: 0, maximos: 10 });
  assert.deepEqual(estado.encuentros, { hechos: 0, necesarios: 5 });
  assert.equal(estado.jugador, "analista");
  assert.equal(estado.pendiente.destinos.length, 3);
  assert.ok(estado.pendiente.pista.length > 0);
  assert.equal(estado.pendiente.reto.opciones.length, 4);
  assert.equal(estado.sospechosos.length, 10);
  assert.equal(estado.final, null);
});

test("la vista nunca recibe dónde está el virus ni cuál es la opción correcta", async () => {
  const { p, estado } = await empezar(2);
  const texto = JSON.stringify(estado);
  for (const prohibido of ["tabla_virus", "correcta", "ransomware_id", "culpable"])
    assert.ok(!texto.includes(prohibido), prohibido);
  // Contraejemplo: la base sí lo sabe.
  const s = await p.secreto(estado.id);
  assert.ok(estado.pendiente.destinos.includes(s.virus));
});

test("victoria: cinco encuentros con la orden correcta, y la base queda coherente", async () => {
  const { p, estado: e0 } = await empezar(3);
  const s = await p.secreto(e0.id);
  let estado = await p.motor.emitirOrden(e0.id, s.culpable);
  assert.equal(estado.orden, sospechosos.ransomware.find(r => r.id === s.culpable).alias);
  let viaje;
  for (let i = 0; i < 5; i++) ({ viaje, estado } = await jugar(p, estado, { tabla: true, reto: true }));
  assert.deepEqual(estado.final, { resultado: "victoria", mensaje: VICTORIA });
  assert.equal(viaje.escena, "huye-y-sigue");
  assert.equal(estado.protegidas.length, 5);
  assert.deepEqual(estado.cifradas, []);
  assert.equal(new Set(estado.rasgos.map(r => r.split(":")[0])).size, 5);
  assert.equal(estado.pendiente, null);
  const db = await p.abrir();
  assert.equal((await viajesCoherentes(db, e0.id)).coinciden, true);
  assert.equal((await proteccionesCoherentes(db, e0.id)).coinciden, true);
  assert.deepEqual(await auditarBase(db), []);
  db.close();
});

test("derrota: cinco encuentros sin orden de captura", async () => {
  const { p, estado: e0 } = await empezar(4);
  let estado = e0;
  for (let i = 0; i < 5; i++) ({ estado } = await jugar(p, estado, { tabla: true, reto: true }));
  assert.deepEqual(estado.final, { resultado: "sin-orden", mensaje: DERROTA });
});

test("derrota: cinco encuentros con la orden de otro sospechoso", async () => {
  const { p, estado: e0 } = await empezar(5);
  const s = await p.secreto(e0.id);
  let estado = await p.motor.emitirOrden(e0.id, s.culpable === 1 ? 2 : 1);
  for (let i = 0; i < 5; i++) ({ estado } = await jugar(p, estado, { tabla: true, reto: true }));
  assert.deepEqual(estado.final, { resultado: "orden-errada", mensaje: DERROTA });
});

test("la orden se anula y se emite contra otro; la última es la que cuenta", async () => {
  const { p, estado: e0 } = await empezar(3);
  const s = await p.secreto(e0.id);
  const otro = s.culpable === 1 ? 2 : 1;
  let estado = await p.motor.emitirOrden(e0.id, otro);
  estado = await p.motor.anularOrden(e0.id);
  assert.equal(estado.orden, null);
  await assert.rejects(p.motor.anularOrden(e0.id), /No hay orden/);
  estado = await p.motor.emitirOrden(e0.id, s.culpable);
  for (let i = 0; i < 5; i++) ({ estado } = await jugar(p, estado, { tabla: true, reto: true }));
  assert.deepEqual(estado.final, { resultado: "victoria", mensaje: VICTORIA });
  await assert.rejects(p.motor.anularOrden(e0.id), /ya terminó/);
  assert.deepEqual(await auditarBase(await p.abrir()), []);
});

test("cambiar lo anotado anula la orden vigente", async () => {
  const { p, estado: e0 } = await empezar(4);
  let estado = await p.motor.emitirOrden(e0.id, 1);
  assert.notEqual(estado.orden, null);
  const [rasgo, info] = Object.entries(estado.posibles)[0];
  estado = await p.motor.anotar(e0.id, rasgo, info.valores[0].valor);
  assert.equal(estado.orden, null);
  assert.deepEqual(await auditarBase(await p.abrir()), []);
});

test("derrota: diez viajes sin el quinto encuentro; cada fallo cifra la tabla del virus", async () => {
  const { p, estado: e0 } = await empezar(6);
  let estado = e0;
  const delVirus = [];
  for (let i = 0; i < 10; i++) {
    delVirus.push((await p.secreto(estado.id)).virus);
    ({ estado } = await jugar(p, estado, { tabla: false, reto: i % 2 === 0 }));
  }
  assert.deepEqual(estado.final, { resultado: "sin-viajes", mensaje: DERROTA });
  assert.deepEqual(estado.cifradas, delVirus);
  assert.equal(new Set(estado.cifradas).size, 10);      // una tabla cifrada no vuelve a ser destino
  // La consulta del capítulo, con el intérprete del juego, da lo mismo.
  const db = await p.abrir();
  const r = await ejecutarSQL(db, `SELECT tabla_virus FROM viaje WHERE mision_id = ${e0.id} AND tabla_destino <> tabla_virus ORDER BY numero`);
  db.close();
  assert.deepEqual(r.filas.map(f => f[0]), delVirus);
});

test("el cuadro de los cuatro casos, guardado en la base", async () => {
  const { p, estado: e0 } = await empezar(7);
  let { viaje, estado } = await jugar(p, e0, { tabla: true, reto: false });
  assert.deepEqual([viaje.escena, viaje.protegida, viaje.cifrada], ["salta-sin-seguir", null, null]);
  assert.deepEqual([estado.protegidas, estado.cifradas, estado.encuentros.hechos], [[], [], 0]);
  ({ viaje, estado } = await jugar(p, estado, { tabla: false, reto: true }));
  assert.equal(viaje.escena, "lupa");
  assert.deepEqual(estado.cifradas, [viaje.cifrada]);
  ({ viaje, estado } = await jugar(p, estado, { tabla: false, reto: false }));
  assert.equal(viaje.escena, "nada");
  assert.equal(estado.cifradas.length, 2);
  ({ viaje, estado } = await jugar(p, estado, { tabla: true, reto: true }));
  assert.equal(viaje.escena, "huye-y-sigue");
  assert.deepEqual(estado.protegidas, [viaje.protegida]);
  assert.equal(estado.rasgos.length, 1);
  assert.equal(estado.viajes.usados, 4);
});

test("el virus nunca salta a una tabla protegida, cifrada o donde está el analista", async () => {
  for (const semilla of [11, 12, 13]) {
    const { p, estado: e0 } = await empezar(semilla);
    let estado = e0;
    for (let i = 0; i < 9 && !estado.final; i++) {
      ({ estado } = await jugar(p, estado, { tabla: i % 3 !== 1, reto: i % 2 === 0 }));
      if (estado.final) break;
      const { virus } = await p.secreto(estado.id);
      assert.ok(!estado.protegidas.includes(virus) && !estado.cifradas.includes(virus) && virus !== estado.jugador,
                `${semilla}/${i}: ${virus}`);
    }
  }
});

test("las guardias: destino no ofrecido, opción de otro reto, segunda orden, misión terminada", async () => {
  const { p, estado: e0 } = await empezar(8);
  const fuera = Object.keys(modelo).find(t => !e0.pendiente.destinos.includes(t) && t !== e0.jugador);
  await assert.rejects(p.motor.viajar(e0.id, fuera, e0.pendiente.reto.opciones[0].id), /no es uno de los destinos/);
  await assert.rejects(p.motor.viajar(e0.id, e0.pendiente.destinos[0], 99999), /no es del reto/);
  await p.motor.emitirOrden(e0.id, 1);
  await assert.rejects(p.motor.emitirOrden(e0.id, 2), /ya está emitida/);
  let estado = await p.motor.verMision(e0.id);
  for (let i = 0; i < 10 && !estado.final; i++) ({ estado } = await jugar(p, estado, { tabla: false, reto: false }));
  await assert.rejects(p.motor.anotar(e0.id, "color", "rojo"), /no es un rasgo/);
  const opcion = 1;
  await assert.rejects(p.motor.viajar(e0.id, "viaje", opcion), /ya terminó/);
});

test("anotar rasgos (aunque sea mal) filtra a los sospechosos; cerrar no pierde nada", async () => {
  const fabrica = new IDBFactory();
  const p = preparar(9, fabrica);
  await p.motor.arrancar();
  let estado = await p.motor.nuevaMision();
  estado = await p.motor.anotar(estado.id, "familia_id", 3);
  estado = await p.motor.anotar(estado.id, "moneda_id", 4);
  const esperados = sospechosos.ransomware.filter(r => r.familia_id === 3 && r.moneda_id === 4).map(r => r.id);
  assert.deepEqual(estado.encajan, esperados);
  ({ estado } = await jugar(p, estado, { tabla: true, reto: true }));
  // Otra conexión, como al volver a abrir la pestaña: la misma partida.
  const otra = preparar(99, fabrica);
  const arranque = await otra.motor.arrancar();
  assert.equal(arranque.enCurso, estado.id);
  assert.deepEqual(await otra.motor.verMision(estado.id), estado);
  estado = await p.motor.anotar(estado.id, "familia_id", null);
  assert.deepEqual(estado.anotados, { moneda_id: 4 });
});

test("la misma semilla, la misma partida", async () => {
  const a = await empezar(21), b = await empezar(21);
  assert.deepEqual(a.estado, b.estado);
  const ja = await jugar(a.p, a.estado, { tabla: false, reto: true });
  const jb = await jugar(b.p, b.estado, { tabla: false, reto: true });
  assert.deepEqual(ja, jb);
});
