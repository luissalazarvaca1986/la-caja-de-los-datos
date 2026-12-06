// Las pistas de ruta: la estructura de la tabla adonde fue el virus.
// Capítulo 15; reglas del autor, línea editorial §10 (las pistas salen del
// modelo, con los tipos de SQL de su diagrama).
//
// Propuesta del equipo: la pista se elige entre las características que
// tiene la tabla correcta y no tiene ninguna de las otras dos opciones. Así
// basta leer el diagrama para decidir.

import { elegir, barajar } from "./azar.js";
import { ErrorPartida } from "./salto.js";

// Las características de una tabla, cada una con el texto de la pista y la
// prueba que dice si otra tabla también la tiene.
export function caracteristicas(modelo, nombre) {
  const t = modelo[nombre];
  const lista = [
    { texto: `Su nombre empieza por la letra ${nombre[0]}.`, cumple: (x) => x[0] === nombre[0] },
    { texto: `Su nombre tiene ${nombre.length} caracteres.`, cumple: (x) => x.length === nombre.length },
    { texto: `Tiene ${t.campos.length} columnas.`, cumple: (x) => modelo[x].campos.length === t.campos.length },
  ];
  for (const tipo of new Set(t.campos.map(c => c.tipo)))
    lista.push({ texto: `Tiene una columna de tipo ${tipo}.`,
                 cumple: (x) => modelo[x].campos.some(c => c.tipo === tipo) });
  for (const c of t.campos.filter(c => !c.pk))
    lista.push({ texto: `Tiene una columna llamada ${c.nombre}.`,
                 cumple: (x) => modelo[x].campos.some(o => o.nombre === c.nombre) });
  for (const r of t.relaciones)
    lista.push({ texto: `Tiene una clave foránea hacia la tabla ${r.tabla}.`,
                 cumple: (x) => modelo[x].relaciones.some(o => o.tabla === r.tabla) });
  for (const otra of Object.values(modelo))
    if (otra.relaciones.some(r => r.tabla === nombre) && otra.nombre !== nombre)
      lista.push({ texto: `La tabla ${otra.nombre} tiene una clave foránea hacia ella.`,
                   cumple: (x) => modelo[otra.nombre].relaciones.some(r => r.tabla === x) });
  return lista;
}

// Las que distinguen a «correcta» de todas las «otras».
export function distinguen(modelo, correcta, otras) {
  return caracteristicas(modelo, correcta).filter(c => !otras.some(o => c.cumple(o)));
}

// Tres destinos, barajados, uno correcto; y la pista que lo distingue. Las
// dos erróneas son tablas libres, distintas de la correcta y de donde está
// el analista. Si un par de erróneas no deja ninguna pista que distinga, se
// prueba el siguiente.
export function destinosYPista({ modelo, correcta, candidatas, azar }) {
  const otras = barajar(azar, candidatas.filter(t => t !== correcta));
  if (otras.length < 2) throw new ErrorPartida("No quedan dos destinos erróneos que ofrecer");
  for (let i = 0; i < otras.length; i++)
    for (let j = i + 1; j < otras.length; j++) {
      const par = [otras[i], otras[j]];
      const validas = distinguen(modelo, correcta, par);
      if (validas.length)
        return { destinos: barajar(azar, [correcta, ...par]), pista: elegir(azar, validas).texto };
    }
  throw new ErrorPartida(`Ninguna pista distingue «${correcta}» de las demás`);
}
