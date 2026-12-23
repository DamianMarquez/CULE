import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// Poroteo: cada usuario marca cómo cree que votaría cada legislador y ve si una propuesta llegaría a los votos.
// No es un dato ni un pronóstico de CULE: el sitio solo pone las bancas de hoy y las reglas de mayoría. Lo marcado queda
// en el navegador (y en el link, si se comparte); no se manda a ningún lado.
import { useEffect, useState } from "react";
import { usePedido } from "../api";
import { BarraVotos, NOMBRE_VOTO } from "../componentes/BarraVotos";
import { DescargarDatos } from "../componentes/DescargarDatos";
import { Fuentes } from "../componentes/Fuentes";
import { Hemiciclo } from "../componentes/Hemiciclo";
import { NumeroGrande } from "../componentes/NumeroGrande";
import { CAMARAS } from "../camaras";
import { formatearNumero, normalizar } from "../formato";
import { useCamaraDelLink, useParametroDelLink } from "../navegacion";
const POSTURAS = ["afirmativo", "negativo", "abstencion", "ausente"];
const CORTO = { afirmativo: "A favor", negativo: "En contra", abstencion: "Abst.", ausente: "Ausente" };
const LETRA = { afirmativo: "a", negativo: "n", abstencion: "b", ausente: "x" };
const SIN_DEFINIR = "Sin definir";
const mitadMasUno = (n) => Math.floor(n / 2) + 1;
const presentes = (c) => c.afirmativo + c.negativo + c.abstencion;
// Reglas para elegir: el sitio no dice cuál corresponde a cada proyecto (lo dicen la Constitución y el reglamento).
const MAYORIAS = {
    simple: {
        nombre: "Más votos a favor que en contra",
        necesarios: (c) => c.negativo + 1,
    },
    absolutaPresentes: {
        nombre: "Más de la mitad de los presentes",
        necesarios: (c) => mitadMasUno(presentes(c)),
    },
    absolutaMiembros: {
        nombre: "Más de la mitad de los miembros",
        necesarios: (_c, bancas) => mitadMasUno(bancas),
    },
    dosTerciosPresentes: {
        nombre: "Dos tercios de los presentes",
        necesarios: (c) => Math.ceil((presentes(c) * 2) / 3),
    },
    dosTerciosMiembros: {
        nombre: "Dos tercios de los miembros",
        necesarios: (_c, bancas) => Math.ceil((bancas * 2) / 3),
    },
};
function contar(miembros, posturas) {
    const conteo = { afirmativo: 0, negativo: 0, abstencion: 0, ausente: 0, sinDefinir: 0 };
    for (const miembro of miembros) {
        const postura = posturas[miembro.id];
        if (postura)
            conteo[postura] += 1;
        else
            conteo.sinDefinir += 1;
    }
    return conteo;
}
// --- Guardar y compartir ---
const claveGuardada = (camara) => `cule:poroteo:${camara}`;
function leerGuardado(camara) {
    try {
        return JSON.parse(localStorage.getItem(claveGuardada(camara)) ?? "{}");
    }
    catch {
        return {};
    }
}
// Firma de la composición: si cambian las bancas, un link viejo no se aplica a otras personas.
const firma = (miembros) => {
    let hash = 0;
    for (const caracter of miembros.map((miembro) => miembro.id).sort().join(","))
        hash = (hash * 31 + caracter.charCodeAt(0)) | 0;
    return (hash >>> 0).toString(36);
};
// Una letra por banca (en orden de id) y, si se repite, cuántas veces: "a120n100-37".
function codificar(miembros, posturas) {
    const letras = [...miembros].sort((a, b) => a.id.localeCompare(b.id)).map((miembro) => (posturas[miembro.id] ? LETRA[posturas[miembro.id]] : "-"));
    let texto = "";
    for (let i = 0; i < letras.length;) {
        let fin = i;
        while (fin < letras.length && letras[fin] === letras[i])
            fin += 1;
        texto += letras[i] + (fin - i > 1 ? String(fin - i) : "");
        i = fin;
    }
    return `${firma(miembros)}.${texto}`;
}
function decodificar(miembros, codigo) {
    const [deFirma, texto = ""] = codigo.split(".");
    if (deFirma !== firma(miembros) || !/^([anbx-]\d*)+$/.test(texto))
        return null;
    const porLetra = Object.fromEntries(POSTURAS.map((postura) => [LETRA[postura], postura]));
    const letras = [...texto.matchAll(/([anbx-])(\d*)/g)].flatMap(([, letra, veces]) => Array(Number(veces || 1)).fill(letra));
    const ordenados = [...miembros].sort((a, b) => a.id.localeCompare(b.id));
    if (letras.length !== ordenados.length)
        return null;
    return Object.fromEntries(ordenados.flatMap((miembro, i) => (porLetra[letras[i]] ? [[miembro.id, porLetra[letras[i]]]] : [])));
}
// CSV propio (el que se baja de acá): columnas id y postura, en cualquier orden.
function leerCsv(texto) {
    const filas = texto
        .replace(/^﻿/, "")
        .split(/\r?\n/)
        .filter(Boolean)
        .map((fila) => [...fila.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map(([, celda]) => celda.replace(/^"|"$/g, "").replaceAll('""', '"')));
    const [encabezado, ...resto] = filas;
    const columnaId = encabezado.findIndex((nombre) => normalizar(nombre) === "id");
    const columnaPostura = encabezado.findIndex((nombre) => normalizar(nombre) === "postura");
    const porNombre = Object.fromEntries([...POSTURAS.map((postura) => [normalizar(CORTO[postura]), postura]), ...POSTURAS.map((postura) => [normalizar(NOMBRE_VOTO[postura]), postura])]);
    if (columnaId < 0 || columnaPostura < 0)
        return {};
    return Object.fromEntries(resto.flatMap((fila) => (porNombre[normalizar(fila[columnaPostura] ?? "")] ? [[fila[columnaId], porNombre[normalizar(fila[columnaPostura])]]] : [])));
}
// --- Pantalla ---
export function Poroteo() {
    const camara = useCamaraDelLink();
    const pedido = usePedido(`/api/poroteo?camara=${camara}`);
    return (_jsxs("section", { className: "pagina", "aria-labelledby": "poroteo-titulo", children: [_jsx("h1", { id: "poroteo-titulo", children: "Poroteo" }), _jsxs("p", { className: "pagina__bajada", children: ["Marc\u00E1 c\u00F3mo cre\u00E9s que votar\u00EDa cada ", CAMARAS[camara].legislador, " y mir\u00E1 si una propuesta llegar\u00EDa a los votos. Sirve para hacer cuentas antes de una sesi\u00F3n."] }), _jsxs("p", { className: "aviso", children: [_jsx("strong", { children: "Esto lo arm\u00E1s vos." }), " No es un dato ni un pron\u00F3stico de CULE: el resultado depende solo de lo que marques. Lo que marc\u00E1s queda en tu navegador y no se manda a ning\u00FAn lado."] }), _jsx("nav", { className: "opciones", "aria-label": "C\u00E1mara", children: ["diputados", "senado"].map((opcion) => (_jsx("a", { className: "chip", href: `/poroteo?camara=${opcion}`, "aria-pressed": opcion === camara, children: CAMARAS[opcion].nombre }, opcion))) }), pedido.estado === "cargando" && _jsx("p", { className: "aviso", children: "Cargando las bancas\u2026" }), pedido.estado === "error" && _jsx("p", { className: "aviso aviso--error", children: "No pudimos traer las bancas. Prob\u00E1 de nuevo en un rato." }), pedido.estado === "listo" && _jsx(Simulador, { camara: camara, composicion: pedido.datos }, camara)] }));
}
function Simulador({ camara, composicion }) {
    const { miembros, bancas } = composicion;
    const textos = CAMARAS[camara];
    const actaDelLink = useParametroDelLink("acta");
    const [posturas, setPosturas] = useState(() => {
        const compartido = window.location.hash.startsWith("#p=") ? decodificar(miembros, window.location.hash.slice(3)) : null;
        return compartido ?? leerGuardado(camara);
    });
    const [mayoria, setMayoria] = useState("simple");
    const [acta, setActa] = useState(actaDelLink ?? "");
    const [mensaje, setMensaje] = useState(window.location.hash.startsWith("#p=") ? "Abriste un poroteo compartido: lo podés cambiar." : null);
    useEffect(() => {
        localStorage.setItem(claveGuardada(camara), JSON.stringify(posturas));
    }, [camara, posturas]);
    // Copiar los votos de una votación real como punto de partida (quien no votó en ella queda sin definir).
    const copiarActa = async (numero) => {
        const respuesta = await fetch(`/api/votaciones/acta/${encodeURIComponent(numero)}?camara=${camara}`);
        if (!respuesta.ok) {
            setMensaje(`No encontramos la votación ${numero} ${textos.deLaCamara}.`);
            return;
        }
        const { votos, votacion } = (await respuesta.json());
        const porLegislador = new Map(votos.map((voto) => [voto.id, voto.voto]));
        const copiadas = {};
        for (const miembro of miembros) {
            const voto = miembro.legisladorId === null ? undefined : porLegislador.get(miembro.legisladorId);
            if (voto && POSTURAS.includes(voto))
                copiadas[miembro.id] = voto;
        }
        setPosturas(copiadas);
        setMensaje(`Copiamos cómo votó cada uno en "${votacion.titulo}". Quien no estaba en esa votación quedó sin definir.`);
    };
    useEffect(() => {
        if (actaDelLink)
            void copiarActa(actaDelLink);
        // Solo al abrir con ?acta= (el link "Usar en el poroteo" de cada votación).
    }, []);
    const conteo = contar(miembros, posturas);
    const necesarios = MAYORIAS[mayoria].necesarios(conteo, bancas);
    const quorum = mitadMasUno(bancas);
    const hayQuorum = presentes(conteo) >= quorum;
    const llega = hayQuorum && conteo.afirmativo >= necesarios;
    const porBloque = new Map();
    for (const miembro of miembros)
        porBloque.set(miembro.bloque, [...(porBloque.get(miembro.bloque) ?? []), miembro]);
    const bloques = [...porBloque].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
    const marcar = (ids, postura) => setPosturas((antes) => {
        const despues = { ...antes };
        for (const id of ids) {
            if (postura)
                despues[id] = postura;
            else
                delete despues[id];
        }
        return despues;
    });
    const compartir = async () => {
        const url = `${window.location.origin}/poroteo?camara=${camara}#p=${codificar(miembros, posturas)}`;
        await navigator.clipboard.writeText(url).catch(() => undefined);
        setMensaje(`Link copiado: ${url}`);
    };
    const importar = async (evento) => {
        const archivo = evento.target.files?.[0];
        if (!archivo)
            return;
        const leidas = leerCsv(await archivo.text());
        const validas = Object.fromEntries(Object.entries(leidas).filter(([id]) => miembros.some((miembro) => miembro.id === id)));
        setPosturas(validas);
        setMensaje(`Importamos ${formatearNumero(Object.keys(validas).length)} posturas del archivo.`);
        evento.target.value = "";
    };
    return (_jsxs(_Fragment, { children: [_jsxs("p", { className: "nota", children: [composicion.origen === "nomina"
                        ? `${formatearNumero(miembros.length)} ${textos.legisladores} en funciones hoy según la nómina oficial, de ${formatearNumero(bancas)} bancas.`
                        : `${formatearNumero(miembros.length)} ${textos.legisladores} de la última votación cargada (todavía no tenemos la nómina oficial de esta cámara).`, " ", "El bloque es el \u00FAltimo informado por la fuente."] }), _jsxs("div", { className: "filtros", children: [_jsxs("label", { children: ["Empezar desde una votaci\u00F3n (n.\u00BA de acta)", " ", _jsx("input", { value: acta, onChange: (evento) => setActa(evento.target.value.replace(/\D/g, "")), inputMode: "numeric", size: 8 })] }), _jsx("button", { type: "button", className: "atajo", disabled: !acta, onClick: () => void copiarActa(acta), children: "Copiar sus votos" }), _jsx("button", { type: "button", className: "atajo", onClick: () => setPosturas({}), children: "Borrar todo" }), _jsx("button", { type: "button", className: "atajo", onClick: () => void compartir(), children: "Copiar link para compartir" }), _jsxs("label", { className: "atajo", children: ["Importar CSV ", _jsx("input", { type: "file", accept: ".csv,text/csv", onChange: (evento) => void importar(evento), hidden: true })] }), _jsx(DescargarDatos, { titulo: `Poroteo ${textos.nombre}`, detalle: "armado por el usuario", datos: () => ({
                            columnas: ["id", textos.columna, "Provincia", "Bloque", "postura"],
                            filas: miembros.map((miembro) => [miembro.id, miembro.nombre, miembro.distrito, miembro.bloque, posturas[miembro.id] ? CORTO[posturas[miembro.id]] : SIN_DEFINIR]),
                        }), fuentes: composicion.fuentes })] }), mensaje && _jsx("p", { className: "nota", role: "status", children: mensaje }), _jsxs("div", { className: "panel", children: [_jsxs("label", { className: "filtros", children: ["Regla para aprobar", " ", _jsx("select", { value: mayoria, onChange: (evento) => setMayoria(evento.target.value), children: Object.entries(MAYORIAS).map(([id, regla]) => (_jsx("option", { value: id, children: regla.nombre }, id))) })] }), _jsxs("p", { className: "nota", children: ["Qu\u00E9 mayor\u00EDa hace falta y c\u00F3mo cuentan las abstenciones lo definen la Constituci\u00F3n y el reglamento ", textos.deLaCamara, " para cada caso: eleg\u00ED la regla vos. Qu\u00F3rum: ", formatearNumero(quorum), " presentes de ", formatearNumero(bancas), " bancas."] }), _jsxs("div", { className: "numeros", children: [_jsx(NumeroGrande, { etiqueta: "A favor", valor: conteo.afirmativo, detalle: `Hacen falta ${formatearNumero(necesarios)}` }), _jsx(NumeroGrande, { etiqueta: "En contra", valor: conteo.negativo }), _jsx(NumeroGrande, { etiqueta: "Abstenciones", valor: conteo.abstencion }), _jsx(NumeroGrande, { etiqueta: "Ausentes", valor: conteo.ausente, detalle: `${formatearNumero(conteo.sinDefinir)} sin definir` })] }), _jsxs("p", { className: `resultado-poroteo resultado-poroteo--${llega ? "llega" : "no-llega"}`, children: [!hayQuorum
                                ? `Con lo que marcaste no hay quórum: faltan ${formatearNumero(quorum - presentes(conteo))} presentes.`
                                : llega
                                    ? conteo.afirmativo === necesarios
                                        ? "Con lo que marcaste, llega justo: con un voto a favor menos, no alcanza."
                                        : `Con lo que marcaste, llega: tiene ${formatearNumero(conteo.afirmativo - necesarios)} votos a favor de margen.`
                                    : `Con lo que marcaste, no llega: faltan ${formatearNumero(necesarios - conteo.afirmativo)} votos a favor.`, conteo.sinDefinir > 0 && ` Quedan ${formatearNumero(conteo.sinDefinir)} bancas sin definir.`] })] }), _jsx(Hemiciclo, { titulo: `Poroteo ${textos.deLaCamara} (armado por el usuario)`, bloques: bloques.map(([nombre]) => ({ nombre, afirmativo: 0, negativo: 0, abstencion: 0, ausente: 0, presidente: 0, sin_votar: 0 })), votos: miembros.map((miembro, i) => ({ id: i, nombre: miembro.nombre, bloque: miembro.bloque, distrito: miembro.distrito, voto: posturas[miembro.id] ?? "sin_votar" })), fuentes: composicion.fuentes, columna: textos.columna, comoLeer: _jsx("p", { children: "Cada punto es una banca, con el color de la postura que marcaste; en gris claro, las que todav\u00EDa no definiste (\"Sin votar\"). Las bancas se agrupan por bloque, del m\u00E1s grande al m\u00E1s chico: no es el lugar donde se sientan ni dice nada de su ideolog\u00EDa." }) }), _jsx("h2", { className: "panel__subtitulo", children: "Por bloque" }), _jsx("div", { className: "bloques-poroteo", children: bloques.map(([nombre, integrantes]) => {
                    const deBloque = contar(integrantes, posturas);
                    return (_jsxs("details", { className: "bloque-poroteo", children: [_jsxs("summary", { children: [_jsx("strong", { children: nombre }), " ", _jsxs("span", { className: "nota", children: [formatearNumero(integrantes.length), " bancas"] }), _jsx(BarraVotos, { conteo: { afirmativo: deBloque.afirmativo, negativo: deBloque.negativo, abstencion: deBloque.abstencion, ausente: deBloque.ausente, presidente: 0, sin_votar: deBloque.sinDefinir } })] }), _jsxs("div", { className: "opciones", children: [_jsx("span", { className: "nota", children: "Todo el bloque:" }), POSTURAS.map((postura) => (_jsx("button", { type: "button", className: "atajo", onClick: () => marcar(integrantes.map((miembro) => miembro.id), postura), children: CORTO[postura] }, postura))), _jsx("button", { type: "button", className: "atajo", onClick: () => marcar(integrantes.map((miembro) => miembro.id), null), children: SIN_DEFINIR })] }), _jsx("ul", { className: "integrantes-poroteo", children: integrantes.map((miembro) => (_jsxs("li", { children: [_jsxs("span", { children: [miembro.nombre, miembro.distrito && _jsx("small", { className: "tabla__extra", children: miembro.distrito })] }), _jsx("span", { className: "opciones", role: "group", "aria-label": `Postura de ${miembro.nombre}`, children: POSTURAS.map((postura) => (_jsx("button", { type: "button", className: `chip chip--${postura}`, "aria-pressed": posturas[miembro.id] === postura, onClick: () => marcar([miembro.id], posturas[miembro.id] === postura ? null : postura), children: CORTO[postura] }, postura))) })] }, miembro.id))) })] }, nombre));
                }) }), _jsx(Fuentes, { fuentes: composicion.fuentes })] }));
}
