// La vista de la partida. Capítulo 15.
//
// Solo dibuja lo que le da el motor y avisa de lo que hace el jugador; no
// abre la base ni sabe dónde está el virus. Los colores del mapa son los del
// autor (línea editorial §10): gris, no explorada; verde, protegida; rojo,
// cifrada. Las animaciones son pausas entre pasos; «pausa» se puede poner a
// cero (?rapido en la dirección) para las comprobaciones.

const NS = "http://www.w3.org/2000/svg";

function el(etiqueta, texto, atributos = {}) {
  const e = document.createElement(etiqueta);
  if (texto !== undefined && texto !== null) e.textContent = texto;
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}
function svg(etiqueta, atributos = {}) {
  const e = document.createElementNS(NS, etiqueta);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
  return e;
}
const esperar = (ms) => new Promise(ok => setTimeout(ok, ms));

// --- El mapa ------------------------------------------------------------------------

function estadoDeTabla(nombre, e) {
  if (e.protegidas.includes(nombre)) return "protegida";
  if (e.cifradas.includes(nombre)) return "cifrada";
  if (e.visitadas.includes(nombre) || nombre === e.jugador) return "explorada";
  return "sin-explorar";
}

// Devuelve el <svg> y una función para resaltar un camino.
// «alVer(nombre)»: se pulsó una tabla (cualquiera). «alElegir(nombre)»: se
// pulsó una de las ofrecidas como destino.
export function dibujarMapa(posiciones, imagenes, e, { alElegir, alVer } = {}) {
  const margen = 10;
  const mapa = svg("svg", {
    viewBox: `${-margen} ${-margen} ${posiciones.ancho + 2 * margen} ${posiciones.alto + 2 * margen}`,
    class: "mapa", role: "img", "aria-label": "Mapa de las tablas del juego",
  });
  const lineas = {};
  for (const [a, b] of posiciones.relaciones) {
    const pa = posiciones.tablas[a], pb = posiciones.tablas[b];
    const l = svg("line", { x1: pa.x, y1: pa.y, x2: pb.x, y2: pb.y, class: "relacion" });
    lineas[`${a}|${b}`] = lineas[`${b}|${a}`] = l;
    mapa.append(l);
  }
  const nodos = {};
  const destinos = e.pendiente?.destinos ?? [];
  for (const [nombre, p] of Object.entries(posiciones.tablas)) {
    const g = svg("g", { class: `tabla ${estadoDeTabla(nombre, e)}`, "data-tabla": nombre,
                         "data-estado": estadoDeTabla(nombre, e) });
    const ancho = Math.max(p.ancho, nombre.length * 6.4 + 26);
    g.append(svg("rect", { x: p.x - ancho / 2, y: p.y - 14, width: ancho, height: 28, rx: 6 }));
    if (imagenes[nombre])
      g.append(svg("image", { href: imagenes[nombre].ruta, x: p.x - ancho / 2 + 4, y: p.y - 8, width: 16, height: 16 }));
    const texto = svg("text", { x: p.x + 8, y: p.y + 4, "text-anchor": "middle" });
    texto.textContent = nombre;
    g.append(texto);
    if (nombre === e.jugador) { g.classList.add("jugador"); g.setAttribute("data-jugador", ""); }
    const esDestino = destinos.includes(nombre) && alElegir;
    if (esDestino) {
      g.classList.add("destino");
      g.setAttribute("data-destino", nombre);
    }
    if (esDestino || alVer) {
      g.classList.add("pulsable");
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "button");
      const pulsar = () => { if (esDestino) alElegir(nombre); alVer?.(nombre); };
      g.addEventListener("click", pulsar);
      g.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pulsar(); } });
    }
    nodos[nombre] = g;
    mapa.append(g);
  }
  // Resalta un camino, tabla a tabla y relación a relación.
  async function recorrer(camino, pausa, clase = "recorrido") {
    for (let i = 0; i < camino.length; i++) {
      if (i > 0) { lineas[`${camino[i - 1]}|${camino[i]}`]?.classList.add(clase); await esperar(pausa); }
      nodos[camino[i]]?.classList.add(clase);
      await esperar(pausa);
    }
  }
  function teñir(nombre, estado) {
    const g = nodos[nombre];
    g.classList.remove("sin-explorar", "explorada", "protegida", "cifrada");
    g.classList.add(estado);
    g.setAttribute("data-estado", estado);
  }
  return { mapa, recorrer, teñir };
}

