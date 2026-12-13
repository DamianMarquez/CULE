import { useRef, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePedido, type PresentismoLegisladores } from "../api";
import { AccionesGrafico } from "../componentes/AccionesGrafico";
import { ComoLeer } from "../componentes/ComoLeer";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { EJE_X, EJE_Y, TOOLTIP } from "../componentes/estiloGraficos";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { Seccion } from "../componentes/Seccion";
import { CAMARAS, type Camara } from "../camaras";
import { describirAnios, formatearNumero, formatearPorcentaje, mediana, normalizar } from "../formato";
import { EnlaceTablero } from "../componentes/EnlaceTablero";
import { legisladorEnLink } from "../navegacion";

interface Props {
  camara: Camara;
  anios: number[];
}

type Legislador = PresentismoLegisladores["legisladores"][number];

// Dos formas de medir: faltar a una votación no es lo mismo que faltar a la sesión entera.
const MEDIDAS = {
  votaciones: {
    nombre: "Votaciones",
    proporcion: (legislador: Legislador) => legislador.ausencias / legislador.votaciones,
    base: (legislador: Legislador) => legislador.votaciones,
    // Con pocas votaciones o sesiones el porcentaje no dice mucho (alguien que asumió en diciembre): quedan fuera del gráfico.
    minimo: 20,
    unidad: "votaciones",
  },
  sesiones: {
    nombre: "Sesiones",
    proporcion: (legislador: Legislador) => legislador.sesionesAusente / legislador.sesiones,
    base: (legislador: Legislador) => legislador.sesiones,
    minimo: 5,
    unidad: "sesiones",
  },
};
type Medida = keyof typeof MEDIDAS;

// Columnas del ranking: cada una sabe cómo ordenar. Por defecto, de más a menos ausencias según la medida elegida.
const COLUMNAS = {
  nombre: { valor: (legislador: Legislador) => legislador.nombre, numero: false },
  bloque: { valor: (legislador: Legislador) => legislador.ultimoBloque, numero: false },
  provincia: { valor: (legislador: Legislador) => legislador.distrito ?? "", numero: false },
  votaciones: { valor: (legislador: Legislador) => legislador.votaciones, numero: true },
  ausenteVotaciones: { valor: MEDIDAS.votaciones.proporcion, numero: true },
  sesiones: { valor: (legislador: Legislador) => legislador.sesiones, numero: true },
  ausenteSesiones: { valor: MEDIDAS.sesiones.proporcion, numero: true },
  aMedias: { valor: (legislador: Legislador) => legislador.sesionesParcial, numero: true },
};
type Columna = keyof typeof COLUMNAS;
const COLUMNA_DE_MEDIDA: Record<Medida, Columna> = { votaciones: "ausenteVotaciones", sesiones: "ausenteSesiones" };

function ordenar(legisladores: Legislador[], columna: Columna, descendente: boolean): Legislador[] {
  const { valor } = COLUMNAS[columna];
  const comparar = (a: Legislador, b: Legislador) => {
    const [x, y] = [valor(a), valor(b)];
    return typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "es");
  };
  return [...legisladores].sort((a, b) => (descendente ? comparar(b, a) : comparar(a, b)) || a.nombre.localeCompare(b.nombre, "es"));
}

const opcionesDe = (valores: (string | null)[]) => [...new Set(valores.filter((valor): valor is string => Boolean(valor)))].sort((a, b) => a.localeCompare(b, "es"));

const TRAMOS = Array.from({ length: 10 }, (_, i) => `${i * 10}–${i * 10 + 10}%`);

const sumar = (legisladores: Legislador[], clave: "sesiones" | "sesionesParcial") =>
  legisladores.reduce((total, legislador) => total + legislador[clave], 0);

