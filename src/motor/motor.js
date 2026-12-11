// El motor: la única parte del juego que habla con la base. Capítulo 13.
//
// El contrato con la vista (§13.3):
//   - La vista le pide cosas al motor y recibe datos planos: objetos, listas,
//     textos y números. Nunca una conexión, una transacción ni un almacén.
//   - El motor responde con lo que hay en la base, no con lo que hay en los
//     archivos: la base es la fuente de verdad de la partida.
//     modelo.sql y modelo.json solo se leen para crearla, la
//     primera vez que se abre el juego en ese navegador, o para ponerla al
//     día si el modelo tiene una versión más nueva (capítulo 16).
//   - Si algo falla, el motor rechaza con un error que se puede enseñar.
//   - El arte no es la partida: si el banco no se puede sincronizar, el
//     juego arranca igual y el motor dice qué faltó (capítulo 14).

import { crearTablas, CATALOGO } from "../almacen/crear-tablas.js";
import { leerCatalogo, leerVersion, auditarBase } from "../almacen/catalogo.js";
import { migrarBase } from "../almacen/migrar.js";
import { exportarPartidas, importarPartidas } from "../almacen/copia.js";
import { sincronizarBanco, imagenesDeTablas } from "../almacen/banco.js";
import { cargarSospechosos, sincronizarRetos } from "../almacen/contenido.js";
import { EXPEDIENTE, nuevaMision, viajar, anotar, emitirOrden, anularOrden, estadoDeMision,
         misionEnCurso } from "../partida/mision.js";

export const NOMBRE_BASE = "la-caja-de-los-datos";

// El almacenamiento persistente (capítulo 16). «almacenamiento» es
// navigator.storage en el navegador; null si no está, y entonces el juego no
// sabe ni puede pedir nada. Cada navegador decide si concede persist().
async function persistente(almacenamiento) {
  return almacenamiento?.persisted ? almacenamiento.persisted() : null;
}
async function pedirPersistencia(almacenamiento) {
  if (!almacenamiento?.persist) return null;
  return (await almacenamiento.persisted()) || almacenamiento.persist();
}

const contar = (db, almacen) => new Promise((ok, mal) => {
  const p = db.transaction(almacen).objectStore(almacen).count();
  p.onsuccess = () => ok(p.result);
  p.onerror = () => mal(p.error);
});

const esperar = (peticion) => new Promise((resolver, rechazar) => {
  peticion.onsuccess = () => resolver(peticion.result);
  peticion.onerror = () => rechazar(peticion.error);
});

// Abre la base del juego. Si todavía no tiene catálogo, es la primera vez:
// pide el DDL y el modelo a «cargar» y crea las tablas con su catálogo.
// Si «cargarVersion» dice que el modelo es más nuevo que la base, también
// los pide, y pone la base al día antes de usarla (capítulo 16). Si no, el
// modelo no se vuelve a leer: la base es la fuente de verdad (capítulo 13).
async function abrirBase(fabrica, nombre, cargar, cargarVersion) {
  let db = await esperar(fabrica.open(nombre));
  const version = cargarVersion ? (await cargarVersion()).version : undefined;
  let migracion = null;
  if (!db.objectStoreNames.contains(CATALOGO)) {
    db.close();
    const { ddl, modelo } = await cargar();
    await crearTablas(fabrica, nombre, ddl, [], { modelo, versionModelo: version });
    db = await esperar(fabrica.open(nombre));
  } else if (version !== undefined && await leerVersion(db) < version) {
    db.close();
    const { ddl, modelo } = await cargar();
    const propios = { [EXPEDIENTE]: { keyPath: "mision_id" } };
    migracion = await migrarBase(fabrica, nombre,
                                 { ddl, modelo, version, propios });
    db = await esperar(fabrica.open(nombre));
  }
  // El expediente de las partidas (capítulo 15) es un almacén más, fuera de
  // las tablas del modelo. Una base creada antes no lo tiene: se añade con
  // una actualización de versión, la única manera de crear un almacén.
  if (!db.objectStoreNames.contains(EXPEDIENTE)) {
    const versionBase = db.version;
    db.close();
    const p = fabrica.open(nombre, versionBase + 1);
    p.onupgradeneeded = () => p.result.createObjectStore(EXPEDIENTE, { keyPath: "mision_id" });
    db = await esperar(p);
  }
  // Si otra pestaña necesita cambiar la versión de la base, esta conexión se
  // cierra para no bloquearla (IndexedDB, §2.1.1 y §2.7.3).
  db.onversionchange = () => db.close();
  return { db, migracion };
}