// --- Las pantallas -------------------------------------------------------------------

// Los indicadores de la misión, cortos, en la esquina de abajo a la
// derecha: icono y número. El nombre entero va en «title» y «aria-label».
const ICONOS = {
  placa: ["M12 3l7 3v5c0 4.5-3 8-7 10c-4-2-7-5.5-7-10V6z",
          "M12 8.5l1.1 2.2l2.4.3l-1.75 1.7l.4 2.4L12 14l-2.15 1.1l.4-2.4L8.5 11l2.4-.3z"],
  avion: ["M16 10h4a2 2 0 0 1 0 4h-4l-4 7h-3l2-7h-4l-2 2h-3l2-4l-2-4h3l2 2h4l-2-7h3z"],
  lupa: ["M4 10a6 6 0 1 0 12 0a6 6 0 1 0-12 0", "M21 21l-6.5-6.5"],
  // Las esposas: dos argollas con su bisagra y la cadena que las une.
  esposas: ["M1.5 17a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0", "M13.5 17a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0",
            "M4.5 12.5V10.5h3v2M16.5 12.5V10.5h3v2", "M6 10.5L9 6.5M18 10.5L15 6.5",
            "M9 5.5a1.5 1 0 1 0 3 0a1.5 1 0 1 0-3 0M12 5.5a1.5 1 0 1 0 3 0a1.5 1 0 1 0-3 0"],
  soc: ["M8 7a4 4 0 1 0 8 0a4 4 0 1 0-8 0", "M6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"],
  escudo: ["M12 3l7 3v5c0 4.5-3 8-7 10c-4-2-7-5.5-7-10V6z", "M9 12l2 2l4-4"],
  candado: ["M5 13a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z", "M8 11V7a4 4 0 1 1 8 0v4"],
  anular: ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0", "M5.7 5.7l12.6 12.6"],
  volver: ["M9 14l-4-4l4-4", "M5 10h11a4 4 0 1 1 0 8h-1"],
  virus: ["M7 12a5 5 0 1 0 10 0a5 5 0 1 0-10 0", "M12 7V3M11 3h2M12 17v4M11 21h2M7 12H3M3 11v2M17 12h4M21 11v2",
          "M8.5 8.5L6 6M5 7l2-2M15.5 15.5L18 18M17 19l2-2M15.5 8.5L18 6M17 5l2 2M8.5 15.5L6 18M5 17l2 2"],
};
function icono(nombre, lado = 18) {
  const dibujo = svg("svg", { viewBox: "0 0 24 24", width: lado, height: lado, "aria-hidden": "true", fill: "none",
    stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" });
  for (const d of ICONOS[nombre]) dibujo.append(svg("path", { d }));
  return dibujo;
}
// El cuarto es un botón: el virus y un guion si no hay orden de captura, o
// una marca si ya la hay. Abre y cierra el expediente.
function indicadores(e, alExpediente) {
  const barra = el("div", undefined, { class: "indicadores",
    "data-viajes": e.viajes.usados, "data-encuentros": e.encuentros.hechos });
  const indicador = (nombre, valor, titulo) => {
    const caja = el("span", undefined, { class: "indicador", title: titulo, "aria-label": titulo });
    caja.append(icono(nombre), el("span", valor));
    return caja;
  };
  barra.append(indicador("placa", String(e.id), `Misión ${e.id}`),
    indicador("avion", `${e.viajes.usados}/${e.viajes.maximos}`,
      `Viajes: ${e.viajes.usados} de ${e.viajes.maximos}`),
    indicador("lupa", `${e.encuentros.hechos}/${e.encuentros.necesarios}`,
      `Encuentros: ${e.encuentros.hechos} de ${e.encuentros.necesarios}`));
  const titulo = e.orden ? `Expediente: orden de captura contra ${e.orden}` : "Expediente: sin orden de captura";
  const boton = el("button", undefined, { type: "button", class: "indicador indicador-boton", title: titulo,
    "aria-label": titulo, "aria-controls": "expediente", "aria-expanded": String(expedienteAbierto),
    "data-expediente": e.orden ? "orden" : "" });
  boton.append(icono("virus"), el("span", e.orden ? "✓" : "–"));
  boton.addEventListener("click", alExpediente);
  barra.append(boton);
  return barra;
}

// El mapa se arrastra con el dedo o el ratón dentro de su columna. Si la
// página está girada (pantalla vertical, ver estilo.css), el arrastre se
// gira también, para que el mapa siga al dedo. Un arrastre no es un clic:
// no elige destino.
//
// «soloGirada»: arrastrar solo si la página está girada. Es para las columnas
// de texto: en un celular en vertical, el navegador desplaza mal una caja
// girada con el dedo, así que el juego hace ese desplazamiento él mismo; sin
// giro, el desplazamiento nativo funciona y se deja.
const girada = () => matchMedia("(orientation: portrait)").matches;
// «si»: otra condición, que se mira al empezar cada arrastre.
export function arrastrable(caja, { soloGirada = false, si = () => true } = {}) {
  let inicio = null, movido = false;
  caja.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || (soloGirada && !girada()) || !si()) return;
    inicio = { x: ev.clientX, y: ev.clientY, izq: caja.scrollLeft, arriba: caja.scrollTop };
    movido = false;
  });
  caja.addEventListener("pointermove", (ev) => {
    if (!inicio) return;
    let dx = ev.clientX - inicio.x, dy = ev.clientY - inicio.y;
    if (!movido && Math.hypot(dx, dy) < 5) return;
    if (!movido) { movido = true; caja.setPointerCapture(ev.pointerId); caja.classList.add("arrastrando"); }
    if (girada()) [dx, dy] = [dy, -dx];
    caja.scrollLeft = inicio.izq - dx;
    caja.scrollTop = inicio.arriba - dy;
  });
  const soltar = () => { inicio = null; caja.classList.remove("arrastrando"); };
  caja.addEventListener("pointerup", soltar);
  caja.addEventListener("pointercancel", soltar);
  caja.addEventListener("click", (ev) => {
    if (movido) { ev.stopPropagation(); ev.preventDefault(); movido = false; }
  }, true);
}

