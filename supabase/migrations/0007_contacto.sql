-- Cule.ar · Mensajes del formulario de contacto. Privados: solo se leen desde el panel de Supabase.

create type tipo_contacto as enum (
  'error_en_datos', -- un dato que no coincide con la fuente
  'dato_nuevo',     -- una fuente o un dato para sumar
  'sugerencia',
  'prensa',
  'otro'
);

create table contacto (
  id bigint generated always as identity primary key,
  creado_en timestamptz not null default now(),
  tipo tipo_contacto not null,
  mensaje text not null check (char_length(mensaje) between 10 and 5000),
  nombre text check (char_length(nombre) <= 120),
  email text check (char_length(email) <= 200),
  pagina text check (char_length(pagina) <= 500), -- desde qué vista escribió (link con los años elegidos)
  leido boolean not null default false              -- para marcarlo a mano al revisarlo
);

-- Sin políticas: nadie lo lee ni lo escribe con la clave pública de Supabase. El BFF inserta con DATABASE_URL.
alter table contacto enable row level security;
