-- Cule.ar · Recorrido de los proyectos: presentación, giros a comisión, dictámenes, resultado, y agenda de comisiones.
-- Por ahora vive solo en el Postgres local (docker-compose.yml): qué se sube a Supabase se decide después.
-- Va en su propio esquema, "tramite", para que la copia de Supabase (scripts/actualizar_copia_local.sh), que reemplaza
-- el esquema public entero, no lo borre. Por lo mismo no tiene claves foráneas hacia public.
-- Lo llenan apps/ingesta/cargar_tramite_diputados.py, cargar_tramite_senado.py y cargar_agenda_comisiones.py
-- (detalle en docs/recorrido-proyectos.md).

create schema if not exists tramite;

-- Cada descarga de una fuente: de dónde salió cada dato y cuándo se bajó.
create table tramite.carga (
  fuente text primary key,          -- ej. 'diputados_proyectos', 'senado_expedientes', 'agenda_diputados'
  nombre text not null,
  url text not null,
  filas int,
  actualizado_en timestamptz not null default now()
);

-- Períodos parlamentarios (datos abiertos HCDN, periodos_p). Sirve para calcular la caducidad (Ley 13.640),
-- que se cuenta por año parlamentario (arranca el 1 de marzo), no por año calendario.
create table tramite.periodo_parlamentario (
  id text primary key,              -- ej. HCDN144O
  periodo int not null,             -- 144 = marzo 2026 a febrero 2027
  tipo text not null,               -- letra final del id: O ordinarias, D prórroga, E extraordinarias
  sesiones date not null,           -- inicio del año parlamentario
  inicio date not null,
  fin date not null
);

