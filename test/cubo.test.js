// Pruebas del capítulo 17: el cubo de información de los viajes.
//
// Cada consulta del §17.4.1 la ejecuta el intérprete del juego, y se compara
// con la misma cuenta hecha a mano en JavaScript sobre las filas leídas de
// IndexedDB. Contraejemplo (lección 29): un hueco del cubo, la combinación
// que no ocurrió, no sale del GROUP BY como un cero; si se quiere el cero,
// hay que ponerlo.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
globalThis.IDBKeyRange ??= IDBKeyRange;

import { crearMotor } from "../src/motor/motor.js";
import { ejecutarSQL } from "../src/almacen/sentencias.js";
import { conSemilla } from "../src/partida/azar.js";
import { jugarAlAzar } from "../tools/jugar-al-azar.js";

const leer = (r) => readFileSync(new URL(r, import.meta.url), "utf8");
const todas = (db, al) => new Promise((ok) => {
  const p = db.transaction(al).objectStore(al).getAll();
  p.onsuccess = () => ok(p.result);
});

async function base(misiones = 12) {
  const fabrica = new IDBFactory();
  const motor = crearMotor(fabrica, {
    cargar: async () => ({ ddl: leer("../modelo/modelo.sql"), modelo: JSON.parse(leer("../modelo/modelo.json")) }),
    cargarVersion: async () => JSON.parse(leer("../modelo/version.json")),
    cargarContenido: async () => ({ sospechosos: JSON.parse(leer("../datos/sospechosos.json")),
                                    retos: JSON.parse(leer("../datos/retos.json")).retos }),
    azar: conSemilla(1), reloj: () => new Date(2026, 11, 8, 12, 0, 0),
  });
  await motor.arrancar();
  const db = await new Promise((ok) => { const p = fabrica.open("la-caja-de-los-datos"); p.onsuccess = () => ok(p.result); });
  const leerCulpable = async (id) => (await ejecutarSQL(db, `SELECT ransomware_id FROM mision WHERE id = ${id}`)).filas[0][0];
  await jugarAlAzar(motor, misiones, conSemilla(101), { leerCulpable });
  return db;
}

const CUBO = `SELECT r.alias, v.tabla_destino, v.acertado, COUNT(*) AS viajes
FROM viaje v
  INNER JOIN mision m ON m.id = v.mision_id
  INNER JOIN ransomware r ON r.id = m.ransomware_id
GROUP BY r.alias, v.tabla_destino, v.acertado`;

// La misma cuenta, a mano: clave "alias|tabla|acertado" -> viajes.
async function aMano(db) {
  const [viajes, misiones, sospechosos] = await Promise.all(["viaje", "mision", "ransomware"].map(t => todas(db, t)));
  const mision = new Map(misiones.map(m => [m.id, m]));
  const alias = new Map(sospechosos.map(s => [s.id, s.alias]));
  const cuenta = new Map();
  for (const v of viajes) {
    const k = `${alias.get(mision.get(v.mision_id).ransomware_id)}|${v.tabla_destino}|${v.acertado}`;
    cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
  }
  return { cuenta, viajes };
}

test("el cubo del intérprete cuenta lo mismo que la cuenta a mano, celda por celda", async () => {
  const db = await base();
  const { cuenta, viajes } = await aMano(db);
  const r = await ejecutarSQL(db, CUBO);
  assert.deepEqual(new Map(r.filas.map(([a, t, ac, n]) => [`${a}|${t}|${ac}`, n])), cuenta);
  assert.equal(r.filas.reduce((s, f) => s + f[3], 0), viajes.length);
});

test("reducir una dimensión (roll-up) es sumar las celdas que la tenían", async () => {
  const db = await base();
  const cubo = (await ejecutarSQL(db, CUBO)).filas;
  const r = await ejecutarSQL(db, "SELECT acertado, COUNT(*) AS viajes FROM viaje GROUP BY acertado");
  for (const [acertado, n] of r.filas)
    assert.equal(cubo.filter(f => f[2] === acertado).reduce((s, f) => s + f[3], 0), n, String(acertado));
});

test("un corte y un dado son el cubo con un WHERE", async () => {
  const db = await base();
  const cubo = (await ejecutarSQL(db, CUBO)).filas;
  const [alias] = cubo[0];
  const corte = await ejecutarSQL(db, `SELECT v.tabla_destino, COUNT(*) AS viajes
    FROM viaje v INNER JOIN mision m ON m.id = v.mision_id
      INNER JOIN ransomware r ON r.id = m.ransomware_id
    WHERE r.alias = '${alias}' GROUP BY v.tabla_destino`);
  for (const [tabla, n] of corte.filas)
    assert.equal(cubo.filter(f => f[0] === alias && f[1] === tabla).reduce((s, f) => s + f[3], 0), n);
  const dos = [...new Set(cubo.map(f => f[0]))].slice(0, 2);
  const dado = await ejecutarSQL(db, `SELECT r.alias, COUNT(*) AS viajes
    FROM viaje v INNER JOIN mision m ON m.id = v.mision_id
      INNER JOIN ransomware r ON r.id = m.ransomware_id
    WHERE r.alias IN ('${dos[0]}', '${dos[1]}') AND v.acertado = TRUE GROUP BY r.alias`);
  for (const [a, n] of dado.filas)
    assert.equal(cubo.filter(f => f[0] === a && f[2] === true).reduce((s, f) => s + f[3], 0), n);
});

test("contraejemplo: la celda que no ocurrió no sale, ni siquiera como cero", async () => {
  const db = await base();
  const { cuenta } = await aMano(db);
  const tablas = [...new Set([...cuenta.keys()].map(k => k.split("|")[1]))];
  const sospechosos = [...new Set([...cuenta.keys()].map(k => k.split("|")[0]))];
  const huecos = sospechosos.flatMap(a => tablas.map(t => `${a}|${t}|true`)).filter(k => !cuenta.has(k));
  assert.ok(huecos.length > 0, "con partidas al azar, hay combinaciones que no ocurrieron");
  const r = await ejecutarSQL(db, CUBO);
  const salen = new Set(r.filas.map(([a, t, ac]) => `${a}|${t}|${ac}`));
  for (const k of huecos) assert.ok(!salen.has(k), k);
  assert.ok(r.filas.every(f => f[3] > 0));
});
