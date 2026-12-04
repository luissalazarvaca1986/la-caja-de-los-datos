// Análisis de SELECT, INSERT, UPDATE y DELETE. Capítulo 10; apéndice C.
//
// Convierte el texto de una sentencia en un árbol que el ejecutor recorre.
// Admite el SQL que fijó el autor el 2026-12-04 («el del índice») y rechaza
// el resto con un mensaje que dice qué no admite.
//
// Árbol de un SELECT:
//   { tipo: "select", distinto, columnas, desde, donde, agrupar, teniendo,
//     orden, limite }
//   columnas: [{ expr, alias }] o [{ todo: true, tabla? }]
//   desde:    [{ tabla, alias, uniones: [{ tipo, tabla, alias, en }] }]
//             (los elementos separados por coma se cruzan entre sí; cada
//             JOIN se une al elemento en el que aparece)
// Expresiones: { t: "num" | "txt" | "bool" | "nulo" | "col" | "bin" | "no" |
//   "menos" | "esnulo" | "en" | "como" | "agr", ... }

import { ErrorSQL, trocear } from "./lexico.js";

const RESERVADAS = new Set([
  "SELECT", "DISTINCT", "FROM", "WHERE", "GROUP", "BY", "HAVING", "ORDER",
  "ASC", "DESC", "LIMIT", "AS", "INNER", "LEFT", "OUTER", "JOIN", "ON",
  "AND", "OR", "NOT", "IS", "NULL", "IN", "LIKE", "TRUE", "FALSE",
  "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE",
]);
const NO_ADMITIDAS = new Set(["RIGHT", "FULL", "CROSS", "NATURAL", "USING",
  "CASE", "UNION", "OFFSET", "WITH", "EXISTS", "BETWEEN"]);
const AGREGADOS = new Set(["COUNT", "SUM", "AVG", "MIN", "MAX"]);

class Lector {
  constructor(texto) { this.piezas = trocear(texto); this.i = 0; }
  mirar(n = 0) { return this.piezas[this.i + n]; }
  fin() {
    if (this.esSimbolo(";")) this.i++;
    return this.i >= this.piezas.length;
  }
  siguiente() {
    const p = this.piezas[this.i++];
    if (!p) throw new ErrorSQL("La sentencia termina antes de tiempo");
    return p;
  }
  esPalabra(v, n = 0) {
    const p = this.mirar(n);
    return p?.tipo === "palabra" && p.valor.toUpperCase() === v;
  }
  esSimbolo(v) { const p = this.mirar(); return p?.tipo === "simbolo" && p.valor === v; }
  tomarPalabra(v) { if (this.esPalabra(v)) { this.i++; return true; } return false; }
  tomarSimbolo(v) { if (this.esSimbolo(v)) { this.i++; return true; } return false; }
  palabra(v) {
    const p = this.siguiente();
    if (p.tipo !== "palabra" || p.valor.toUpperCase() !== v)
      throw new ErrorSQL(`Esperaba ${v} y encontré «${p.valor}»`, p.posicion);
  }
  simbolo(v) {
    const p = this.siguiente();
    if (p.tipo !== "simbolo" || p.valor !== v)
      throw new ErrorSQL(`Esperaba «${v}» y encontré «${p.valor}»`, p.posicion);
  }
  nombre() {
    const p = this.siguiente();
    if (p.tipo !== "palabra") throw new ErrorSQL(`Esperaba un nombre y encontré «${p.valor}»`, p.posicion);
    const mayus = p.valor.toUpperCase();
    if (NO_ADMITIDAS.has(mayus)) throw new ErrorSQL(`El intérprete del juego no admite ${mayus}`, p.posicion);
    if (RESERVADAS.has(mayus)) throw new ErrorSQL(`Esperaba un nombre y encontré ${mayus}`, p.posicion);
    return p.valor;
  }
  // Un alias es una palabra que no es reservada, con AS delante o sin él.
  alias() {
    if (this.tomarPalabra("AS")) return this.nombre();
    const p = this.mirar();
    if (p?.tipo === "palabra" && !RESERVADAS.has(p.valor.toUpperCase())
        && !NO_ADMITIDAS.has(p.valor.toUpperCase())) { this.i++; return p.valor; }
    return null;
  }
  noAdmitida() {
    const p = this.mirar();
    if (p?.tipo === "palabra" && NO_ADMITIDAS.has(p.valor.toUpperCase()))
      throw new ErrorSQL(`El intérprete del juego no admite ${p.valor.toUpperCase()}`, p.posicion);
  }
}

