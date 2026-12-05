// Del modelo (modelo/modelo.json) al DDL: las sentencias CREATE TABLE y,
// detrás de cada tabla, sus CREATE INDEX (capítulo 12).
//
// El modelo es la única fuente; este DDL se genera, no se escribe a mano.
// Las tablas salen ordenadas para que cada una se cree después de las que
// señala con REFERENCES. Capítulo 4 y apéndice B.

export function ordenarPorDependencias(modelo) {
  const orden = [];
  const estado = new Map();               // nombre -> "visitando" | "hecha"
  const visitar = (nombre, camino) => {
    if (estado.get(nombre) === "hecha") return;
    if (estado.get(nombre) === "visitando")
      throw new Error(`Las referencias forman un ciclo: ${[...camino, nombre].join(" -> ")}`);
    const tabla = modelo[nombre];
    if (!tabla) throw new Error(`La tabla «${nombre}» no está en el modelo`);
    estado.set(nombre, "visitando");
    for (const r of tabla.relaciones) if (r.tabla !== nombre) visitar(r.tabla, [...camino, nombre]);
    estado.set(nombre, "hecha");
    orden.push(nombre);
  };
  for (const nombre of Object.keys(modelo)) visitar(nombre, []);
  return orden;
}

export function columnaSQL(campo, relaciones) {
  const partes = [campo.nombre, campo.tipo];
  if (campo.pk) partes.push("PRIMARY KEY");
  if (campo.obligatorio) partes.push("NOT NULL");
  if (campo.unico) partes.push("UNIQUE");
  if (campo.omision !== undefined) partes.push(`DEFAULT ${campo.omision}`);
  const r = relaciones.find(r => r.campo === campo.nombre);
  if (r) partes.push(`REFERENCES ${r.tabla} (${r.campoDestino})`);
  return partes.join(" ");
}

export function tablaSQL(tabla) {
  const lineas = [];
  if (tabla.descripcion) lineas.push(`-- ${tabla.descripcion}`);
  lineas.push(`CREATE TABLE ${tabla.nombre} (`);
  lineas.push(tabla.campos.map(c => "  " + columnaSQL(c, tabla.relaciones)).join(",\n"));
  lineas.push(");");
  for (const i of tabla.indices ?? []) lineas.push(indiceSQL(tabla, i));
  return lineas.join("\n");
}

export function indiceSQL(tabla, indice) {
  const unico = indice.unico ? "UNIQUE " : "";
  return `CREATE ${unico}INDEX ${indice.nombre} ON ${tabla.nombre} `
    + `(${indice.campos.join(", ")});`;
}

export function generarDDL(modelo) {
  return ordenarPorDependencias(modelo).map(n => tablaSQL(modelo[n])).join("\n\n") + "\n";
}
