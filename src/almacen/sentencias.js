// Ejecutar una sentencia SQL sobre la base del juego. Capítulo 10.
//
// Lee la descripción de las tablas del catálogo (capítulo 9). Un SELECT lee
// las tablas que necesita en una transacción de lectura y se las da al motor
// de sql/ejecutar.js. INSERT, UPDATE y DELETE hacen todo su trabajo en una
// sola transacción de escritura: o se aplica la sentencia entera, o nada.
// Las escrituras pasan por las mismas comprobaciones que guardarFila (tipos,
// NOT NULL, DEFAULT, claves foráneas, nombres de tabla), y DELETE se niega a
// borrar una fila a la que otra señala: es lo que hace SQL por omisión
// (NO ACTION), y el modelo no declara otra cosa (capítulo 6).

import { analizarConsulta } from "../sql/consulta.js";
import { ejecutarSelect, evaluar } from "../sql/ejecutar.js";
import { ErrorSQL } from "../sql/lexico.js";
import { ErrorDato } from "../sql/tipos.js";
import { leerCatalogo } from "./catalogo.js";
import { prepararFila } from "./guardar.js";
import { comprobarNombresDeTabla, buscarHuerfano } from "./referencias.js";

// Devuelve { columnas, filas } para un SELECT, y { afectadas } para el resto.
export async function ejecutarSQL(db, texto, { reloj = new Date() } = {}) {
  const arbol = analizarConsulta(texto);
  const catalogo = await leerCatalogo(db);
  if (arbol.tipo === "select") {
    const nombres = [...new Set(arbol.desde.flatMap(
      el => [el.tabla, ...el.uniones.map(u => u.tabla)]))];
    for (const n of nombres)
      if (!catalogo[n]) throw new ErrorSQL(`La tabla «${n}» no existe`);
    const datos = await leerTablas(db, nombres);
    return ejecutarSelect(arbol, datos, catalogo);
  }
  const tabla = catalogo[arbol.tabla];
  if (!tabla) throw new ErrorSQL(`La tabla «${arbol.tabla}» no existe`);
  if (arbol.tipo === "insert") return insertar(db, arbol, tabla, catalogo, reloj);
  if (arbol.tipo === "update") return actualizar(db, arbol, tabla, catalogo);
  return borrar(db, arbol, tabla, catalogo);
}

// Lee varias tablas enteras en una sola transacción de lectura.
function leerTablas(db, nombres) {
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(nombres, "readonly");
    const datos = {};
    for (const n of nombres) {
      const p = tx.objectStore(n).getAll();
      p.onsuccess = () => { datos[n] = p.result; };
    }
    tx.oncomplete = () => resolver(datos);
    tx.onerror = (e) => rechazar(e.target.error ?? tx.error);
  });
}

// Abre una transacción de escritura y le pasa a «trabajo» la transacción y
// una función para abortarla con un error propio. La promesa se cumple al
// confirmarse, con lo que el trabajo haya dejado en «resultado».
function escribir(db, almacenes, trabajo) {
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(almacenes, "readwrite");
    const estado = { resultado: undefined, error: null };
    const fallar = (error) => {
      if (estado.error) return;
      estado.error = error;
      tx.abort();
    };
    tx.oncomplete = () => resolver(estado.resultado);
    tx.onabort = () => rechazar(estado.error ?? tx.error);
    tx.onerror = (e) => { if (!estado.error) estado.error = e.target.error ?? tx.error; };
    try { trabajo(tx, fallar, estado); }
    catch (e) { fallar(e); }
  });
}

const pkDe = (tabla) => tabla.campos.find(c => c.pk).nombre;

// Antes de tocar una fila, el WHERE y las expresiones de un UPDATE o un DELETE
// pasan las mismas comprobaciones que un SELECT (columnas que existen, nada de
// agregados en el WHERE, fechas bien escritas): se ejecuta sobre la tabla vacía
// un SELECT con esas mismas expresiones.
function comprobarSobreTabla(tabla, catalogo, donde, exprs = []) {
  ejecutarSelect({
    tipo: "select", distinto: false,
    columnas: exprs.length ? exprs.map(expr => ({ expr, alias: null })) : [{ todo: true }],
    desde: [{ tabla: tabla.nombre, alias: tabla.nombre, uniones: [] }],
    donde, agrupar: [], teniendo: null, orden: [], limite: null,
  }, { [tabla.nombre]: [] }, catalogo);
}

// Evalúa una expresión sobre una fila de una sola tabla.
function enFila(expr, tabla, fila) {
  const ambito = { tablas: [{ alias: tabla.nombre, tabla: tabla.nombre,
                              columnas: tabla.campos.map(c => c.nombre) }] };
  return evaluar(expr, { fila: { [tabla.nombre]: fila } }, ambito);
}

// --- INSERT ------------------------------------------------------------------

