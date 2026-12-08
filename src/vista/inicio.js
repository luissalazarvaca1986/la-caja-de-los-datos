// La vista de la primera pantalla. Capítulo 13.
//
// Solo dibuja lo que le da el motor: no abre la base, no lee archivos y no
// guarda nada. Lo que se ve aquí se puede volver a dibujar en cualquier
// momento a partir de la base.

function elemento(etiqueta, texto, atributos = {}) {
  const e = document.createElement(etiqueta);
  if (texto !== undefined) e.textContent = texto;
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}

// Lo que el navegador ha dicho de la base (capítulo 16): si la puede borrar.
const PERSISTENCIA = {
  true: "Tu navegador ha marcado la base del juego como persistente: no la borrará sin preguntarte.",
  false: "Tu navegador puede borrar la base del juego si le falta espacio. Exporta una copia de tus partidas.",
  null: "Tu navegador no dice si puede borrar la base del juego. Exporta una copia de tus partidas.",
};

export function pintarInicio(raiz, { tablas, banco, problemas, detalles = [], migracion = null,
                                     persistente = null, enCurso }, acciones = {}, aviso = null) {
  raiz.replaceChildren(
    elemento("h1", "¿Dónde en mi PC coloco mis datos?"),
    elemento("p", "Eres analista del SOC. Un ransomware se mueve por la base de "
      + "datos de este juego, de tabla en tabla, y tu trabajo es seguirlo por "
      + "su diagrama entidad-relación."),
    elemento("h2", `La base del juego: ${tablas.length} tablas`),
    elemento("p", problemas === 0
      ? "La base cumple su modelo."
      : `La base tiene ${problemas} problemas: no cumple su modelo.`,
      { "data-problemas": String(problemas) }),
  );
  if (detalles.length) {
    const ul = elemento("ul", undefined, { "data-detalles": "" });
    for (const d of detalles) ul.append(elemento("li", `${d.tabla} ${d.clave}: ${d.problema}`));
    raiz.append(ul);
  }
  if (migracion)
    raiz.append(elemento("p", `La base se puso al día: del modelo ${migracion.de} al ${migracion.a}, `
      + `con ${migracion.cambios.length} cambios.`, { "data-migracion": String(migracion.a) }));
  raiz.append(elemento("p", PERSISTENCIA[persistente], { "data-persistente": String(persistente) }));
  if (aviso) raiz.append(elemento("p", aviso, { "data-aviso": "" }));
  const lista = elemento("ul", undefined, {
    "data-tablas": String(tablas.length),
    "data-banco-nuevas": String(banco.nuevas),
    "data-banco-rechazadas": String(banco.rechazadas.length),
  });
  for (const t of tablas) {
    const li = elemento("li");
    // alt vacío: la imagen acompaña al nombre de la tabla, que ya está
    // escrito al lado (HTML, §4.8.3: decorativa o redundante).
    if (t.imagen)
      li.append(elemento("img", undefined, {
        src: t.imagen.ruta, width: t.imagen.ancho, height: t.imagen.alto, alt: "",
      }), " ");
    li.append(elemento("code", t.nombre), ` — ${t.descripcion}`);
    lista.append(li);
  }
  // La partida (capítulo 15): empezar una misión, o seguir la que quedó a
  // medias, que está en la base.
  const botones = elemento("p");
  if (acciones.alNueva) {
    const nueva = elemento("button", "Misión nueva", { "data-nueva": "" });
    nueva.addEventListener("click", acciones.alNueva);
    botones.append(nueva);
  }
  if (enCurso && acciones.alContinuar) {
    const seguir = elemento("button", `Continuar la misión ${enCurso}`, { "data-continuar": String(enCurso) });
    seguir.addEventListener("click", () => acciones.alContinuar(enCurso));
    botones.append(" ", seguir);
  }
  // Las copias (capítulo 16): sacar las partidas a un archivo, o restaurarlas.
  const copias = elemento("p");
  if (acciones.alExportar) {
    const exportar = elemento("button", "Exportar mis partidas", { "data-exportar": "" });
    exportar.addEventListener("click", acciones.alExportar);
    copias.append(exportar);
  }
  if (acciones.alImportar) {
    const archivo = elemento("input", undefined, { type: "file", accept: "application/json,.json",
                                                    "data-importar": "" });
    archivo.addEventListener("change", () => archivo.files[0] && acciones.alImportar(archivo.files[0]));
    const etiqueta = elemento("label", "Importar partidas de un archivo: ");
    etiqueta.append(archivo);
    copias.append(" ", etiqueta);
  }
  raiz.append(botones, copias, lista);
}

export function pintarError(raiz, error) {
  raiz.replaceChildren(
    elemento("h1", "¿Dónde en mi PC coloco mis datos?"),
    elemento("p", `El juego no ha podido abrir su base de datos: ${error.message}`,
      { "data-error": "" }),
  );
}
