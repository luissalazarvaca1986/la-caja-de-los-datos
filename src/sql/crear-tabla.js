// CREATE TABLE: de la sentencia SQL a la definición de una tabla.
//
// La definición que devuelve tiene la misma forma que cada tabla de
// modelo/modelo.json:
//   { nombre, campos: [{ nombre, tipo, pk?, obligatorio?, unico?, omision? }],
//     relaciones: [{ campo, tabla, campoDestino }] }
// así que el modelo y el SQL dicen lo mismo, y una prueba lo comprueba.
//
// Admite solo lo que el modelo del juego necesita, y rechaza el resto con un
// mensaje claro. Capítulo 4; DEFAULT, capítulo 5.

import { ErrorSQL, trocear } from "./lexico.js";
import { comprobarValor, evaluarOmision } from "./tipos.js";

// Tipos de SQL que admite el modelo. Los que llevan paréntesis piden
// longitud (VARCHAR, CHAR) o precisión y escala (DECIMAL).
const TIPOS_SIMPLES = new Set(["INTEGER", "SMALLINT", "BOOLEAN", "DATE", "TIMESTAMP", "TEXT"]);
const TIPOS_CON_LONGITUD = new Set(["VARCHAR", "CHAR"]);

class Lector {
  constructor(piezas) { this.piezas = piezas; this.i = 0; }
  mirar() { return this.piezas[this.i]; }
  fin() { return this.i >= this.piezas.length; }
  siguiente() {
    const p = this.piezas[this.i++];
    if (!p) throw new ErrorSQL("La sentencia termina antes de tiempo");
    return p;
  }
  esPalabra(valor) {
    const p = this.mirar();
    return p && p.tipo === "palabra" && p.valor.toUpperCase() === valor;
  }
  esSimbolo(valor) {
    const p = this.mirar();
    return p && p.tipo === "simbolo" && p.valor === valor;
  }
  palabra(valor) {
    const p = this.siguiente();
    if (p.tipo !== "palabra" || p.valor.toUpperCase() !== valor)
      throw new ErrorSQL(`Esperaba ${valor} y encontré «${p.valor}»`, p.posicion);
  }
  simbolo(valor) {
    const p = this.siguiente();
    if (p.tipo !== "simbolo" || p.valor !== valor)
      throw new ErrorSQL(`Esperaba «${valor}» y encontré «${p.valor}»`, p.posicion);
  }
  nombre() {
    const p = this.siguiente();
    if (p.tipo !== "palabra") throw new ErrorSQL(`Esperaba un nombre y encontré «${p.valor}»`, p.posicion);
    return p.valor;
  }
  numero() {
    const p = this.siguiente();
    if (p.tipo !== "numero") throw new ErrorSQL(`Esperaba un número y encontré «${p.valor}»`, p.posicion);
    return p.valor;
  }
}

function leerTipo(l) {
  const p = l.siguiente();
  const tipo = p.tipo === "palabra" ? p.valor.toUpperCase() : null;
  if (TIPOS_SIMPLES.has(tipo)) return tipo;
  if (TIPOS_CON_LONGITUD.has(tipo)) {
    l.simbolo("(");
    const n = l.numero();
    l.simbolo(")");
    if (n < 1) throw new ErrorSQL(`La longitud de ${tipo} tiene que ser al menos 1`, p.posicion);
    return `${tipo}(${n})`;
  }
  if (tipo === "DECIMAL") {
    l.simbolo("(");
    const precision = l.numero();
    l.simbolo(",");
    const escala = l.numero();
    l.simbolo(")");
    if (escala > precision) throw new ErrorSQL("En DECIMAL(p,s), s no puede ser mayor que p", p.posicion);
    return `DECIMAL(${precision},${escala})`;
  }
  throw new ErrorSQL(`No admito el tipo «${p.valor}»`, p.posicion);
}

