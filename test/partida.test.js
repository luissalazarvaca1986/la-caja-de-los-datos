// Pruebas del capítulo 15: las reglas de la partida, sin base de datos.
//
// El azar entra como parámetro (conSemilla), así que cada prueba que sortea
// se repite con muchas semillas y comprueba la regla en todas. Cada guardia
// con su contraejemplo (lección 29).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { conSemilla, barajar, entero } from "../src/partida/azar.js";
import { vecinos, distancias, camino } from "../src/partida/grafo.js";
import { saltar, ErrorPartida } from "../src/partida/salto.js";
import { destinosYPista, distinguen } from "../src/partida/pistas.js";
import { RASGOS, parejasCompartidas, siguienteRasgo, encajan } from "../src/partida/rasgos.js";
import { resolverViaje, final, MENSAJES } from "../src/partida/reglas.js";

const leer = (r) => JSON.parse(readFileSync(new URL(r, import.meta.url), "utf8"));
const modelo = leer("../modelo/modelo.json");
const sospechosos = leer("../datos/sospechosos.json").ransomware;
const vec = vecinos(modelo);
const tablas = Object.keys(modelo);
const SEMILLAS = Array.from({ length: 500 }, (_, i) => i + 1);

// --- Azar ----------------------------------------------------------------------

test("con la misma semilla, el mismo sorteo; barajar no pierde ni repite nada", () => {
  const a = conSemilla(42), b = conSemilla(42);
  assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
  const az = conSemilla(7);
  for (let i = 0; i < 200; i++) {
    const n = entero(az, 1, 3);
    assert.ok(n >= 1 && n <= 3);
  }
  assert.deepEqual(barajar(conSemilla(3), tablas).sort(), [...tablas].sort());
});

// --- El mapa como grafo ---------------------------------------------------------

test("las distancias son las que midió el capítulo 4: N por tabla y diámetro 8", () => {
  const medido = Object.fromEntries(readFileSync(new URL("../../tex/fuentes/medir_grafo_modelo.salida.txt",
    import.meta.url), "utf8").split("\n").map(l => l.match(/^\s+(\w+)\s+N = (\d+)/)).filter(Boolean)
    .map(m => [m[1], Number(m[2])]));
  for (const t of tablas) {
    const d = distancias(vec, t);
    assert.equal(Object.keys(d).length, 17, `${t} alcanza todas`);
    assert.equal(Math.max(...Object.values(d)), medido[t], t);
  }
});

test("el camino más corto mide lo que dice la distancia y sigue relaciones", () => {
  for (const a of tablas) for (const b of tablas) {
    const c = camino(vec, a, b);
    assert.equal(c.length - 1, distancias(vec, a)[b]);
    for (let i = 1; i < c.length; i++) assert.ok(vec[c[i - 1]].includes(c[i]));
  }
});

// --- El salto ------------------------------------------------------------------

test("el virus salta a una tabla libre a n saltos, con 1 ≤ n ≤ N", () => {
  const prohibidas = new Set(["proteccion", "pista", "analista"]);
  for (const s of SEMILLAS) {
    const desde = tablas[s % 17];
    const { destino, n, N } = saltar({ vec, desde, prohibidas, azar: conSemilla(s) });
    assert.ok(!prohibidas.has(destino) && destino !== desde, `${s}: ${destino}`);
    assert.equal(distancias(vec, desde)[destino], n);
    assert.ok(n >= 1 && n <= N);
  }
});

test("el camino puede atravesar tablas protegidas: el virus llega más allá de ellas", () => {
  // mision está en medio de casi todo; protegida, sigue dejando pasar.
  const prohibidas = new Set(["mision"]);
  const lejanos = new Set();
  for (const s of SEMILLAS) lejanos.add(saltar({ vec, desde: "analista", prohibidas, azar: conSemilla(s) }).destino);
  assert.ok(lejanos.has("respuesta") || lejanos.has("pregunta"), [...lejanos].join(","));
  assert.ok(!lejanos.has("mision"));
});

test("con una sola tabla libre, el sorteo la encuentra; sin ninguna, lo dice", () => {
  const todas = new Set(tablas);
  todas.delete("concepto");
  for (const s of SEMILLAS.slice(0, 20))
    assert.equal(saltar({ vec, desde: "viaje", prohibidas: todas, azar: conSemilla(s) }).destino, "concepto");
  todas.add("concepto");
  assert.throws(() => saltar({ vec, desde: "viaje", prohibidas: todas, azar: conSemilla(1) }), ErrorPartida);
});

