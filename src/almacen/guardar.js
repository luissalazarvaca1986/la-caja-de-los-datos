// Guardar una fila haciendo cumplir lo que declara el CREATE TABLE.
//
// IndexedDB guardaría cualquier objeto. Antes de dárselo, el juego comprueba
// la fila contra la definición de su tabla:
//   - que no trae columnas que la tabla no tiene;
//   - que cada valor cabe en su tipo y su longitud (sql/tipos.js);
//   - que la columna que falta toma su DEFAULT, y si no tiene, NULL;
//   - que ninguna columna NOT NULL (ni la clave primaria) queda en NULL.
// UNIQUE y la clave primaria repetida los vigila IndexedDB: la clave del
// almacén no admite duplicados y cada columna UNIQUE tiene un índice único
// (almacen/crear-tablas.js). Capítulo 5.
//
// Y las referencias (almacen/referencias.js, capítulo 6): que cada clave
// foránea señale a una fila que existe, y que cada columna que nombra una
// tabla nombre una del modelo. La clave primaria entera que no viene la pone
// el generador de claves de IndexedDB.

import { comprobarValor, evaluarOmision, ErrorDato } from "../sql/tipos.js";
import { comprobarNombresDeTabla, buscarHuerfano } from "./referencias.js";

const ENTEROS = new Set(["INTEGER", "SMALLINT"]);

// Devuelve la fila tal como se guardará, o lanza ErrorDato.
// Como en SQL, el DEFAULT se aplica a la columna que no viene; una columna
// que viene con null explícito se queda en NULL.
export function prepararFila(tabla, fila, reloj = new Date()) {
  const conocidas = new Set(tabla.campos.map(c => c.nombre));
  for (const nombre of Object.keys(fila))
    if (!conocidas.has(nombre))
      throw new ErrorDato(`La tabla «${tabla.nombre}» no tiene «${nombre}»`);

  const lista = {};
  for (const campo of tabla.campos) {
    const donde = `${tabla.nombre}.${campo.nombre}`;
    let valor = fila[campo.nombre];
    if (valor === undefined && campo.pk && ENTEROS.has(campo.tipo))
      continue;                              // la pone el generador de claves
    if (valor === undefined)                 // no viene: DEFAULT o NULL
      valor = campo.omision !== undefined
        ? evaluarOmision(campo.omision, reloj)
        : null;
    if (valor === null) {
      if (campo.pk || campo.obligatorio)
        throw new ErrorDato(`${donde} es NOT NULL y no tiene valor`);
      lista[campo.nombre] = null;
    } else {
      lista[campo.nombre] = comprobarValor(campo.tipo, valor, donde);
    }
  }
  return lista;
}

// Guarda una fila nueva en la base «db» (abierta). Devuelve la fila guardada,
// con su clave primaria. «modelo» es modelo.json: hace falta para saber qué
// columnas nombran tablas.
// Usa add, no put: add falla si la clave primaria ya existe, en vez de
// sobrescribir la fila que había. Las claves foráneas se comprueban en la
// misma transacción que guarda, para que nadie borre la fila señalada entre
// la comprobación y la escritura. Es async para que un ErrorDato de
// prepararFila llegue también como promesa rechazada.
export async function guardarFila(db, tabla, fila, { modelo, reloj = new Date() } = {}) {
  if (!modelo) throw new Error("guardarFila necesita el modelo");
  const lista = prepararFila(tabla, fila, reloj);
  comprobarNombresDeTabla(modelo, tabla, lista);
  const almacenes = [...new Set([tabla.nombre, ...tabla.relaciones.map(r => r.tabla)])];
  return new Promise((resolver, rechazar) => {
    const tx = db.transaction(almacenes, "readwrite");
    tx.oncomplete = () => resolver(lista);
    // El error está en la petición que falló: tx.error no se rellena hasta
    // que la transacción se aborta, después de este evento (capítulo 8).
    tx.onerror = (e) => rechazar(e.target.error ?? tx.error);
    buscarHuerfano(tx, tabla, lista, (falta) => {
      if (falta) {
        tx.onabort = () => rechazar(new ErrorDato(falta));
        return tx.abort();
      }
      const peticion = tx.objectStore(tabla.nombre).add(lista);
      peticion.onsuccess = () => {
        const pk = tabla.campos.find(c => c.pk).nombre;
        lista[pk] = peticion.result;       // la que trajo la fila o la generada
      };
      peticion.onerror = (evento) => {
        evento.preventDefault();           // que el error no aborte nada más que esta escritura
        const e = peticion.error;
        rechazar(e && e.name === "ConstraintError"
          ? new ErrorDato(`${tabla.nombre}: la fila repite la clave primaria, una columna UNIQUE o un índice único`)
          : e);
      };
    });
  });
}
