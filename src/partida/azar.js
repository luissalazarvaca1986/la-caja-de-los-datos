// El azar de la partida, como parámetro. Capítulo 15.
//
// Math.random no se puede fijar ni repetir: ECMAScript solo exige números en
// [0, 1) con una distribución aproximadamente uniforme, y el algoritmo lo
// decide cada implementación (§21.3.2.28). Para poder probar una partida
// entera, todo lo que se sortea recibe una función «azar» que devuelve
// números en [0, 1): en el juego, Math.random; en las pruebas, conSemilla.

// Un generador con semilla (mulberry32): la misma semilla, la misma partida.
export function conSemilla(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Un entero entre min y max, los dos incluidos.
export const entero = (azar, min, max) => min + Math.floor(azar() * (max - min + 1));

export const elegir = (azar, lista) => lista[entero(azar, 0, lista.length - 1)];

// Fisher-Yates: cada posición, desde el final, se cambia por una al azar
// entre el principio y ella. Devuelve una copia barajada.
export function barajar(azar, lista) {
  const l = [...lista];
  for (let i = l.length - 1; i > 0; i--) {
    const j = entero(azar, 0, i);
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}
