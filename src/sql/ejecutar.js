// Ejecutar un SELECT, paso a paso, como lo explica el capítulo 10.
//
// Recibe el árbol de analizarConsulta, las filas de cada tabla ya leídas y el
// catálogo (capítulo 9), y hace, en este orden, lo que la documentación de
// PostgreSQL describe para un SELECT:
//   1. FROM: el producto cartesiano de las tablas; cada JOIN filtra su parte.
//   2. WHERE: se quedan las filas en las que la condición es verdadera.
//   3. GROUP BY (o agregados sin GROUP BY): se forman los grupos.
//   4. HAVING: se quedan los grupos en los que la condición es verdadera.
//   5. La lista de salida: se calculan las columnas pedidas.
//   6. DISTINCT: se quitan las filas repetidas.
//   7. ORDER BY y 8. LIMIT.
// No busca atajos: hace el producto entero. Lo que eso cuesta es el tema del
// capítulo 12.
//
// Decisiones del juego, que el apéndice C recoge:
//   - Los textos se comparan unidad a unidad, como IndexedDB (no por idioma).
//     Las fechas se guardan como texto 'AAAA-MM-DD HH:MM:SS', y en ese
//     formato el orden alfabético coincide con el de las fechas.
//   - La división da siempre su resultado exacto: 7 / 2 es 3.5. PostgreSQL,
//     entre dos enteros, trunca hacia cero (7 / 2 es 3); el juego no puede
//     distinguir un 7 entero de un 7.0, porque en JavaScript son el mismo
//     número, y prefiere no fingir la regla.
//   - En un ORDER BY, los nulos van detrás en ASC y delante en DESC.

import { ErrorSQL } from "./lexico.js";
import { comprobarValor } from "./tipos.js";

export function ejecutarSelect(s, datos, catalogo) {
  const ambito = prepararAmbito(s, catalogo);
  let filas = productoDesde(s.desde, datos, ambito);              // 1
  if (s.donde)
    filas = filas.filter(f => cumple(s.donde, { fila: f }, ambito)); // 2
  let grupos = agrupar(s, filas, ambito);                          // 3
  if (s.teniendo)
    grupos = grupos.filter(g => cumple(s.teniendo, g, ambito));      // 4
  let salida = grupos.map(g => proyectar(s, g, ambito));           // 5
  if (s.distinto) salida = sinRepetidas(salida);                   // 6
  if (s.orden.length) salida = ordenar(salida, s, ambito);         // 7
  if (s.limite !== null) salida = salida.slice(0, s.limite);       // 8
  return { columnas: nombresDeSalida(s, ambito),
           filas: salida.map(r => r.valores) };
}

// Una condición se cumple solo si es verdadera: ni falsa ni desconocida.
const cumple = (e, ctx, ambito) => evaluar(e, ctx, ambito) === true;

// --- El ámbito: qué tablas y columnas hay en el FROM ---------------------------

function prepararAmbito(s, catalogo) {
  const tablas = [];                       // [{ alias, tabla, columnas }]
  const anadir = (tabla, alias) => {
    const def = catalogo[tabla];
    if (!def) throw new ErrorSQL(`La tabla «${tabla}» no existe`);
    if (tablas.some(t => t.alias === alias))
      throw new ErrorSQL(`El nombre «${alias}» se usa dos veces en el FROM`);
    tablas.push({ alias, tabla, columnas: def.campos.map(c => c.nombre),
                  tipos: Object.fromEntries(def.campos.map(c => [c.nombre, c.tipo])) });
  };
  for (const el of s.desde) {
    anadir(el.tabla, el.alias);
    for (const u of el.uniones) anadir(u.tabla, u.alias);
  }
  const ambito = { tablas, agrupado: s.agrupar.length > 0
                     || contieneAgregado(s.columnas.map(c => c.expr))
                     || contieneAgregado([s.teniendo]) };
  comprobarColumnas(s, ambito);
  return ambito;
}

// Dice a qué tabla del FROM pertenece una columna, o lanza un error.
function resolver(e, ambito) {
  if (e.tabla) {
    const t = ambito.tablas.find(t => t.alias === e.tabla);
    if (!t) throw new ErrorSQL(`«${e.tabla}» no está en el FROM`);
    if (!t.columnas.includes(e.col))
      throw new ErrorSQL(`La tabla «${t.tabla}» no tiene «${e.col}»`);
    return t.alias;
  }
  const con = ambito.tablas.filter(t => t.columnas.includes(e.col));
  if (con.length === 0) throw new ErrorSQL(`Ninguna tabla del FROM tiene «${e.col}»`);
  if (con.length > 1)
    throw new ErrorSQL(`«${e.col}» es ambigua: está en ${con.map(t => t.alias).join(" y ")}`);
  return con[0].alias;
}

