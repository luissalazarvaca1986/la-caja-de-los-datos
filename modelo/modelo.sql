-- Generado por tools/ddl.mjs desde modelo/modelo.json. No editar a mano.

-- Quien juega: el analista del SOC.
CREATE TABLE analista (
  id INTEGER PRIMARY KEY,
  alias VARCHAR(30) NOT NULL UNIQUE,
  fecha_alta DATE NOT NULL
);

-- Familia a la que pertenece un ransomware.
CREATE TABLE familia (
  id INTEGER PRIMARY KEY,
  nombre VARCHAR(25) NOT NULL UNIQUE
);

-- Cómo entra el ransomware en un sistema.
CREATE TABLE vector_entrada (
  id INTEGER PRIMARY KEY,
  nombre VARCHAR(35) NOT NULL UNIQUE
);

-- Lenguaje en que está escrito el ransomware.
CREATE TABLE lenguaje (
  id INTEGER PRIMARY KEY,
  nombre VARCHAR(20) NOT NULL UNIQUE
);

-- Moneda en que pide el rescate.
CREATE TABLE moneda_rescate (
  id INTEGER PRIMARY KEY,
  codigo CHAR(3) NOT NULL UNIQUE,
  nombre VARCHAR(30) NOT NULL
);

-- Los sospechosos: ransomware inventados con nombres de dioses griegos. Cinco rasgos exactos: familia, vector de entrada, lenguaje, moneda del rescate y extensión de cifrado.
CREATE TABLE ransomware (
  id INTEGER PRIMARY KEY,
  alias VARCHAR(40) NOT NULL UNIQUE,
  descripcion TEXT NOT NULL,
  familia_id INTEGER NOT NULL REFERENCES familia (id),
  vector_id INTEGER NOT NULL REFERENCES vector_entrada (id),
  lenguaje_id INTEGER NOT NULL REFERENCES lenguaje (id),
  moneda_id INTEGER NOT NULL REFERENCES moneda_rescate (id),
  extension_cifrado VARCHAR(10) NOT NULL
);

-- Una partida: un caso con un ransomware sorteado.
CREATE TABLE mision (
  id INTEGER PRIMARY KEY,
  analista_id INTEGER NOT NULL REFERENCES analista (id),
  ransomware_id INTEGER NOT NULL REFERENCES ransomware (id),
  inicio TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fin TIMESTAMP,
  viajes_usados SMALLINT NOT NULL DEFAULT 0,
  tabla_virus VARCHAR(30),
  resultado VARCHAR(12)
);

-- Cada viaje del analista por el diagrama.
CREATE TABLE viaje (
  id INTEGER PRIMARY KEY,
  mision_id INTEGER NOT NULL REFERENCES mision (id),
  numero SMALLINT NOT NULL,
  tabla_origen VARCHAR(30) NOT NULL,
  tabla_destino VARCHAR(30) NOT NULL,
  tabla_virus VARCHAR(30) NOT NULL,
  acertado BOOLEAN NOT NULL
);
CREATE INDEX viaje_mision ON viaje (mision_id);

-- Tablas protegidas en una misión.
CREATE TABLE proteccion (
  id INTEGER PRIMARY KEY,
  mision_id INTEGER NOT NULL REFERENCES mision (id),
  tabla VARCHAR(30) NOT NULL,
  protegida_en TIMESTAMP NOT NULL
);
CREATE UNIQUE INDEX proteccion_mision_tabla ON proteccion (mision_id, tabla);

-- Pistas entregadas tras un acierto: de ruta o del virus.
CREATE TABLE pista (
  id INTEGER PRIMARY KEY,
  viaje_id INTEGER NOT NULL REFERENCES viaje (id),
  tipo VARCHAR(5) NOT NULL,
  texto VARCHAR(200) NOT NULL
);
CREATE INDEX pista_viaje ON pista (viaje_id);

-- Conceptos del libro sobre los que tratan los retos.
CREATE TABLE concepto (
  id INTEGER PRIMARY KEY,
  nombre VARCHAR(40) NOT NULL UNIQUE,
  definicion TEXT NOT NULL,
  capitulo SMALLINT NOT NULL
);

-- Los retos: escoge la sentencia, selecciona el concepto…
CREATE TABLE pregunta (
  id INTEGER PRIMARY KEY,
  concepto_id INTEGER NOT NULL REFERENCES concepto (id),
  tipo VARCHAR(15) NOT NULL,
  enunciado VARCHAR(300) NOT NULL
);

-- Las opciones de cada pregunta.
CREATE TABLE opcion (
  id INTEGER PRIMARY KEY,
  pregunta_id INTEGER NOT NULL REFERENCES pregunta (id),
  texto TEXT NOT NULL,
  correcta BOOLEAN NOT NULL
);

-- Lo que respondió el analista en un viaje.
CREATE TABLE respuesta (
  id INTEGER PRIMARY KEY,
  viaje_id INTEGER NOT NULL REFERENCES viaje (id),
  opcion_id INTEGER NOT NULL REFERENCES opcion (id),
  respondida_en TIMESTAMP NOT NULL
);
CREATE INDEX respuesta_viaje ON respuesta (viaje_id);

-- Las imágenes del banco de arte; si ilustra una tabla del mapa, cuál.
CREATE TABLE asset (
  id INTEGER PRIMARY KEY,
  ruta VARCHAR(120) NOT NULL UNIQUE,
  tipo VARCHAR(10) NOT NULL,
  ancho SMALLINT NOT NULL,
  alto SMALLINT NOT NULL,
  tabla VARCHAR(30) UNIQUE
);

-- Qué imágenes acompañan a cada pregunta.
CREATE TABLE escena (
  id INTEGER PRIMARY KEY,
  pregunta_id INTEGER NOT NULL REFERENCES pregunta (id),
  asset_id INTEGER NOT NULL REFERENCES asset (id),
  orden SMALLINT NOT NULL
);

-- La orden emitida contra un sospechoso.
CREATE TABLE orden_captura (
  id INTEGER PRIMARY KEY,
  mision_id INTEGER NOT NULL UNIQUE REFERENCES mision (id),
  ransomware_id INTEGER NOT NULL REFERENCES ransomware (id),
  emitida_en TIMESTAMP NOT NULL
);
