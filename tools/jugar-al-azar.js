// Partidas jugadas al azar, para las pruebas y los guiones del libro.
// Capítulo 17. No es parte del juego: la vista no lo usa.
//
// Juega n misiones con un motor ya arrancado: en cada viaje elige uno de los
// tres destinos y una de las opciones del reto al azar (con la función azar
// que se le pase, para que la semilla fije las partidas). Cada misión dura
// entre 1 y 10 viajes, o menos si termina antes. A una de cada tres se le
// emite la orden contra el culpable antes del cuarto viaje, para que haya
// órdenes guardadas; leerCulpable(id) lo lee de la base, cosa que la vista
// no puede hacer. Si sinViajes, la última misión se deja sin ningún viaje.

export async function jugarAlAzar(motor, n, azar, { leerCulpable, sinViajes = false } = {}) {
  const elegir = (xs) => xs[Math.floor(azar() * xs.length)];
  const jugadas = sinViajes ? n - 1 : n;
  for (let i = 0; i < jugadas; i++) {
    let e = await motor.nuevaMision();
    const viajes = 1 + Math.floor(azar() * 10);
    for (let v = 0; v < viajes && e.pendiente; v++) {
      if (i % 3 === 0 && v === 3) {
        e = await motor.emitirOrden(e.id, await leerCulpable(e.id));
        if (!e.pendiente) break;
      }
      const viaje = await motor.viajar(e.id, elegir(e.pendiente.destinos),
                                       elegir(e.pendiente.reto.opciones).id);
      e = viaje.estado;
    }
  }
  if (sinViajes) await motor.nuevaMision();
}
