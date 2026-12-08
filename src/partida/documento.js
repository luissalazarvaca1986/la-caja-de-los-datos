// La misión entera como un documento. Capítulo 17.
//
// En la base, una misión está repartida en seis tablas: la misión, sus
// viajes, las pistas y la respuesta de cada viaje, sus protecciones y su
// orden de captura. El documento la junta en un solo objeto, anidado: cada
// clave foránea hacia la misión (o hacia el viaje) se vuelve un nivel de
// anidamiento y deja de escribirse.
//
// Aquí se construye de dos formas, que tienen que dar el mismo objeto:
//
//   desdeTablas: con los índices del modelo, en una transacción de lectura,
//                como lee el juego su partida (capítulo 15);
//   desdeSQL:    con el intérprete del juego, un SELECT con LEFT JOIN, que
//                lee las tablas enteras (capítulo 12).
//
// La tercera forma, leer el documento ya guardado por su clave, no está
// aquí: el juego no lo guarda. La mide tex/fuentes/medir_documento_join.mjs.

import { ejecutarSQL } from "../almacen/sentencias.js";

const MISION = ["id", "analista_id", "ransomware_id", "inicio", "fin",
                "viajes_usados", "tabla_virus", "resultado"];
const VIAJE = ["id", "numero", "tabla_origen", "tabla_destino", "tabla_virus", "acertado"];
const PISTA = ["id", "tipo", "texto"];
const RESPUESTA = ["id", "opcion_id", "respondida_en"];
const PROTECCION = ["id", "tabla", "protegida_en"];
const ORDEN = ["id", "ransomware_id", "emitida_en"];

const tomar = (fila, campos) => Object.fromEntries(campos.map(c => [c, fila[c] ?? null]));

// El documento, a partir de las filas ya leídas. Las dos formas acaban aquí.
function componer({ mision, viajes, pistas, respuestas, protecciones, orden }) {
  return {
    ...tomar(mision, MISION),
    viajes: [...viajes].sort((a, b) => a.numero - b.numero).map(v => ({
      ...tomar(v, VIAJE),
      respuesta: respuestas.has(v.id) ? tomar(respuestas.get(v.id), RESPUESTA) : null,
      pistas: (pistas.get(v.id) ?? []).sort((a, b) => a.id - b.id).map(p => tomar(p, PISTA)),
    })),
    protecciones: [...protecciones].sort((a, b) => a.id - b.id).map(p => tomar(p, PROTECCION)),
    orden: orden ? tomar(orden, ORDEN) : null,
  };
}

// Con índices: la misión por su clave; sus viajes, por viaje_mision; las
// pistas y la respuesta de cada viaje, por pista_viaje y respuesta_viaje;
// las protecciones, por proteccion_mision_tabla; la orden, por mision_id.
// Las lecturas de cada viaje se piden desde el onsuccess, sin await, para
// que la transacción siga viva (capítulo 11).
export function documentoDesdeTablas(db, id) {
  const almacenes = ["mision", "viaje", "pista", "respuesta", "proteccion",
                     "orden_captura"];
  return new Promise((ok, mal) => {
    const tx = db.transaction(almacenes, "readonly");
    const s = (n) => tx.objectStore(n);
    const d = { pistas: new Map(), respuestas: new Map() };
    s("mision").get(id).onsuccess = (e) => { d.mision = e.target.result; };
    s("viaje").index("viaje_mision").getAll(id).onsuccess = (e) => {
      d.viajes = e.target.result;
      for (const v of d.viajes) {
        s("pista").index("pista_viaje").getAll(v.id)
          .onsuccess = (ev) => { d.pistas.set(v.id, ev.target.result); };
        s("respuesta").index("respuesta_viaje").get(v.id).onsuccess = (ev) => {
          if (ev.target.result) d.respuestas.set(v.id, ev.target.result);
        };
      }
    };
    s("proteccion").index("proteccion_mision_tabla")
      .getAll(IDBKeyRange.bound([id], [id, []]))
      .onsuccess = (e) => { d.protecciones = e.target.result; };
    s("orden_captura").index("mision_id").get(id)
      .onsuccess = (e) => { d.orden = e.target.result ?? null; };
    tx.oncomplete = () => ok(d.mision ? componer(d) : null);
    tx.onerror = (e) => mal(e.target.error ?? tx.error);
  });
}

// Con SQL: el JOIN devuelve una fila por cada pareja (viaje, pista), con la
// misión repetida en todas; hay que deshacer esa repetición para volver a
// anidar. Las protecciones y la orden van en consultas aparte: en el mismo
// JOIN, cada pista se repetiría una vez por cada protección.
export const consultasDelDocumento = (id) => ({
  viajes: `SELECT m.id, m.analista_id, m.ransomware_id, m.inicio, m.fin,
      m.viajes_usados, m.tabla_virus, m.resultado,
      v.id AS v_id, v.numero, v.tabla_origen, v.tabla_destino,
      v.tabla_virus AS v_tabla_virus, v.acertado,
      p.id AS p_id, p.tipo, p.texto,
      r.id AS r_id, r.opcion_id, r.respondida_en
    FROM mision m
      LEFT JOIN viaje v ON v.mision_id = m.id
      LEFT JOIN pista p ON p.viaje_id = v.id
      LEFT JOIN respuesta r ON r.viaje_id = v.id
    WHERE m.id = ${Number(id)}`,
  protecciones: `SELECT id, tabla, protegida_en FROM proteccion
    WHERE mision_id = ${Number(id)}`,
  orden: `SELECT id, ransomware_id, emitida_en FROM orden_captura
    WHERE mision_id = ${Number(id)}`,
});

const objetos = ({ columnas, filas }) =>
  filas.map(f => Object.fromEntries(columnas.map((c, i) => [c, f[i]])));

export async function documentoDesdeSQL(db, id) {
  const q = consultasDelDocumento(id);
  const filas = objetos(await ejecutarSQL(db, q.viajes));
  if (!filas.length) return null;
  const viajes = new Map(), pistas = new Map(), respuestas = new Map();
  for (const f of filas) {
    if (f.v_id === null) continue;                    // misión sin viajes
    viajes.set(f.v_id, { ...tomar(f, VIAJE), id: f.v_id,
                         tabla_virus: f.v_tabla_virus });
    if (f.r_id !== null) respuestas.set(f.v_id, { ...tomar(f, RESPUESTA), id: f.r_id });
    if (f.p_id !== null) {
      const pista = { ...tomar(f, PISTA), id: f.p_id };
      pistas.set(f.v_id, [...(pistas.get(f.v_id) ?? []), pista]);
    }
  }
  const [orden] = objetos(await ejecutarSQL(db, q.orden));
  return componer({
    mision: filas[0], viajes: [...viajes.values()], pistas, respuestas,
    protecciones: objetos(await ejecutarSQL(db, q.protecciones)), orden,
  });
}