function contieneAgregado(exprs) {
  return exprs.some(function mira(e) {
    if (!e || typeof e !== "object") return false;
    if (e.t === "agr") return true;
    return [e.a, e.b, e.e, e.patron, ...(e.lista ?? [])].some(mira);
  });
}

// Antes de tocar una fila: que cada columna exista, que no haya agregados
// donde SQL no los permite, y que en una consulta agrupada cada columna fuera
// de un agregado esté en el GROUP BY.
function comprobarColumnas(s, ambito) {
  const alias = new Set(s.columnas.filter(c => c.alias).map(c => c.alias));
  const agrupadas = new Set(s.agrupar.map(g => {
    if (g.t !== "col") throw new ErrorSQL("GROUP BY admite solo columnas");
    return `${resolver(g, ambito)}.${g.col}`;
  }));
  const revisar = (e, dondeEsta, dentroDeAgregado = false, salida = false) => {
    if (!e || typeof e !== "object") return;
    if (e.t === "agr") {
      if (dondeEsta === "WHERE" || dondeEsta === "ON" || dondeEsta === "GROUP BY")
        throw new ErrorSQL(`No se puede usar ${e.fn} en ${dondeEsta}`);
      if (dentroDeAgregado) throw new ErrorSQL("No se puede poner un agregado dentro de otro");
      revisar(e.arg, dondeEsta, true);
      return;
    }
    if (e.t === "col") {
      if (salida && !e.tabla && alias.has(e.col)) return;      // alias de salida
      const a = resolver(e, ambito);
      if (ambito.agrupado && !dentroDeAgregado && dondeEsta !== "WHERE"
          && dondeEsta !== "ON" && !agrupadas.has(`${a}.${e.col}`))
        throw new ErrorSQL(`«${e.col}» tiene que estar en el GROUP BY o dentro de un agregado`);
      return;
    }
    if (e.t === "bin" && ["=", "<>", "<", "<=", ">", ">="].includes(e.op))
      for (const [col, lit] of [[e.a, e.b], [e.b, e.a]])
        if (col.t === "col" && lit.t === "txt") comprobarFecha(col, lit, ambito);
    for (const h of [e.a, e.b, e.e, e.patron, ...(e.lista ?? [])])
      revisar(h, dondeEsta, dentroDeAgregado, salida);
  };
  for (const c of s.columnas) if (!c.todo) revisar(c.expr, "SELECT");
    else if (ambito.agrupado) throw new ErrorSQL("No se puede usar * en una consulta agrupada");
    else if (c.tabla && !ambito.tablas.some(t => t.alias === c.tabla))
      throw new ErrorSQL(`«${c.tabla}» no está en el FROM`);
  for (const el of s.desde) for (const u of el.uniones) revisar(u.en, "ON");
  revisar(s.donde, "WHERE");
  revisar(s.teniendo, "HAVING");
  for (const o of s.orden) revisar(o.expr, "ORDER BY", false, true);
}

// Una columna DATE o TIMESTAMP se guarda como texto, y se compara como
// texto. Para que el orden del texto sea el de las fechas, el texto con el
// que se compara tiene que tener el formato exacto: si no, es un error, no
// una comparación que da un resultado equivocado sin avisar.
function comprobarFecha(col, lit, ambito) {
  const t = ambito.tablas.find(t => t.alias === resolver(col, ambito));
  const tipo = t.tipos?.[col.col];
  if (tipo === "DATE" || tipo === "TIMESTAMP")
    try { comprobarValor(tipo, lit.v, col.col); }
    catch (err) { throw new ErrorSQL(err.message); }
}

// --- 1. FROM: producto cartesiano y uniones -------------------------------------

// Una fila del FROM es un objeto { alias: fila de esa tabla }. Las
// expresiones se evalúan en un contexto { fila, grupo?, salida? }.
function productoDesde(desde, datos, ambito) {
  let filas = [{}];
  for (const el of desde) {
    let parte = datos[el.tabla].map(f => ({ [el.alias]: f }));
    for (const u of el.uniones) parte = unir(parte, u, datos, ambito);
    filas = filas.flatMap(a => parte.map(b => ({ ...a, ...b })));   // producto
  }
  return filas;
}