// Lo que el jugador anota y los sospechosos que encajan.
function expediente(e, { alAnotar, alEmitir, alAnular }) {
  const caja = el("section", undefined, { class: "expediente", id: "expediente" });
  // Los rasgos revelados no se repiten aquí: el juego los dice una vez, al
  // encontrar al virus, y el jugador los anota (y puede equivocarse).
  caja.append(el("h3", "Expediente"));
  const formulario = el("div", undefined, { class: "anotaciones" });
  for (const [rasgo, info] of Object.entries(e.posibles)) {
    const etiqueta = el("label");
    etiqueta.append(el("span", info.etiqueta, { class: "anotacion-nombre" }));
    const selector = el("select", undefined, { "data-rasgo": rasgo });
    selector.append(el("option", "(sin anotar)", { value: "" }));
    for (const v of info.valores) {
      const o = el("option", v.nombre, { value: JSON.stringify(v.valor) });
      if (JSON.stringify(e.anotados[rasgo]) === JSON.stringify(v.valor)) o.selected = true;
      selector.append(o);
    }
    selector.disabled = !!e.final;
    selector.addEventListener("change", () =>
      alAnotar(rasgo, selector.value === "" ? null : JSON.parse(selector.value)));
    etiqueta.append(selector);
    formulario.append(etiqueta);
  }
  const lado = el("div", undefined, { class: "expediente-columnas" });
  const izquierda = el("div"), derecha = el("div");
  izquierda.append(caja.lastElementChild, formulario);       // «Expediente» y el formulario
  // Los que encajan, como botones; el elegido se ve en su ficha debajo.
  if (!e.encajan.includes(sospechosoElegido)) sospechosoElegido = null;
  const sospechosos = el("ul", undefined, { class: "sospechosos", "data-encajan": e.encajan.length });
  for (const s of e.sospechosos.filter(x => e.encajan.includes(x.id))) {
    const b = el("button", s.alias, { type: "button", "data-sospechoso": s.id,
                                       "aria-pressed": String(s.id === sospechosoElegido) });
    if (s.alias === e.orden) { b.classList.add("con-orden"); b.title = "Orden de captura emitida"; }
    b.addEventListener("click", () => {
      sospechosoElegido = s.id === sospechosoElegido ? null : s.id;
      const nueva = expediente(e, { alAnotar, alEmitir, alAnular });
      nueva.hidden = caja.hidden;
      caja.replaceWith(nueva);
    });
    const li = el("li");
    li.append(b);
    sospechosos.append(li);
  }
  derecha.append(el("h3", `Sospechosos que encajan: ${e.encajan.length}`), sospechosos);
  const elegido = e.sospechosos.find(x => x.id === sospechosoElegido);
  if (elegido) derecha.append(ficha(elegido, e, { alEmitir, alAnular }));
  lado.append(izquierda, derecha);
  caja.append(lado);
  arrastrable(caja, { soloGirada: true });
  // La orden vigente, al pie del panel.
  if (e.orden) caja.append(el("p", `Orden de captura emitida contra ${e.orden}.`, { class: "orden-emitida" }));
  return caja;
}

