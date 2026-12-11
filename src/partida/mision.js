// La partida en la base. Capítulo 15.
//
// Todo lo que decide la partida está en la base (decisión del autor,
// capítulo 13): la misión con el ransomware sorteado y dónde está el virus
// (mision.tabla_virus); cada viaje, con dónde estaba el virus en ese momento
// (viaje.tabla_virus); las respuestas, las pistas, las protecciones y la
// orden de captura. Lo que el jugador anota y lo que tiene delante (la pista,
// los tres destinos y el reto pendientes) van en el expediente: un documento
// por misión en el almacén @expediente (decisión del autor, 2026-12-06).
//
// Lo que no se guarda se deduce: dónde está el analista (el destino de su
// último viaje), cuántos encuentros lleva (los viajes acertados) y qué
// tablas están cifradas (los viajes cuyo destino no fue la tabla del virus).
//
// Cada viaje se guarda en UNA transacción, como la protección del capítulo
// 11: la misión, el viaje, su respuesta, sus pistas, la protección y el
// expediente; o todo, o nada. Lo que hay que sortear se calcula antes, porque
// dentro de una transacción no se puede esperar a nada que no sea la base.

import { prepararFila } from "../almacen/guardar.js";
import { comprobarNombresDeTabla } from "../almacen/referencias.js";
import { guardarFila } from "../almacen/guardar.js";
import { asegurarAnalista } from "../almacen/contenido.js";
import { ErrorDato, ahora } from "../sql/tipos.js";
import { vecinos, camino } from "./grafo.js";
import { saltar, ErrorPartida } from "./salto.js";
import { destinosYPista } from "./pistas.js";
import { RASGOS, siguienteRasgo, encajan } from "./rasgos.js";
import { resolverViaje, final, VIAJES_MAXIMOS, ENCUENTROS_PARA_CAPTURAR } from "./reglas.js";
import { elegir, barajar } from "./azar.js";

export const EXPEDIENTE = "@expediente";
export const INICIO = "analista";      // dónde empieza el analista (autor, 2026-12-06)

export const ETIQUETAS = {
  familia_id: "Familia", vector_id: "Vector de entrada", lenguaje_id: "Lenguaje",
  moneda_id: "Moneda del rescate", extension_cifrado: "Extensión de cifrado",
};
const CATALOGOS = { familia_id: "familia", vector_id: "vector_entrada",
                    lenguaje_id: "lenguaje", moneda_id: "moneda_rescate" };

const peticion = (p) => new Promise((ok, mal) => { p.onsuccess = () => ok(p.result); p.onerror = () => mal(p.error); });

// --- Leer -------------------------------------------------------------------------

// Todo lo de una misión, en una sola transacción de lectura. Las lecturas que
// dependen de otra (las pistas de cada viaje) se piden desde el onsuccess de
// la anterior, sin await: así la transacción sigue viva (capítulo 11).
function leerMision(db, id) {
  const almacenes = ["mision", "viaje", "proteccion", "pista", "orden_captura", EXPEDIENTE,
                     "ransomware", "familia", "vector_entrada", "lenguaje", "moneda_rescate",
                     "pregunta", "opcion"];
  return new Promise((ok, mal) => {
    const tx = db.transaction(almacenes, "readonly");
    const d = { pistas: [] };
    tx.oncomplete = () => ok(d);
    tx.onerror = (e) => mal(e.target.error ?? tx.error);
    const s = (n) => tx.objectStore(n);
    s("mision").get(id).onsuccess = (e) => { d.mision = e.target.result; };
    s("viaje").index("viaje_mision").getAll(id).onsuccess = (e) => {
      d.viajes = e.target.result.sort((a, b) => a.numero - b.numero);
      for (const v of d.viajes)
        s("pista").index("pista_viaje").getAll(v.id).onsuccess = (ev) => { d.pistas.push(...ev.target.result); };
    };
    s("proteccion").index("proteccion_mision_tabla")
      .getAll(IDBKeyRange.bound([id], [id, []])).onsuccess = (e) => { d.protecciones = e.target.result; };
    s("orden_captura").index("mision_id").get(id).onsuccess = (e) => { d.orden = e.target.result ?? null; };
    s(EXPEDIENTE).get(id).onsuccess = (e) => { d.expediente = e.target.result; };
    s("ransomware").getAll().onsuccess = (e) => { d.sospechosos = e.target.result; };
    d.catalogos = {};
    for (const [rasgo, tabla] of Object.entries(CATALOGOS))
      s(tabla).getAll().onsuccess = (e) => { d.catalogos[rasgo] = e.target.result; };
    s("pregunta").getAll().onsuccess = (e) => { d.preguntas = e.target.result; };
    s("opcion").getAll().onsuccess = (e) => { d.opciones = e.target.result; };
  });
}