// INNER JOIN: el producto con la otra tabla, filtrado por ON. LEFT JOIN:
// además, cada fila de la izquierda sin pareja, con nulos a la derecha.
function unir(izquierda, u, datos, ambito) {
  const derecha = datos[u.tabla];
  const resultado = [];
  for (const a of izquierda) {
    const parejas = derecha.map(f => ({ ...a, [u.alias]: f }))
      .filter(f => cumple(u.en, { fila: f }, ambito));
    if (parejas.length) resultado.push(...parejas);
    else if (u.tipo === "left") resultado.push({ ...a, [u.alias]: null });
  }
  return resultado;
}

// --- Evaluar una expresión: verdadero, falso o desconocido (null) ---------------

export function evaluar(e, ctx, ambito) {
  switch (e.t) {
    case "num": case "txt": case "bool": return e.v;
    case "nulo": return null;
    case "col": {
      if (ctx.salida && !e.tabla && Object.hasOwn(ctx.salida, e.col)) return ctx.salida[e.col];
      const fila = ctx.fila[resolver(e, ambito)];
      const v = fila ? fila[e.col] : null;
      return v === undefined ? null : v;
    }
    case "menos": { const v = evaluar(e.e, ctx, ambito); return v === null ? null : -numero(v, "-"); }
    case "no": { const v = evaluar(e.e, ctx, ambito); return v === null ? null : !logico(v); }
    case "esnulo": { const n = evaluar(e.e, ctx, ambito) === null; return e.neg ? !n : n; }
    case "en": return negarSi(e.neg, enLista(e, ctx, ambito));
    case "como": return negarSi(e.neg, como(e, ctx, ambito));
    case "agr": return agregado(e, ctx, ambito);
    case "bin": return binario(e, ctx, ambito);
  }
  throw new ErrorSQL(`Expresión desconocida: ${e.t}`);
}

const negarSi = (neg, v) => (v === null ? null : neg ? !v : v);

function logico(v) {
  if (typeof v !== "boolean") throw new ErrorSQL(`Esperaba verdadero o falso y encontré «${v}»`);
  return v;
}

function numero(v, op) {
  if (typeof v !== "number") throw new ErrorSQL(`No se puede usar «${op}» con «${v}»: no es un número`);
  return v;
}

// Compara dos valores no nulos del mismo tipo: -1, 0 o 1.
function comparar(a, b) {
  if (typeof a !== typeof b)
    throw new ErrorSQL(`No se puede comparar «${a}» con «${b}»: son de tipos distintos`);
  return a < b ? -1 : a > b ? 1 : 0;
}

function binario(e, ctx, ambito) {
  if (e.op === "AND" || e.op === "OR") {
    const a = evaluar(e.a, ctx, ambito), b = evaluar(e.b, ctx, ambito);
    const va = a === null ? null : logico(a), vb = b === null ? null : logico(b);
    if (e.op === "AND") {
      if (va === false || vb === false) return false;
      return va === null || vb === null ? null : true;
    }
    if (va === true || vb === true) return true;
    return va === null || vb === null ? null : false;
  }
  const a = evaluar(e.a, ctx, ambito), b = evaluar(e.b, ctx, ambito);
  if (a === null || b === null) return null;                   // desconocido
  switch (e.op) {
    case "=": return comparar(a, b) === 0;
    case "<>": return comparar(a, b) !== 0;
    case "<": return comparar(a, b) < 0;
    case "<=": return comparar(a, b) <= 0;
    case ">": return comparar(a, b) > 0;
    case ">=": return comparar(a, b) >= 0;
    case "+": return numero(a, "+") + numero(b, "+");
    case "-": return numero(a, "-") - numero(b, "-");
    case "*": return numero(a, "*") * numero(b, "*");
    case "/": {
      if (numero(b, "/") === 0) throw new ErrorSQL("División por cero");
      return numero(a, "/") / b;
    }
  }
  throw new ErrorSQL(`Operador desconocido: ${e.op}`);
}

function enLista(e, ctx, ambito) {
  const v = evaluar(e.e, ctx, ambito);
  if (v === null) return null;
  let hayNulo = false;
  for (const x of e.lista) {
    const w = evaluar(x, ctx, ambito);
    if (w === null) hayNulo = true;
    else if (comparar(v, w) === 0) return true;
  }
  return hayNulo ? null : false;
}