function insertar(db, arbol, tabla, catalogo, reloj) {
  const nombres = tabla.campos.map(c => c.nombre);
  const columnas = arbol.columnas ?? nombres;
  for (const c of columnas)
    if (!nombres.includes(c)) throw new ErrorSQL(`La tabla «${tabla.nombre}» no tiene «${c}»`);
  const listas = arbol.filas.map(valores => {
    if (valores.length !== columnas.length)
      throw new ErrorSQL(`Hay ${valores.length} valores para ${columnas.length} columnas`);
    const fila = {};
    columnas.forEach((c, i) => {
      if (valores[i].t === "col") throw new ErrorSQL("En VALUES no se pueden usar columnas");
      fila[c] = enFila(valores[i], tabla, {});
    });
    const lista = prepararFila(tabla, fila, reloj);
    comprobarNombresDeTabla(catalogo, tabla, lista);
    return lista;
  });
  const almacenes = [...new Set([tabla.nombre, ...tabla.relaciones.map(r => r.tabla)])];
  return escribir(db, almacenes, (tx, fallar, estado) => {
    const almacen = tx.objectStore(tabla.nombre);
    const siguiente = (i) => {
      if (i === listas.length) { estado.resultado = { afectadas: listas.length }; return; }
      buscarHuerfano(tx, tabla, listas[i], (falta) => {
        if (falta) return fallar(new ErrorDato(falta));
        const p = almacen.add(listas[i]);
        p.onsuccess = () => siguiente(i + 1);
        p.onerror = (e) => {
          e.preventDefault();
          fallar(new ErrorDato(`${tabla.nombre}: la fila repite la clave primaria, una columna UNIQUE o un índice único`));
        };
      });
    };
    siguiente(0);
  });
}

// --- UPDATE ------------------------------------------------------------------

function actualizar(db, arbol, tabla, catalogo) {
  const pk = pkDe(tabla);
  for (const c of arbol.cambios) {
    if (!tabla.campos.some(x => x.nombre === c.col))
      throw new ErrorSQL(`La tabla «${tabla.nombre}» no tiene «${c.col}»`);
    if (c.col === pk) throw new ErrorSQL("El intérprete del juego no admite cambiar la clave primaria");
  }
  comprobarSobreTabla(tabla, catalogo, arbol.donde, arbol.cambios.map(c => c.expr));
  const almacenes = [...new Set([tabla.nombre, ...tabla.relaciones.map(r => r.tabla)])];
  return escribir(db, almacenes, (tx, fallar, estado) => {
    const almacen = tx.objectStore(tabla.nombre);
    const leer = almacen.getAll();
    leer.onsuccess = () => {
      let nuevas;
      try {
        nuevas = leer.result
          .filter(f => !arbol.donde || enFila(arbol.donde, tabla, f) === true)
          .map(f => {
            const nueva = { ...f };
            for (const c of arbol.cambios) nueva[c.col] = enFila(c.expr, tabla, f);
            const lista = prepararFila(tabla, nueva);
            comprobarNombresDeTabla(catalogo, tabla, lista);
            return lista;
          });
      } catch (e) { return fallar(e); }
      const siguiente = (i) => {
        if (i === nuevas.length) { estado.resultado = { afectadas: nuevas.length }; return; }
        buscarHuerfano(tx, tabla, nuevas[i], (falta) => {
          if (falta) return fallar(new ErrorDato(falta));
          const p = almacen.put(nuevas[i]);
          p.onsuccess = () => siguiente(i + 1);
          p.onerror = (e) => {
            e.preventDefault();
            fallar(new ErrorDato(`${tabla.nombre}: la fila repetiría una columna UNIQUE o un índice único`));
          };
        });
      };
      siguiente(0);
    };
  });
}

// --- DELETE ------------------------------------------------------------------

function borrar(db, arbol, tabla, catalogo) {
  const pk = pkDe(tabla);
  comprobarSobreTabla(tabla, catalogo, arbol.donde);
  // Quién señala a esta tabla: [{ tabla, campo }].
  const senalan = Object.values(catalogo).flatMap(t => t.relaciones
    .filter(r => r.tabla === tabla.nombre).map(r => ({ tabla: t.nombre, campo: r.campo })));
  const almacenes = [...new Set([tabla.nombre, ...senalan.map(s => s.tabla)])];
  return escribir(db, almacenes, (tx, fallar, estado) => {
    const leer = tx.objectStore(tabla.nombre).getAll();
    leer.onsuccess = () => {
      let victimas;
      try {
        victimas = leer.result.filter(f => !arbol.donde || enFila(arbol.donde, tabla, f) === true);
      } catch (e) { return fallar(e); }
      const claves = new Set(victimas.map(f => f[pk]));
      // Antes de borrar nada: ¿alguna fila de otra tabla señala a una de estas?
      let pendientes = senalan.length;
      const comprobado = () => {
        if (estado.error) return;
        for (const k of claves) tx.objectStore(tabla.nombre).delete(k);
        estado.resultado = { afectadas: claves.size };
      };
      if (pendientes === 0 || claves.size === 0) return comprobado();
      for (const s of senalan) {
        const p = tx.objectStore(s.tabla).getAll();
        p.onsuccess = () => {
          const culpable = p.result.find(f => claves.has(f[s.campo])
            && !(s.tabla === tabla.nombre && claves.has(f[pk])));
          if (culpable)
            return fallar(new ErrorDato(`No se puede borrar ${tabla.nombre} ${culpable[s.campo]}: `
              + `la fila ${culpable[pkDe(catalogo[s.tabla])]} de «${s.tabla}» la señala `
              + `con ${s.campo}`));
          if (--pendientes === 0) comprobado();
        };
      }
    };
  });
}