function leerColumna(l, relaciones) {
  const campo = { nombre: l.nombre(), tipo: leerTipo(l) };
  // Restricciones de columna, en cualquier orden.
  while (!l.esSimbolo(",") && !l.esSimbolo(")")) {
    const p = l.mirar();
    if (l.esPalabra("PRIMARY")) { l.palabra("PRIMARY"); l.palabra("KEY"); marcar(campo, "pk", p); }
    else if (l.esPalabra("NOT")) { l.palabra("NOT"); l.palabra("NULL"); marcar(campo, "obligatorio", p); }
    else if (l.esPalabra("UNIQUE")) { l.palabra("UNIQUE"); marcar(campo, "unico", p); }
    else if (l.esPalabra("DEFAULT")) { l.palabra("DEFAULT"); leerOmision(l, campo, p); }
    else if (l.esPalabra("REFERENCES")) {
      l.palabra("REFERENCES");
      const tabla = l.nombre();
      l.simbolo("(");
      const campoDestino = l.nombre();
      l.simbolo(")");
      if (relaciones.some(r => r.campo === campo.nombre))
        throw new ErrorSQL(`La columna «${campo.nombre}» ya tiene REFERENCES`, p.posicion);
      relaciones.push({ campo: campo.nombre, tabla, campoDestino });
    }
    else throw new ErrorSQL(`No admito «${p.valor}» en la definición de la columna «${campo.nombre}»`, p.posicion);
  }
  return campo;
}

// DEFAULT: un número, una cadena, TRUE, FALSE, CURRENT_DATE o
// CURRENT_TIMESTAMP. Se guarda como su texto SQL y se comprueba ya, al crear
// la tabla, que cabe en el tipo de la columna: un DEFAULT que no cabe
// fallaría en cada fila que lo usara.
const FUNCIONES_OMISION = new Set(["TRUE", "FALSE", "CURRENT_DATE", "CURRENT_TIMESTAMP"]);

function leerOmision(l, campo, p) {
  if (campo.omision !== undefined) throw new ErrorSQL(`Restricción repetida en la columna «${campo.nombre}»`, p.posicion);
  const v = l.siguiente();
  let sql;
  if (v.tipo === "numero") sql = String(v.valor);
  else if (v.tipo === "cadena") sql = `'${v.valor.replaceAll("'", "''")}'`;
  else if (v.tipo === "palabra" && FUNCIONES_OMISION.has(v.valor.toUpperCase())) sql = v.valor.toUpperCase();
  else throw new ErrorSQL(`No admito «${v.valor}» como valor por omisión`, v.posicion);
  try {
    comprobarValor(campo.tipo, evaluarOmision(sql), campo.nombre);
  } catch (e) {
    throw new ErrorSQL(`El DEFAULT de «${campo.nombre}» no cabe en ${campo.tipo}: ${e.message}`, v.posicion);
  }
  campo.omision = sql;
}

function marcar(campo, marca, p) {
  if (campo[marca]) throw new ErrorSQL(`Restricción repetida en la columna «${campo.nombre}»`, p.posicion);
  campo[marca] = true;
}

// Lee una sentencia CREATE TABLE desde la posición actual del lector.
function leerCrearTabla(l) {
  l.palabra("CREATE");
  l.palabra("TABLE");
  const nombre = l.nombre();
  const campos = [];
  const relaciones = [];
  l.simbolo("(");
  do {
    if (campos.length) l.simbolo(",");
    const campo = leerColumna(l, relaciones);
    if (campos.some(c => c.nombre === campo.nombre))
      throw new ErrorSQL(`La columna «${campo.nombre}» está repetida en «${nombre}»`);
    campos.push(campo);
  } while (l.esSimbolo(","));
  l.simbolo(")");
  const claves = campos.filter(c => c.pk);
  if (claves.length !== 1)
    throw new ErrorSQL(`La tabla «${nombre}» necesita exactamente una columna PRIMARY KEY (tiene ${claves.length})`);
  return { nombre, campos, relaciones };
}

// Analiza un texto con una o más sentencias CREATE TABLE separadas por «;».
// Devuelve la lista de definiciones, en el orden en que aparecen.
export function analizarCrearTablas(texto) {
  const l = new Lector(trocear(texto));
  const tablas = [];
  while (!l.fin()) {
    if (l.esSimbolo(";")) { l.siguiente(); continue; }
    tablas.push(leerCrearTabla(l));
    if (!l.fin()) l.simbolo(";");
  }
  return tablas;
}
