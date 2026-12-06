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
export function dibujarMapa(posiciones, imagenes, e, { alElegir } = {}) {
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
    if (destinos.includes(nombre) && alElegir) {
      g.classList.add("destino");
      g.setAttribute("tabindex", "0");
      g.setAttribute("data-destino", nombre);
      g.addEventListener("click", () => alElegir(nombre));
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

function cabecera(e) {
  return el("p", `Misión ${e.id} · viajes ${e.viajes.usados} de ${e.viajes.maximos} · `
    + `encuentros ${e.encuentros.hechos} de ${e.encuentros.necesarios}`
    + (e.orden ? ` · orden de captura contra ${e.orden}` : ""),
    { class: "cabecera", "data-viajes": e.viajes.usados, "data-encuentros": e.encuentros.hechos });
}

// Rasgos revelados, lo que el jugador anota y los sospechosos que encajan.
function expediente(e, { alAnotar, alEmitir }) {
  const caja = el("section", undefined, { class: "expediente" });
  caja.append(el("h3", "Rasgos del virus"));
  const lista = el("ul", undefined, { "data-rasgos": e.rasgos.length });
  for (const r of e.rasgos) lista.append(el("li", r));
  if (!e.rasgos.length) lista.append(el("li", "Todavía ninguno: cada encuentro revela uno."));
  caja.append(lista);
  caja.append(el("h3", "Tu expediente"));
  const formulario = el("div", undefined, { class: "anotaciones" });
  for (const [rasgo, info] of Object.entries(e.posibles)) {
    const etiqueta = el("label", `${info.etiqueta} `);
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
  caja.append(formulario);
  const sospechosos = el("ul", undefined, { class: "sospechosos", "data-encajan": e.encajan.length });
  for (const s of e.sospechosos.filter(x => e.encajan.includes(x.id))) {
    const li = el("li", `${s.alias} `);
    if (!e.orden && !e.final) {
      const b = el("button", "Emitir orden de captura", { "data-orden": s.id });
      b.addEventListener("click", () => alEmitir(s.id, s.alias));
      li.append(b);
    }
    sospechosos.append(li);
  }
  caja.append(el("h3", `Sospechosos que encajan: ${e.encajan.length}`), sospechosos);
  return caja;
}

const ESCENAS = {
  "huye-y-sigue": (v) => `¡Estaba aquí! El virus huye y el SOC lo sigue. La tabla «${v.protegida}» queda protegida.`,
  "salta-sin-seguir": () => "El virus estaba aquí, pero el reto no salió bien: salta, y el SOC no puede seguirlo.",
  "lupa": (v) => `El SOC busca con la lupa, pero el virus no está aquí. Ha cifrado la tabla «${v.cifrada}».`,
  "nada": (v) => `Ni rastro del virus, y el reto no salió bien. Ha cifrado la tabla «${v.cifrada}».`,
};

// La pantalla de la misión: mapa, pista, destinos, reto y expediente.
// «acciones»: alViajar(destino, opcion), alAnotar, alEmitir, alNueva.
export async function pintarMision(raiz, e, { posiciones, imagenes, ultimo = null, pausa = 300, acciones }) {
  let elegido = null;
  const columnaMapa = el("div", undefined, { class: "columna-mapa" });
  const columnaJuego = el("div", undefined, { class: "columna-juego" });
  raiz.replaceChildren(el("h1", "¿Dónde en mi PC coloco mis datos?"), cabecera(e),
    el("div", undefined, { class: "partida" }));
  raiz.querySelector(".partida").append(columnaMapa, columnaJuego);

  const elegir = (destino) => {
    elegido = destino;
    for (const b of raiz.querySelectorAll("[data-destino]"))
      b.classList.toggle("elegido", b.getAttribute("data-destino") === destino);
    raiz.querySelector(".reto")?.removeAttribute("hidden");
  };
  const { mapa, recorrer, teñir } = dibujarMapa(posiciones, imagenes, e,
    { alElegir: e.pendiente && !e.final ? elegir : null });
  columnaMapa.append(mapa);

  // Lo que acaba de pasar: el camino del viaje y la escena.
  if (ultimo) {
    const aviso = el("p", ESCENAS[ultimo.escena](ultimo), { class: `escena ${ultimo.escena}`, "data-escena": ultimo.escena });
    columnaJuego.append(aviso);
    if (ultimo.rasgo) columnaJuego.append(el("p", `Nuevo rasgo del virus. ${ultimo.rasgo}`, { class: "rasgo-nuevo" }));
    await recorrer(ultimo.camino, pausa);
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
    columnaJuego.append(nueva, expediente(e, acciones));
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

  const reto = el("form", undefined, { class: "reto", hidden: "" });
  reto.append(el("h3", "Reto"), el("p", e.pendiente.reto.enunciado));
  for (const o of e.pendiente.reto.opciones) {
    const etiqueta = el("label", undefined, { class: "opcion" });
    etiqueta.append(el("input", undefined, { type: "radio", name: "opcion", value: o.id, "data-opcion": o.id }),
                    el("code", o.texto));
    reto.append(etiqueta);
  }
  reto.append(el("button", "Viajar y responder", { type: "submit", "data-responder": "" }));
  reto.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const marcada = reto.querySelector("input:checked");
    if (elegido && marcada) acciones.alViajar(elegido, Number(marcada.value));
  });
  columnaJuego.append(reto, expediente(e, acciones));
}