function como(e, ctx, ambito) {
  const v = evaluar(e.e, ctx, ambito), p = evaluar(e.patron, ctx, ambito);
  if (v === null || p === null) return null;
  if (typeof v !== "string" || typeof p !== "string")
    throw new ErrorSQL("LIKE compara textos");
  const re = [...p.normalize("NFC")].map(c =>
    c === "%" ? ".*" : c === "_" ? "." : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
  return new RegExp(`^${re}$`, "su").test(v.normalize("NFC"));
}

function agregado(e, ctx, ambito) {
  if (!ctx.grupo) throw new ErrorSQL(`${e.fn} solo tiene sentido en una consulta agrupada`);
  if (e.fn === "COUNT" && e.arg === null) return ctx.grupo.length;
  const valores = ctx.grupo.map(f => evaluar(e.arg, { fila: f }, ambito))
    .filter(v => v !== null);
  if (e.fn === "COUNT") return valores.length;
  if (valores.length === 0) return null;            // SUM de nada es nulo, no cero
  if (e.fn === "SUM") return valores.reduce((s, v) => s + numero(v, "SUM"), 0);
  if (e.fn === "AVG") return valores.reduce((s, v) => s + numero(v, "AVG"), 0) / valores.length;
  return valores.reduce((m, v) => ((comparar(v, m) < 0) === (e.fn === "MIN") ? v : m));
}

// --- 3. Grupos ------------------------------------------------------------------

// Sin agrupar, cada fila es su propio contexto. Agrupando, cada grupo lleva
// su primera fila (para las columnas del GROUP BY) y todas sus filas (para
// los agregados). Con agregados y sin GROUP BY, todo es un solo grupo, aunque
// esté vacío: COUNT(*) de una tabla vacía es 0.
function agrupar(s, filas, ambito) {
  if (!ambito.agrupado) return filas.map(f => ({ fila: f }));
  if (s.agrupar.length === 0) return [{ fila: filas[0] ?? {}, grupo: filas }];
  const grupos = new Map();
  for (const f of filas) {
    const clave = JSON.stringify(s.agrupar.map(g => evaluar(g, { fila: f }, ambito)));
    if (!grupos.has(clave)) grupos.set(clave, { fila: f, grupo: [] });
    grupos.get(clave).grupo.push(f);
  }
  return [...grupos.values()];
}

// --- 5. Lista de salida ---------------------------------------------------------

function columnasDeTodo(c, ambito) {
  return ambito.tablas.filter(t => !c.tabla || t.alias === c.tabla)
    .flatMap(t => t.columnas.map(col => ({ alias: t.alias, col })));
}

function proyectar(s, ctx, ambito) {
  const valores = [];
  const salida = {};
  for (const c of s.columnas) {
    if (c.todo) {
      for (const { alias, col } of columnasDeTodo(c, ambito)) {
        const fila = ctx.fila[alias];
        valores.push(fila ? fila[col] ?? null : null);
      }
      continue;
    }
    const v = evaluar(c.expr, ctx, ambito);
    valores.push(v);
    if (c.alias) salida[c.alias] = v;
  }
  return { valores, ctx: { ...ctx, salida } };
}

function nombresDeSalida(s, ambito) {
  return s.columnas.flatMap(c => {
    if (c.todo) return columnasDeTodo(c, ambito).map(x => x.col);
    if (c.alias) return [c.alias];
    if (c.expr.t === "col") return [c.expr.col];
    if (c.expr.t === "agr") return [c.expr.fn.toLowerCase()];
    return ["?columna?"];
  });
}

// --- 6. DISTINCT, 7. ORDER BY ---------------------------------------------------

function sinRepetidas(salida) {
  const vistas = new Set();
  return salida.filter(r => {
    const clave = JSON.stringify(r.valores);
    if (vistas.has(clave)) return false;
    vistas.add(clave);
    return true;
  });
}

function ordenar(salida, s, ambito) {
  const conClaves = salida.map(r => ({
    r, claves: s.orden.map(o => evaluar(o.expr, r.ctx, ambito)) }));
  conClaves.sort((x, y) => {
    for (let i = 0; i < s.orden.length; i++) {
      const a = x.claves[i], b = y.claves[i], desc = s.orden[i].desc;
      if (a === null && b === null) continue;
      if (a === null) return desc ? -1 : 1;             // nulos detrás en ASC
      if (b === null) return desc ? 1 : -1;
      const c = comparar(a, b);
      if (c !== 0) return desc ? -c : c;
    }
    return 0;
  });
  return conClaves.map(x => x.r);
}
