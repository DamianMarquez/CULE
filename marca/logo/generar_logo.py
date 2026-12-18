"""Genera el logo de Cule.ar (CULE¹) en SVG con el texto convertido a curvas.

Uso:
    pip install fonttools
    python generar_logo.py RUTA_INTER_900.ttf RUTA_PLEX_MONO_500.ttf CARPETA_SALIDA

Salida (versión clara y oscura de cada una):
    cule-logo-*.svg    CULE¹ + "¹ CONTROL UNIFICADO LEGISLATIVO Y ECONÓMICO"
    cule-marca-*.svg   CULE¹ sin la sigla, para usos chicos
    cule-avatar-*.svg  C¹ centrado en 1080 × 1080, para la foto de perfil

Los PNG se exportan desde estos SVG (ver marca/README.md).
"""
import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

SIGLA = "¹ CONTROL UNIFICADO LEGISLATIVO Y ECONÓMICO"
# tema: (tinta, gris, papel)
TEMAS = {"claro": ("#191919", "#666666", "#F6F6F4"), "oscuro": ("#F6F6F4", "#9C9C9C", "#191919")}


def texto(fuente, s, size, x0, y0, tracking=0.0):
    """Devuelve (path SVG, x final, caja) del texto s en la fuente dada."""
    glifos = fuente.getGlyphSet()
    cmap = fuente.getBestCmap()
    k = size / fuente["head"].unitsPerEm
    pen, caja, x = SVGPathPen(glifos), BoundsPen(glifos), x0
    for ch in s:
        glifo = glifos[cmap[ord(ch)]]
        t = (k, 0, 0, -k, x, y0)
        glifo.draw(TransformPen(pen, t))
        glifo.draw(TransformPen(caja, t))
        x += glifo.width * k + tracking * size
    return pen.getCommands(), x - tracking * size, caja.bounds


def svg(w, h, cuerpo, fondo=None):
    bg = f'<rect width="{w}" height="{h}" fill="{fondo}"/>' if fondo else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" width="{w:.0f}" height="{h:.0f}">{bg}{cuerpo}</svg>\n'


def main(ruta_inter, ruta_mono, salida):
    inter, mono = TTFont(ruta_inter), TTFont(ruta_mono)
    for tema, (tinta, gris, papel) in TEMAS.items():
        margen, size = 40, 200
        d, xf, caja = texto(inter, "CULE", size, margen, margen + 0.73 * size, -0.025)
        d_sup, x_sup, _ = texto(mono, "¹", 0.42 * size, xf - 0.02 * size, caja[1] + 0.30 * size)
        d_sig, x_sig, caja_sig = texto(mono, SIGLA, 0.115 * size, margen + 6, caja[3] + 0.26 * size, 0.03)
        marca = f'<path d="{d}" fill="{tinta}"/><path d="{d_sup}" fill="{gris}"/>'
        with open(f"{salida}/cule-logo-{tema}.svg", "w") as f:
            f.write(svg(max(x_sup, x_sig) + margen, caja_sig[3] + margen, marca + f'<path d="{d_sig}" fill="{gris}"/>'))
        with open(f"{salida}/cule-marca-{tema}.svg", "w") as f:
            f.write(svg(x_sup + margen, caja[3] + margen, marca))

        lado, size = 1080, 560
        d_c, x_c, caja_c = texto(inter, "C", size, 0, 0)
        d_s, _, caja_s = texto(mono, "¹", 0.42 * size, x_c - 0.04 * size, caja_c[1] + 0.30 * size)
        tx = lado / 2 - (caja_c[0] + caja_s[2]) / 2
        ty = lado / 2 - (min(caja_c[1], caja_s[1]) + caja_c[3]) / 2
        cuerpo = f'<g transform="translate({tx:.1f} {ty:.1f})"><path d="{d_c}" fill="{tinta}"/><path d="{d_s}" fill="{gris}"/></g>'
        with open(f"{salida}/cule-avatar-{tema}.svg", "w") as f:
            f.write(svg(lado, lado, cuerpo, papel))


if __name__ == "__main__":
    main(*sys.argv[1:4])
