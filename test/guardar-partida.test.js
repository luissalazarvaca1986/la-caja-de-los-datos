// Pruebas del capítulo 16: que la partida sobreviva.
//
// La versión del modelo, la migración de una base vieja, el almacenamiento
// persistente y la copia de las partidas. Cada guardia con su contraejemplo
// (lección 29): la migración que no puede hacerse deja la base como estaba;
// el archivo con una fila mala no deja rastro; y las claves generadas de
// verdad cambian entre dos bases, así que traducirlas hace falta.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
globalThis.IDBKeyRange ??= IDBKeyRange;

import { crearMotor } from "../src/motor/motor.js";
import { crearTablas } from "../src/almacen/crear-tablas.js";
import { leerCatalogo, leerVersion, auditarBase } from "../src/almacen/catalogo.js";
import { generarDDL } from "../src/sql/ddl.js";
import { conSemilla } from "../src/partida/azar.js";

const leer = (r) => readFileSync(new URL(r, import.meta.url), "utf8");
const textoModelo = leer("../modelo/modelo.json");
const modelo = JSON.parse(textoModelo);
const ddl = leer("../modelo/modelo.sql");
const { version, huella } = JSON.parse(leer("../modelo/version.json"));
const sospechosos = JSON.parse(leer("../datos/sospechosos.json"));
const retos = JSON.parse(leer("../datos/retos.json")).retos;
const NOMBRE = "la-caja-de-los-datos";
const sha256 = (texto) => createHash("sha256").update(texto).digest("hex");

const abrir = (fabrica) => new Promise((ok, mal) => {
  const p = fabrica.open(NOMBRE);
  p.onsuccess = () => ok(p.result);
  p.onerror = () => mal(p.error);
});
const todas = (db, al) => new Promise((ok) => {
  const p = db.transaction(al).objectStore(al).getAll();
  p.onsuccess = () => ok(p.result);
});

// Un motor como el del navegador, con contadores de lo que pide.
function motor(fabrica, { semilla = 1, retosEnOrden = retos, almacenamiento } = {}) {
  const pedidos = { modelo: 0, version: 0 };
  const m = crearMotor(fabrica, {
    cargar: async () => { pedidos.modelo++; return { ddl, modelo }; },
    cargarVersion: async () => { pedidos.version++; return { version }; },
    cargarContenido: async () => ({ sospechosos, retos: retosEnOrden }),
    almacenamiento,
    azar: conSemilla(semilla),
    reloj: () => new Date(2026, 11, 8, 12, 0, 0),
  });
  return { m, pedidos };
}

// Una base como la dejó el juego en un capítulo anterior: su modelo de
// entonces, sin versión en el catálogo y sin expediente.
async function baseVieja(capitulo) {
  const viejo = JSON.parse(leer(`./datos/modelo-cap${capitulo}.json`));
  const fabrica = new IDBFactory();
  await crearTablas(fabrica, NOMBRE, generarDDL(viejo), [], { modelo: viejo });
  return fabrica;
}

// Juega unos viajes, siempre al destino correcto y con la opción correcta.
async function jugar(m, viajes) {
  let e = await m.nuevaMision();
  for (let i = 0; i < viajes && !e.final; i++) {
    const destino = e.pendiente.destinos[0];
    const opcion = e.pendiente.reto.opciones[0].id;
    e = (await m.viajar(e.id, destino, opcion)).estado;
  }
  return e;
}

// El estado tal como lo ve el jugador, sin los ids de las opciones, que
// dependen de la base.
const sinIds = (e) => e && ({ ...e, pendiente: e.pendiente && {
  ...e.pendiente, reto: { ...e.pendiente.reto, opciones: e.pendiente.reto.opciones.map(o => o.texto) } } });

// --- La versión del modelo ------------------------------------------------------

test("version.json lleva la huella de modelo.json: cambiar el modelo obliga a subir la versión", () => {
  assert.equal(sha256(textoModelo), huella,
    "modelo.json cambió: sube «version» en modelo/version.json y pon su huella nueva");
  // Contraejemplo: un solo carácter distinto da otra huella.
  assert.notEqual(sha256(textoModelo.replace("VARCHAR(30)", "VARCHAR(31)")), huella);
});

test("una base nueva nace con la versión del modelo, y al volver no se lee el modelo", async () => {
  const fabrica = new IDBFactory();
  const a = motor(fabrica);
  const d = await a.m.arrancar();
  assert.equal(d.migracion, null);
  assert.equal(a.pedidos.modelo, 1);
  const db = await abrir(fabrica);
  assert.equal(await leerVersion(db), version);
  db.close();
  const b = motor(fabrica);
  await b.m.arrancar();
  assert.equal(b.pedidos.version, 1);
  assert.equal(b.pedidos.modelo, 0, "con la misma versión, el modelo no se vuelve a leer");
});

// --- La migración ------------------------------------------------------------------

