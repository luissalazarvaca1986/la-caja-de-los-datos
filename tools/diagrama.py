#!/usr/bin/env python3
"""
Genera el diagrama entidad-relación del juego a partir de modelo/modelo.json.

  python3 tools/diagrama.py            -> modelo/modelo-entidad-relacion.pdf
  python3 tools/diagrama.py --mapa     -> modelo/mapa-tablas.pdf
                                          (solo nombres de tabla y relaciones:
                                          la vista que cabe en una página del libro)

El JSON es la única fuente: el diagrama no se edita a mano, se regenera.
Necesita Graphviz (la orden `dot`).
"""
import html, json, os, subprocess, sys

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MODELO = os.path.join(RAIZ, "modelo", "modelo.json")
SALIDA = os.path.join(RAIZ, "modelo", "modelo-entidad-relacion.pdf")
SALIDA_MAPA = os.path.join(RAIZ, "modelo", "mapa-tablas.pdf")

def marcas(c):
    m = []
    if c.get("pk"): m.append("PK")
    if c.get("obligatorio"): m.append("NN")
    if c.get("unico"): m.append("U")
    return " ".join(m)

def nodo(t, fks):
    filas = [f'<TR><TD COLSPAN="3" BGCOLOR="#1f3a5f"><FONT COLOR="white"><B>{html.escape(t["nombre"])}</B></FONT></TD></TR>']
    for c in t["campos"]:
        nombre = html.escape(c["nombre"])
        if c.get("pk"): nombre = f"<B>{nombre}</B>"
        if c["nombre"] in fks: nombre = f"<I>{nombre}</I>"
        filas.append(f'<TR><TD ALIGN="LEFT" PORT="{c["nombre"]}">{nombre}</TD>'
                     f'<TD ALIGN="LEFT">{html.escape(c["tipo"])}</TD>'
                     + (f'<TD ALIGN="LEFT"><FONT POINT-SIZE="9">{marcas(c)}</FONT></TD></TR>'
                        if marcas(c) else '<TD> </TD></TR>'))
    return f'  "{t["nombre"]}" [label=<<TABLE BORDER="0" CELLBORDER="1" CELLSPACING="0" CELLPADDING="4">{"".join(filas)}</TABLE>>];'

def mapa(modelo):
    """Solo los nombres de las tablas y sus relaciones, sin columnas."""
    lineas = ['graph mapa {', '  graph [layout=neato, overlap=false, splines=true, sep="+6", start=4, fontname="Helvetica"];',
              '  node [shape=box, style="rounded,filled", fillcolor="#e8eef5", color="#1f3a5f", fontname="Helvetica", fontsize=11, margin="0.08,0.04"];',
              '  edge [color="#555555", len=0.85];']
    for t in modelo.values():
        lineas.append(f'  "{t["nombre"]}";')
    for t in modelo.values():
        for r in t["relaciones"]:
            lineas.append(f'  "{t["nombre"]}" -- "{r["tabla"]}";')
    lineas.append("}")
    subprocess.run(["dot", "-Tpdf", "-o", SALIDA_MAPA], input="\n".join(lineas).encode("utf-8"), check=True)
    print("Generado:", os.path.relpath(SALIDA_MAPA, RAIZ))

def main():
    with open(MODELO, encoding="utf-8") as f:
        modelo = json.load(f)
    if "--mapa" in sys.argv:
        return mapa(modelo)
    lineas = ['digraph modelo {', '  graph [rankdir=LR, fontname="Helvetica", label=<<B>¿Dónde en mi PC coloco mis datos?</B>>, labelloc=t, fontsize=16];',
              '  node [shape=plain, fontname="Helvetica", fontsize=10];',
              '  edge [arrowhead=crow, arrowtail=none, color="#555555"];']
    for t in modelo.values():
        fks = {r["campo"] for r in t["relaciones"]}
        lineas.append(nodo(t, fks))
    for t in modelo.values():
        for r in t["relaciones"]:
            lineas.append(f'  "{r["tabla"]}":"{r["campoDestino"]}" -> "{t["nombre"]}":"{r["campo"]}";')
    lineas.append("}")
    dot = "\n".join(lineas)
    subprocess.run(["dot", "-Tpdf", "-o", SALIDA], input=dot.encode("utf-8"), check=True)
    print("Generado:", os.path.relpath(SALIDA, RAIZ))

if __name__ == "__main__":
    sys.exit(main())
