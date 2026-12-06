#!/usr/bin/env python3
"""
Genera el diagrama entidad-relación del juego a partir de modelo/modelo.json.

  python3 tools/diagrama.py            -> modelo/modelo-entidad-relacion.pdf
  python3 tools/diagrama.py --mapa     -> modelo/mapa-tablas.pdf
                                          (solo nombres de tabla y relaciones:
                                          la vista que cabe en una página del libro)
  python3 tools/diagrama.py --posiciones -> modelo/mapa.json
                                          (dónde va cada tabla en el mapa del juego)

El JSON es la única fuente: el diagrama no se edita a mano, se regenera.
Necesita Graphviz (la orden `dot`, con el motor neato para el mapa). Si el
`dot` del sistema no lo trae, la variable DOT da otra orden, por ejemplo un
contenedor:  DOT="docker run --rm -i graphviz-taller dot" python3 tools/diagrama.py --posiciones
"""
import html, json, os, shlex, subprocess, sys

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
MODELO = os.path.join(RAIZ, "modelo", "modelo.json")
SALIDA = os.path.join(RAIZ, "modelo", "modelo-entidad-relacion.pdf")
SALIDA_MAPA = os.path.join(RAIZ, "modelo", "mapa-tablas.pdf")
SALIDA_POSICIONES = os.path.join(RAIZ, "modelo", "mapa.json")
DOT = shlex.split(os.environ.get("DOT", "dot"))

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

def grafo_mapa(modelo):
    """El grafo del mapa en lenguaje dot: solo nombres y relaciones."""
    lineas = ['graph mapa {', '  graph [layout=neato, overlap=false, splines=true, sep="+6", start=4, fontname="Helvetica"];',
              '  node [shape=box, style="rounded,filled", fillcolor="#e8eef5", color="#1f3a5f", fontname="Helvetica", fontsize=11, margin="0.08,0.04"];',
              '  edge [color="#555555", len=0.85];']
    for t in modelo.values():
        lineas.append(f'  "{t["nombre"]}";')
    for t in modelo.values():
        for r in t["relaciones"]:
            lineas.append(f'  "{t["nombre"]}" -- "{r["tabla"]}";')
    lineas.append("}")
    return "\n".join(lineas)

def mapa(modelo):
    """Solo los nombres de las tablas y sus relaciones, sin columnas."""
    pdf = subprocess.run([*DOT, "-Tpdf"], input=grafo_mapa(modelo).encode("utf-8"), check=True, capture_output=True).stdout
    open(SALIDA_MAPA, "wb").write(pdf)
    print("Generado:", os.path.relpath(SALIDA_MAPA, RAIZ))

def posiciones(modelo):
    """La posición de cada tabla en el mapa, para que el juego lo dibuje
    (capítulo 15). La misma disposición que mapa-tablas.pdf. Coordenadas en
    puntos, con el origen arriba a la izquierda, como en SVG."""
    salida = subprocess.run([*DOT, "-Tjson"], input=grafo_mapa(modelo).encode("utf-8"),
                            check=True, capture_output=True).stdout
    g = json.loads(salida)
    _, _, ancho, alto = (float(v) for v in g["bb"].split(","))
    tablas = {}
    for o in g["objects"]:
        x, y = (float(v) for v in o["pos"].split(","))
        tablas[o["name"]] = {"x": round(x, 1), "y": round(alto - y, 1),
                             "ancho": round(float(o["width"]) * 72, 1), "alto": round(float(o["height"]) * 72, 1)}
    relaciones = sorted({tuple(sorted((t["nombre"], r["tabla"]))) for t in modelo.values() for r in t["relaciones"]})
    datos = {"_origen": "Generado por tools/diagrama.py --posiciones desde modelo/modelo.json. No editar a mano.",
             "ancho": round(ancho, 1), "alto": round(alto, 1), "tablas": tablas,
             "relaciones": [list(r) for r in relaciones]}
    with open(SALIDA_POSICIONES, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print("Generado:", os.path.relpath(SALIDA_POSICIONES, RAIZ))

def main():
    with open(MODELO, encoding="utf-8") as f:
        modelo = json.load(f)
    if "--mapa" in sys.argv:
        return mapa(modelo)
    if "--posiciones" in sys.argv:
        return posiciones(modelo)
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
    pdf = subprocess.run([*DOT, "-Tpdf"], input=dot.encode("utf-8"), check=True, capture_output=True).stdout
    open(SALIDA, "wb").write(pdf)
    print("Generado:", os.path.relpath(SALIDA, RAIZ))

if __name__ == "__main__":
    sys.exit(main())
