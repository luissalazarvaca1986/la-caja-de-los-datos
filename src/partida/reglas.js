// Las reglas de un viaje y del final. Capítulo 15; línea editorial §10.

export const MENSAJES = {
  victoria: "Ransomware identificado y contenido. Excelente trabajo",
  derrota: "Tus datos han sido cifrados, Fin del Juego",
};
export const ENCUENTROS_PARA_CAPTURAR = 5;
export const VIAJES_MAXIMOS = 10;

// El cuadro de los cuatro casos. En los cuatro, el virus salta después.
//   tabla correcta + reto bien: el virus huye y el SOC lo sigue; encuentro;
//                               la tabla queda protegida
//   tabla correcta + reto mal:  el virus salta; el SOC no lo sigue; nada se
//                               cifra
//   tabla equivocada + bien:    el SOC busca con la lupa; se cifra la tabla
//                               donde estaba el virus
//   tabla equivocada + mal:     ni SOC ni virus; se cifra la tabla del virus
export function resolverViaje({ destino, virus, retoBien }) {
  const tablaCorrecta = destino === virus;
  const encuentro = tablaCorrecta && retoBien;
  return {
    tablaCorrecta,
    retoBien,
    encuentro,
    protegida: encuentro ? destino : null,
    cifrada: tablaCorrecta ? null : virus,
    escena: tablaCorrecta ? (retoBien ? "huye-y-sigue" : "salta-sin-seguir")
                          : (retoBien ? "lupa" : "nada"),
  };
}

// El final, o null si la partida sigue.
export function final({ encuentros, viajes, orden, culpable }) {
  if (encuentros >= ENCUENTROS_PARA_CAPTURAR) {
    if (orden === null || orden === undefined) return { resultado: "sin-orden", mensaje: MENSAJES.derrota };
    if (orden !== culpable) return { resultado: "orden-errada", mensaje: MENSAJES.derrota };
    return { resultado: "victoria", mensaje: MENSAJES.victoria };
  }
  if (viajes >= VIAJES_MAXIMOS) return { resultado: "sin-viajes", mensaje: MENSAJES.derrota };
  return null;
}