// La ficha de un sospechoso: su nombre, su descripción, sus rasgos con su
// nombre, y el botón de la orden de captura si todavía se puede emitir.
function ficha(s, e, { alEmitir, alAnular }) {
  const caja = el("article", undefined, { class: "ficha", "data-ficha": s.id });
  caja.append(el("h3", s.alias), el("p", s.descripcion, { class: "ficha-descripcion" }));
  const rasgos = el("dl");
  for (const [rasgo, info] of Object.entries(e.posibles)) {
    const valor = info.valores.find(v => JSON.stringify(v.valor) === JSON.stringify(s.rasgos[rasgo]));
    rasgos.append(el("dt", info.etiqueta), el("dd", valor?.nombre ?? String(s.rasgos[rasgo])));
  }
  caja.append(rasgos);
  // Con una orden vigente, la ficha (la de cualquiera) ofrece anularla; ya
  // anulada, sale el botón de emitirla contra este. El expediente sigue
  // abierto para eso.
  if (e.orden && !e.final) {
    const b = el("button", undefined, { type: "button", class: "boton-anular", "data-anular": "" });
    b.append(icono("anular", 40), el("span", `Cancelar orden de captura contra ${e.orden}`));
    b.addEventListener("click", () => alAnular());
    caja.append(b);
  }
  if (!e.orden && !e.final) {
    const b = el("button", undefined, { type: "button", class: "boton-orden", "data-orden": s.id });
    b.append(icono("esposas", 40), el("span", "Emitir orden de captura"));
    // Emitida la orden, el expediente se cierra (al repintar, sale cerrado).
    b.addEventListener("click", () => { expedienteAbierto = false; alEmitir(s.id, s.alias); });
    caja.append(b);
  }
  return caja;
}

