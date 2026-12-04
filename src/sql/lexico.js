// Análisis léxico del SQL que admite el intérprete del juego.
//
// Parte el texto de una sentencia en piezas (tokens): palabras, números,
// símbolos y cadenas. Los comentarios de línea («-- ...») se descartan.
// Capítulo 4 (CREATE TABLE); capítulo 5 (cadenas, para DEFAULT); el capítulo
// 10 lo amplía para SELECT.

export class ErrorSQL extends Error {
  constructor(mensaje, posicion) {
    super(posicion === undefined ? mensaje : `${mensaje} (posición ${posicion})`);
    this.name = "ErrorSQL";
    this.posicion = posicion;
  }
}

const SIMBOLOS = new Set(["(", ")", ",", ";"]);

export function trocear(texto) {
  const piezas = [];
  let i = 0;
  while (i < texto.length) {
    const c = texto[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "-" && texto[i + 1] === "-") {           // comentario hasta el fin de línea
      while (i < texto.length && texto[i] !== "\n") i++;
      continue;
    }
    if (c === "'") {                                    // cadena: '...', con '' para una comilla
      const inicio = i;
      let valor = "";
      i++;
      for (;;) {
        if (i >= texto.length) throw new ErrorSQL("Cadena sin cerrar", inicio);
        if (texto[i] === "'") {
          if (texto[i + 1] === "'") { valor += "'"; i += 2; continue; }
          i++;
          break;
        }
        valor += texto[i++];
      }
      piezas.push({ tipo: "cadena", valor, posicion: inicio });
      continue;
    }
    if (SIMBOLOS.has(c)) { piezas.push({ tipo: "simbolo", valor: c, posicion: i }); i++; continue; }
    if (/[0-9]/.test(c)) {
      const inicio = i;
      while (i < texto.length && /[0-9]/.test(texto[i])) i++;
      piezas.push({ tipo: "numero", valor: Number(texto.slice(inicio, i)), posicion: inicio });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const inicio = i;
      while (i < texto.length && /[A-Za-z0-9_]/.test(texto[i])) i++;
      piezas.push({ tipo: "palabra", valor: texto.slice(inicio, i), posicion: inicio });
      continue;
    }
    throw new ErrorSQL(`No entiendo el carácter «${c}»`, i);
  }
  return piezas;
}
