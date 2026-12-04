// Una desnormalización a conciencia: mision.viajes_usados. Capítulo 7, §7.4.
//
// viajes_usados se puede calcular contando las filas de viaje de la misión.
// Se guarda igualmente, para no contarlas cada vez, y eso lo convierte en un
// dato repetido que puede contradecirse con los viajes. Este módulo es el
// precio de guardarlo:
//   - registrarViaje guarda el viaje y suma uno a viajes_usados en la misma
//     transacción: o las dos cosas, o ninguna (lo explica el capítulo 11);
//   - viajesCoherentes comprueba que el dato guardado y la cuenta coinciden.
// Quien guarde un viaje por otro camino (guardarFila a secas) rompe la
// coincidencia, y viajesCoherentes lo detecta.

import { prepararFila } from "./guardar.js";
import { comprobarNombresDeTabla } from "./referencias.js";
import { ErrorDato } from "../sql/tipos.js";

// Guarda un viaje nuevo de una misión y actualiza su viajes_usados. El número
// del viaje tiene que ser el siguiente: viajes_usados + 1. Devuelve el viaje
// guardado, con su id.
export async function registrarViaje(db, tablaViaje, viaje, { modelo }) {
  const lista = prepararFila(tablaViaje, viaje);
  comprobarNombresDeTabla(modelo, tablaViaje, lista);
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(["mision", "viaje"], "readwrite");
    const abortar = (mensaje) => {
      tx.onabort = () => rechazar(new ErrorDato(mensaje));
      tx.abort();
    };
    tx.oncomplete = () => resolver(lista);
    // El error está en la petición que falló: tx.error no se rellena hasta
    // que la transacción se aborta, después de este evento (capítulo 8).
    tx.onerror = (e) => rechazar(e.target.error ?? tx.error);
    const misiones = tx.objectStore("mision");
    const leer = misiones.get(lista.mision_id);
    leer.onsuccess = () => {
      const mision = leer.result;
      if (!mision)
        return abortar(`viaje.mision_id = ${lista.mision_id}: `
                       + "no existe esa misión");
      const siguiente = mision.viajes_usados + 1;
      if (lista.numero !== siguiente)
        return abortar(`viaje.numero = ${lista.numero}: el siguiente viaje `
                       + `de la misión ${mision.id} es el ${siguiente}`);
      // Primero la suma, después el viaje. Si el viaje falla, la transacción
      // se aborta y la suma se deshace con ella.
      misiones.put({ ...mision, viajes_usados: siguiente });
      const guardar = tx.objectStore("viaje").add(lista);
      guardar.onsuccess = () => { lista.id = guardar.result; };
    };
  });
}

// ¿Coincide viajes_usados con los viajes guardados de la misión? Recorre todo
// el almacén viaje: sin un índice por mision_id no hay otra forma (el
// capítulo 12 trata de índices).
export function viajesCoherentes(db, misionId) {
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(["mision", "viaje"]);
    let contados = 0;
    let guardado;
    tx.objectStore("mision").get(misionId).onsuccess = (e) => {
      guardado = e.target.result?.viajes_usados;
    };
    tx.objectStore("viaje").openCursor().onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor) return;
      if (cursor.value.mision_id === misionId) contados++;
      cursor.continue();
    };
    tx.oncomplete = () =>
      resolver({ guardado, contados, coinciden: guardado === contados });
    // El error está en la petición que falló: tx.error no se rellena hasta
    // que la transacción se aborta, después de este evento (capítulo 8).
    tx.onerror = (e) => rechazar(e.target.error ?? tx.error);
  });
}
