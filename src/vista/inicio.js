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

export function pintarInicio(raiz, { tablas, banco, problemas, enCurso }, acciones = {}) {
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
  raiz.append(botones, lista);
}

export function pintarError(raiz, error) {
  raiz.replaceChildren(
    elemento("h1", "¿Dónde en mi PC coloco mis datos?"),
    elemento("p", `El juego no ha podido abrir su base de datos: ${error.message}`,
      { "data-error": "" }),
  );
}
