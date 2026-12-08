import type { Fuente } from "../api";
import { formatearFecha } from "../formato";

interface Props {
  fuentes: Fuente[];
}

// Siempre a la vista, debajo del dato. Las fuentes no oficiales se marcan para que nadie las tome como palabra final.
export function Fuentes({ fuentes }: Props) {
  // Dos datasets pueden compartir la página del portal: se distinguen por nombre.
  const unicas = [...new Map(fuentes.map((fuente) => [`${fuente.url}|${fuente.nombre}`, fuente])).values()];
  if (unicas.length === 0) return null;

  return (
    <footer className="fuentes">
      <span className="fuentes__titulo">{unicas.length > 1 ? "Fuentes originales" : "Fuente original"} (revisá el dato ahí):</span>
      <ul>
        {unicas.map((fuente) => (
          <li key={`${fuente.url}|${fuente.nombre}`}>
            <a href={fuente.url} target="_blank" rel="noreferrer">
              {fuente.nombre} ↗
            </a>{" "}
            · {fuente.organismo} · descargado el {formatearFecha(fuente.descargadoEn)}
            {!fuente.esOficial && (
              <span className="etiqueta etiqueta--aviso" title="Fuente no oficial: puede estar incompleta. La validamos contra la fuente oficial.">
                No oficial
              </span>
            )}
          </li>
        ))}
      </ul>
    </footer>
  );
}
