// El banco de arte en la base. Capítulo 14.
//
// Las imágenes son archivos (assets/); la tabla «asset» los cataloga: ruta,
// tipo, medidas y, si ilustra una tabla del mapa, cuál. El catálogo viene de
// datos/assets.json, que genera tools/banco.py a partir de los archivos.
//
// Sincronizar (decisión del autor, 2026-12-06): en cada arranque se añaden
// las filas cuya ruta no está todavía en la base. Nunca se borra ni se cambia
// una fila que ya está: otras tablas pueden señalarla (escena.asset_id).

import { guardarFila } from "./guardar.js";

const pedir = (peticion) => new Promise((resolver, rechazar) => {
  peticion.onsuccess = () => resolver(peticion.result);
  peticion.onerror = () => rechazar(peticion.error);
});

// Devuelve { nuevas, rechazadas }: cuántas filas añadió y cuáles no pudo
// añadir, con el motivo. Cada fila va en su propia transacción, con las
// comprobaciones de guardarFila (tipos, longitudes, nombre de tabla, UNIQUE):
// una fila que falla no impide las demás, y la siguiente vez se reintenta.
export async function sincronizarBanco(db, catalogo, filas) {
  const guardadas = await pedir(db.transaction("asset", "readonly")
    .objectStore("asset").getAll());
  const presentes = new Set(guardadas.map(f => f.ruta));
  let nuevas = 0;
  const rechazadas = [];
  for (const fila of filas) {
    if (presentes.has(fila.ruta)) continue;
    try {
      await guardarFila(db, catalogo.asset, fila, { modelo: catalogo });
      presentes.add(fila.ruta);
      nuevas++;
    } catch (e) {
      rechazadas.push({ ruta: fila.ruta, motivo: e.message || e.name });
    }
  }
  return { nuevas, rechazadas };
}

// La imagen de cada tabla, por el índice único de asset.tabla (capítulo 12:
// si una función busca por una columna, va por su índice). Devuelve
// { tabla: { ruta, ancho, alto } }, solo con las tablas que tienen imagen.
export async function imagenesDeTablas(db, nombres) {
  const indice = db.transaction("asset", "readonly")
    .objectStore("asset").index("tabla");
  const filas = await Promise.all(nombres.map(n => pedir(indice.get(n))));
  const imagenes = {};
  filas.forEach((f, i) => {
    if (f) imagenes[nombres[i]] = { ruta: f.ruta, ancho: f.ancho, alto: f.alto };
  });
  return imagenes;
}