// El diseño de una tabla, en lugar del mapa: sus columnas con su tipo, la
// clave, lo obligatorio, lo único, el valor por omisión y a qué señala cada
// clave foránea. El botón de la esquina vuelve al mapa.
function detalleDeTabla(t, imagen, { alVolver, esDestino, elegida }) {
  const caja = el("section", undefined, { class: "detalle-tabla", "data-detalle": t.nombre });
  const volver = el("button", undefined, { type: "button", class: "volver", title: "Volver al mapa",
                                           "aria-label": "Volver al mapa", "data-volver": "" });
  volver.append(icono("volver", 20));
  volver.addEventListener("click", alVolver);
  const titulo = el("h3");
  if (imagen) titulo.append(el("img", undefined, { src: imagen.ruta, width: 20, height: 20, alt: "" }));
  titulo.append(el("span", t.nombre));
  // Cabecera (título y, a la derecha, volver) y cuerpo (todo lo demás).
  const cabecera = el("header", undefined, { class: "detalle-cabecera" });
  cabecera.append(titulo, volver);
  const cuerpo = el("div", undefined, { class: "detalle-cuerpo" });
  caja.append(cabecera, cuerpo);
  cuerpo.append(el("p", t.descripcion, { class: "detalle-descripcion" }));
  if (esDestino) cuerpo.append(el("p", elegida ? "Destino elegido para el próximo viaje." : "Es uno de los destinos posibles.",
                                { class: "detalle-destino" }));
  const señala = Object.fromEntries((t.relaciones ?? []).map(r => [r.campo, `${r.tabla}.${r.campoDestino}`]));
  const tabla = el("table");
  const cabeza = el("tr");
  for (const c of ["Columna", "Tipo", "Restricciones"]) cabeza.append(el("th", c));
  tabla.append(el("thead"), el("tbody"));
  tabla.tHead.append(cabeza);
  for (const c of t.campos ?? []) {
    const notas = [c.pk && "PK", señala[c.nombre] && `FK → ${señala[c.nombre]}`, c.obligatorio && "NOT NULL",
                   c.unico && "UNIQUE", c.omision !== undefined && `DEFAULT ${c.omision}`].filter(Boolean);
    const fila = el("tr", undefined, c.pk ? { class: "clave" } : {});
    fila.append(el("td", c.nombre), el("td", c.tipo), el("td", notas.join(" · ")));
    tabla.tBodies[0].append(fila);
  }
  cuerpo.append(tabla);
  return caja;
}

// --- La escena tras un viaje -----------------------------------------------------
//
// Junto al mapa, antes del texto, mientras el mapa resalta el camino: lo que
// pasó al llegar, según el cuadro de un viaje (línea editorial §10; autor,
// 2026-12-11). Las piezas: A, el virus cruza girando de lado a lado; B, el
// SOC cruza con la lupa dando vueltas a su lado; C, la tabla donde estaba el
// virus se cifra; D, tu tabla queda protegida. Caso 1 (estaba, reto bien):
// A, B, D. Caso 2 (estaba, reto mal): A. Caso 3 (no estaba, reto bien): B,
// C. Caso 4 (no estaba, reto mal): C.
// Un toque en la escena la salta. Con «pausa» a cero o con menos movimiento
// pedido, no hay escena.

function cajaDeTabla(nombre, imagenes) {
  const caja = el("div", undefined, { class: "escena-tabla" });
  if (imagenes[nombre]) caja.append(el("img", undefined, { src: imagenes[nombre].ruta, width: 20, height: 20, alt: "" }));
  caja.append(el("span", nombre));
  return caja;
}
function actor(nombre, clase) {
  const a = el("div", undefined, { class: `actor ${clase}`, "aria-hidden": "true" });
  a.append(icono(nombre, 34));
  return a;
}

