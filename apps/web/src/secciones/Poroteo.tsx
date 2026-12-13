// Poroteo: cada usuario marca cómo cree que votaría cada legislador y ve si una propuesta llegaría a los votos.
// No es un dato ni un pronóstico de CULE: el sitio solo pone las bancas de hoy y las reglas de mayoría. Lo marcado queda
// en el navegador (y en el link, si se comparte); no se manda a ningún lado.
import { useEffect, useState, type ChangeEvent } from "react";
import { usePedido, type Acta, type Composicion, type Voto } from "../api";
import { BarraVotos, NOMBRE_VOTO } from "../componentes/BarraVotos";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { Fuentes } from "../componentes/Fuentes";
import { Hemiciclo } from "../componentes/Hemiciclo";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { CAMARAS, type Camara } from "../camaras";
import { formatearNumero, normalizar } from "../formato";
import { useCamaraDelLink, useParametroDelLink } from "../navegacion";

type Postura = Extract<Voto, "afirmativo" | "negativo" | "abstencion" | "ausente">;
type Posturas = Record<string, Postura>;
type Miembro = Composicion["miembros"][number];

const POSTURAS: Postura[] = ["afirmativo", "negativo", "abstencion", "ausente"];
const CORTO: Record<Postura, string> = { afirmativo: "A favor", negativo: "En contra", abstencion: "Abst.", ausente: "Ausente" };
const LETRA: Record<Postura, string> = { afirmativo: "a", negativo: "n", abstencion: "b", ausente: "x" };
const SIN_DEFINIR = "Sin definir";

interface Conteo {
  afirmativo: number;
  negativo: number;
  abstencion: number;
  ausente: number;
  sinDefinir: number;
}

const mitadMasUno = (n: number) => Math.floor(n / 2) + 1;
const presentes = (c: Conteo) => c.afirmativo + c.negativo + c.abstencion;

// Reglas para elegir: el sitio no dice cuál corresponde a cada proyecto (lo dicen la Constitución y el reglamento).
const MAYORIAS = {
  simple: {
    nombre: "Más votos a favor que en contra",
    necesarios: (c: Conteo) => c.negativo + 1,
  },
  absolutaPresentes: {
    nombre: "Más de la mitad de los presentes",
    necesarios: (c: Conteo) => mitadMasUno(presentes(c)),
  },
  absolutaMiembros: {
    nombre: "Más de la mitad de los miembros",
    necesarios: (_c: Conteo, bancas: number) => mitadMasUno(bancas),
  },
  dosTerciosPresentes: {
    nombre: "Dos tercios de los presentes",
    necesarios: (c: Conteo) => Math.ceil((presentes(c) * 2) / 3),
  },
  dosTerciosMiembros: {
    nombre: "Dos tercios de los miembros",
    necesarios: (_c: Conteo, bancas: number) => Math.ceil((bancas * 2) / 3),
  },
};
type Mayoria = keyof typeof MAYORIAS;

function contar(miembros: Miembro[], posturas: Posturas): Conteo {
  const conteo: Conteo = { afirmativo: 0, negativo: 0, abstencion: 0, ausente: 0, sinDefinir: 0 };
  for (const miembro of miembros) {
    const postura = posturas[miembro.id];
    if (postura) conteo[postura] += 1;
    else conteo.sinDefinir += 1;
  }
  return conteo;
}

// --- Guardar y compartir ---

const claveGuardada = (camara: Camara) => `cule:poroteo:${camara}`;

function leerGuardado(camara: Camara): Posturas {
  try {
    return JSON.parse(localStorage.getItem(claveGuardada(camara)) ?? "{}") as Posturas;
  } catch {
    return {};
  }
}

// Firma de la composición: si cambian las bancas, un link viejo no se aplica a otras personas.
const firma = (miembros: Miembro[]) => {
  let hash = 0;
  for (const caracter of miembros.map((miembro) => miembro.id).sort().join(",")) hash = (hash * 31 + caracter.charCodeAt(0)) | 0;
  return (hash >>> 0).toString(36);
};

// Una letra por banca (en orden de id) y, si se repite, cuántas veces: "a120n100-37".
function codificar(miembros: Miembro[], posturas: Posturas): string {
  const letras = [...miembros].sort((a, b) => a.id.localeCompare(b.id)).map((miembro) => (posturas[miembro.id] ? LETRA[posturas[miembro.id]] : "-"));
  let texto = "";
  for (let i = 0; i < letras.length; ) {
    let fin = i;
    while (fin < letras.length && letras[fin] === letras[i]) fin += 1;
    texto += letras[i] + (fin - i > 1 ? String(fin - i) : "");
    i = fin;
  }
  return `${firma(miembros)}.${texto}`;
}

