# Banco de assets: origen de cada imagen

> **Provisionales.** Todas las imágenes de esta carpeta son de relleno,
> descargadas con `wget` el 2026-12-06 a petición del autor, que las
> recreará. **Para recrear una, reemplaza el archivo con el mismo nombre.**
> El juego las busca por su ruta (`assets/tablas/<tabla>.svg`,
> `assets/estados/<estado>.svg`), así que no hay que tocar código.

**Conserva el nombre y la extensión (`.svg`).** El catálogo del banco
(`datos/assets.json`, tabla `asset` de la base) guarda la ruta de cada
imagen, y el juego solo **añade** las rutas nuevas a la base al arrancar:
nunca borra ni cambia una fila que ya está (capítulo 14). Una imagen
recreada con el mismo nombre se ve sin más; con otra extensión, las bases de
quien ya jugó seguirían apuntando al archivo viejo, y una segunda imagen para
la misma tabla la rechaza la base (`asset.tabla` es `UNIQUE`).

**Para añadir una imagen nueva:** déjala en `assets/tablas/` (con el nombre
de la tabla que ilustra) o en `assets/estados/`, y ejecuta
`python3 tools/banco.py`, que regenera `datos/assets.json` leyendo las
medidas de cada archivo.

## De dónde salen

Todas son iconos de **Tabler Icons 3.55.0** (estilo *outline*, 24×24),
licencia **MIT** (texto completo en `LICENCIA-tabler-icons.txt`, que debe
acompañarlas mientras se usen). Se bajaron tal cual, sin modificar.

| Archivo | Representa | Icono de Tabler | URL |
|---|---|---|---|
| `tablas/analista.svg` | la tabla `analista` | `user` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/user.svg |
| `tablas/mision.svg` | la tabla `mision` | `target` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/target.svg |
| `tablas/viaje.svg` | la tabla `viaje` | `route` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/route.svg |
| `tablas/proteccion.svg` | la tabla `proteccion` | `shield-check` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/shield-check.svg |
| `tablas/pista.svg` | la tabla `pista` | `zoom-question` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/zoom-question.svg |
| `tablas/ransomware.svg` | la tabla `ransomware` | `virus` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/virus.svg |
| `tablas/familia.svg` | la tabla `familia` | `hierarchy` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/hierarchy.svg |
| `tablas/vector_entrada.svg` | la tabla `vector_entrada` | `door-enter` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/door-enter.svg |
| `tablas/lenguaje.svg` | la tabla `lenguaje` | `code` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/code.svg |
| `tablas/moneda_rescate.svg` | la tabla `moneda_rescate` | `currency-bitcoin` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/currency-bitcoin.svg |
| `tablas/concepto.svg` | la tabla `concepto` | `book` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/book.svg |
| `tablas/pregunta.svg` | la tabla `pregunta` | `help` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/help.svg |
| `tablas/opcion.svg` | la tabla `opcion` | `list-check` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/list-check.svg |
| `tablas/respuesta.svg` | la tabla `respuesta` | `message-check` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/message-check.svg |
| `tablas/asset.svg` | la tabla `asset` | `photo` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/photo.svg |
| `tablas/escena.svg` | la tabla `escena` | `movie` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/movie.svg |
| `tablas/orden_captura.svg` | la tabla `orden_captura` | `gavel` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/gavel.svg |
| `estados/protegida.svg` | una tabla protegida (verde) | `shield-check` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/shield-check.svg |
| `estados/cifrada.svg` | una tabla cifrada (rojo) | `lock` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/lock.svg |
| `estados/lupa.svg` | una tabla donde el SOC busca con la lupa | `search` | https://cdn.jsdelivr.net/npm/@tabler/icons@3.55.0/icons/outline/search.svg |

Para volver a descargarlas: cada URL de la tabla, con
`wget -O assets/<archivo> <URL>`.
