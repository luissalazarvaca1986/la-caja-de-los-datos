// El contenido de la partida en la base: sospechosos, retos y analista.
// Capítulo 15.
//
// La partida guarda filas que señalan a otras: mision.ransomware_id,
// respuesta.opcion_id, mision.analista_id. Esas filas tienen que estar en la
// base. Como el banco de arte (capítulo 14), se cargan de archivos del
// repositorio al arrancar, por guardarFila, con todas sus comprobaciones:
//   - los sospechosos y sus catálogos, si la base aún no los tiene (están
//     aprobados por el autor y no cambian);
//   - los retos, sincronizados: se añaden los que falten (los retos los
//     aprobó el autor el 2026-12-09; si se añaden más, entran al arrancar);
//   - un analista, si no hay ninguno: quien juega.

import { guardarFila } from "./guardar.js";
import { ahora } from "../sql/tipos.js";

const pedir = (peticion) => new Promise((resolver, rechazar) => {
  peticion.onsuccess = () => resolver(peticion.result);
  peticion.onerror = () => rechazar(peticion.error);
});
const todas = (db, almacen) => pedir(db.transaction(almacen).objectStore(almacen).getAll());

export async function cargarSospechosos(db, catalogo, datos) {
  if ((await todas(db, "ransomware")).length) return 0;
  let n = 0;
  for (const tabla of ["familia", "vector_entrada", "lenguaje", "moneda_rescate", "ransomware"])
    for (const fila of datos[tabla]) {
      await guardarFila(db, catalogo[tabla], fila, { modelo: catalogo });
      n++;
    }
  return n;
}

// Añade los retos cuyo enunciado no está todavía; cada uno con su concepto
// (que se reutiliza si ya existe: concepto.nombre es UNIQUE) y sus opciones.
export async function sincronizarRetos(db, catalogo, retos) {
  const enunciados = new Set((await todas(db, "pregunta")).map(p => p.enunciado));
  const conceptos = new Map((await todas(db, "concepto")).map(c => [c.nombre, c.id]));
  let nuevos = 0;
  for (const r of retos) {
    if (enunciados.has(r.pregunta.enunciado)) continue;
    let conceptoId = conceptos.get(r.concepto.nombre);
    if (conceptoId === undefined) {
      conceptoId = (await guardarFila(db, catalogo.concepto, r.concepto, { modelo: catalogo })).id;
      conceptos.set(r.concepto.nombre, conceptoId);
    }
    const pregunta = await guardarFila(db, catalogo.pregunta,
      { concepto_id: conceptoId, tipo: r.pregunta.tipo, enunciado: r.pregunta.enunciado }, { modelo: catalogo });
    for (const o of r.opciones)
      await guardarFila(db, catalogo.opcion,
        { pregunta_id: pregunta.id, texto: o.texto, correcta: o.correcta }, { modelo: catalogo });
    enunciados.add(r.pregunta.enunciado);
    nuevos++;
  }
  return nuevos;
}

// El analista que juega: el primero que haya, o uno nuevo.
export async function asegurarAnalista(db, catalogo, reloj = new Date()) {
  const hay = await todas(db, "analista");
  if (hay.length) return hay[0];
  return guardarFila(db, catalogo.analista, { alias: "Analista", fecha_alta: ahora(reloj).fecha },
                     { modelo: catalogo });
}
