#!/usr/bin/env node
// Genera modelo/modelo.sql (las sentencias CREATE TABLE) a partir de
// modelo/modelo.json.
//
//   node tools/ddl.mjs           -> escribe modelo/modelo.sql
//   node tools/ddl.mjs --stdout  -> lo imprime
//
// El JSON es la única fuente: el .sql no se edita a mano, se regenera.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { generarDDL } from "../src/sql/ddl.js";

const raiz = new URL("../", import.meta.url);
const modelo = JSON.parse(readFileSync(new URL("modelo/modelo.json", raiz), "utf8"));
const cabecera = "-- Generado por tools/ddl.mjs desde modelo/modelo.json. No editar a mano.\n\n";
const ddl = cabecera + generarDDL(modelo);

if (process.argv.includes("--stdout")) process.stdout.write(ddl);
else {
  const salida = new URL("modelo/modelo.sql", raiz);
  writeFileSync(salida, ddl);
  console.log("Generado:", fileURLToPath(salida).replace(fileURLToPath(raiz), ""));
}