// Lo que se deduce de lo guardado.
function deducir(d) {
  const viajes = d.viajes;
  return {
    jugador: viajes.length ? viajes.at(-1).tabla_destino : INICIO,
    protegidas: d.protecciones.map(p => p.tabla),
    // La consulta del capítulo: las tablas cifradas no se guardan.
    cifradas: viajes.filter(v => v.tabla_destino !== v.tabla_virus).map(v => v.tabla_virus),
    visitadas: [...new Set(viajes.map(v => v.tabla_destino))],
    encuentros: viajes.filter(v => v.acertado).length,
    revelados: d.pistas.filter(p => p.tipo === "virus").sort((a, b) => a.viaje_id - b.viaje_id)
      .map(p => ({ rasgo: Object.keys(ETIQUETAS).find(r => p.texto.startsWith(ETIQUETAS[r] + ":")), texto: p.texto })),
  };
}

const nombreDe = (d, rasgo, valor) => rasgo === "extension_cifrado" ? valor
  : (({ codigo, nombre }) => codigo ? `${nombre} (${codigo})` : nombre)(d.catalogos[rasgo].find(f => f.id === valor));

// --- Lo que se le ofrece al analista ---------------------------------------------

// La pista de ruta hacia la tabla del virus, los tres destinos y un reto.
function pendiente({ catalogo, virus, jugador, prohibidas, preguntas, opciones, azar }) {
  const candidatas = Object.keys(catalogo).filter(t => t !== jugador && !prohibidas.has(t));
  const { destinos, pista } = destinosYPista({ modelo: catalogo, correcta: virus, candidatas, azar });
  const pregunta = elegir(azar, preguntas);
  const ids = barajar(azar, opciones.filter(o => o.pregunta_id === pregunta.id).map(o => o.id));
  return { pista, destinos, pregunta_id: pregunta.id, opciones: ids };
}

// --- Empezar ----------------------------------------------------------------------

// Una misión nueva: se sortea el ransomware y la tabla donde entra el virus
// (propuesta del equipo: cualquiera menos la del analista); el primer
// movimiento es solo una descripción y la pista para viajar (autor).
export async function nuevaMision(db, catalogo, { azar = Math.random, reloj = new Date() } = {}) {
  const analista = await asegurarAnalista(db, catalogo, reloj);
  const d0 = await leerMision(db, -1);
  if (!d0.sospechosos.length || !d0.preguntas.length)
    throw new ErrorPartida("La base no tiene sospechosos o retos cargados");
  const culpable = elegir(azar, d0.sospechosos);
  const virus = elegir(azar, Object.keys(catalogo).filter(t => t !== INICIO).sort());
  const p = pendiente({ catalogo, virus, jugador: INICIO, prohibidas: new Set(), preguntas: d0.preguntas,
                        opciones: d0.opciones, azar });
  const mision = prepararFila(catalogo.mision,
    { analista_id: analista.id, ransomware_id: culpable.id, tabla_virus: virus }, reloj);
  comprobarNombresDeTabla(catalogo, catalogo.mision, mision);
  return new Promise((ok, mal) => {
    const tx = db.transaction(["mision", EXPEDIENTE], "readwrite");
    tx.onerror = (e) => mal(e.target.error ?? tx.error);
    tx.objectStore("mision").add(mision).onsuccess = (e) => {
      mision.id = e.target.result;
      tx.objectStore(EXPEDIENTE).put({ mision_id: mision.id, anotados: {}, pendiente: p });
    };
    tx.oncomplete = () => ok(mision.id);
  });
}

// --- Viajar -----------------------------------------------------------------------

