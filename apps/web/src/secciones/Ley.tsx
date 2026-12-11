import { useEffect, useRef } from "react";
import { usePedido, type Ley as DatosLey } from "../api";
import { Fuentes } from "../componentes/Fuentes";
import { fechaDeDia, formatearNumero } from "../formato";
import { cambiarLink } from "../navegacion";

const cerrar = () => cambiarLink({ ley: null });

// Ficha de una ley, en una ventana sobre el tablero. Queda en el link (/ley/27702), así se puede compartir y buscar.
export function Ley({ numero }: { numero: number }) {
  const ventana = useRef<HTMLDialogElement>(null);
  const pedido = usePedido<DatosLey>(`/api/leyes/${numero}`);

  useEffect(() => {
    ventana.current?.showModal();
  }, []);

  const ley = pedido.estado === "listo" ? pedido.datos : null;

  return (
    <dialog ref={ventana} className="ventana" aria-labelledby="ley-titulo" onClose={cerrar}>
      <header className="ventana__encabezado">
        <h2 id="ley-titulo">Ley {formatearNumero(numero)}{ley && `: ${ley.titulo}`}</h2>
        <button type="button" className="atajo" onClick={() => ventana.current?.close()} aria-label="Cerrar">
          ✕
        </button>
      </header>
      {pedido.estado === "cargando" && <p className="aviso">Cargando la ley…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No encontramos la ley {formatearNumero(numero)} entre las publicadas.</p>}
      {ley && (
        <>
          {ley.resumen && <p>{ley.resumen}</p>}
          <p className="nota">
            Sancionada el {fechaDeDia(ley.fechaSancion)} ·{" "}
            {ley.fechaBoletin ? `Publicada en el Boletín Oficial el ${fechaDeDia(ley.fechaBoletin)}` : "Sin fecha de publicación"} ·{" "}
            {ley.articulos === null ? "Artículos sin dato" : `${formatearNumero(ley.articulos)} artículos`}
            {ley.terminaEnComuniquese === false && " (contados por la numeración: revisalo en el texto oficial)"}
          </p>
          <p>
            <a href={ley.urlTexto} target="_blank" rel="noreferrer">
              Texto original sancionado ↗
            </a>
          </p>
          <Fuentes fuentes={[ley.fuente]} />
        </>
      )}
    </dialog>
  );
}