// --- Expresiones, de menor a mayor precedencia --------------------------------

function expresion(l) { return disyuncion(l); }

function disyuncion(l) {
  let a = conjuncion(l);
  while (l.tomarPalabra("OR")) a = { t: "bin", op: "OR", a, b: conjuncion(l) };
  return a;
}

function conjuncion(l) {
  let a = negacion(l);
  while (l.tomarPalabra("AND")) a = { t: "bin", op: "AND", a, b: negacion(l) };
  return a;
}

function negacion(l) {
  if (l.tomarPalabra("NOT")) return { t: "no", e: negacion(l) };
  return comparacion(l);
}

const COMPARADORES = new Set(["=", "<>", "<", "<=", ">", ">="]);

function comparacion(l) {
  const a = suma(l);
  l.noAdmitida();
  const p = l.mirar();
  if (p?.tipo === "simbolo" && COMPARADORES.has(p.valor)) {
    l.i++;
    return { t: "bin", op: p.valor, a, b: suma(l) };
  }
  if (l.tomarPalabra("IS")) {
    const neg = l.tomarPalabra("NOT");
    l.palabra("NULL");
    return { t: "esnulo", e: a, neg };
  }
  const neg = l.esPalabra("NOT") && (l.esPalabra("IN", 1) || l.esPalabra("LIKE", 1));
  if (neg) l.i++;
  if (l.tomarPalabra("IN")) {
    l.simbolo("(");
    if (l.esPalabra("SELECT")) throw new ErrorSQL("El intérprete del juego no admite subconsultas");
    const lista = [suma(l)];
    while (l.tomarSimbolo(",")) lista.push(suma(l));
    l.simbolo(")");
    return { t: "en", e: a, lista, neg };
  }
  if (l.tomarPalabra("LIKE")) return { t: "como", e: a, patron: suma(l), neg };
  return a;
}

function suma(l) {
  let a = producto(l);
  while (l.esSimbolo("+") || l.esSimbolo("-")) {
    const op = l.siguiente().valor;
    a = { t: "bin", op, a, b: producto(l) };
  }
  return a;
}

function producto(l) {
  let a = unario(l);
  while (l.esSimbolo("*") || l.esSimbolo("/")) {
    const op = l.siguiente().valor;
    a = { t: "bin", op, a, b: unario(l) };
  }
  return a;
}

function unario(l) {
  if (l.tomarSimbolo("-")) return { t: "menos", e: unario(l) };
  return primario(l);
}

function primario(l) {
  const p = l.siguiente();
  if (p.tipo === "numero") return { t: "num", v: p.valor };
  if (p.tipo === "cadena") return { t: "txt", v: p.valor };
  if (p.tipo === "simbolo" && p.valor === "(") {
    if (l.esPalabra("SELECT")) throw new ErrorSQL("El intérprete del juego no admite subconsultas", p.posicion);
    const e = expresion(l);
    l.simbolo(")");
    return e;
  }
  if (p.tipo !== "palabra") throw new ErrorSQL(`No esperaba «${p.valor}»`, p.posicion);
  const mayus = p.valor.toUpperCase();
  if (mayus === "NULL") return { t: "nulo" };
  if (mayus === "TRUE" || mayus === "FALSE") return { t: "bool", v: mayus === "TRUE" };
  if (NO_ADMITIDAS.has(mayus)) throw new ErrorSQL(`El intérprete del juego no admite ${mayus}`, p.posicion);
  if (AGREGADOS.has(mayus) && l.esSimbolo("(")) {
    l.simbolo("(");
    if (mayus === "COUNT" && l.tomarSimbolo("*")) { l.simbolo(")"); return { t: "agr", fn: "COUNT", arg: null }; }
    const arg = expresion(l);
    l.simbolo(")");
    return { t: "agr", fn: mayus, arg };
  }
  if (RESERVADAS.has(mayus)) throw new ErrorSQL(`No esperaba ${mayus}`, p.posicion);
  if (l.esSimbolo("(")) throw new ErrorSQL(`El intérprete del juego no admite la función ${p.valor}`, p.posicion);
  if (l.tomarSimbolo(".")) return { t: "col", tabla: p.valor, col: l.nombre() };
  return { t: "col", tabla: null, col: p.valor };
}

// --- SELECT --------------------------------------------------------------------

function lista(l, leer) {
  const r = [leer()];
  while (l.tomarSimbolo(",")) r.push(leer());
  return r;
}

