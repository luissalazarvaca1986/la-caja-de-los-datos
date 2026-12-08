// Exportar e importar las partidas. Capítulo 16.
//
// IndexedDB no trae ninguna operación para sacar una base a un archivo, ni
// para volver a meterla: su especificación no la tiene. El juego la escribe
// él mismo, con lo que decidió el autor (2026-12-08): las partidas, en JSON.
//
// Qué viaja: las tablas que escribe la partida y el expediente. Qué no: el
// catálogo, el banco, los sospechosos y los retos, que el juego vuelve a
// cargar de sus archivos en cada navegador.
//
// Dos cuidados, y los dos son lecciones del libro:
//   - Las claves que pone el generador de IndexedDB no viajan entre bases.
//     Los retos se cargan en cada navegador y sus «id» dependen del orden en
//     que se cargaron (capítulo 15): una respuesta que diga «opcion_id = 7»
//     podría señalar a otra opción en otra base. Por eso el archivo lleva,
//     además del id, el texto de cada pregunta y de cada opción que la
//     partida usa, y al importar se traducen a los ids de esta base. Los
//     sospechosos no hacen falta: sus «id» vienen fijos de su archivo.
//   - Importar es restaurar: sustituye las partidas de este navegador por las
//     del archivo, en una sola transacción (capítulo 11). Cada fila pasa
//     antes por las comprobaciones de guardar (capítulos 5 y 6); si una
//     falla, no entra ninguna.

import { prepararFila } from "./guardar.js";
import { comprobarNombresDeTabla } from "./referencias.js";
import { ErrorDato, ahora } from "../sql/tipos.js";
import { EXPEDIENTE } from "../partida/mision.js";

export const FORMATO = "la-caja-de-los-datos/partidas";

// Las tablas de la partida, en orden de dependencias: cada una solo señala a
// las de antes o al contenido (ransomware, opcion).
export const TABLAS_PARTIDA = ["analista", "mision", "viaje", "proteccion", "pista",
                               "respuesta", "orden_captura"];

const pedir = (peticion) => new Promise((resolver, rechazar) => {
  peticion.onsuccess = () => resolver(peticion.result);
  peticion.onerror = () => rechazar(peticion.error);
});

// Devuelve el objeto que se guarda en el archivo.
export async function exportarPartidas(db, { version, reloj = new Date() }) {
  const almacenes = [...TABLAS_PARTIDA, EXPEDIENTE, "pregunta", "opcion"];
  const tx = db.transaction(almacenes, "readonly");
  const todo = Object.fromEntries(await Promise.all(
    almacenes.map(async a => [a, await pedir(tx.objectStore(a).getAll())])));

  // El contenido que la partida señala, por su texto.
  const preguntas = new Map(todo.pregunta.map(p => [p.id, p]));
  const opciones = new Map(todo.opcion.map(o => [o.id, o]));
  const usadas = new Set(todo.respuesta.map(r => r.opcion_id));
  const preguntasUsadas = new Set();
  for (const e of todo[EXPEDIENTE]) {
    if (!e.pendiente) continue;
    preguntasUsadas.add(e.pendiente.pregunta_id);
    for (const o of e.pendiente.opciones) usadas.add(o);
  }
  const contenido = { preguntas: {}, opciones: {} };
  for (const id of usadas) {
    const o = opciones.get(id);
    contenido.opciones[id] = { pregunta: preguntas.get(o.pregunta_id).enunciado, texto: o.texto };
  }
  for (const id of preguntasUsadas) contenido.preguntas[id] = preguntas.get(id).enunciado;

  return {
    formato: FORMATO,
    modelo: version,
    exportado: ahora(reloj).fechaHora,
    tablas: Object.fromEntries(TABLAS_PARTIDA.map(t => [t, todo[t]])),
    expedientes: todo[EXPEDIENTE],
    contenido,
  };
}

