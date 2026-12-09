// Los rasgos del virus. Capítulo 15; reglas del autor, línea editorial §10.
//
// Cada sospechoso tiene cinco rasgos, y dos sospechosos no comparten nunca
// más de dos (tex/fuentes/disenar_sospechosos.py). Cada encuentro revela
// uno. El juego controla el orden: los dos primeros forman una pareja que el
// culpable comparte con otro sospechoso, de modo que hace falta el tercero.
// Propuesta del equipo: los cinco se revelan distintos (cumple «al menos
// tres distintos en los cuatro primeros encuentros», regla del autor del
// 2026-12-09: el tercero llega en el tercer encuentro).

import { elegir } from "./azar.js";
import { ErrorPartida } from "./salto.js";

export const RASGOS = ["familia_id", "vector_id", "lenguaje_id", "moneda_id", "extension_cifrado"];

// Las parejas de rasgos del culpable que comparte con algún otro.
export function parejasCompartidas(culpable, sospechosos) {
  const parejas = [];
  for (let i = 0; i < RASGOS.length; i++)
    for (let j = i + 1; j < RASGOS.length; j++) {
      const [a, b] = [RASGOS[i], RASGOS[j]];
      if (sospechosos.some(s => s.id !== culpable.id && s[a] === culpable[a] && s[b] === culpable[b]))
        parejas.push([a, b]);
    }
  return parejas;
}

// El siguiente rasgo a revelar, sabiendo los ya revelados. No hace falta
// guardar un plan: se deduce de lo revelado, que está en la base (pistas).
export function siguienteRasgo(culpable, sospechosos, revelados, azar) {
  const parejas = parejasCompartidas(culpable, sospechosos);
  if (parejas.length === 0)
    throw new ErrorPartida(`${culpable.alias} no comparte ninguna pareja de rasgos con nadie`);
  if (revelados.length === 0) return elegir(azar, elegir(azar, parejas));
  if (revelados.length === 1) {
    const con = parejas.filter(p => p.includes(revelados[0]));
    if (con.length) return elegir(azar, con).find(r => r !== revelados[0]);
  }
  const quedan = RASGOS.filter(r => !revelados.includes(r));
  return quedan.length ? elegir(azar, quedan) : null;
}

// Los sospechosos que encajan con unos rasgos { rasgo: valor }.
export const encajan = (sospechosos, rasgos) =>
  sospechosos.filter(s => Object.entries(rasgos).every(([r, v]) => s[r] === v));