async function animarEscena(escenario, v, imagenes, { paso, alRecorrer }) {
  let saltada = false;
  const vivas = new Set();
  escenario.addEventListener("click", () => { saltada = true; for (const a of vivas) a.finish(); });
  const mover = (elemento, fotogramas, duracion, extra = {}) => {
    if (saltada) return Promise.resolve();
    const a = elemento.animate(fotogramas, { duration: duracion, easing: "ease-in-out", fill: "forwards", ...extra });
    vivas.add(a);
    return a.finished.catch(() => {}).finally(() => vivas.delete(a));
  };
  const pausa = (ms) => saltada ? Promise.resolve() : esperar(ms);
  const escena = el("div", undefined, { class: "escena-lienzo" });
  escenario.append(escena);
  // El mapa resalta el camino del viaje a la vez que corre la escena.
  const enElMapa = alRecorrer();
  // De fuera a fuera: de antes de verse por la izquierda a dejar de verse por
  // la derecha, en todo el ancho de la escena.
  const cruzar = (actorEl, duracion, giro = 0) => {
    const ancho = escena.clientWidth, propio = actorEl.offsetWidth || 40;
    return mover(actorEl, [{ transform: `translateX(${-propio}px) rotate(0deg)` },
                           { transform: `translateX(${ancho}px) rotate(${giro}deg)` }], duracion, { easing: "linear" });
  };

  // El SOC con la lupa dando vueltas a su lado.
  const socConLupa = () => {
    const soc = el("div", undefined, { class: "actor grupo-soc cruza", "aria-hidden": "true" });
    const orbita = el("div", undefined, { class: "orbita" });
    orbita.append(icono("lupa", 22));
    soc.append(icono("soc", 34), orbita);
    return soc;
  };
  // C y D: el nombre de la tabla en gris se torna rojo (cifrada) o verde
  // (protegida), y aparece al lado, desvaneciéndose a la inversa, la palabra.
  const marcar = async (nombre, estado) => {
    const fila = el("div", undefined, { class: "escena-cifrado" });
    const tabla = cajaDeTabla(nombre, imagenes);
    const texto = el("span", estado, { class: `escena-estado ${estado}` });
    fila.append(tabla, texto);
    escena.append(fila);
    await mover(tabla, [{ opacity: 0 }, { opacity: 1 }], paso);
    await pausa(paso);
    tabla.classList.add(estado);
    await pausa(paso);
    await mover(texto, [{ opacity: 0 }, { opacity: 1 }], paso * 2);
  };

  if (v.escena === "huye-y-sigue") {
    // 1. A, B y D: el virus huye girando; el SOC, con la lupa, lo sigue; tu
    //    tabla queda protegida.
    const virus = actor("virus", "virus cruza");
    const soc = socConLupa();
    escena.append(virus, soc);
    const huida = cruzar(virus, paso * 5, 720);
    await pausa(paso * 2);
    await Promise.all([huida, cruzar(soc, paso * 5)]);
    await marcar(v.protegida, "protegida");
  } else if (v.escena === "salta-sin-seguir") {
    // 2. A: el virus huye girando, igual; el SOC no aparece. No se cifra nada.
    const virus = actor("virus", "virus cruza");
    escena.append(virus);
    await cruzar(virus, paso * 5, 720);
  } else {
    // 3. B y C: el SOC busca con la lupa y no hay virus. 4. C: ni SOC ni
    //    virus. En los dos se cifra la tabla donde estaba el virus.
    if (v.escena === "lupa") {
      const soc = socConLupa();
      escena.append(soc);
      await cruzar(soc, paso * 5);
    }
    await marcar(v.cifrada, "cifrada");
  }
  await enElMapa;
  await pausa(paso);
}

// La tabla cuyo diseño se está viendo: estado de la pantalla, como los de
// abajo; se mantiene al repintar y se olvida al cambiar de misión.
let tablaEnDetalle = null;

// El sospechoso elegido en el expediente: estado de la pantalla, como el de
// abajo; se olvida si deja de encajar.
let sospechosoElegido = null;
let misionPintada = null;             // al cambiar de misión, se olvida todo lo anterior

// Si el expediente está abierto. Es estado de la pantalla, no de la partida:
// se recuerda entre repintados (anotar repinta) y no se guarda en la base.
let expedienteAbierto = false;

const ESCENAS = {
  "huye-y-sigue": (v) => `¡Estaba aquí! El virus huye y el SOC lo sigue. La tabla «${v.protegida}» queda protegida.`,
  "salta-sin-seguir": () => "El virus estaba aquí, pero el reto no salió bien: salta, y el SOC no puede seguirlo.",
  "lupa": (v) => `El SOC busca con la lupa, pero el virus no está aquí. Ha cifrado la tabla «${v.cifrada}».`,
  "nada": (v) => `Ni rastro del virus, y el reto no salió bien. Ha cifrado la tabla «${v.cifrada}».`,
};

