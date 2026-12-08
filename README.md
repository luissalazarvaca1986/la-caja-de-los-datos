# ¿Dónde en mi PC coloco mis datos?

Código del juego que acompaña al libro **¿Dónde en mi PC coloco mis datos?**,
cuarto de la serie de Luis Alfonso Salazar Vaca: almacenamiento de datos
acorde al análisis funcional del proyecto, para programadores principiantes.

> **Se puede jugar.** Una misión completa: persecución por el mapa, retos,
> rasgos, orden de captura y finales (capítulo 15). Los retos y las imágenes
> son provisionales. Lo que falta se escribe a la par que el libro.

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

**En tu equipo:** el juego se carga como módulo de JavaScript, y abierto con
doble clic desde el disco Chromium lo bloquea. Sirve la carpeta por http, por
ejemplo con Python, y abre la dirección que te dé:

```bash
python3 -m http.server 8000      # y abre http://localhost:8000
```

La primera vez, el juego crea su base de datos en tu navegador a partir de
`modelo/modelo.sql` y `modelo/modelo.json`. Desde entonces lee la base, no los
archivos.

## Tu partida

La partida vive en la base de tu navegador (IndexedDB), y el navegador puede
borrarla si le falta espacio. Al empezar tu primera misión el juego le pide que
no lo haga (`navigator.storage.persist()`); cada navegador decide, y la pantalla
de inicio dice qué contestó.

- **Exportar mis partidas** descarga un archivo JSON con tus misiones.
- **Importar partidas** lo restaura, en este navegador o en otro: sustituye las
  partidas que hubiera, y si alguna fila del archivo no cumple el modelo, no
  entra ninguna.

**Si cambias el modelo** (`modelo/modelo.json`), sube el número de
`modelo/version.json` y pon la huella nueva (una prueba te lo recuerda):

```bash
sha256sum modelo/modelo.json
```

Al abrir el juego, una base con una versión anterior se pone al día sola.

## Aviso

Este juego es una implementación original con fines educativos. Se inspira en
el género de los juegos de búsqueda y captura con pistas, popularizado por un
clásico de 1985, y no reproduce sus personajes, textos, gráficos, sonidos ni
otros activos. No está afiliado ni respaldado por los titulares de ese juego.

## Licencia

MIT. Ver `LICENSE`.
