import { useState, type RefObject } from "react";
import { armarImagen, nombreDeArchivo, type ItemLeyenda } from "./imagenGrafico";
import { useSeccion } from "./Seccion";

interface Props {
  // Contenedor del gráfico: se usa el primer SVG que tenga adentro.
  lienzo: RefObject<HTMLElement | null>;
  titulo: string;
  // Lo que hace falta para entender la imagen fuera del sitio (unidad, cámara, años) y no dice el título.
  detalle?: string;
  leyenda?: ItemLeyenda[];
}

type Estado = "listo" | "armando" | "copiado" | "error";

// "Descargar imagen" y "Compartir" para cada gráfico. La imagen lleva el título, la fuente de los datos y cule.ar.
// Compartir usa el menú del teléfono si lo hay (con la imagen); si no, copia el link de la vista actual.
export function AccionesGrafico({ lienzo, titulo, detalle, leyenda = [] }: Props) {
  const seccion = useSeccion();
  const [estado, setEstado] = useState<Estado>("listo");

  const imagen = async () => {
    // El gráfico es el SVG más grande: la leyenda de Recharts también usa SVG chiquitos para sus marcas.
    const area = (elemento: SVGSVGElement) => elemento.getBoundingClientRect().width * elemento.getBoundingClientRect().height;
    const svg = [...(lienzo.current?.querySelectorAll("svg") ?? [])].sort((a, b) => area(b) - area(a))[0];
    if (!svg) throw new Error("El gráfico no está a la vista");
    const subtitulo = [seccion.titulo !== titulo && seccion.titulo, detalle].filter(Boolean).join(" · ");
    return armarImagen({ svg, titulo, detalle: subtitulo, leyenda, fuentes: seccion.fuentes });
  };

  const conAviso = (accion: () => Promise<Estado | void>) => async () => {
    setEstado("armando");
    try {
      const final = await accion();
      setEstado(final ?? "listo");
      if (final === "copiado") setTimeout(() => setEstado("listo"), 2500);
    } catch (error) {
      // Cerrar el menú de compartir sin elegir nada no es un error.
      if (error instanceof DOMException && error.name === "AbortError") return setEstado("listo");
      console.error(error);
      setEstado("error");
    }
  };

  const descargar = conAviso(async () => {
    const url = URL.createObjectURL(await imagen());
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombreDeArchivo(titulo);
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  const compartir = conAviso(async () => {
    const url = window.location.href;
    const texto = `${titulo}. Datos públicos con su fuente en cule.ar`;
    if (navigator.share) {
      const archivo = new File([await imagen()], nombreDeArchivo(titulo), { type: "image/png" });
      const conImagen = navigator.canShare?.({ files: [archivo] }) ? { files: [archivo] } : {};
      await navigator.share({ title: titulo, text: texto, url, ...conImagen });
      return;
    }
    await navigator.clipboard.writeText(url);
    return "copiado";
  });

  return (
    <span className="acciones-grafico">
      <button type="button" className="atajo" onClick={descargar} disabled={estado === "armando"}>
        Descargar imagen
      </button>
      <button type="button" className="atajo" onClick={compartir} disabled={estado === "armando"}>
        {estado === "copiado" ? "Link copiado ✓" : "Compartir"}
      </button>
      {estado === "error" && (
        <span className="nota" role="status">
          No se pudo. Probá de nuevo.
        </span>
      )}
    </span>
  );
}