function columnaSalida(l) {
  if (l.tomarSimbolo("*")) return { todo: true };
  if (l.mirar()?.tipo === "palabra" && l.mirar(1)?.valor === "." && l.mirar(2)?.valor === "*") {
    const tabla = l.siguiente().valor; l.i += 2;
    return { todo: true, tabla };
  }
  const expr = expresion(l);
  return { expr, alias: l.alias() };
}

function elementoDesde(l) {
  const tabla = l.nombre();
  const el = { tabla, alias: l.alias() ?? tabla, uniones: [] };
  for (;;) {
    l.noAdmitida();
    let tipo = null;
    if (l.tomarPalabra("INNER")) tipo = "inner";
    else if (l.tomarPalabra("LEFT")) { tipo = "left"; l.tomarPalabra("OUTER"); }
    else if (l.esPalabra("JOIN")) tipo = "inner";
    if (!tipo) return el;
    l.palabra("JOIN");
    const otra = l.nombre();
    const alias = l.alias() ?? otra;
    l.noAdmitida();
    l.palabra("ON");
    el.uniones.push({ tipo, tabla: otra, alias, en: expresion(l) });
  }
}

function select(l) {
  l.palabra("SELECT");
  const distinto = l.tomarPalabra("DISTINCT");
  const columnas = lista(l, () => columnaSalida(l));
  l.palabra("FROM");
  const desde = lista(l, () => elementoDesde(l));
  const s = { tipo: "select", distinto, columnas, desde, donde: null,
              agrupar: [], teniendo: null, orden: [], limite: null };
  if (l.tomarPalabra("WHERE")) s.donde = expresion(l);
  if (l.tomarPalabra("GROUP")) { l.palabra("BY"); s.agrupar = lista(l, () => expresion(l)); }
  if (l.tomarPalabra("HAVING")) s.teniendo = expresion(l);
  if (l.tomarPalabra("ORDER")) {
    l.palabra("BY");
    s.orden = lista(l, () => {
      const expr = expresion(l);
      const desc = l.tomarPalabra("DESC");
      if (!desc) l.tomarPalabra("ASC");
      return { expr, desc };
    });
  }
  if (l.tomarPalabra("LIMIT")) {
    const p = l.siguiente();
    if (p.tipo !== "numero" || !Number.isInteger(p.valor))
      throw new ErrorSQL("LIMIT necesita un número entero", p.posicion);
    s.limite = p.valor;
  }
  l.noAdmitida();
  return s;
}

// --- INSERT, UPDATE, DELETE ------------------------------------------------------

function insert(l) {
  l.palabra("INSERT"); l.palabra("INTO");
  const tabla = l.nombre();
  let columnas = null;
  if (l.tomarSimbolo("(")) { columnas = lista(l, () => l.nombre()); l.simbolo(")"); }
  if (l.esPalabra("SELECT")) throw new ErrorSQL("El intérprete del juego no admite INSERT … SELECT");
  l.palabra("VALUES");
  const filas = lista(l, () => {
    l.simbolo("(");
    const f = lista(l, () => expresion(l));
    l.simbolo(")");
    return f;
  });
  return { tipo: "insert", tabla, columnas, filas };
}

function update(l) {
  l.palabra("UPDATE");
  const tabla = l.nombre();
  l.palabra("SET");
  const cambios = lista(l, () => {
    const col = l.nombre();
    l.simbolo("=");
    return { col, expr: expresion(l) };
  });
  const donde = l.tomarPalabra("WHERE") ? expresion(l) : null;
  return { tipo: "update", tabla, cambios, donde };
}

function borrar(l) {
  l.palabra("DELETE"); l.palabra("FROM");
  const tabla = l.nombre();
  const donde = l.tomarPalabra("WHERE") ? expresion(l) : null;
  return { tipo: "delete", tabla, donde };
}

// Analiza una sentencia y devuelve su árbol.
export function analizarConsulta(texto) {
  const l = new Lector(texto);
  let arbol;
  if (l.esPalabra("SELECT")) arbol = select(l);
  else if (l.esPalabra("INSERT")) arbol = insert(l);
  else if (l.esPalabra("UPDATE")) arbol = update(l);
  else if (l.esPalabra("DELETE")) arbol = borrar(l);
  else {
    const p = l.mirar();
    throw new ErrorSQL(`El intérprete del juego no admite «${p?.valor ?? ""}» como sentencia`, p?.posicion);
  }
  if (!l.fin()) {
    const p = l.mirar();
    throw new ErrorSQL(`No esperaba «${p.valor}»`, p.posicion);
  }
  return arbol;
}
