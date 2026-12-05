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
      // El índice único (mision_id, tabla) va directo a esa pareja
      // (capítulo 12); y si alguien escribe por otro camino, el mismo
      // índice rechaza la segunda protección.
      const protecciones = tx.objectStore("proteccion");
      const indice = protecciones.index("proteccion_mision_tabla");
      indice.get([v.mision_id, p.tabla]).onsuccess = (e) => {
        if (e.target.result)
          return abortar(`La tabla «${p.tabla}» ya está protegida `
                         + `en la misión ${mision.id}`);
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
// tablas protegidas? Devuelve las que sobran en cada lado. Lee solo las
// filas de la misión, por los índices (capítulo 12).
export function proteccionesCoherentes(db, misionId) {
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(["viaje", "proteccion"]);
    const acertados = new Set();
    const protegidas = new Set();
    const viajes = tx.objectStore("viaje").index("viaje_mision");
    viajes.getAll(misionId).onsuccess = (e) => {
      for (const f of e.target.result)
        if (f.acertado === true) acertados.add(f.tabla_destino);
    };
    // Las claves del índice compuesto son [mision_id, tabla]. Todas las
    // de la misión van entre [misionId] y [misionId, []]: un array más
    // corto va antes, y un array va después de cualquier texto.
    const desde = [misionId], hasta = [misionId, []];
    const rango = IDBKeyRange.bound(desde, hasta);
    tx.objectStore("proteccion").index("proteccion_mision_tabla")
      .getAll(rango).onsuccess = (e) => {
        for (const f of e.target.result) protegidas.add(f.tabla);
      };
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
