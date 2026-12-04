// Los tipos de SQL del modelo, hechos cumplir en JavaScript.
//
// IndexedDB guarda cualquier valor serializable: no sabe qué es un
// VARCHAR(30) ni un SMALLINT. Este módulo decide si un valor cabe en el tipo
// que declara el modelo y, si cabe, cómo se guarda. Capítulo 5.
//
// Decisiones del juego (no son reglas de SQL; el capítulo 5 las explica):
//   - Los textos se guardan normalizados en NFC, y su longitud se cuenta en
//     caracteres (puntos de código) después de normalizar. String.length
//     cuenta unidades de 16 bits, y eso no es lo que pide un VARCHAR(n).
//   - SMALLINT e INTEGER usan los rangos de 2 y 4 bytes (los de PostgreSQL).
//   - DATE se guarda como texto 'AAAA-MM-DD'; TIMESTAMP, como texto
//     'AAAA-MM-DD HH:MM:SS', sin zona horaria, como TIMESTAMP a secas.
//   - En DECIMAL(p,s), un valor con más de s decimales se rechaza (un motor
//     SQL lo redondearía).
// Y una regla del estándar, tal como la describe la documentación de
// PostgreSQL: un texto más largo que n da error, salvo que lo que sobra sean
// espacios, que entonces se recortan. CHAR(n) rellena con espacios hasta n.

export class ErrorDato extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorDato";
  }
}

export const RANGOS = {
  SMALLINT: [-32768, 32767],
  INTEGER: [-2147483648, 2147483647],
};

// Longitud de un texto como la cuenta el juego: caracteres tras normalizar.
export function longitud(texto) {
  return [...texto.normalize("NFC")].length;
}

// Descompone «VARCHAR(30)» en { base: "VARCHAR", args: [30] }.
export function partirTipo(tipo) {
  const m = /^([A-Z]+)(?:\((\d+)(?:,(\d+))?\))?$/.exec(tipo);
  if (!m) throw new ErrorDato(`Tipo desconocido «${tipo}»`);
  return { base: m[1], args: [m[2], m[3]].filter(x => x !== undefined).map(Number) };
}

const dos = (n) => String(n).padStart(2, "0");

function fechaValida(a, m, d) {
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
}

function texto(valor, n, rellenar, donde) {
  if (typeof valor !== "string") throw new ErrorDato(`${donde}: esperaba un texto y recibí ${describir(valor)}`);
  let v = valor.normalize("NFC");
  const largo = longitud(v);
  if (n !== undefined && largo > n) {
    const caracteres = [...v];
    if (caracteres.slice(n).every(c => c === " ")) v = caracteres.slice(0, n).join("");
    else throw new ErrorDato(`${donde}: el texto tiene ${largo} caracteres y caben ${n}`);
  }
  if (rellenar) v += " ".repeat(n - longitud(v));
  return v;
}

function describir(valor) {
  if (valor === null) return "NULL";
  if (typeof valor === "string") return `el texto «${valor}»`;
  if (valor instanceof Date) return "un objeto Date";
  return `${typeof valor} ${String(valor)}`;
}

// Comprueba que «valor» cabe en «tipo» y devuelve lo que se guarda.
// «donde» solo sirve para el mensaje de error («ransomware.alias»).
// NULL no llega aquí: lo decide quien llama, según NOT NULL.
export function comprobarValor(tipo, valor, donde = "valor") {
  const { base, args } = partirTipo(tipo);
  switch (base) {
    case "SMALLINT":
    case "INTEGER": {
      if (!Number.isInteger(valor)) throw new ErrorDato(`${donde}: esperaba un entero y recibí ${describir(valor)}`);
      const [min, max] = RANGOS[base];
      if (valor < min || valor > max) throw new ErrorDato(`${donde}: ${valor} no cabe en ${base} (de ${min} a ${max})`);
      return valor;
    }
    case "DECIMAL": {
      const [p, s] = args;
      if (typeof valor !== "number" || !Number.isFinite(valor))
        throw new ErrorDato(`${donde}: esperaba un número y recibí ${describir(valor)}`);
      const escrito = Math.abs(valor).toString();
      if (escrito.includes("e")) throw new ErrorDato(`${donde}: ${valor} no cabe en ${tipo}`);
      const [entera, decimales = ""] = escrito.split(".");
      const digitosEnteros = entera === "0" ? 0 : entera.length;
      if (decimales.length > s || digitosEnteros > p - s)
        throw new ErrorDato(`${donde}: ${valor} no cabe en ${tipo}`);
      return valor;
    }
    case "BOOLEAN":
      if (typeof valor !== "boolean") throw new ErrorDato(`${donde}: esperaba true o false y recibí ${describir(valor)}`);
      return valor;
    case "VARCHAR":
      return texto(valor, args[0], false, donde);
    case "CHAR":
      return texto(valor, args[0], true, donde);
    case "TEXT":
      return texto(valor, undefined, false, donde);
    case "DATE": {
      const m = typeof valor === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
      if (!m || !fechaValida(+m[1], +m[2], +m[3]))
        throw new ErrorDato(`${donde}: esperaba una fecha 'AAAA-MM-DD' y recibí ${describir(valor)}`);
      return valor;
    }
    case "TIMESTAMP": {
      const m = typeof valor === "string" && /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(valor);
      if (!m || !fechaValida(+m[1], +m[2], +m[3]) || +m[4] > 23 || +m[5] > 59 || +m[6] > 59)
        throw new ErrorDato(`${donde}: esperaba una fecha y hora 'AAAA-MM-DD HH:MM:SS' y recibí ${describir(valor)}`);
      return valor;
    }
    default:
      throw new ErrorDato(`Tipo desconocido «${tipo}»`);
  }
}

// La hora de este equipo, sin zona, en el formato de TIMESTAMP y de DATE.
export function ahora(fecha = new Date()) {
  const dia = `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
  return { fecha: dia, fechaHora: `${dia} ${dos(fecha.getHours())}:${dos(fecha.getMinutes())}:${dos(fecha.getSeconds())}` };
}

// Valores por omisión. El modelo los guarda como su texto SQL: "0",
// "'activa'", "TRUE", "CURRENT_TIMESTAMP". Esta función los convierte en el
// valor de JavaScript que se guarda. Las funciones de fecha se evalúan al
// guardar la fila, no al crear la tabla.
export function evaluarOmision(sql, reloj = new Date()) {
  if (/^\d+$/.test(sql)) return Number(sql);
  if (/^'.*'$/s.test(sql)) return sql.slice(1, -1).replaceAll("''", "'");
  switch (sql.toUpperCase()) {
    case "TRUE": return true;
    case "FALSE": return false;
    case "CURRENT_TIMESTAMP": return ahora(reloj).fechaHora;
    case "CURRENT_DATE": return ahora(reloj).fecha;
  }
  throw new ErrorDato(`No sé evaluar el valor por omisión «${sql}»`);
}
