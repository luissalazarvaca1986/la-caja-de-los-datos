#!/usr/bin/env python3
"""
Genera datos/assets.json, el catálogo del banco de arte, a partir de los
archivos de assets/. Capítulo 14.

  python3 tools/banco.py

Una fila por imagen: ruta, tipo (la extensión), ancho y alto (leídos del
propio archivo) y, para las de assets/tablas/, la tabla del mapa que ilustran
(el nombre del archivo, que tiene que ser una tabla del modelo). Las de
assets/estados/ no ilustran ninguna tabla.

Para añadir o recrear arte: deja el archivo en su carpeta, con su nombre, y
vuelve a ejecutar esta herramienta. El juego incorpora las filas nuevas a la
base al arrancar.
"""
import json, os, re, struct, sys

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SALIDA = os.path.join(RAIZ, "datos", "assets.json")
MODELO = os.path.join(RAIZ, "modelo", "modelo.json")

def medidas(ruta):
    ext = os.path.splitext(ruta)[1].lower()
    if ext == ".svg":
        texto = open(ruta, encoding="utf-8").read()
        ancho = re.search(r'<svg[^>]*\swidth="(\d+)"', texto, re.S)
        alto = re.search(r'<svg[^>]*\sheight="(\d+)"', texto, re.S)
        if ancho and alto:
            return int(ancho.group(1)), int(alto.group(1))
        caja = re.search(r'viewBox="[\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)"', texto)
        if caja:
            return round(float(caja.group(1))), round(float(caja.group(2)))
    if ext == ".png":
        with open(ruta, "rb") as f:
            cabecera = f.read(24)
        return struct.unpack(">II", cabecera[16:24])
    sys.exit(f"No sé leer las medidas de {ruta}")

def main():
    tablas = set(json.load(open(MODELO, encoding="utf-8")))
    filas = []
    for carpeta in ("tablas", "estados"):
        directorio = os.path.join(RAIZ, "assets", carpeta)
        for nombre in sorted(os.listdir(directorio)):
            base, ext = os.path.splitext(nombre)
            if ext.lower() not in (".svg", ".png"):
                continue
            ancho, alto = medidas(os.path.join(directorio, nombre))
            fila = {"ruta": f"assets/{carpeta}/{nombre}", "tipo": ext[1:].lower(),
                    "ancho": ancho, "alto": alto}
            if carpeta == "tablas":
                if base not in tablas:
                    sys.exit(f"assets/tablas/{nombre}: «{base}» no es una tabla del modelo")
                fila["tabla"] = base
            filas.append(fila)
    with open(SALIDA, "w", encoding="utf-8") as f:
        json.dump(filas, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"Generado: datos/assets.json ({len(filas)} imágenes)")

if __name__ == "__main__":
    main()