// Comprueba el archivo entero sin tocar la base, y devuelve las filas ya
// traducidas a los ids de esta base. «base» trae lo que hay que saber de
// ella: { ransomware: Set de ids, preguntas: Map enunciado -> id,
// opciones: Map "enunciado\u0000texto" -> id }.
export function prepararImportacion(datos, catalogo, version, base) {
  if (datos?.formato !== FORMATO) throw new ErrorDato("El archivo no es una copia de partidas del juego");
  if (datos.modelo !== version)
    throw new ErrorDato(`El archivo es de la versión ${datos.modelo} del modelo, y este juego tiene la ${version}`);
  const opcion = (idViejo) => {
    const o = datos.contenido?.opciones?.[idViejo];
    const id = o && base.opciones.get(`${o.pregunta}\u0000${o.texto}`);
    if (id === undefined) throw new ErrorDato(`La opción ${idViejo} del archivo no existe en los retos de este juego`);
    return id;
  };
  const pregunta = (idViejo) => {
    const id = base.preguntas.get(datos.contenido?.preguntas?.[idViejo]);
    if (id === undefined) throw new ErrorDato(`La pregunta ${idViejo} del archivo no existe en los retos de este juego`);
    return id;
  };

  const filas = {};
  const claves = {};
  for (const t of TABLAS_PARTIDA) {
    const tabla = catalogo[t];
    const pk = tabla.campos.find(c => c.pk).nombre;
    filas[t] = (datos.tablas?.[t] ?? []).map(original => {
      const f = t === "respuesta" ? { ...original, opcion_id: opcion(original.opcion_id) } : original;
      if (f[pk] === undefined || f[pk] === null)
        throw new ErrorDato(`${t}: una fila del archivo no trae su ${pk}`);
      const lista = prepararFila(tabla, f);
      comprobarNombresDeTabla(catalogo, tabla, lista);
      return lista;
    });
    claves[t] = new Set(filas[t].map(f => f[tabla.campos.find(c => c.pk).nombre]));
    if (claves[t].size !== filas[t].length) throw new ErrorDato(`${t}: el archivo repite una clave primaria`);
  }
  // Claves foráneas: a otra tabla de la partida (en el archivo) o al
  // contenido (en esta base). Todas se comprueban antes de escribir nada.
  const existe = (tabla, valor) =>
    claves[tabla] ? claves[tabla].has(valor)
    : tabla === "ransomware" ? base.ransomware.has(valor)
    : tabla === "opcion" ? [...base.opciones.values()].includes(valor)
    : false;
  for (const t of TABLAS_PARTIDA)
    for (const f of filas[t])
      for (const r of catalogo[t].relaciones) {
        const v = f[r.campo];
        if (v !== null && v !== undefined && !existe(r.tabla, v))
          throw new ErrorDato(`${t}.${r.campo} = ${v}: no hay ninguna fila de «${r.tabla}» con ese ${r.campoDestino}`);
      }

  const expedientes = (datos.expedientes ?? []).map(e => {
    if (!claves.mision.has(e.mision_id))
      throw new ErrorDato(`El expediente de la misión ${e.mision_id} no tiene misión en el archivo`);
    if (!e.pendiente) return e;
    return { ...e, pendiente: { ...e.pendiente, pregunta_id: pregunta(e.pendiente.pregunta_id),
                                opciones: e.pendiente.opciones.map(opcion) } };
  });
  return { filas, expedientes };
}

// Lee de la base lo que prepararImportacion necesita saber de ella. Se lee
// antes de la transacción que escribe, y no dentro como pide el capítulo 6,
// porque el juego nunca borra contenido: los sospechosos no cambian y los
// retos solo se añaden.
export async function contenidoDeLaBase(db) {
  const tx = db.transaction(["ransomware", "pregunta", "opcion"], "readonly");
  const [ransomware, preguntas, opciones] = await Promise.all([
    pedir(tx.objectStore("ransomware").getAllKeys()),
    pedir(tx.objectStore("pregunta").getAll()),
    pedir(tx.objectStore("opcion").getAll()),
  ]);
  const enunciado = new Map(preguntas.map(p => [p.id, p.enunciado]));
  return {
    ransomware: new Set(ransomware),
    preguntas: new Map(preguntas.map(p => [p.enunciado, p.id])),
    opciones: new Map(opciones.map(o => [`${enunciado.get(o.pregunta_id)}\u0000${o.texto}`, o.id])),
  };
}

// Sustituye las partidas de la base por las del archivo. O todo, o nada.
export async function importarPartidas(db, catalogo, datos, { version }) {
  const base = await contenidoDeLaBase(db);
  const { filas, expedientes } =
    prepararImportacion(datos, catalogo, version, base);
  const almacenes = [...TABLAS_PARTIDA, EXPEDIENTE];
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(almacenes, "readwrite");
    tx.onerror = (e) => rechazar(e.target.error ?? tx.error);
    tx.onabort = () => rechazar(tx.error);
    for (const a of almacenes) tx.objectStore(a).clear();
    // add y no put: dos filas con la misma clave serían un error, no una
    // sobrescritura callada.
    for (const t of TABLAS_PARTIDA)
      for (const f of filas[t]) tx.objectStore(t).add(f);
    for (const e of expedientes) tx.objectStore(EXPEDIENTE).add(e);
    tx.oncomplete = () => resolver(Object.fromEntries([
      ...TABLAS_PARTIDA.map(t => [t, filas[t].length]),
      ["expedientes", expedientes.length]]));
  });
}
