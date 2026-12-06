// El punto de entrada: une el motor con las vistas. Capítulos 13 a 15.
//
// Se carga como módulo (<script type="module">) y por eso el juego tiene que
// servirse por http: abierto con doble clic desde el disco, Chromium bloquea
// el módulo (comprobado; la norma lo deja a cada navegador).

import { crearMotor } from "./motor/motor.js";
import { pintarInicio, pintarError } from "./vista/inicio.js";
import { pintarMision } from "./vista/partida.js";
import { conSemilla } from "./partida/azar.js";

async function pedir(ruta, como) {
  const respuesta = await fetch(new URL(ruta, import.meta.url));
  if (!respuesta.ok) throw new Error(`no se pudo leer ${ruta} (${respuesta.status})`);
  return respuesta[como]();
}

// Solo se llama la primera vez, para crear la base.
async function cargar() {
  const [ddl, modelo] = await Promise.all([
    pedir("../modelo/modelo.sql", "text"),
    pedir("../modelo/modelo.json", "json"),
  ]);
  return { ddl, modelo };
}

// En cada arranque: el banco de arte crece sin tocar el juego (capítulo 14).
const cargarBanco = () => pedir("../datos/assets.json", "json");

// En cada arranque: sospechosos y retos de la partida (capítulo 15).
const cargarContenido = async () => ({
  sospechosos: await pedir("../datos/sospechosos.json", "json"),
  retos: (await pedir("../datos/retos.json", "json")).retos,
});

// En la dirección: ?rapido quita las pausas de las animaciones, y ?semilla=N
// fija el azar (la misma semilla, la misma partida): para las comprobaciones
// y para las capturas del libro.
const parametros = new URLSearchParams(location.search);
const semilla = parametros.get("semilla");
const azar = semilla === null ? Math.random : conSemilla(Number(semilla));
const pausa = parametros.has("rapido") ? 0 : 300;

const raiz = document.querySelector("main");
const motor = crearMotor(indexedDB, { cargar, cargarBanco, cargarContenido, azar });
let posiciones = null, imagenes = {}, actual = null;

const fallo = (error) => pintarError(raiz, error);
const mostrar = (estado, ultimo = null) => {
  actual = estado.id;
  return pintarMision(raiz, estado, { posiciones, imagenes, ultimo, pausa, acciones });
};
const acciones = {
  alNueva: () => motor.nuevaMision().then(e => mostrar(e), fallo),
  alViajar: (destino, opcion) =>
    motor.viajar(actual, destino, opcion).then(({ viaje, estado }) => mostrar(estado, viaje), fallo),
  alAnotar: (rasgo, valor) => motor.anotar(actual, rasgo, valor).then(e => mostrar(e), fallo),
  alEmitir: (id) => motor.emitirOrden(actual, id).then(e => mostrar(e), fallo),
};

motor.arrancar().then(async (datos) => {
  imagenes = Object.fromEntries(datos.tablas.filter(t => t.imagen).map(t => [t.nombre, t.imagen]));
  posiciones = await pedir("../modelo/mapa.json", "json");
  pintarInicio(raiz, datos, {
    alNueva: acciones.alNueva,
    alContinuar: (id) => motor.verMision(id).then(e => mostrar(e), fallo),
  });
}, fallo);