test("una base del capítulo 12 se pone al día al arrancar, y se puede jugar", async () => {
  const fabrica = await baseVieja(12);
  const db0 = await abrir(fabrica);
  assert.equal(await leerVersion(db0), 0);
  assert.ok(!(await leerCatalogo(db0)).mision.campos.some(c => c.nombre === "tabla_virus"));
  db0.close();

  const { m } = motor(fabrica);
  const d = await m.arrancar();
  assert.deepEqual(d.migracion.de, 0);
  assert.deepEqual(d.migracion.a, version);
  for (const cambio of ["índice nuevo: pista.pista_viaje", "índice nuevo: asset.tabla",
                        "almacén nuevo: @expediente", "columna nueva: viaje.tabla_virus",
                        "columna nueva: asset.tabla"])
    assert.ok(d.migracion.cambios.includes(cambio), cambio);
  assert.equal(d.problemas, 0, JSON.stringify(d.detalles));

  const db = await abrir(fabrica);
  assert.deepEqual(await leerCatalogo(db), modelo, "el catálogo es el del modelo actual");
  db.close();
  const e = await jugar(m, 3);
  assert.equal(e.viajes.usados, 3);
});

test("contraejemplo: con viajes guardados no hay valor para viaje.tabla_virus, y la base no se toca", async () => {
  const fabrica = await baseVieja(14);
  const db = await abrir(fabrica);
  // Filas puestas a mano, como si alguien hubiera jugado con aquel modelo.
  await new Promise((ok, mal) => {
    const tx = db.transaction(["analista", "ransomware", "familia", "vector_entrada", "lenguaje",
                               "moneda_rescate", "mision", "viaje"], "readwrite");
    for (const t of ["familia", "vector_entrada", "lenguaje", "moneda_rescate"])
      tx.objectStore(t).add(sospechosos[t][0]);
    tx.objectStore("ransomware").add(sospechosos.ransomware[0]);
    tx.objectStore("analista").add({ id: 1, alias: "Analista", fecha_alta: "2026-12-06" });
    tx.objectStore("mision").add({ id: 1, analista_id: 1, ransomware_id: 1, inicio: "2026-12-06 10:00:00",
                                    fin: null, viajes_usados: 1, resultado: null });
    tx.objectStore("viaje").add({ id: 1, mision_id: 1, numero: 1, tabla_origen: "analista",
                                   tabla_destino: "mision", acertado: true });
    tx.oncomplete = ok; tx.onerror = () => mal(tx.error);
  });
  const versionIdb = db.version;
  db.close();

  await assert.rejects(motor(fabrica).m.arrancar(),
    { name: "ErrorMigracion", message: /viaje\.tabla_virus es nueva, NOT NULL y sin DEFAULT/ });

  const despues = await abrir(fabrica);
  assert.equal(despues.version, versionIdb, "la actualización se abortó entera");
  assert.equal(await leerVersion(despues), 0);
  assert.ok(!despues.objectStoreNames.contains("@expediente"));
  assert.ok(!despues.transaction("pista").objectStore("pista").indexNames.contains("pista_viaje"));
  assert.deepEqual((await todas(despues, "viaje"))[0].tabla_virus, undefined);
  despues.close();
});

test("una columna nueva que admite nulos se rellena con NULL, y la auditoría lo da por bueno", async () => {
  const fabrica = await baseVieja(14);
  const db = await abrir(fabrica);
  await new Promise((ok) => {
    const tx = db.transaction(["analista", "ransomware", "familia", "vector_entrada", "lenguaje",
                               "moneda_rescate", "mision"], "readwrite");
    for (const t of ["familia", "vector_entrada", "lenguaje", "moneda_rescate"])
      tx.objectStore(t).add(sospechosos[t][0]);
    tx.objectStore("ransomware").add(sospechosos.ransomware[0]);
    tx.objectStore("analista").add({ id: 1, alias: "Analista", fecha_alta: "2026-12-06" });
    tx.objectStore("mision").add({ id: 1, analista_id: 1, ransomware_id: 1, inicio: "2026-12-06 10:00:00",
                                    fin: null, viajes_usados: 0, resultado: null });
    tx.oncomplete = ok;
  });
  db.close();
  // Sin migrar, la auditoría con el catálogo nuevo vería la columna que falta.
  const d = await motor(fabrica).m.arrancar();
  assert.ok(d.migracion.cambios.includes("mision: 1 filas puestas al día"));
  const db2 = await abrir(fabrica);
  assert.equal((await todas(db2, "mision"))[0].tabla_virus, null);
  assert.deepEqual(await auditarBase(db2), []);
  db2.close();
});

// --- El almacenamiento persistente ----------------------------------------------

function almacenamientoFalso({ concede = true, ya = false } = {}) {
  const a = { pedidas: 0, persistente: ya };
  a.persisted = async () => a.persistente;
  a.persist = async () => { a.pedidas++; a.persistente = concede; return concede; };
  return a;
}

