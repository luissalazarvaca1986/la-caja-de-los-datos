// Proteger una tabla: un hecho del juego, tres escrituras. Capítulo 11.
//
// Cuando el analista llega a la tabla correcta y resuelve el reto, el juego
// tiene que dejar constancia de tres cosas:
//   - el viaje, marcado como acertado (tabla viaje);
//   - la tabla, protegida desde este momento (tabla proteccion);
//   - un viaje más gastado en la misión (mision.viajes_usados, capítulo 7).
// Las tres van en una sola transacción: o quedan las tres, o ninguna.
//
// Y una regla que ninguna restricción del modelo puede declarar: los
// destinos de los viajes acertados de una misión son exactamente sus tablas
// protegidas. La garantiza este módulo al escribir, y la comprueba
// proteccionesCoherentes al leer.

import { prepararFila } from "./guardar.js";
import { comprobarNombresDeTabla } from "./referencias.js";
import { ErrorDato, ahora } from "../sql/tipos.js";

// Guarda un viaje acertado y protege su tabla de destino. «tablas» trae las
// definiciones de viaje y proteccion. Devuelve el viaje y la protección
// guardados, con sus id.
export async function protegerTabla(db, tablas, viaje,
                                    { modelo, reloj = new Date() }) {
  const v = prepararFila(tablas.viaje, viaje, reloj);
  if (v.acertado !== true)
    throw new ErrorDato("Solo un viaje acertado protege una tabla");
  const p = prepararFila(tablas.proteccion, {
    mision_id: v.mision_id, tabla: v.tabla_destino,
    protegida_en: ahora(reloj).fechaHora,
  }, reloj);
  comprobarNombresDeTabla(modelo, tablas.viaje, v);
  comprobarNombresDeTabla(modelo, tablas.proteccion, p);

  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(["mision", "viaje", "proteccion"],
                              "readwrite");
    let motivo = null;
    const abortar = (mensaje) => {
      motivo = new ErrorDato(mensaje);
      tx.abort();
    };
    tx.oncomplete = () => resolver({ viaje: v, proteccion: p });
    // Si abortamos nosotros, el motivo es nuestro. Si falla una petición, el
    // error está en ella: tx.error aún es null en ese momento (capítulo 8).
    tx.onerror = (e) => { motivo ??= e.target.error; };
    tx.onabort = () => rechazar(motivo ?? tx.error);

    const misiones = tx.objectStore("mision");
    const leer = misiones.get(v.mision_id);
    leer.onsuccess = () => {
      const mision = leer.result;
      if (!mision)
        return abortar(`viaje.mision_id = ${v.mision_id}: `
                       + "no existe esa misión");
      const siguiente = mision.viajes_usados + 1;
      if (v.numero !== siguiente)
        return abortar(`viaje.numero = ${v.numero}: el siguiente viaje `
                       + `de la misión ${mision.id} es el ${siguiente}`);
      // ¿Ya estaba protegida? Una tabla protegida no vuelve a ser destino.
      // Sin índice por mision_id, se recorre el almacén (capítulo 12).
      const protecciones = tx.objectStore("proteccion");
      protecciones.openCursor().onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          const ya = cursor.value;
          if (ya.mision_id === v.mision_id && ya.tabla === p.tabla)
            return abortar(`La tabla «${p.tabla}» ya está protegida `
                           + `en la misión ${mision.id}`);
          return cursor.continue();
        }
        // Las tres escrituras. Si cualquiera falla, la transacción se
        // aborta y las otras dos se deshacen con ella.
        misiones.put({ ...mision, viajes_usados: siguiente });
        const gv = tx.objectStore("viaje").add(v);
        gv.onsuccess = () => { v.id = gv.result; };
        const gp = protecciones.add(p);
        gp.onsuccess = () => { p.id = gp.result; };
      };
    };
  });
}

// ¿Coinciden los destinos de los viajes acertados de la misión con sus
// tablas protegidas? Devuelve las que sobran en cada lado.
export function proteccionesCoherentes(db, misionId) {
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(["viaje", "proteccion"]);
    const acertados = new Set();
    const protegidas = new Set();
    const recorrer = (almacen, siEs, anotar) => {
      tx.objectStore(almacen).openCursor().onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor) return;
        if (cursor.value.mision_id === misionId && siEs(cursor.value))
          anotar(cursor.value);
        cursor.continue();
      };
    };
    recorrer("viaje", (f) => f.acertado === true,
             (f) => acertados.add(f.tabla_destino));
    recorrer("proteccion", () => true, (f) => protegidas.add(f.tabla));
    tx.oncomplete = () => {
      const sinProteger = [...acertados]
        .filter(t => !protegidas.has(t)).sort();
      const sinViaje = [...protegidas]
        .filter(t => !acertados.has(t)).sort();
      const coinciden = sinProteger.length === 0 && sinViaje.length === 0;
      resolver({ sinProteger, sinViaje, coinciden });
    };
    tx.onerror = (e) => rechazar(e.target.error ?? tx.error);
  });
}
