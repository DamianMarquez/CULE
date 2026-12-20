# Copia local de la base

Una copia de la base de Supabase en un Postgres de tu máquina, para trabajar con los datos sin gastar
consultas de Supabase. La usa, por ejemplo, el proceso de marca para armar publicaciones de Instagram,
TikTok y X.

La copia sale de la base ya cargada, así que no hace falta volver a bajar nada de las fuentes. Es de
solo consulta: las cargas (`apps/ingesta`) siguen yendo a Supabase y la copia se refresca después.

## Qué copia

- Todo el esquema `public`: tablas, vistas materializadas de resúmenes, funciones y datos.
- La tabla `contacto` va **vacía**: los mensajes del formulario tienen datos personales y no salen de Supabase.
- No copia lo propio de Supabase (`auth`, `storage`, roles, permisos), que acá no hace falta.

## Requisitos (una sola vez)

1. Un Postgres local andando. En Mac, con Homebrew:

   ```bash
   brew install postgresql@17
   brew services start postgresql@17
   ```

   (o [Postgres.app](https://postgresapp.com/)).

2. Que `pg_dump` sea de la **misma versión mayor que el Postgres de Supabase, o más nueva**. La versión de
   Supabase está en el panel, en Settings > Infrastructure. El script la compara y avisa si no alcanza.

   Si Homebrew no deja las herramientas en el PATH:

   ```bash
   echo 'export PATH="$(brew --prefix postgresql@17)/bin:$PATH"' >> ~/.zshrc
   ```

3. La `DATABASE_URL` de Supabase (Session pooler), la misma que usan los scripts de carga.

## Actualizar la copia

Desde la raíz del repo:

```bash
DATABASE_URL="postgresql://..." scripts/actualizar_copia_local.sh
```

El script:

1. Revisa que estén las herramientas de Postgres y que `pg_dump` alcance para la versión de Supabase.
2. Baja el esquema `public` con `pg_dump` a un archivo temporal. Si falla acá, la copia anterior queda como estaba.
3. Borra la base local `cule`, la vuelve a crear y restaura el archivo.
4. Muestra cuántas filas quedaron en cada tabla, para compararlo con Supabase de un vistazo.

Cada corrida reemplaza la copia entera: no hay que borrar nada a mano. Conviene correrlo antes de armar
publicaciones, o después de una carga nueva.

### Opciones

| Variable | Para qué | Por defecto |
| --- | --- | --- |
| `COPIA_LOCAL_DB` | Nombre de la base local | `cule` |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` | Cómo llegar al Postgres local, si no es el de siempre | El local, con tu usuario |

## Conectarse a la copia

```bash
psql cule
```

Desde código: `postgresql:///cule` (o `postgresql://localhost/cule`).

## Problemas comunes

- **`server version mismatch`** o el aviso de versión del script: instalá un `pg_dump` más nuevo (paso 2).
- **`database "cule" is being accessed by other users`**: cerrá lo que esté conectado a la copia (un `psql`,
  un cliente gráfico, el generador de placas) y volvé a correrlo.
- **`connection refused`** al crear la base: el Postgres local no está andando (`brew services start postgresql@17`).
