// El punto de entrada: une el motor con las vistas. Capítulos 13 a 16.
//
// Se carga como módulo (<script type="module">) y por eso el juego tiene que
// servirse por http: abierto con doble clic desde el disco, Chromium bloquea
// el módulo (comprobado; la norma lo deja a cada navegador).

import { crearMotor } from "./motor/motor.js";
import { pintarInicio, pintarPie, pintarError } from "./vista/inicio.js";
import { pintarMision, arrastrable } from "./vista/partida.js";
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

// En cada arranque: la versión del modelo, para saber si hay que poner la
// base al día (capítulo 16). Es un archivo pequeño; el modelo entero solo se
// pide si hace falta.
const cargarVersion = () => pedir("../modelo/version.json", "json");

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

// La página no se desplaza nunca: lo hacen sus columnas. Si algo la mueve
// (el navegador al enfocar un campo, por ejemplo), vuelve a su sitio; con la
// página girada en el celular, se iba hacia arriba y rompía la interfaz.
for (const caja of [document.documentElement, document.body])
  caja.addEventListener("scroll", () => { if (caja.scrollTop || caja.scrollLeft) caja.scrollTo(0, 0); });
addEventListener("scroll", () => { if (scrollX || scrollY) scrollTo(0, 0); });
// La pantalla de inicio se desplaza entera (main); la de la misión, por
// columnas, cada una con su arrastre.
arrastrable(raiz, { soloGirada: true, si: () => !raiz.querySelector(".partida") });
const motor = crearMotor(indexedDB, { cargar, cargarVersion, cargarBanco, cargarContenido, azar,
                                      almacenamiento: navigator.storage });
let posiciones = null, imagenes = {}, disenos = {}, actual = null;

const fallo = (error) => pintarError(raiz, error);
const mostrar = (estado, ultimo = null) => {
  actual = estado.id;
  return pintarMision(raiz, estado, { posiciones, imagenes, disenos, ultimo, pausa, acciones });
};
const acciones = {
  alNueva: () => motor.nuevaMision().then(e => mostrar(e), fallo),
  alViajar: (destino, opcion) =>
    motor.viajar(actual, destino, opcion).then(({ viaje, estado }) => mostrar(estado, viaje), fallo),
  alAnotar: (rasgo, valor) => motor.anotar(actual, rasgo, valor).then(e => mostrar(e), fallo),
  alEmitir: (id) => motor.emitirOrden(actual, id).then(e => mostrar(e), fallo),
  alAnular: () => motor.anularOrden(actual).then(e => mostrar(e), fallo),
};

// Exportar: el objeto del motor, escrito como JSON en un archivo que el
// navegador descarga (File API: un Blob y su URL; HTML: el atributo download).
async function exportar() {
  const copia = await motor.exportar();
  const blob = new Blob([JSON.stringify(copia, null, 2)], { type: "application/json" });
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(blob);
  enlace.download = `partidas-${copia.exportado.slice(0, 10)}.json`;
  enlace.click();
  URL.revokeObjectURL(enlace.href);
}

// Importar sustituye las partidas de este navegador: se pregunta antes.
async function importar(archivo) {
  if (!confirm("Importar sustituye las partidas de este navegador por las del archivo. ¿Seguir?")) return;
  let aviso;
  try {
    const r = await motor.importar(JSON.parse(await archivo.text()));
    aviso = `Importadas ${r.cuenta.mision} misiones y ${r.cuenta.viaje} viajes.`;
  } catch (e) {
    aviso = `No se importó nada: ${e.message}`;
  }
  await inicio(aviso);
}

async function inicio(aviso = null) {
  const datos = await motor.arrancar();
  imagenes = Object.fromEntries(datos.tablas.filter(t => t.imagen).map(t => [t.nombre, t.imagen]));
  disenos = Object.fromEntries(datos.tablas.map(t => [t.nombre, t]));
  posiciones ??= await pedir("../modelo/mapa.json", "json");
  pintarPie(document.querySelector("footer"), datos.persistente);
  pintarInicio(raiz, datos, {
    alNueva: acciones.alNueva,
    alContinuar: (id) => motor.verMision(id).then(e => mostrar(e), fallo),
    alExportar: () => exportar().catch(fallo),
    alImportar: (archivo) => importar(archivo).catch(fallo),
  }, aviso);
}

inicio().catch(fallo);
