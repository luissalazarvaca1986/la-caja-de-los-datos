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

// Los iconos de la barra: trazos de 24 × 24 que toman el color del texto.
const ICONOS = {
  bandera: "M5 21V4M5 4h11l-2 4 2 4H5",
  seguir: "M7 4l12 8-12 8z",
  bajar: "M12 3v12M7 10l5 5 5-5M4 20h16",
  subir: "M12 15V3M7 8l5-5 5 5M4 20h16",
};
const SVG = "http://www.w3.org/2000/svg";

// Un botón con icono y texto. El texto puede ser corto («Data»): «titulo»
// dice entero lo que hace, para quien no ve el icono y al pasar el ratón.
function boton(icono, texto, titulo, alPulsar, atributos = {}) {
  const b = elemento("button", undefined, { type: "button", title: titulo, "aria-label": titulo, ...atributos });
  const svg = document.createElementNS(SVG, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: "20", height: "20", "aria-hidden": "true",
    fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" }))
    svg.setAttribute(k, v);
  const trazo = document.createElementNS(SVG, "path");
  trazo.setAttribute("d", ICONOS[icono]);
  svg.append(trazo);
  b.append(svg, elemento("span", texto));
  b.addEventListener("click", alPulsar);
  return b;
}

// Lo que el navegador ha dicho de la base (capítulo 16): si la puede borrar.
const PERSISTENCIA = {
  true: "Tu navegador ha marcado la base del juego como persistente: no la borrará sin preguntarte.",
  false: "Tu navegador puede borrar la base del juego si le falta espacio. Exporta una copia de tus partidas.",
  null: "Tu navegador no dice si puede borrar la base del juego. Exporta una copia de tus partidas.",
};

export function pintarInicio(raiz, { tablas, banco, problemas, detalles = [], migracion = null,
                                     enCurso }, acciones = {}, aviso = null) {
  // El título y el contexto están en la cabecera de la página (index.html).
  // Del estado de la base solo se habla si no cumple su modelo; el número de
  // problemas queda siempre en data-problemas, para las comprobaciones.
  raiz.replaceChildren();
  if (problemas !== 0)
    raiz.append(elemento("p", `La base tiene ${problemas} problemas: no cumple su modelo.`,
      { class: "alerta" }));
  if (detalles.length) {
    const ul = elemento("ul", undefined, { "data-detalles": "" });
    for (const d of detalles) ul.append(elemento("li", `${d.tabla} ${d.clave}: ${d.problema}`));
    raiz.append(ul);
  }
  if (migracion)
    raiz.append(elemento("p", `La base se puso al día: del modelo ${migracion.de} al ${migracion.a}, `
      + `con ${migracion.cambios.length} cambios.`, { "data-migracion": String(migracion.a) }));
  if (aviso) raiz.append(elemento("p", aviso, { "data-aviso": "" }));
  const lista = elemento("ul", undefined, { class: "tablas",
    "data-tablas": String(tablas.length),
    "data-problemas": String(problemas),
    "data-banco-nuevas": String(banco.nuevas),
    "data-banco-rechazadas": String(banco.rechazadas.length),
  });
  for (const t of tablas) {
    // Solo el nombre; la descripción queda al pasar el ratón.
    const li = elemento("li", undefined, { title: t.descripcion });
    // alt vacío: la imagen acompaña al nombre de la tabla, que ya está
    // escrito al lado (HTML, §4.8.3: decorativa o redundante).
    if (t.imagen)
      li.append(elemento("img", undefined, {
        src: t.imagen.ruta, width: t.imagen.ancho, height: t.imagen.alto, alt: "",
      }), " ");
    li.append(elemento("code", t.nombre));
    lista.append(li);
  }
  // La barra de herramientas: la partida (capítulo 15), empezar una misión
  // o seguir la que quedó a medias, y las copias (capítulo 16), sacar las
  // partidas a un archivo o restaurarlas.
  const barra = elemento("nav", undefined, { class: "barra", "aria-label": "Herramientas" });
  if (acciones.alNueva)
    barra.append(boton("bandera", "Empezar", "Misión nueva", acciones.alNueva, { "data-nueva": "" }));
  if (enCurso && acciones.alContinuar)
    barra.append(boton("seguir", `Misión ${enCurso}`, `Continuar la misión ${enCurso}`,
      () => acciones.alContinuar(enCurso), { "data-continuar": String(enCurso) }));
  if (acciones.alExportar)
    barra.append(boton("bajar", "Data", "Exportar mis partidas", acciones.alExportar, { "data-exportar": "" }));
  if (acciones.alImportar) {
    // El selector de archivos del navegador no se ve: lo abre el botón.
    const archivo = elemento("input", undefined, { type: "file", accept: "application/json,.json",
                                                    hidden: "", "data-importar": "" });
    archivo.addEventListener("change", () => {
      const elegido = archivo.files[0];
      archivo.value = "";              // para poder elegir otra vez el mismo archivo
      if (elegido) acciones.alImportar(elegido);
    });
    barra.append(boton("subir", "Data", "Importar mis partidas", () => archivo.click()), archivo);
  }
  raiz.prepend(barra);
  raiz.append(lista);
}

// El pie (capítulo 16): lo que el navegador ha dicho de la base, en la
// marquesina. Se escribe al arrancar y se queda en todas las pantallas.
export function pintarPie(pie, persistente = null) {
  const texto = pie.querySelector(".marquesina-texto");
  texto.textContent = PERSISTENCIA[persistente];
  texto.setAttribute("data-persistente", String(persistente));
}

export function pintarError(raiz, error) {
  raiz.replaceChildren(
    elemento("p", `El juego no ha podido abrir su base de datos: ${error.message}`,
      { "data-error": "" }),
  );
}
