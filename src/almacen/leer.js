// Leer una fila por su clave primaria. Capítulo 8.
//
// En IndexedDB toda lectura va dentro de una transacción, aunque sea de un
// solo registro. Esta es de solo lectura ("readonly"): varias pueden ir a la
// vez sobre el mismo almacén. Devuelve la fila, o undefined si no existe.

export function leerFila(db, tabla, clave) {
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(tabla, "readonly");
    const peticion = tx.objectStore(tabla).get(clave);
    peticion.onsuccess = () => resolver(peticion.result);
    peticion.onerror = () => rechazar(peticion.error);
  });
}