test("se pide almacenamiento persistente al empezar la primera misión, y solo entonces", async () => {
  const alm = almacenamientoFalso();
  const { m } = motor(new IDBFactory(), { almacenamiento: alm });
  assert.equal((await m.arrancar()).persistente, false);
  assert.equal(alm.pedidas, 0, "arrancar no lo pide");
  assert.equal((await m.nuevaMision()).persistencia, true);
  assert.equal(alm.pedidas, 1);
  assert.equal((await m.nuevaMision()).persistencia, undefined);
  assert.equal(alm.pedidas, 1, "la segunda misión no lo vuelve a pedir");
});

test("si el navegador lo niega, o ya lo concedió, o no lo sabe, el juego sigue", async () => {
  const primera = async (almacenamiento) => {
    const { m } = motor(new IDBFactory(), { almacenamiento });
    await m.arrancar();
    return (await m.nuevaMision()).persistencia;
  };
  assert.equal(await primera(almacenamientoFalso({ concede: false })), false);
  const ya = almacenamientoFalso({ ya: true });
  assert.equal(await primera(ya), true);
  assert.equal(ya.pedidas, 0, "si ya es persistente, no se pide");
  const { m } = motor(new IDBFactory());
  assert.equal((await m.arrancar()).persistente, null);
  assert.equal((await m.nuevaMision()).persistencia, null);
});

// --- Exportar e importar -------------------------------------------------------

test("exportar e importar: la partida sigue igual en otra base, aunque sus ids de retos sean otros", async () => {
  const a = motor(new IDBFactory()).m;
  await a.arrancar();
  const e = await jugar(a, 3);
  const archivo = JSON.parse(JSON.stringify(await a.exportar()));   // lo que viaja en el archivo
  assert.equal(archivo.modelo, version);
  assert.equal(archivo.tablas.viaje.length, 3);

  // Otra base que cargó los retos en otro orden: los mismos textos, otros ids.
  const fb = new IDBFactory();
  const b = motor(fb, { retosEnOrden: [...retos].reverse() }).m;
  await b.arrancar();
  const ida = archivo.tablas.respuesta[0].opcion_id;
  const texto = archivo.contenido.opciones[ida].texto;
  const db = await abrir(fb);
  const enB = (await todas(db, "opcion")).find(o => o.texto === texto);
  db.close();
  assert.notEqual(enB.id, ida, "los ids de las opciones son otros: traducirlos hace falta");

  const r = await b.importar(archivo);
  assert.equal(r.problemas, 0);
  assert.equal(r.cuenta.viaje, 3);
  assert.equal(r.enCurso, e.id);
  assert.deepEqual(sinIds(await b.verMision(e.id)), sinIds(e));
  // Cada respuesta señala, en la otra base, a la opción con el mismo texto.
  // Sin traducir, el id viejo existe allí y es otra opción: nada falla y la
  // partida queda mal sin que se vea en pantalla.
  const dbb = await abrir(fb);
  const opcionesB = new Map((await todas(dbb, "opcion")).map(o => [o.id, o.texto]));
  const respuestasB = await todas(dbb, "respuesta");
  dbb.close();
  assert.equal(respuestasB.length, archivo.tablas.respuesta.length);
  respuestasB.forEach((rb, i) => assert.equal(opcionesB.get(rb.opcion_id),
    archivo.contenido.opciones[archivo.tablas.respuesta[i].opcion_id].texto));
  // Y se sigue jugando desde donde estaba.
  const opcion = (await b.verMision(e.id)).pendiente.reto.opciones[0].id;
  const destino = (await b.verMision(e.id)).pendiente.destinos[0];
  assert.equal((await b.viajar(e.id, destino, opcion)).estado.viajes.usados, 4);
});

test("contraejemplo: un archivo con una fila mala no entra, y las partidas de antes siguen", async () => {
  const a = motor(new IDBFactory()).m;
  await a.arrancar();
  await jugar(a, 2);
  const bueno = JSON.parse(JSON.stringify(await a.exportar()));

  const fb = new IDBFactory();
  const b = motor(fb, { semilla: 9 }).m;
  await b.arrancar();
  const suya = await jugar(b, 1);
  const malo = structuredClone(bueno);
  malo.tablas.viaje[1].tabla_destino = "no_existe";
  await assert.rejects(b.importar(malo), /el modelo no tiene esa tabla/);
  assert.deepEqual(await b.verMision(suya.id), suya, "la misión de antes, intacta");

  const huerfano = structuredClone(bueno);
  huerfano.tablas.viaje.push({ ...huerfano.tablas.viaje[0], id: 99, mision_id: 42 });
  await assert.rejects(b.importar(huerfano), /viaje\.mision_id = 42/);
  const otraVersion = { ...bueno, modelo: version + 1 };
  await assert.rejects(b.importar(otraVersion), /versión/);
  const repetido = structuredClone(bueno);
  repetido.tablas.analista.push({ ...repetido.tablas.analista[0], id: 98 });
  await assert.rejects(b.importar(repetido), { name: "ConstraintError" });   // alias UNIQUE: lo dice IndexedDB
  assert.deepEqual(await b.verMision(suya.id), suya);
});