export function Presentismo({ camara, anios }: Props) {
  const textos = CAMARAS[camara];
  const [busqueda, setBusqueda] = useState("");
  const [bloque, setBloque] = useState("");
  const [provincia, setProvincia] = useState("");
  const [idMedida, setIdMedida] = useState<Medida>("votaciones");
  // Sin columna elegida, se ordena por la medida de ausencias elegida arriba.
  const [orden, setOrden] = useState<{ columna: Columna; descendente: boolean } | null>(null);
  const medida = MEDIDAS[idMedida];
  const lienzo = useRef<HTMLDivElement>(null);
  const pedido = usePedido<PresentismoLegisladores>(`/api/votaciones/presentismo?camara=${camara}&anios=${anios.join(",")}`);
  const datos = pedido.estado === "listo" ? pedido.datos : null;

  const legisladores = datos?.legisladores ?? [];
  const comparables = legisladores
    .filter((legislador) => medida.base(legislador) >= medida.minimo)
    .map((legislador) => ({ ...legislador, proporcion: medida.proporcion(legislador) }));
  const distribucion = TRAMOS.map((tramo, i) => ({
    tramo,
    legisladores: comparables.filter((legislador) => Math.min(Math.floor(legislador.proporcion * 10), 9) === i).length,
  }));

  const filtro = normalizar(busqueda.trim());
  const { columna, descendente } = orden ?? { columna: COLUMNA_DE_MEDIDA[idMedida], descendente: true };
  const visibles = ordenar(
    legisladores.filter(
      (legislador) =>
        (!filtro || normalizar(legislador.nombre).includes(filtro)) &&
        (!bloque || legislador.ultimoBloque === bloque) &&
        (!provincia || legislador.distrito === provincia),
    ),
    columna,
    descendente,
  );
  // Primer clic en una columna: números de mayor a menor, textos de la A a la Z. Segundo clic, al revés.
  const ordenarPor = (nueva: Columna) =>
    setOrden({ columna: nueva, descendente: nueva === columna ? !descendente : COLUMNAS[nueva].numero });
  const encabezado = (id: Columna, nombre: string) => (
    <th key={id} className={COLUMNAS[id].numero ? "tabla__numero" : undefined} aria-sort={id === columna ? (descendente ? "descending" : "ascending") : "none"}>
      <button type="button" className="tabla__orden" onClick={() => ordenarPor(id)}>
        {nombre}
        <span aria-hidden="true">{id === columna ? (descendente ? " ▼" : " ▲") : ""}</span>
      </button>
    </th>
  );

  return (
    <Seccion
      id="presentismo"
      titulo="Ausencias en votaciones y sesiones"
      bajada={
        "Faltar a una votación no es lo mismo que faltar a la sesión. Ausente a la sesión: no votó en ninguna de sus votaciones. " +
        "A medias: votó en algunas y en otras no, por ejemplo porque llegó tarde o se fue antes. " +
        "Ausente es lo que registra el acta, que no siempre distingue licencias ni misiones oficiales: revisá el caso en la fuente antes de sacar conclusiones."
      }
      fuentes={datos?.fuentes}
    >
      {pedido.estado === "cargando" && <p className="aviso">Cargando ausencias…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer las ausencias. Probá de nuevo en un rato.</p>}
      {datos && (
        <div className="filtros">
          <label>
            Medir por{" "}
            <select
              value={idMedida}
              onChange={(evento) => {
                setIdMedida(evento.target.value as Medida);
                setOrden(null);
              }}
            >
              {Object.entries(MEDIDAS).map(([id, opcion]) => (
                <option key={id} value={id}>{opcion.nombre}</option>
              ))}
            </select>
          </label>
        </div>
      )}
      {datos && comparables.length > 0 && (
        <>
          <div className="numeros">
            <NumeroGrande
              etiqueta={`Ausencia mediana a ${medida.unidad}`}
              valor={Math.round(mediana(comparables.map((legislador) => legislador.proporcion)) * 100)}
              sufijo="%"
              detalle={`La mitad de los ${textos.legisladores} está por debajo`}
            />
            <NumeroGrande
              etiqueta={`${textos.columnaPlural} con más del 30% de ausencias`}
              valor={comparables.filter((legislador) => legislador.proporcion > 0.3).length}
              detalle={`De ${formatearNumero(comparables.length)} con al menos ${medida.minimo} ${medida.unidad}`}
            />
            <NumeroGrande
              etiqueta="Sesiones a medias"
              valor={Math.round((sumar(comparables, "sesionesParcial") / sumar(comparables, "sesiones")) * 100)}
              sufijo="%"
              detalle={`De las veces que un ${textos.legislador} estuvo en una sesión, cuántas votó solo una parte`}
            />
          </div>

          <figure className="grafico">
            <figcaption className="grafico__encabezado">
              <h3>Cuántos {textos.legisladores} hay en cada tramo de ausencias a {medida.unidad}</h3>
              <AccionesGrafico
                lienzo={lienzo}
                titulo={`Cuántos ${textos.legisladores} hay en cada tramo de ausencias a ${medida.unidad}`}
                detalle={`${describirAnios(anios)} · Con al menos ${medida.minimo} ${medida.unidad}`}
                datos={() => ({
                  columnas: [`Ausencias a ${medida.unidad}`, textos.columnaPlural],
                  filas: distribucion.map((fila) => [fila.tramo, fila.legisladores]),
                })}
              />
            </figcaption>
            <div ref={lienzo}>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={distribucion} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="var(--grilla)" />
                <XAxis dataKey="tramo" {...EJE_X} interval={0} fontSize={11} />
                <YAxis {...EJE_Y} allowDecimals={false} />
                <Tooltip {...TOOLTIP} formatter={(valor) => [formatearNumero(Number(valor)), textos.columnaPlural]} />
                <Bar dataKey="legisladores" name={textos.columnaPlural} fill="var(--serie-1)" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
            </div>
            <ComoLeer>
              <p>
                Cada barra junta a los {textos.legisladores} según qué parte de {medida.unidad} faltaron: la primera, de 0 a 10%; la última,
                de 90 a 100%. La altura es cuántos {textos.legisladores} caen en ese tramo. Quedan afuera quienes tuvieron menos de{" "}
                {medida.minimo} {medida.unidad} (por ejemplo, quien asumió hace poco), porque con tan pocas el porcentaje no dice mucho.
                Para ver quién es quién, usá el ranking de abajo.
              </p>
            </ComoLeer>
          </figure>
        </>
      )}

      {datos && (
        <>
          <div className="seccion__subtitulo-con-acciones">
            <h3 className="seccion__subtitulo">Ranking de {textos.legisladores}</h3>
            <DescargarDatos
              titulo={`Ausencias de ${textos.legisladores}`}
              detalle={[describirAnios(anios), bloque, provincia, filtro && `"${busqueda.trim()}"`].filter(Boolean).join(" · ")}
              datos={() => ({
                columnas: [textos.columna, "Bloque", "Provincia", "Votaciones", "Ausente a votaciones", "Sesiones", "Ausente a la sesión", "A medias"],
                filas: visibles.map((legislador) => [
                  legislador.nombre,
                  legislador.ultimoBloque,
                  legislador.distrito,
                  legislador.votaciones,
                  legislador.ausencias,
                  legislador.sesiones,
                  legislador.sesionesAusente,
                  legislador.sesionesParcial,
                ]),
              })}
            />
          </div>
          <div className="filtros">
            <label className="filtros__busqueda">
              Buscar {textos.legislador}{" "}
              <input type="search" value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} placeholder="ej. apellido" />
            </label>
            <label>
              Bloque{" "}
              <select value={bloque} onChange={(evento) => setBloque(evento.target.value)}>
                <option value="">Todos</option>
                {opcionesDe(legisladores.map((legislador) => legislador.ultimoBloque)).map((opcion) => (
                  <option key={opcion}>{opcion}</option>
                ))}
              </select>
            </label>
            <label>
              Provincia{" "}
              <select value={provincia} onChange={(evento) => setProvincia(evento.target.value)}>
                <option value="">Todas</option>
                {opcionesDe(legisladores.map((legislador) => legislador.distrito)).map((opcion) => (
                  <option key={opcion}>{opcion}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="nota">
            {formatearNumero(visibles.length)} {textos.legisladores}. Tocá el título de una columna para ordenar. Bloque y provincia: los
            últimos con que votó en los años elegidos. Solo cuentan las sesiones con votación nominal: una sesión que se cae por falta
            de quórum no tiene acta y no aparece. Todos los años salen de la misma fuente oficial de la Cámara, con el nombre que publica.
          </p>
          <div className="tabla-contenedor">
            <table className="tabla">
              <thead>
                <tr>
                  {encabezado("nombre", textos.columna)}
                  {encabezado("bloque", "Bloque")}
                  {encabezado("provincia", "Provincia")}
                  {encabezado("votaciones", "Votaciones")}
                  {encabezado("ausenteVotaciones", "% ausente")}
                  {encabezado("sesiones", "Sesiones")}
                  {encabezado("ausenteSesiones", "Ausente a la sesión")}
                  {encabezado("aMedias", "A medias")}
                </tr>
              </thead>
              <tbody>
                {visibles.map((legislador) => (
                  <tr key={legislador.id}>
                    <td>
                      <EnlaceTablero cambios={{ legislador: legisladorEnLink(legislador.id, legislador.nombre) }}>{legislador.nombre}</EnlaceTablero>
                    </td>
                    <td>{legislador.ultimoBloque}</td>
                    <td>{legislador.distrito ?? "—"}</td>
                    <td className="tabla__numero">{formatearNumero(legislador.votaciones)}</td>
                    <td className="tabla__numero">{formatearPorcentaje(legislador.ausencias, legislador.votaciones)}</td>
                    <td className="tabla__numero">{formatearNumero(legislador.sesiones)}</td>
                    <td className="tabla__numero">
                      {formatearNumero(legislador.sesionesAusente)} ({formatearPorcentaje(legislador.sesionesAusente, legislador.sesiones)})
                    </td>
                    <td className="tabla__numero">{formatearNumero(legislador.sesionesParcial)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Seccion>
  );
}
