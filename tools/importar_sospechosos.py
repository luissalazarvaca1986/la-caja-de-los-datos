#!/usr/bin/env python3
"""Importa los sospechosos aprobados a datos/sospechosos.json.

Fuente: la nota del libro «Los 10 sospechosos del juego» (aprobada por el
autor el 2026-12-03), que se pasa como argumento. De ella salen:
  - la tabla de los diez sospechosos y sus cinco rasgos;
  - la descripción de cada uno (los párrafos «**Nombre.** …»);
  - el catálogo de familias, que la nota da completo (cinco).
Los demás catálogos (vector de entrada, lenguaje, moneda) la nota no los da
con nombres: se importan solo los valores que usan los sospechosos.

El nombre de cada moneda NO está en la nota: es el nombre común de la moneda
de ese código (ETH, BTC, ZEC, XMR), y se deja escrito aquí.

Uso: python3 tools/importar_sospechosos.py <ruta a la nota> > datos/sospechosos.json
"""
import json
import re
import sys

NOMBRE_DE_MONEDA = {"ETH": "Ether", "BTC": "Bitcoin", "ZEC": "Zcash", "XMR": "Monero"}

nota = open(sys.argv[1], encoding="utf-8").read()

# --- Tabla de sospechosos -------------------------------------------------------
lineas = [l for l in nota.splitlines() if l.startswith("| ")]
cabecera = [c.strip() for c in lineas[0].strip("|").split("|")]
assert cabecera == ["Sospechoso", "Familia", "Vector de entrada", "Lenguaje", "Moneda", "Extensión"], cabecera
filas = [[c.strip() for c in l.strip("|").split("|")] for l in lineas[1:]]
filas = [f for f in filas if len(f) == 6 and not set(f[0]) <= set("-")]
assert len(filas) == 10, len(filas)

# --- Descripciones ----------------------------------------------------------------
descripciones = dict(re.findall(r"^\*\*([^*]+?)\.\*\* (.+)$", nota, re.M))

# --- Catálogos ---------------------------------------------------------------------
m = re.search(r"\*\*Familia:\*\*\s*([^(]+)\(", nota)
familias = [v.strip() for v in m.group(1).split(",") if v.strip()]

def usados(i):
    vistos = []
    for f in filas:
        if f[i] not in vistos:
            vistos.append(f[i])
    return vistos

vectores, lenguajes, monedas = usados(2), usados(3), usados(4)
ids = lambda lista: {v: i + 1 for i, v in enumerate(lista)}
id_familia, id_vector, id_lenguaje, id_moneda = ids(familias), ids(vectores), ids(lenguajes), ids(monedas)

datos = {
    "_origen": "material/notas/2026-12-03_sospechosos.md (aprobada por el autor el 2026-12-03); "
               "nombres de moneda: nombre común de cada código, no está en la nota",
    "familia": [{"id": i, "nombre": v} for v, i in id_familia.items()],
    "vector_entrada": [{"id": i, "nombre": v} for v, i in id_vector.items()],
    "lenguaje": [{"id": i, "nombre": v} for v, i in id_lenguaje.items()],
    "moneda_rescate": [{"id": i, "codigo": v, "nombre": NOMBRE_DE_MONEDA[v]} for v, i in id_moneda.items()],
    "ransomware": [{
        "id": n + 1, "alias": f[0], "descripcion": descripciones[f[0]],
        "familia_id": id_familia[f[1]], "vector_id": id_vector[f[2]],
        "lenguaje_id": id_lenguaje[f[3]], "moneda_id": id_moneda[f[4]],
        "extension_cifrado": f[5],
    } for n, f in enumerate(filas)],
}
print(json.dumps(datos, ensure_ascii=False, indent=2))
