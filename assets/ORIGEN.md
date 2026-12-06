# Banco de assets: origen de cada imagen

> **Provisionales.** Todas las imágenes de esta carpeta son de relleno,
> descargadas con `wget` el 2026-12-06 a petición del autor, que las
> recreará. **Para recrear una, reemplaza el archivo con el mismo nombre.**
> El juego las busca por su ruta (`assets/tablas/<tabla>.svg`,
> `assets/estados/<estado>.svg`), así que no hay que tocar código.

Si la recreada no es SVG (por ejemplo, PNG), cambia también la extensión
en su fila de la tabla `asset` cuando exista (capítulo 14). Mientras todas
sean SVG, basta con reemplazar el archivo.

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