export async function viajar(db, catalogo, id, destino, opcionId,
                             { azar = Math.random, reloj = new Date() } = {}) {
  const d = await leerMision(db, id);
  if (!d.mision) throw new ErrorPartida(`No existe la misión ${id}`);
  if (d.mision.resultado) throw new ErrorPartida(`La misión ${id} ya terminó`);
  const pend = d.expediente.pendiente;
  if (!pend.destinos.includes(destino))
    throw new ErrorPartida(`«${destino}» no es uno de los destinos ofrecidos`);
  if (!pend.opciones.includes(opcionId))
    throw new ErrorPartida(`La opción ${opcionId} no es del reto de este viaje`);
  const ya = deducir(d);
  const virus = d.mision.tabla_virus;
  const retoBien = d.opciones.find(o => o.id === opcionId).correcta === true;
  const r = resolverViaje({ destino, virus, retoBien });
  const culpable = d.sospechosos.find(s => s.id === d.mision.ransomware_id);
  const numero = d.mision.viajes_usados + 1;
  const fin = final({ encuentros: ya.encuentros + (r.encuentro ? 1 : 0), viajes: numero,
                      orden: d.orden?.ransomware_id ?? null, culpable: culpable.id });

  let rasgo = null;
  if (r.encuentro) {
    const clave = siguienteRasgo(culpable, d.sospechosos, ya.revelados.map(x => x.rasgo), azar);
    rasgo = `${ETIQUETAS[clave]}: ${nombreDe(d, clave, culpable[clave])}`;
  }
  let salto = null, siguiente = null;
  if (!fin) {
    const prohibidas = new Set([...ya.protegidas, ...ya.cifradas, destino]);
    if (r.protegida) prohibidas.add(r.protegida);
    if (r.cifrada) prohibidas.add(r.cifrada);
    salto = saltar({ vec: vecinos(catalogo), desde: virus, prohibidas, azar });
    siguiente = pendiente({ catalogo, virus: salto.destino, jugador: destino, prohibidas,
                            preguntas: d.preguntas, opciones: d.opciones, azar });
  }

  const momento = ahora(reloj).fechaHora;
  const viaje = prepararFila(catalogo.viaje, { mision_id: id, numero, tabla_origen: ya.jugador,
    tabla_destino: destino, tabla_virus: virus, acertado: r.encuentro }, reloj);
  comprobarNombresDeTabla(catalogo, catalogo.viaje, viaje);
  const proteccion = r.protegida && prepararFila(catalogo.proteccion,
    { mision_id: id, tabla: r.protegida, protegida_en: momento }, reloj);

  await new Promise((ok, mal) => {
    const tx = db.transaction(
      ["mision", "viaje", "respuesta", "pista", "proteccion", EXPEDIENTE], "readwrite");
    let motivo = null;
    tx.onerror = (e) => { motivo ??= e.target.error; };
    tx.onabort = () => mal(motivo ?? tx.error);
    tx.oncomplete = () => ok();
    const misiones = tx.objectStore("mision");
    misiones.get(id).onsuccess = (e) => {
      const m = e.target.result;
      // Otra pestaña pudo viajar antes: el número tiene que ser el siguiente.
      if (m.viajes_usados + 1 !== numero) {
        motivo = new ErrorDato(`El viaje ${numero} ya no es el siguiente`);
        return tx.abort();
      }
      misiones.put({ ...m, viajes_usados: numero,
                     tabla_virus: salto ? salto.destino : virus,
                     resultado: fin ? fin.resultado : null,
                     fin: fin ? momento : null });
      tx.objectStore("viaje").add(viaje).onsuccess = (ev) => {
        const vid = ev.target.result;
        const fila = (tabla, f) => prepararFila(catalogo[tabla], f, reloj);
        tx.objectStore("respuesta").add(fila("respuesta",
          { viaje_id: vid, opcion_id: opcionId, respondida_en: momento }));
        if (rasgo) tx.objectStore("pista").add(fila("pista",
          { viaje_id: vid, tipo: "virus", texto: rasgo }));
        if (siguiente) tx.objectStore("pista").add(fila("pista",
          { viaje_id: vid, tipo: "ruta", texto: siguiente.pista }));
      };
      if (proteccion) tx.objectStore("proteccion").add(proteccion);
      tx.objectStore(EXPEDIENTE)
        .put({ ...d.expediente, pendiente: siguiente });
    };
  });

  return {
    escena: r.escena, destino, tablaCorrecta: r.tablaCorrecta, retoBien,
    protegida: r.protegida, cifrada: r.cifrada, rasgo,
    camino: camino(vecinos(catalogo), ya.jugador, destino),
    final: fin,
  };
}

// --- Anotar y emitir la orden -----------------------------------------------------

// El jugador anota él mismo un rasgo (puede equivocarse); null lo borra.
// Cambiar lo anotado anula la orden de captura vigente, si la misión no ha
// terminado (autor, 2026-12-11): la orden se emitió con otros rasgos. En la
// misma transacción, para que no quede una sin la otra.
export function anotar(db, id, rasgo, valor) {
  if (!RASGOS.includes(rasgo)) return Promise.reject(new ErrorPartida(`«${rasgo}» no es un rasgo`));
  return new Promise((ok, mal) => {
    const tx = db.transaction([EXPEDIENTE, "mision", "orden_captura"], "readwrite");
    tx.objectStore("mision").get(id).onsuccess = (ev) => {
      if (!ev.target.result || ev.target.result.resultado) return;
      const ordenes = tx.objectStore("orden_captura");
      ordenes.index("mision_id").getKey(id).onsuccess = (k) => {
        if (k.target.result !== undefined) ordenes.delete(k.target.result);
      };
    };
    let motivo = null;
    tx.oncomplete = () => ok();
    tx.onabort = () => mal(motivo ?? tx.error);
    const almacen = tx.objectStore(EXPEDIENTE);
    almacen.get(id).onsuccess = (ev) => {
      const e = ev.target.result;
      if (!e) { motivo = new ErrorPartida(`No existe la misión ${id}`); return tx.abort(); }
      const anotados = { ...e.anotados };
      if (valor === null || valor === undefined) delete anotados[rasgo]; else anotados[rasgo] = valor;
      almacen.put({ ...e, anotados });
    };
  });
}