-- ---------------------------------------------------------------------------------------------------------------------
-- Diputados: datos abiertos (datos.hcdn.gob.ar), desde 2008. Se reemplazan enteros en cada carga.
-- Se unen por proyecto_id (HCDN######, el id de la HCDN).

create table tramite.proyecto_diputados (
  proyecto_id text primary key,
  expediente text,                  -- ej. 5348-D-2026 (origen D, PE, JGM, S, ...)
  expediente_senado text,
  tipo text not null,               -- LEY, RESOLUCION, DECLARACION, MENSAJE, ...
  titulo text not null,
  camara_origen text,
  autor text,
  publicacion_fecha date,           -- publicación en el Trámite Parlamentario
  publicacion_id text
);
create index proyecto_diputados_expediente on tramite.proyecto_diputados (expediente);

-- Comisiones a las que se giró cada proyecto, en orden (1 = cabecera). La fuente no trae fecha.
create table tramite.giro_diputados (
  proyecto_id text not null references tramite.proyecto_diputados on delete cascade,
  orden int not null,
  comision text not null,
  primary key (proyecto_id, orden, comision)
);

-- Dictámenes de comisión (Orden del Día, art. 114, sobre tablas, ...).
create table tramite.dictamen_diputados (
  id bigint generated always as identity primary key,
  proyecto_id text not null references tramite.proyecto_diputados on delete cascade,
  comision text,
  orden int,
  tipo text,
  observaciones text,               -- mayoría, minoría, disidencias, con modificaciones, ...
  numero int,                       -- número de Orden del Día
  fecha date,
  expedientes int                   -- cuántos expedientes abarca el dictamen
);
create index dictamen_diputados_proyecto on tramite.dictamen_diputados (proyecto_id);

-- Movimientos en texto libre: cofirmantes, retiro, mociones, "pasa a Senado", sanción. Muchos sin fecha.
create table tramite.movimiento_diputados (
  id bigint generated always as identity primary key,
  proyecto_id text not null references tramite.proyecto_diputados on delete cascade,
  orden int,
  fecha date,
  movimiento text not null
);
create index movimiento_diputados_proyecto on tramite.movimiento_diputados (proyecto_id);

-- Resultado en la Cámara: aprobado, media sanción, sancionado, rechazado, retirado. cabecera = el expediente que
-- encabeza el dictamen cuando se trataron varios juntos. Parece incompleto en los últimos años: cruzarlo con votaciones.
create table tramite.resultado_diputados (
  id bigint generated always as identity primary key,
  proyecto_id text not null references tramite.proyecto_diputados on delete cascade,
  cabecera text,
  dictamen_tipo text,
  od_numero int,
  od_publicacion date,
  fecha date,
  resultado text
);
create index resultado_diputados_proyecto on tramite.resultado_diputados (proyecto_id);

-- ---------------------------------------------------------------------------------------------------------------------
-- Senado: sitio www.senado.gob.ar. Sin descarga masiva: el listado por fecha de Mesa de Entradas da los expedientes y
-- la ficha de cada uno (/parlamentario/comisiones/verExp/...) da el trámite. Se actualiza expediente por expediente.

create table tramite.expediente_senado (
  origen text not null,             -- S, CD, PE, JGM, OV, P, ...
  numero int not null,
  anio int not null,
  tipo text not null,               -- PL proyecto de ley, PD de declaración, PC de comunicación, PR de resolución, ...
  expediente_hcd text,              -- expediente en Diputados, si vino de allá
  fecha_mesa_entradas date,
  extracto text,
  listado_visto_en timestamptz not null default now(),
  -- De la ficha (null hasta que se baja):
  origen_nombre text,
  tipo_nombre text,
  autores text[],
  fecha_dado_cuenta date,
  dae text,                         -- Diario de Asuntos Entrados
  fecha_ingreso_comisiones date,
  fecha_dictamen_mesa_entradas date,
  fecha_archivo date,
  etapa_diputados text,             -- texto de la pestaña "Etapa Diputados" (expediente, OD, fecha de sanción)
  ley_numero int,
  pen_resolucion text,              -- lo que hizo el Poder Ejecutivo: promulgó, vetó, ...
  pen_fecha date,
  decreto text,
  boletin_oficial_numero text,
  boletin_oficial_fecha date,
  ficha_bajada_en timestamptz,
  primary key (origen, numero, anio, tipo)
);
create index expediente_senado_anio on tramite.expediente_senado (anio, tipo);

create table tramite.giro_senado (
  origen text not null,
  numero int not null,
  anio int not null,
  tipo text not null,
  orden int not null,
  comision text not null,
  fecha_ingreso date,
  fecha_egreso date,
  primary key (origen, numero, anio, tipo, orden, comision),
  foreign key (origen, numero, anio, tipo) references tramite.expediente_senado on delete cascade
);

-- Lo que resolvió cada cámara según la ficha (tabla "Resoluciones"): fecha de sanción, sanción, comentario, nota.
create table tramite.resolucion_senado (
  origen text not null,
  numero int not null,
  anio int not null,
  tipo text not null,
  posicion int not null,
  camara text,                      -- encabezado de la tabla: SENADO, DIPUTADOS
  fecha_sancion date,
  sancion text,                     -- APROBO, RECHAZO, ...
  comentario text,
  nota text,
  primary key (origen, numero, anio, tipo, posicion),
  foreign key (origen, numero, anio, tipo) references tramite.expediente_senado on delete cascade
);

create table tramite.orden_del_dia_senado (
  origen text not null,
  numero int not null,
  anio int not null,
  tipo text not null,
  od_numero int not null,
  od_anio int not null,
  fecha date,
  estado text,                      -- APROBADA, ...
  primary key (origen, numero, anio, tipo, od_numero, od_anio),
  foreign key (origen, numero, anio, tipo) references tramite.expediente_senado on delete cascade
);

-- ---------------------------------------------------------------------------------------------------------------------
-- Agenda de comisiones de las dos cámaras (lo que se trata esta semana: base del "pre sesiones"). Las páginas solo
-- muestran lo que viene, así que guardarla todos los días arma el histórico. Una fila por reunión anunciada; si la
-- cámara cambia el temario o la suspende, se actualiza y queda visto_ultimo.

create table tramite.reunion_comision (
  camara text not null check (camara in ('diputados', 'senado')),
  id_fuente text not null,          -- id de la reunión en el sitio de la cámara
  fecha date not null,
  hora time,
  lugar text,
  suspendida boolean not null default false,
  titulo text not null,             -- comisión o comisiones (reunión conjunta), o "SESIÓN ESPECIAL", etc.
  temario text,
  citacion_url text,
  expedientes text[] not null default '{}',     -- expedientes nombrados en el temario (ej. 0013-JGM-2026)
  ordenes_del_dia int[] not null default '{}',  -- Órdenes del Día nombradas en el temario
  visto_primero timestamptz not null default now(),
  visto_ultimo timestamptz not null default now(),
  primary key (camara, id_fuente)
);
create index reunion_comision_fecha on tramite.reunion_comision (fecha);