// «fabrica» es indexedDB en el navegador; en las pruebas, una implementación
// en memoria. «cargar» devuelve { ddl, modelo }: en el navegador, los pide al
// servidor; en las pruebas, los lee del disco. «cargarBanco», si se da,
// devuelve las filas del banco de arte (datos/assets.json): se pide en cada
// arranque, porque el banco crece sin tocar el juego (capítulo 14).
// «cargarContenido», si se da, devuelve { sospechosos, retos } para la
// partida (capítulo 15). «cargarVersion», si se da, devuelve { version } del
// modelo, en cada arranque; «almacenamiento» es navigator.storage (capítulo
// 16). «azar» y «reloj» se pueden fijar en las pruebas.
export function crearMotor(fabrica, { cargar, cargarVersion, cargarBanco, cargarContenido,
                                      almacenamiento, nombre = NOMBRE_BASE,
                                      azar = Math.random, reloj = () => new Date() }) {
  let db = null;
  let catalogo = null;
  let migracion = null;
  const abierta = async () => {
    if (!db) ({ db, migracion } = await abrirBase(fabrica, nombre, cargar, cargarVersion));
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
          // El diseño, para enseñarlo al pulsar la tabla en el mapa: copias,
          // para que la vista no pueda tocar el catálogo.
          campos: t.campos.map(c => ({ ...c })),
          relaciones: (t.relaciones ?? []).map(r => ({ ...r })),
          imagen: imagenes[t.nombre] ?? null,
        })),
        banco,
        problemas: problemas.length,
        // Los primeros, para enseñarlos: el número solo no dice qué falla.
        detalles: problemas.slice(0, 5),
        migracion,
        persistente: await persistente(almacenamiento),
        enCurso: await misionEnCurso(db),
      };
    },

    // La partida (capítulo 15). Cada una devuelve el estado de la misión tal
    // como lo ve la vista: datos planos, sin el virus ni las respuestas.
    // Al empezar la primera misión, el juego pide que el navegador no borre
    // su base (decisión del autor, 2026-12-08): es cuando hay algo que perder.
    async nuevaMision() {
      await abierta();
      const primera = (await contar(db, "mision")) === 0;
      const id = await nuevaMision(db, catalogo, opciones());
      const persistencia = primera ? await pedirPersistencia(almacenamiento) : undefined;
      return { ...(await estadoDeMision(db, id)), persistencia };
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
    // Las copias (capítulo 16): un objeto que se puede escribir en un
    // archivo JSON, y su vuelta. Importar sustituye las partidas.
    async exportar() {
      await abierta();
      return exportarPartidas(db, { version: await leerVersion(db), reloj: reloj() });
    },
    async importar(datos) {
      await abierta();
      const cuenta = await importarPartidas(db, catalogo, datos, { version: await leerVersion(db) });
      const problemas = await auditarBase(db);
      return { cuenta, problemas: problemas.length, enCurso: await misionEnCurso(db) };
    },
    async emitirOrden(id, ransomwareId) {
      await abierta();
      await emitirOrden(db, catalogo, id, ransomwareId, opciones());
      return estadoDeMision(db, id);
    },
    async anularOrden(id) {
      await abierta();
      await anularOrden(db, id);
      return estadoDeMision(db, id);
    },
  };
}
