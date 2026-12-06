// El salto del virus. Capítulo 15; reglas del autor, línea editorial §10.
//
//   - Salta por las relaciones, a n saltos de donde está.
//   - n es aleatorio entre 1 y N, y N se calcula en cada salto: la distancia,
//     por el camino más corto, hasta la tabla libre más lejana.
//   - El camino puede atravesar tablas protegidas o cifradas, pero no
//     terminar en una: el destino es una tabla libre.
//   - El sorteo tiene que terminar siempre; si no queda destino, lo dice.
//
// Propuestas del equipo (registro del rol 1 del capítulo 15): tampoco
// termina en la tabla donde está el analista; y en lugar de sortear tablas y
// repetir hasta dar con una libre, sortea directamente entre las libres. Es
// lo mismo ---cada libre a n saltos tiene la misma probabilidad--- y termina
// siempre. Si ninguna libre está exactamente a n saltos, n se vuelve a
// sortear entre las distancias que sí tienen alguna.

import { distancias } from "./grafo.js";
import { entero, elegir } from "./azar.js";

export class ErrorPartida extends Error {
  constructor(mensaje) { super(mensaje); this.name = "ErrorPartida"; }
}

// «prohibidas»: protegidas, cifradas y la del analista. Devuelve
// { destino, n, N }.
export function saltar({ vec, desde, prohibidas, azar }) {
  const d = distancias(vec, desde);
  const libres = Object.keys(d).filter(t => t !== desde && !prohibidas.has(t)).sort();
  if (libres.length === 0)
    throw new ErrorPartida(`Desde «${desde}» no queda ninguna tabla libre adonde saltar`);
  const N = Math.max(...libres.map(t => d[t]));
  const conDestino = [...new Set(libres.map(t => d[t]))].sort((a, b) => a - b);
  let n = entero(azar, 1, N);
  if (!conDestino.includes(n)) n = elegir(azar, conDestino);
  const destino = elegir(azar, libres.filter(t => d[t] === n));
  return { destino, n, N };
}
