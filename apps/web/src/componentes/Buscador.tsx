import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { usePedido, type LegisladoresEncontrados, type VotacionesEncontradas } from "../api";
import { CAMARAS } from "../camaras";
import { formatearFecha, formatearNumero } from "../formato";
import { legisladorEnLink, urlConCambios } from "../navegacion";
import { useDemorado } from "./useDemorado";

const MINIMO_LETRAS = 2;
const VOTACIONES_A_MOSTRAR = 8;
const RESULTADO = { afirmativo: "Aprobada", negativo: "Rechazada" } as const;

const anioDe = (dia: string) => Number(dia.slice(0, 4));
const rango = (desde: number, hasta: number) => Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i).join(",");
// Atajo de teclado: Ctrl+K (⌘K en Mac) o "/" fuera de un campo de texto.
const ATAJO = /Mac|iPhone|iPad/.test(navigator.userAgent) ? "⌘K" : "Ctrl K";
const esCampoDeTexto = (elemento: EventTarget | null) =>
  elemento instanceof HTMLElement && (elemento.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(elemento.tagName));

// Buscador de todo el sitio, siempre a mano en la barra: diputados y senadores de todos los años, y votaciones por título.
// Cada resultado es un link real a su página (ficha del legislador con sus años, o la votación).
export function Buscador() {
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const buscado = useDemorado(texto.trim());
  const consulta = buscado.length >= MINIMO_LETRAS ? encodeURIComponent(buscado) : null;
  const legisladores = usePedido<LegisladoresEncontrados>(consulta && `/api/votaciones/legisladores/buscar?texto=${consulta}`);
  const votaciones = usePedido<VotacionesEncontradas>(consulta && `/api/votaciones/buscar?texto=${consulta}&limite=${VOTACIONES_A_MOSTRAR}`);

  useEffect(() => {
    const atajo = (evento: globalThis.KeyboardEvent) => {
      const conModificador = (evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === "k";
      if (conModificador || (evento.key === "/" && !esCampoDeTexto(evento.target))) {
        evento.preventDefault();
        campo.current?.focus();
      }
    };
    const clicAfuera = (evento: MouseEvent) => {
      if (!caja.current?.contains(evento.target as Node)) setAbierto(false);
    };
    document.addEventListener("keydown", atajo);
    document.addEventListener("mousedown", clicAfuera);
    return () => {
      document.removeEventListener("keydown", atajo);
      document.removeEventListener("mousedown", clicAfuera);
    };
  }, []);

  // Flechas para moverse entre los resultados; Escape cierra.
  const moverse = (evento: KeyboardEvent<HTMLDivElement>) => {
    if (evento.key === "Escape") {
      setAbierto(false);
      campo.current?.focus();
      return;
    }
    if (evento.key !== "ArrowDown" && evento.key !== "ArrowUp") return;
    const enlaces = [...(caja.current?.querySelectorAll<HTMLAnchorElement>(".buscador__resultados a") ?? [])];
    if (enlaces.length === 0) return;
    evento.preventDefault();
    const actual = enlaces.indexOf(document.activeElement as HTMLAnchorElement);
    const siguiente = evento.key === "ArrowDown" ? actual + 1 : actual - 1;
    if (siguiente < 0) campo.current?.focus();
    else enlaces[Math.min(siguiente, enlaces.length - 1)].focus();
  };

  const elegir = () => {
    setAbierto(false);
    setTexto("");
  };
  const listos = legisladores.estado === "listo" && votaciones.estado === "listo";
  const sinResultados = listos && legisladores.datos.legisladores.length === 0 && votaciones.datos.votaciones.length === 0;

  return (
    <div className="buscador" ref={caja} onKeyDown={moverse}>
      <label className="buscador__campo">
        <span className="visualmente-oculto">Buscar un legislador o una votación</span>
        <input
          ref={campo}
          type="search"
          value={texto}
          placeholder="Buscar legislador o votación"
          onChange={(evento) => {
            setTexto(evento.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          aria-controls="buscador-resultados"
          aria-expanded={abierto && consulta !== null}
        />
        <kbd aria-hidden="true">{ATAJO}</kbd>
      </label>
      {abierto && consulta !== null && (
        <div className="buscador__resultados" id="buscador-resultados" aria-live="polite">
          {(legisladores.estado === "cargando" || votaciones.estado === "cargando") && <p className="nota">Buscando…</p>}
          {(legisladores.estado === "error" || votaciones.estado === "error") && <p className="aviso aviso--error">No pudimos buscar. Probá de nuevo en un rato.</p>}
          {sinResultados && <p className="nota">No encontramos legisladores ni votaciones con “{buscado}”.</p>}
          {legisladores.estado === "listo" && legisladores.datos.legisladores.length > 0 && (
            <section>
              <h3>Diputados y senadores</h3>
              <ul>
                {legisladores.datos.legisladores.map((legislador) => (
                  <li key={`${legislador.camara}-${legislador.id}`}>
                    <a
                      href={urlConCambios({
                        camara: legislador.camara,
                        legislador: legisladorEnLink(legislador.id, legislador.nombre),
                        anios: rango(anioDe(legislador.primeraVotacion), anioDe(legislador.ultimaVotacion)),
                        acta: null,
                        ley: null,
                        bloque: null,
                        tema: null,
                      })}
                      onClick={elegir}
                    >
                      <strong>{legislador.nombre}</strong>
                      <span className="nota">
                        {CAMARAS[legislador.camara].nombre} · {legislador.ultimoBloque}
                        {legislador.distrito && ` · ${legislador.distrito}`} · votó de {anioDe(legislador.primeraVotacion)} a{" "}
                        {anioDe(legislador.ultimaVotacion)}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
              {legisladores.datos.hayMas && <p className="nota">Hay más coincidencias: escribí también el nombre.</p>}
            </section>
          )}
          {votaciones.estado === "listo" && votaciones.datos.votaciones.length > 0 && (
            <section>
              <h3>Votaciones</h3>
              <ul>
                {votaciones.datos.votaciones.map((votacion) => (
                  <li key={`${votacion.camara}-${votacion.actaId}`}>
                    <a href={urlConCambios({ camara: votacion.camara, acta: String(votacion.actaId), legislador: null, ley: null, bloque: null })} onClick={elegir}>
                      <strong>{votacion.titulo}</strong>
                      <span className="nota">
                        {CAMARAS[votacion.camara].nombre} · {formatearFecha(votacion.fechaHora)}
                        {votacion.resultado && ` · ${RESULTADO[votacion.resultado]}`}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
              {votaciones.datos.total > votaciones.datos.votaciones.length && (
                <p className="nota">
                  Mostramos las {VOTACIONES_A_MOSTRAR} más nuevas de {formatearNumero(votaciones.datos.total)}. Para ver todas, usá “Todos los
                  años” en el detalle de votaciones del tablero.
                </p>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
