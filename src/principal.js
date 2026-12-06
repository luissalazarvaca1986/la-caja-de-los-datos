// El punto de entrada: une el motor con la vista. Capítulo 13.
//
// Se carga como módulo (<script type="module">) y por eso el juego tiene que
// servirse por http: abierto con doble clic desde el disco, Chromium bloquea
// el módulo (comprobado; la norma lo deja a cada navegador).

import { crearMotor } from "./motor/motor.js";
import { pintarInicio, pintarError } from "./vista/inicio.js";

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

const raiz = document.querySelector("main");
const motor = crearMotor(indexedDB, { cargar, cargarBanco });
motor.arrancar().then(
  (datos) => pintarInicio(raiz, datos),
  (error) => pintarError(raiz, error),
);
