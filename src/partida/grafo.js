// El mapa como grafo: tablas y relaciones. Capítulo 15.
//
// Para el sorteo, una relación se puede recorrer en los dos sentidos: el
// virus va de viaje a mision igual que de mision a viaje. Las distancias se
// cuentan en relaciones, por el camino más corto, con una búsqueda en
// anchura: primero las tablas a un salto, después las que están a dos...
// (las mismas que midió el capítulo 4, tex/fuentes/medir_grafo_modelo.py).

export function vecinos(modelo) {
  const v = Object.fromEntries(Object.keys(modelo).map(n => [n, new Set()]));
  for (const t of Object.values(modelo))
    for (const r of t.relaciones)
      if (r.tabla !== t.nombre) { v[t.nombre].add(r.tabla); v[r.tabla].add(t.nombre); }
  return Object.fromEntries(Object.entries(v).map(([n, s]) => [n, [...s].sort()]));
}

// { tabla: saltos } desde «desde», para todas las tablas que alcanza.
export function distancias(vec, desde) {
  const d = { [desde]: 0 };
  const cola = [desde];
  while (cola.length) {
    const t = cola.shift();
    for (const u of vec[t])
      if (!(u in d)) { d[u] = d[t] + 1; cola.push(u); }
  }
  return d;
}

// Las tablas de un camino más corto, de «desde» a «hasta», las dos
// incluidas: lo que se anima al viajar.
export function camino(vec, desde, hasta) {
  const previa = { [desde]: null };
  const cola = [desde];
  while (cola.length && !(hasta in previa)) {
    const t = cola.shift();
    for (const u of vec[t])
      if (!(u in previa)) { previa[u] = t; cola.push(u); }
  }
  if (!(hasta in previa)) return null;
  const c = [];
  for (let t = hasta; t !== null; t = previa[t]) c.unshift(t);
  return c;
}
