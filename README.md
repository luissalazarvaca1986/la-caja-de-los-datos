# ¿Dónde en mi PC coloco mis datos?

Código del juego que acompaña al libro **¿Dónde en mi PC coloco mis datos?**,
cuarto de la serie de Luis Alfonso Salazar Vaca: almacenamiento de datos
acorde al análisis funcional del proyecto, para programadores principiantes.

> **En construcción.** El repositorio está creado y publicado; el juego se
> escribe a la par que el libro.

## El juego

Eres analista del **SOC** (centro de operaciones de seguridad). Un
**ransomware** salta de tabla en tabla por la base de datos del propio juego
intentando cifrarla. Lo persigues viajando por su **diagrama
entidad-relación**:

- Las **pistas de ruta** hablan de la estructura de la tabla siguiente: su
  nombre, sus campos, el tipo de un campo, la longitud de un `VARCHAR`…
- En cada viaje eliges entre **tres destinos**, y en cada tabla resuelves un
  **acertijo** de bases de datos (escoge la sentencia, selecciona el
  concepto…).
- Tabla correcta y acertijo resuelto: el virus huye, el SOC lo sigue y la
  tabla queda **protegida**. Si viajas a la tabla equivocada, el virus
  **cifra** la tabla donde estaba.
- Cada encuentro revela un **rasgo** del virus. Tú anotas los rasgos, filtras
  la tabla de sospechosos y emites la **orden de captura**.
- **Ganas** al quinto encuentro con la orden correcta. **Pierdes** si la orden
  es de otro sospechoso, si no la emitiste o si gastas diez viajes.

Cada partida es un caso nuevo: el ransomware y su ruta se sortean al empezar.

## Stack

Web nativa ---HTML, CSS y JavaScript, sin frameworks---. Todo se guarda en
**IndexedDB**, la base de datos que trae el navegador. Las consultas SQL que
escribe el jugador las ejecuta un **intérprete SQL propio** escrito en
JavaScript. Nada de servidores.

## Jugar

**En línea:** <https://luissalazarvaca1986.github.io/la-caja-de-los-datos/>
(GitHub Pages publica la rama `main` en cada empuje; ver
`.github/workflows/pages.yml`).

## Aviso

Este juego es una implementación original con fines educativos. Se inspira en
el género de los juegos de búsqueda y captura con pistas, popularizado por un
clásico de 1985, y no reproduce sus personajes, textos, gráficos, sonidos ni
otros activos. No está afiliado ni respaldado por los titulares de ese juego.

## Licencia

MIT. Ver `LICENSE`.