// --- Destinos y pista de ruta ------------------------------------------------------

test("tres destinos distintos, uno correcto, y una pista que solo cumple el correcto", () => {
  for (const s of SEMILLAS) {
    const azar = conSemilla(s);
    const correcta = tablas[s % 17];
    const candidatas = tablas.filter(t => t !== "analista");
    if (correcta === "analista") continue;
    const { destinos, pista } = destinosYPista({ modelo, correcta, candidatas, azar });
    assert.equal(new Set(destinos).size, 3);
    assert.ok(destinos.includes(correcta) && !destinos.includes("analista"));
    const otras = destinos.filter(d => d !== correcta);
    assert.ok(distinguen(modelo, correcta, otras).some(c => c.texto === pista), `${s}: ${pista}`);
    assert.ok(pista.length <= 200);
  }
});

test("contraejemplo: si no quedan dos erróneas, se dice en lugar de inventarlas", () => {
  assert.throws(() => destinosYPista({ modelo, correcta: "viaje", candidatas: ["viaje", "mision"],
                                       azar: conSemilla(1) }), ErrorPartida);
});

// --- Rasgos ----------------------------------------------------------------------

test("cada sospechoso comparte alguna pareja de rasgos con otro (diseño del autor)", () => {
  for (const s of sospechosos) assert.ok(parejasCompartidas(s, sospechosos).length > 0, s.alias);
});

test("con dos rasgos aún hay dudas; con tres, un solo sospechoso; los cinco, distintos", () => {
  for (const culpable of sospechosos)
    for (const semilla of SEMILLAS.slice(0, 40)) {
      const azar = conSemilla(semilla);
      const revelados = [];
      for (let k = 0; k < 5; k++) revelados.push(siguienteRasgo(culpable, sospechosos, revelados, azar));
      assert.equal(new Set(revelados).size, 5);
      const con = (n) => encajan(sospechosos, Object.fromEntries(revelados.slice(0, n).map(r => [r, culpable[r]])));
      assert.ok(con(2).length >= 2, `${culpable.alias}: dos bastaron`);
      assert.deepEqual(con(3).map(s => s.id), [culpable.id]);
    }
  assert.equal(RASGOS.length, 5);
});

// --- Un viaje y el final ------------------------------------------------------------

test("el cuadro de los cuatro casos", () => {
  assert.deepEqual(resolverViaje({ destino: "pista", virus: "pista", retoBien: true }),
    { tablaCorrecta: true, retoBien: true, encuentro: true, protegida: "pista", cifrada: null, escena: "huye-y-sigue" });
  assert.deepEqual(resolverViaje({ destino: "pista", virus: "pista", retoBien: false }),
    { tablaCorrecta: true, retoBien: false, encuentro: false, protegida: null, cifrada: null, escena: "salta-sin-seguir" });
  assert.deepEqual(resolverViaje({ destino: "opcion", virus: "pista", retoBien: true }),
    { tablaCorrecta: false, retoBien: true, encuentro: false, protegida: null, cifrada: "pista", escena: "lupa" });
  assert.deepEqual(resolverViaje({ destino: "opcion", virus: "pista", retoBien: false }),
    { tablaCorrecta: false, retoBien: false, encuentro: false, protegida: null, cifrada: "pista", escena: "nada" });
});

test("los finales, con sus mensajes literales", () => {
  assert.equal(final({ encuentros: 4, viajes: 9, orden: null, culpable: 3 }), null);
  assert.deepEqual(final({ encuentros: 5, viajes: 7, orden: 3, culpable: 3 }),
    { resultado: "victoria", mensaje: "Ransomware identificado y contenido. Excelente trabajo" });
  assert.deepEqual(final({ encuentros: 5, viajes: 7, orden: 4, culpable: 3 }),
    { resultado: "orden-errada", mensaje: "Tus datos han sido cifrados, Fin del Juego" });
  assert.deepEqual(final({ encuentros: 5, viajes: 5, orden: null, culpable: 3 }),
    { resultado: "sin-orden", mensaje: MENSAJES.derrota });
  assert.deepEqual(final({ encuentros: 4, viajes: 10, orden: 3, culpable: 3 }),
    { resultado: "sin-viajes", mensaje: MENSAJES.derrota });
  for (const r of ["victoria", "orden-errada", "sin-orden", "sin-viajes"]) assert.ok(r.length <= 12);
});
