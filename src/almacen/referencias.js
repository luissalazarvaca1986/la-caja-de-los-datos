// Las referencias de una fila, hechas cumplir al guardar. Capítulo 6.
//
// Dos clases de referencia, y ninguna la vigila IndexedDB:
//   - Las claves foráneas (REFERENCES del CREATE TABLE): el valor tiene que
//     ser la clave primaria de una fila que exista en la otra tabla.
//   - Los nombres de tabla (viaje.tabla_origen, viaje.tabla_destino,
//     proteccion.tabla): textos que nombran una tabla del modelo. No señalan
//     a una fila, sino a una entrada de modelo.json, así que ningún
//     REFERENCES puede expresarlos. El modelo los marca con «nombranTablas».

import { ErrorDato } from "../sql/tipos.js";

// Que cada columna que nombra una tabla nombre una que el modelo tiene.
export function comprobarNombresDeTabla(modelo, tabla, fila) {
  for (const campo of modelo[tabla.nombre]?.nombranTablas ?? []) {
    const valor = fila[campo];
    if (valor === null || valor === undefined) continue;
    if (!Object.hasOwn(modelo, valor))
      throw new ErrorDato(
        `${tabla.nombre}.${campo} = «${valor}»: el modelo no tiene esa tabla`);
  }
}

// Integridad referencial. Pregunta, dentro de la transacción «tx», si cada
// clave foránea con valor señala a una fila que existe. Una clave foránea en
// NULL no se comprueba, como en SQL (en el modelo no hay ninguna: todas son
// NOT NULL). Llama a «listo» con la primera falta encontrada, o con null.
// Va con callbacks y no con promesas para que la transacción siga activa
// cuando haya que guardar.
export function buscarHuerfano(tx, tabla, fila, listo) {
  const conValor = tabla.relaciones.filter(
    r => fila[r.campo] !== null && fila[r.campo] !== undefined);
  if (conValor.length === 0) return listo(null);
  let pendientes = conValor.length;
  let falta = null;
  for (const r of conValor) {
    const valor = fila[r.campo];
    const peticion = tx.objectStore(r.tabla).count(valor);
    peticion.onsuccess = () => {
      if (peticion.result === 0 && falta === null)
        falta = `${tabla.nombre}.${r.campo} = ${valor}: no hay ninguna `
              + `fila de «${r.tabla}» con ese ${r.campoDestino}`;
      if (--pendientes === 0) listo(falta);
    };
  }
}
