// El motor: la única parte del juego que habla con la base. Capítulo 13.
//
// El contrato con la vista (§13.3):
//   - La vista le pide cosas al motor y recibe datos planos: objetos, listas,
//     textos y números. Nunca una conexión, una transacción ni un almacén.
//   - El motor responde con lo que hay en la base, no con lo que hay en los
//     archivos: la base es la fuente de verdad de la partida (autor,
//     2026-12-05). modelo.sql y modelo.json solo se leen para crearla, la
//     primera vez que se abre el juego en ese navegador.
//   - Si algo falla, el motor rechaza con un error que se puede enseñar.
//   - El arte no es la partida: si el banco no se puede sincronizar, el
//     juego arranca igual y el motor dice qué faltó (capítulo 14).

import { crearTablas, CATALOGO } from "../almacen/crear-tablas.js";
import { leerCatalogo, auditarBase } from "../almacen/catalogo.js";
import { sincronizarBanco, imagenesDeTablas } from "../almacen/banco.js";
import { cargarSospechosos, sincronizarRetos } from "../almacen/contenido.js";
import { EXPEDIENTE, nuevaMision, viajar, anotar, emitirOrden, estadoDeMision,
         misionEnCurso } from "../partida/mision.js";

export const NOMBRE_BASE = "la-caja-de-los-datos";

const esperar = (peticion) => new Promise((resolver, rechazar) => {
  peticion.onsuccess = () => resolver(peticion.result);
  peticion.onerror = () => rechazar(peticion.error);
});

// Abre la base del juego. Si todavía no tiene catálogo, es la primera vez:
// pide el DDL y el modelo a «cargar» y crea las tablas con su catálogo.
async function abrirBase(fabrica, nombre, cargar) {
  let db = await esperar(fabrica.open(nombre));
  if (!db.objectStoreNames.contains(CATALOGO)) {
    db.close();
    const { ddl, modelo } = await cargar();
    await crearTablas(fabrica, nombre, ddl, [], { modelo });
    db = await esperar(fabrica.open(nombre));
  }
  // El expediente de las partidas (capítulo 15) es un almacén más, fuera de
  // las tablas del modelo. Una base creada antes no lo tiene: se añade con
  // una actualización de versión, la única manera de crear un almacén.
  if (!db.objectStoreNames.contains(EXPEDIENTE)) {
    const version = db.version;
    db.close();
    const p = fabrica.open(nombre, version + 1);
    p.onupgradeneeded = () => p.result.createObjectStore(EXPEDIENTE, { keyPath: "mision_id" });
    db = await esperar(p);
  }
  // Si otra pestaña necesita cambiar la versión de la base, esta conexión se
  // cierra para no bloquearla (IndexedDB, §2.1.1 y §2.7.3).
  db.onversionchange = () => db.close();
  return db;
}

// «fabrica» es indexedDB en el navegador; en las pruebas, una implementación
// en memoria. «cargar» devuelve { ddl, modelo }: en el navegador, los pide al
// servidor; en las pruebas, los lee del disco. «cargarBanco», si se da,
// devuelve las filas del banco de arte (datos/assets.json): se pide en cada
// arranque, porque el banco crece sin tocar el juego (capítulo 14).
// «cargarContenido», si se da, devuelve { sospechosos, retos } para la
// partida (capítulo 15). «azar» y «reloj» se pueden fijar en las pruebas.
export function crearMotor(fabrica, { cargar, cargarBanco, cargarContenido, nombre = NOMBRE_BASE,
                                      azar = Math.random, reloj = () => new Date() }) {
  let db = null;
  let catalogo = null;
  const abierta = async () => {
    db ??= await abrirBase(fabrica, nombre, cargar);
    catalogo ??= await leerCatalogo(db);
    return db;
  };
  const opciones = () => ({ azar, reloj: reloj() });
  return {
    // Primera petición de la vista: qué tablas tiene la base, con qué imagen,
    // y si cumple su modelo. Todo sale de la base: el catálogo y «asset».
    async arrancar() {
      await abierta();
      let banco = { nuevas: 0, rechazadas: [] };
      if (cargarBanco) {
        try { banco = await sincronizarBanco(db, catalogo, await cargarBanco()); }
        catch (e) { banco.rechazadas.push({ ruta: "datos/assets.json", motivo: e.message }); }
      }
      if (cargarContenido) {
        const { sospechosos, retos } = await cargarContenido();
        await cargarSospechosos(db, catalogo, sospechosos);
        await sincronizarRetos(db, catalogo, retos);
      }
      const imagenes = await imagenesDeTablas(db, Object.keys(catalogo));
      const problemas = await auditarBase(db);
      return {
        tablas: Object.values(catalogo).map(t => ({
          nombre: t.nombre,
          descripcion: t.descripcion,
          columnas: t.campos.length,
          imagen: imagenes[t.nombre] ?? null,
        })),
        banco,
        problemas: problemas.length,
        enCurso: await misionEnCurso(db),
      };
    },

    // La partida (capítulo 15). Cada una devuelve el estado de la misión tal
    // como lo ve la vista: datos planos, sin el virus ni las respuestas.
    async nuevaMision() {
      await abierta();
      return estadoDeMision(db, await nuevaMision(db, catalogo, opciones()));
    },
    async verMision(id) {
      await abierta();
      return estadoDeMision(db, id);
    },
    async viajar(id, destino, opcionId) {
      await abierta();
      const viaje = await viajar(db, catalogo, id, destino, opcionId, opciones());
      return { viaje, estado: await estadoDeMision(db, id) };
    },
    async anotar(id, rasgo, valor) {
      await abierta();
      await anotar(db, id, rasgo, valor);
      return estadoDeMision(db, id);
    },
    async emitirOrden(id, ransomwareId) {
      await abierta();
      await emitirOrden(db, catalogo, id, ransomwareId, opciones());
      return estadoDeMision(db, id);
    },
  };
}