function decodificar(miembros: Miembro[], codigo: string): Posturas | null {
  const [deFirma, texto = ""] = codigo.split(".");
  if (deFirma !== firma(miembros) || !/^([anbx-]\d*)+$/.test(texto)) return null;
  const porLetra = Object.fromEntries(POSTURAS.map((postura) => [LETRA[postura], postura])) as Record<string, Postura>;
  const letras = [...texto.matchAll(/([anbx-])(\d*)/g)].flatMap(([, letra, veces]) => Array<string>(Number(veces || 1)).fill(letra));
  const ordenados = [...miembros].sort((a, b) => a.id.localeCompare(b.id));
  if (letras.length !== ordenados.length) return null;
  return Object.fromEntries(ordenados.flatMap((miembro, i) => (porLetra[letras[i]] ? [[miembro.id, porLetra[letras[i]]]] : [])));
}

// CSV propio (el que se baja de acá): columnas id y postura, en cualquier orden.
function leerCsv(texto: string): Posturas {
  const filas = texto
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((fila) => [...fila.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map(([, celda]) => celda.replace(/^"|"$/g, "").replaceAll('""', '"')));
  const [encabezado, ...resto] = filas;
  const columnaId = encabezado.findIndex((nombre) => normalizar(nombre) === "id");
  const columnaPostura = encabezado.findIndex((nombre) => normalizar(nombre) === "postura");
  const porNombre = Object.fromEntries([...POSTURAS.map((postura) => [normalizar(CORTO[postura]), postura]), ...POSTURAS.map((postura) => [normalizar(NOMBRE_VOTO[postura]), postura])]);
  if (columnaId < 0 || columnaPostura < 0) return {};
  return Object.fromEntries(resto.flatMap((fila) => (porNombre[normalizar(fila[columnaPostura] ?? "")] ? [[fila[columnaId], porNombre[normalizar(fila[columnaPostura])]]] : [])));
}

// --- Pantalla ---

export function Poroteo() {
  const camara = useCamaraDelLink();
  const pedido = usePedido<Composicion>(`/api/poroteo?camara=${camara}`);
  return (
    <section className="pagina" aria-labelledby="poroteo-titulo">
      <h1 id="poroteo-titulo">Poroteo</h1>
      <p className="pagina__bajada">
        Marcá cómo creés que votaría cada {CAMARAS[camara].legislador} y mirá si una propuesta llegaría a los votos. Sirve para hacer cuentas antes
        de una sesión.
      </p>
      <p className="aviso">
        <strong>Esto lo armás vos.</strong> No es un dato ni un pronóstico de CULE: el resultado depende solo de lo que marques. Lo que marcás queda
        en tu navegador y no se manda a ningún lado.
      </p>
      <nav className="opciones" aria-label="Cámara">
        {(["diputados", "senado"] as const).map((opcion) => (
          <a key={opcion} className="chip" href={`/poroteo?camara=${opcion}`} aria-pressed={opcion === camara}>
            {CAMARAS[opcion].nombre}
          </a>
        ))}
      </nav>
      {pedido.estado === "cargando" && <p className="aviso">Cargando las bancas…</p>}
      {pedido.estado === "error" && <p className="aviso aviso--error">No pudimos traer las bancas. Probá de nuevo en un rato.</p>}
      {pedido.estado === "listo" && <Simulador key={camara} camara={camara} composicion={pedido.datos} />}
    </section>
  );
}

function Simulador({ camara, composicion }: { camara: Camara; composicion: Composicion }) {
  const { miembros, bancas } = composicion;
  const textos = CAMARAS[camara];
  const actaDelLink = useParametroDelLink("acta");
  const [posturas, setPosturas] = useState<Posturas>(() => {
    const compartido = window.location.hash.startsWith("#p=") ? decodificar(miembros, window.location.hash.slice(3)) : null;
    return compartido ?? leerGuardado(camara);
  });
  const [mayoria, setMayoria] = useState<Mayoria>("simple");
  const [acta, setActa] = useState(actaDelLink ?? "");
  const [mensaje, setMensaje] = useState<string | null>(window.location.hash.startsWith("#p=") ? "Abriste un poroteo compartido: lo podés cambiar." : null);

  useEffect(() => {
    localStorage.setItem(claveGuardada(camara), JSON.stringify(posturas));
  }, [camara, posturas]);

  // Copiar los votos de una votación real como punto de partida (quien no votó en ella queda sin definir).
  const copiarActa = async (numero: string) => {
    const respuesta = await fetch(`/api/votaciones/acta/${encodeURIComponent(numero)}?camara=${camara}`);
    if (!respuesta.ok) {
      setMensaje(`No encontramos la votación ${numero} ${textos.deLaCamara}.`);
      return;
    }
    const { votos, votacion } = (await respuesta.json()) as Acta;
    const porLegislador = new Map(votos.map((voto) => [voto.id, voto.voto]));
    const copiadas: Posturas = {};
    for (const miembro of miembros) {
      const voto = miembro.legisladorId === null ? undefined : porLegislador.get(miembro.legisladorId);
      if (voto && (POSTURAS as Voto[]).includes(voto)) copiadas[miembro.id] = voto as Postura;
    }
    setPosturas(copiadas);
    setMensaje(`Copiamos cómo votó cada uno en "${votacion.titulo}". Quien no estaba en esa votación quedó sin definir.`);
  };

  useEffect(() => {
    if (actaDelLink) void copiarActa(actaDelLink);
    // Solo al abrir con ?acta= (el link "Usar en el poroteo" de cada votación).
  }, []);

  const conteo = contar(miembros, posturas);
  const necesarios = MAYORIAS[mayoria].necesarios(conteo, bancas);
  const quorum = mitadMasUno(bancas);
  const hayQuorum = presentes(conteo) >= quorum;
  const llega = hayQuorum && conteo.afirmativo >= necesarios;

  const porBloque = new Map<string, Miembro[]>();
  for (const miembro of miembros) porBloque.set(miembro.bloque, [...(porBloque.get(miembro.bloque) ?? []), miembro]);
  const bloques = [...porBloque].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const marcar = (ids: string[], postura: Postura | null) =>
    setPosturas((antes) => {
      const despues = { ...antes };
      for (const id of ids) {
        if (postura) despues[id] = postura;
        else delete despues[id];
      }
      return despues;
    });

  const compartir = async () => {
    const url = `${window.location.origin}/poroteo?camara=${camara}#p=${codificar(miembros, posturas)}`;
    await navigator.clipboard.writeText(url).catch(() => undefined);
    setMensaje(`Link copiado: ${url}`);
  };

  const importar = async (evento: ChangeEvent<HTMLInputElement>) => {
    const archivo = evento.target.files?.[0];
    if (!archivo) return;
    const leidas = leerCsv(await archivo.text());
    const validas = Object.fromEntries(Object.entries(leidas).filter(([id]) => miembros.some((miembro) => miembro.id === id)));
    setPosturas(validas);
    setMensaje(`Importamos ${formatearNumero(Object.keys(validas).length)} posturas del archivo.`);
    evento.target.value = "";
  };

  return (
    <>
      <p className="nota">
        {composicion.origen === "nomina"
          ? `${formatearNumero(miembros.length)} ${textos.legisladores} en funciones hoy según la nómina oficial, de ${formatearNumero(bancas)} bancas.`
          : `${formatearNumero(miembros.length)} ${textos.legisladores} de la última votación cargada (todavía no tenemos la nómina oficial de esta cámara).`}{" "}
        El bloque es el último informado por la fuente.
      </p>

      <div className="filtros">
        <label>
          Empezar desde una votación (n.º de acta){" "}
          <input value={acta} onChange={(evento) => setActa(evento.target.value.replace(/\D/g, ""))} inputMode="numeric" size={8} />
        </label>
        <button type="button" className="atajo" disabled={!acta} onClick={() => void copiarActa(acta)}>Copiar sus votos</button>
        <button type="button" className="atajo" onClick={() => setPosturas({})}>Borrar todo</button>
        <button type="button" className="atajo" onClick={() => void compartir()}>Copiar link para compartir</button>
        <label className="atajo">
          Importar CSV <input type="file" accept=".csv,text/csv" onChange={(evento) => void importar(evento)} hidden />
        </label>
        <DescargarDatos
          titulo={`Poroteo ${textos.nombre}`}
          detalle="armado por el usuario"
          datos={() => ({
            columnas: ["id", textos.columna, "Provincia", "Bloque", "postura"],
            filas: miembros.map((miembro) => [miembro.id, miembro.nombre, miembro.distrito, miembro.bloque, posturas[miembro.id] ? CORTO[posturas[miembro.id]] : SIN_DEFINIR]),
          })}
          fuentes={composicion.fuentes}
        />
      </div>
      {mensaje && <p className="nota" role="status">{mensaje}</p>}

      <div className="panel">
        <label className="filtros">
          Regla para aprobar{" "}
          <select value={mayoria} onChange={(evento) => setMayoria(evento.target.value as Mayoria)}>
            {Object.entries(MAYORIAS).map(([id, regla]) => (
              <option key={id} value={id}>{regla.nombre}</option>
            ))}
          </select>
        </label>
        <p className="nota">
          Qué mayoría hace falta y cómo cuentan las abstenciones lo definen la Constitución y el reglamento {textos.deLaCamara} para cada caso:
          elegí la regla vos. Quórum: {formatearNumero(quorum)} presentes de {formatearNumero(bancas)} bancas.
        </p>
        <div className="numeros">
          <NumeroGrande etiqueta="A favor" valor={conteo.afirmativo} detalle={`Hacen falta ${formatearNumero(necesarios)}`} />
          <NumeroGrande etiqueta="En contra" valor={conteo.negativo} />
          <NumeroGrande etiqueta="Abstenciones" valor={conteo.abstencion} />
          <NumeroGrande etiqueta="Ausentes" valor={conteo.ausente} detalle={`${formatearNumero(conteo.sinDefinir)} sin definir`} />
        </div>
        <p className={`resultado-poroteo resultado-poroteo--${llega ? "llega" : "no-llega"}`}>
          {!hayQuorum
            ? `Con lo que marcaste no hay quórum: faltan ${formatearNumero(quorum - presentes(conteo))} presentes.`
            : llega
              ? conteo.afirmativo === necesarios
                ? "Con lo que marcaste, llega justo: con un voto a favor menos, no alcanza."
                : `Con lo que marcaste, llega: tiene ${formatearNumero(conteo.afirmativo - necesarios)} votos a favor de margen.`
              : `Con lo que marcaste, no llega: faltan ${formatearNumero(necesarios - conteo.afirmativo)} votos a favor.`}
          {conteo.sinDefinir > 0 && ` Quedan ${formatearNumero(conteo.sinDefinir)} bancas sin definir.`}
        </p>
      </div>

      <Hemiciclo
        titulo={`Poroteo ${textos.deLaCamara} (armado por el usuario)`}
        bloques={bloques.map(([nombre]) => ({ nombre, afirmativo: 0, negativo: 0, abstencion: 0, ausente: 0, presidente: 0, sin_votar: 0 }))}
        votos={miembros.map((miembro, i) => ({ id: i, nombre: miembro.nombre, bloque: miembro.bloque, distrito: miembro.distrito, voto: posturas[miembro.id] ?? "sin_votar" }))}
        fuentes={composicion.fuentes}
        columna={textos.columna}
        comoLeer={
          <p>
            Cada punto es una banca, con el color de la postura que marcaste; en gris claro, las que todavía no definiste ("Sin votar"). Las
            bancas se agrupan por bloque, del más grande al más chico: no es el lugar donde se sientan ni dice nada de su ideología.
          </p>
        }
      />

      <h2 className="panel__subtitulo">Por bloque</h2>
      <div className="bloques-poroteo">
        {bloques.map(([nombre, integrantes]) => {
          const deBloque = contar(integrantes, posturas);
          return (
            <details key={nombre} className="bloque-poroteo">
              <summary>
                <strong>{nombre}</strong> <span className="nota">{formatearNumero(integrantes.length)} bancas</span>
                <BarraVotos
                  conteo={{ afirmativo: deBloque.afirmativo, negativo: deBloque.negativo, abstencion: deBloque.abstencion, ausente: deBloque.ausente, presidente: 0, sin_votar: deBloque.sinDefinir }}
                />
              </summary>
              <div className="opciones">
                <span className="nota">Todo el bloque:</span>
                {POSTURAS.map((postura) => (
                  <button key={postura} type="button" className="atajo" onClick={() => marcar(integrantes.map((miembro) => miembro.id), postura)}>
                    {CORTO[postura]}
                  </button>
                ))}
                <button type="button" className="atajo" onClick={() => marcar(integrantes.map((miembro) => miembro.id), null)}>{SIN_DEFINIR}</button>
              </div>
              <ul className="integrantes-poroteo">
                {integrantes.map((miembro) => (
                  <li key={miembro.id}>
                    <span>
                      {miembro.nombre}
                      {miembro.distrito && <small className="tabla__extra">{miembro.distrito}</small>}
                    </span>
                    <span className="opciones" role="group" aria-label={`Postura de ${miembro.nombre}`}>
                      {POSTURAS.map((postura) => (
                        <button
                          key={postura}
                          type="button"
                          className={`chip chip--${postura}`}
                          aria-pressed={posturas[miembro.id] === postura}
                          onClick={() => marcar([miembro.id], posturas[miembro.id] === postura ? null : postura)}
                        >
                          {CORTO[postura]}
                        </button>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
      <Fuentes fuentes={composicion.fuentes} />
    </>
  );
}