// La orden de captura: una por misión (orden_captura.mision_id es UNIQUE), y
// antes de que la misión termine.
export async function emitirOrden(db, catalogo, id, ransomwareId, { reloj = new Date() } = {}) {
  const d = await leerMision(db, id);
  if (!d.mision) throw new ErrorPartida(`No existe la misión ${id}`);
  if (d.mision.resultado) throw new ErrorPartida(`La misión ${id} ya terminó`);
  if (d.orden) throw new ErrorPartida("La orden de captura ya está emitida");
  await guardarFila(db, catalogo.orden_captura,
    { mision_id: id, ransomware_id: ransomwareId, emitida_en: ahora(reloj).fechaHora }, { modelo: catalogo });
}

// Anular la orden (autor, 2026-12-11): mientras la misión no termine, la
// orden se puede retirar para emitirla contra otro. Se borra su fila: sigue
// habiendo una como mucho, y ninguna tabla señala a orden_captura.
export async function anularOrden(db, id) {
  const d = await leerMision(db, id);
  if (!d.mision) throw new ErrorPartida(`No existe la misión ${id}`);
  if (d.mision.resultado) throw new ErrorPartida(`La misión ${id} ya terminó`);
  if (!d.orden) throw new ErrorPartida("No hay orden de captura que anular");
  await new Promise((ok, mal) => {
    const tx = db.transaction("orden_captura", "readwrite");
    tx.oncomplete = () => ok();
    tx.onabort = () => mal(tx.error);
    const almacen = tx.objectStore("orden_captura");
    almacen.delete(d.orden[almacen.keyPath]);
  });
}

// --- Lo que ve la vista -------------------------------------------------------------

// Datos planos. Nunca dónde está el virus ni cuál es la opción correcta: la
// vista los enseñaría, y el jugador podría leerlos en las herramientas del
// navegador.
export async function estadoDeMision(db, id) {
  const d = await leerMision(db, id);
  if (!d.mision) throw new ErrorPartida(`No existe la misión ${id}`);
  const ya = deducir(d);
  const p = d.expediente.pendiente;
  const rasgosDe = (s) => Object.fromEntries(RASGOS.map(r => [r, s[r]]));
  const anotados = d.expediente.anotados;
  const terminada = d.mision.resultado;
  return {
    id,
    viajes: { usados: d.mision.viajes_usados, maximos: VIAJES_MAXIMOS },
    encuentros: { hechos: ya.encuentros, necesarios: ENCUENTROS_PARA_CAPTURAR },
    jugador: ya.jugador,
    protegidas: ya.protegidas,
    cifradas: ya.cifradas,
    visitadas: ya.visitadas,
    pendiente: p && !terminada ? {
      pista: p.pista,
      destinos: p.destinos,
      reto: {
        enunciado: d.preguntas.find(q => q.id === p.pregunta_id).enunciado,
        opciones: p.opciones.map(oid => ({ id: oid, texto: d.opciones.find(o => o.id === oid).texto })),
      },
    } : null,
    rasgos: ya.revelados.map(x => x.texto),
    posibles: Object.fromEntries(RASGOS.map(r => [r, {
      etiqueta: ETIQUETAS[r],
      valores: [...new Map(d.sospechosos.map(s => [s[r], nombreDe(d, r, s[r])])).entries()]
        .map(([valor, nombre]) => ({ valor, nombre })),
    }])),
    anotados,
    sospechosos: d.sospechosos.map(s => ({ id: s.id, alias: s.alias, descripcion: s.descripcion,
                                           rasgos: rasgosDe(s) })),
    encajan: encajan(d.sospechosos, anotados).map(s => s.id),
    orden: d.orden ? d.sospechosos.find(s => s.id === d.orden.ransomware_id).alias : null,
    final: terminada ? final({ encuentros: ya.encuentros, viajes: d.mision.viajes_usados,
                               orden: d.orden?.ransomware_id ?? null,
                               culpable: d.mision.ransomware_id }) : null,
  };
}

// La misión sin terminar más reciente, o null.
export async function misionEnCurso(db) {
  const todas = await peticion(db.transaction("mision").objectStore("mision").getAll());
  const abiertas = todas.filter(m => !m.resultado);
  return abiertas.length ? abiertas.at(-1).id : null;
}