// La pantalla de la misión: mapa, pista, destinos, reto y expediente.
// «acciones»: alViajar(destino, opcion), alAnotar, alEmitir, alAnular, alNueva.
export async function pintarMision(raiz, e, { posiciones, imagenes, disenos = {}, ultimo = null, pausa = 300,
                                             acciones }) {
  let elegido = null;
  if (e.id !== misionPintada) {
    misionPintada = e.id; expedienteAbierto = false; sospechosoElegido = null; tablaEnDetalle = null;
  }
  const columnaMapa = el("div", undefined, { class: "columna-mapa" });
  const columnaJuego = el("div", undefined, { class: "columna-juego" });
  const derecha = el("div", undefined, { class: "columna-derecha" });
  const panel = expediente(e, acciones);   // «hidden» se fija aquí, no dentro
  panel.hidden = !expedienteAbierto;
  derecha.append(columnaJuego, panel, indicadores(e, (ev) => {
    const actual = raiz.querySelector("#expediente");     // la ficha lo puede haber rehecho
    expedienteAbierto = actual.hidden;
    actual.hidden = !expedienteAbierto;
    ev.currentTarget.setAttribute("aria-expanded", String(expedienteAbierto));
  }));
  raiz.replaceChildren(el("div", undefined, { class: "partida" }));
  // El mapa va en una zona que también lleva, abajo, el botón de viajar.
  const zonaMapa = el("div", undefined, { class: "zona-mapa" });
  zonaMapa.append(columnaMapa);
  raiz.querySelector(".partida").append(zonaMapa, derecha);
  arrastrable(columnaMapa);
  arrastrable(columnaJuego, { soloGirada: true });

  const elegir = (destino) => {
    elegido = destino;
    for (const b of raiz.querySelectorAll("[data-destino]"))
      b.classList.toggle("elegido", b.getAttribute("data-destino") === destino);
    raiz.querySelector(".reto")?.removeAttribute("hidden");
  };
  // El diseño de una tabla ocupa la columna del mapa; al volver, el mapa
  // queda donde estaba. Tras un viaje se vuelve al mapa, para ver el camino.
  if (ultimo) tablaEnDetalle = null;
  let dondeEstaba = { izq: 0, arriba: 0 };
  const volverAlMapa = () => {
    tablaEnDetalle = null;
    columnaMapa.querySelector(".detalle-tabla")?.remove();
    mapa.removeAttribute("hidden");       // un <svg> no tiene la propiedad «hidden»
    columnaMapa.scrollTo(dondeEstaba.izq, dondeEstaba.arriba);
  };
  const verTabla = (nombre) => {
    if (!disenos[nombre]) return;
    if (!columnaMapa.querySelector(".detalle-tabla"))
      dondeEstaba = { izq: columnaMapa.scrollLeft, arriba: columnaMapa.scrollTop };
    columnaMapa.querySelector(".detalle-tabla")?.remove();
    tablaEnDetalle = nombre;
    mapa.setAttribute("hidden", "");
    columnaMapa.append(detalleDeTabla(disenos[nombre], imagenes[nombre], {
      alVolver: volverAlMapa, esDestino: !!e.pendiente?.destinos.includes(nombre) && !e.final,
      elegida: nombre === elegido }));
    columnaMapa.scrollTo(0, 0);
  };
  const { mapa, recorrer, teñir } = dibujarMapa(posiciones, imagenes, e,
    { alElegir: e.pendiente && !e.final ? elegir : null, alVer: verTabla });
  columnaMapa.append(mapa);
  if (tablaEnDetalle) verTabla(tablaEnDetalle);

  // Lo que acaba de pasar: el camino del viaje y la escena.
  // Tras un viaje: primero la escena, junto al mapa; después, el texto.
  if (ultimo) {
    const conEscena = pausa > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (conEscena) {
      const escenario = el("section", undefined, { class: "escenario", "data-animacion": ultimo.escena,
                                                  title: "Toca para saltar la escena" });
      columnaJuego.append(escenario);
      await animarEscena(escenario, ultimo, imagenes, { paso: pausa * 2,
                                                        alRecorrer: () => recorrer(ultimo.camino, pausa) });
      escenario.remove();
    } else {
      await recorrer(ultimo.camino, pausa);
    }
    const aviso = el("p", ESCENAS[ultimo.escena](ultimo), { class: `escena ${ultimo.escena}`, "data-escena": ultimo.escena });
    columnaJuego.append(aviso);
    if (ultimo.rasgo) columnaJuego.append(el("p", `Nuevo rasgo del virus. ${ultimo.rasgo}`, { class: "rasgo-nuevo" }));
  }

  if (e.final) {
    const victoria = e.final.resultado === "victoria";
    if (victoria) {
      for (const paso of ["El virus huye…", "…el SOC lo sigue…", "…y regresa con el virus capturado."]) {
        columnaJuego.append(el("p", paso, { class: "animacion" }));
        await esperar(pausa);
      }
    } else {
      // La base cifrándose: todo lo no protegido se torna rojo.
      for (const nombre of Object.keys(posiciones.tablas))
        if (!e.protegidas.includes(nombre)) { teñir(nombre, "cifrada"); await esperar(pausa / 6); }
    }
    columnaJuego.append(el("h2", e.final.mensaje, { class: victoria ? "victoria" : "derrota",
                                                   "data-final": e.final.resultado }));
    const nueva = el("button", "Misión nueva", { "data-nueva": "" });
    nueva.addEventListener("click", acciones.alNueva);
    columnaJuego.append(nueva);
    return;
  }

  if (!ultimo && e.viajes.usados === 0)
    columnaJuego.append(el("p", "Un ransomware acaba de entrar en la base de datos del juego y ha saltado "
      + "a una de sus tablas. Desde la tabla analista, el SOC tiene que seguirlo.", { class: "inicio" }));
  columnaJuego.append(el("h3", "Pista de ruta"), el("p", e.pendiente.pista, { class: "pista", "data-pista": "" }));
  const botones = el("div", undefined, { class: "destinos" });
  for (const d of e.pendiente.destinos) {
    const b = el("button", d, { "data-destino": d });
    b.addEventListener("click", () => elegir(d));
    botones.append(b);
  }
  columnaJuego.append(el("h3", "¿Adónde viajas?"), botones);
  if (e.encuentros.hechos === e.encuentros.necesarios - 1 && !e.orden)
    columnaJuego.append(el("p", "Último plazo: si este viaje es el quinto encuentro y no has emitido la orden "
      + "de captura, la misión fracasa.", { class: "plazo", "data-plazo": "" }));

  const reto = el("form", undefined, { class: "reto", id: "reto", hidden: "" });
  reto.append(el("h3", "Reto"), el("p", e.pendiente.reto.enunciado));
  for (const o of e.pendiente.reto.opciones) {
    const etiqueta = el("label", undefined, { class: "opcion" });
    etiqueta.append(el("input", undefined, { type: "radio", name: "opcion", value: o.id, "data-opcion": o.id }),
                    el("code", o.texto));
    reto.append(etiqueta);
  }
  // El botón de viajar va abajo, sobre el mapa (siempre a la vista, sin
  // desplazar nada), y envía el formulario del reto por su atributo «form».
  // Solo aparece cuando hay una opción marcada.
  const responder = el("button", undefined, { type: "submit", form: "reto", class: "boton-ir", "data-responder": "",
                                              hidden: "", title: "Viajar y responder", "aria-label": "Viajar y responder" });
  responder.append(icono("avion", 22), el("span", "Ir"));
  reto.addEventListener("change", () => { responder.hidden = !reto.querySelector("input:checked"); });
  zonaMapa.append(responder);
  reto.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const marcada = reto.querySelector("input:checked");
    if (elegido && marcada) acciones.alViajar(elegido, Number(marcada.value));
  });
  columnaJuego.append(reto);
}
