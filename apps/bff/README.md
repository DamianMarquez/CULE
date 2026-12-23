# BFF de Cule.ar

API (Express + TypeScript) que lee la base de Supabase y se la sirve al front.
Las conexiones del tablero quedan en modo solo lectura: no pueden escribir aunque el usuario de la cadena tenga permisos. La única escritura es el formulario de contacto, con un pool aparte.

## Endpoints

| Ruta | Qué devuelve |
| --- | --- |
| `GET /api/salud` | `{"estado":"ok"}` si conecta a la base. |
| `GET /api/votaciones/resumen` | Por año: votaciones nominales, sesiones con votación, afirmativas, negativas, si es el año en curso y las fuentes de esos datos. |
| `GET /api/votaciones?anio=2025` | Capa de detalle: cada votación nominal del año (acta, fecha, título, resultado, conteos, período y reunión) con su fuente y `urlActaOficial`, el PDF del acta en votaciones.hcdn.gob.ar. Acepta `camara` igual que el resumen. |
| `GET /api/votaciones/actividad?anios=2024,2025` | Calendario: cantidad de votaciones nominales por día (fecha en hora argentina) y las fuentes. `anios` es obligatorio. |
| `GET /api/gasto/resumen?anios=2024,2025` | Gasto del Poder Legislativo por año (Presupuesto Abierto): Congreso (cámaras + servicios comunes) vigente y devengado, por cámara, por inciso, por servicio, organismos externos aparte, el factor para pasar a pesos constantes (IPC INDEC) y las referencias de cada año para otras vistas: dólar oficial promedio, PBI y gasto total del Estado. Fuentes del gasto y de cada indicador por separado. Sin `anios`, todos. |
| `GET /api/votaciones/presentismo?anios=2024,2025` | Por legislador: votaciones en las que figura y cuántas tiene como ausente, con las fuentes. `anios` es obligatorio. |
| `GET /api/leyes/resumen?anios=2024,2025` | Por año de sanción (InfoLEG): leyes publicadas, artículos sumados, leyes sin conteo y los números de ley sin publicar (huecos en la numeración, lo habitual es un veto total). Sin `anios`, todos. |
| `GET /api/leyes/27702` | Ficha de una ley publicada (mismos campos que el detalle). 404 si no está. |
| `GET /api/leyes?anio=2025` | Capa de detalle: cada ley del año (número, fechas de sanción y Boletín Oficial, título, resumen, artículos) con `urlTexto`, su texto original en argentina.gob.ar. |
| `GET /api/datos` | Catálogo de datos abiertos: licencia (CC BY 4.0) y cada conjunto con su descripción, columnas y archivos. |
| `POST /api/contacto` | Guarda un mensaje del formulario de contacto en la tabla `contacto` (única escritura del BFF, con su propio pool). Cuerpo JSON: `tipo` (`error_en_datos`, `dato_nuevo`, `sugerencia`, `prensa`, `otro`), `mensaje` (10 a 5000 caracteres) y opcionales `nombre`, `email`, `pagina`. Límite: 5 mensajes cada 10 minutos por IP y 100 por hora en total. |

Parámetros de `/api/votaciones/resumen` (opcionales):

- `camara`: `diputados` (por defecto) o `senado`.
- `anios`: lista separada por comas, por ejemplo `anios=2024,2025,2026`. Sin este parámetro trae todos los años.

El año se cuenta en hora argentina. Cada año trae su lista `fuentes` (nombre, organismo, URL, si es oficial y cuándo se descargó), para mostrarla siempre al lado del dato.

## Respuestas pregeneradas

Los datos cambian solo cuando corre un script de carga, y cada uno marca la versión en la tabla `version_datos` (migración 0013). El BFF pregunta por esa versión a lo sumo cada 5 minutos (`src/pregenerado.ts`) y genera cada respuesta de `/api`, cada página, cada sitemap y cada archivo de `/datos` una sola vez por versión: queda en `apps/bff/pregenerado/{version}/` (fuera de git) y se lee del disco hasta la próxima carga, también después de reiniciar el proceso. Al cambiar la versión se borra la carpeta anterior. Si la base no responde, se sigue sirviendo lo último generado. Las búsquedas por texto no se guardan.

Las consultas de listados traen solo el id de la fuente de cada fila; las fuentes se leen una vez por versión (`src/fuentes.ts`).

## Páginas (HTML desde el servidor)

Fuera de `/api`, cada ruta del sitio (`/`, `/senado`, `/votacion/diputados/4512`, `/legislador/senado/123-perez-ana`, `/ley/27702`, `/acerca`, ...) se devuelve con `apps/web/dist/index.html` completado por `src/paginas.ts`: título, descripción, `canonical`, Open Graph y, dentro de `#raiz`, el contenido principal en HTML (para buscadores y para las IA, que no ejecutan JavaScript). React monta encima con la vista interactiva.

- Ruta desconocida o dato inexistente: 404 con `noindex`. Legislador con el nombre mal escrito en la URL: 301 a la URL canónica.
- Cada página se arma una vez por versión de datos (ver abajo). Si la base no responde y la página no estaba generada: 503 con la app sola.
- Datos estructurados schema.org (JSON-LD): `WebSite`, `Organization` y un `Dataset` por conjunto de datos en la portada, `Legislation` en cada ley, `Person` en cada legislador y `BreadcrumbList` en las páginas internas.
- `URL_PUBLICA` (opcional, por defecto `https://cule.ar`) es la base de las URLs canónicas.

## Datos abiertos

`/datos/{archivo}.csv` y `.json` (`src/descargas.ts`): votaciones y votos por cámara y año, legisladores por cámara, leyes y gasto. Cada archivo se genera desde la base la primera vez que se pide y queda en `apps/bff/pregenerado/` (fuera de git) hasta la próxima carga de datos, así una descarga no es una consulta a Supabase. El CSV lleva BOM para que Excel lea bien las tildes; el JSON trae además la licencia, la descripción y las columnas. Un nombre que no está en el catálogo da 404.

## Servidor MCP

`/mcp` (`src/mcp.ts`) es un servidor [MCP](https://modelcontextprotocol.io) público, de solo lectura y sin estado, para que Claude, ChatGPT y otros asistentes consulten los datos con su fuente oficial. Usa el SDK oficial v2 (`createMcpHandler`, spec 2026-07-28, y atiende también clientes 2025) con respuestas JSON sin streaming.

- Herramientas: `buscar_legislador`, `votos_de_legislador`, `buscar_votaciones`, `ver_votacion`, `bloques`, `leyes_sancionadas`, `ver_ley`, `gasto_congreso`, `resumen_anio`, `votaciones_por_presidencia` y `viajes_de_diputado`. Recurso `cule://metodologia` (el `llms.txt`).
- Reutiliza las consultas de `/api`. Cada respuesta trae fuentes, link a cule.ar, la aclaración y la licencia; a lo sumo 200 filas.
- Límites: 60 pedidos por minuto por IP, 3.000 por hora en total y 4 a la vez (si no, 429 o 503).
- El log anota solo qué herramienta se usó (`[mcp] ver_ley`), sin IP ni parámetros.
- Un navegador que abre `/mcp` va a `/datos#mcp`, donde está cómo conectarlo.

Probarlo: `npx @modelcontextprotocol/inspector` y conectar a `http://localhost:3000/mcp` (HTTP).

## Sitemap

`/sitemap.xml` es un índice armado desde la base (`src/sitemap.ts`) que apunta a `/sitemaps/paginas.xml`, `leyes.xml`, `legisladores-{cámara}.xml` y `votaciones-{cámara}-{año}.xml`, cada URL con la fecha de su dato más nuevo. Se arma a lo sumo cada 6 horas. `robots.txt` lo anuncia.

## Correrlo local

```bash
cd apps/bff
npm install
cp .env.example .env    # y completá DATABASE_URL con la cadena del Session pooler de Supabase
npm run dev
curl "http://localhost:3000/api/votaciones/resumen?anios=2025,2026"
```

## Deploy en Plesk

En producción un solo proceso de Node sirve todo: `/api` y el front compilado (`apps/web/dist`).
El deploy lo hace `deploy.sh` en la raíz del repo, que corre **en el servidor** con Node 24 vía nodenv (mismo patrón que dmPage).

### Una sola vez, en el panel

1. **Git**: en el dominio, agregá el repo `DamianMarquez/CULE`, rama `main`, en una carpeta propia (por ejemplo `/cule`).
   En **Deploy actions** poné `./deploy.sh` para que compile en cada pull.
2. **Node.js**: activalo en el mismo dominio con (mismo esquema que dmPage):
   - **Application Root**: `/cule/apps/bff`. LiteSpeed carga siempre `app.js` de esta carpeta, que arranca `dist/server.js`.
   - **Document Root**: `/cule/apps/bff/public`, vacía a propósito. Si tiene archivos, LiteSpeed los sirve y no le pasa los pedidos a Node.
   - **Application Startup File**: `app.js`.
   - **Application Mode**: production.
   - **Node.js Version**: 24.
3. En **Custom environment variables** agregá `DATABASE_URL` con la cadena del Session pooler de Supabase. No hace falta `PORT`: Passenger lo asigna.

### Cada deploy

Pull desde el panel (Git > Pull now), después **Node.js > Run script** con `deploy` (corre `deploy.sh` de la raíz del repo desde `apps/bff/package.json`; no hace falta SSH) y por último **Node.js > Restart App**.

### Probarlo

```bash
curl https://<dominio>/api/salud
curl "https://<dominio>/api/votaciones/resumen?anios=2025,2026"
```

Si `/api/salud` devuelve `{"error":"Error interno"}`, mirá el log de la app en Plesk (Node.js > Logs).
Un `ETIMEDOUT` o `ECONNREFUSED` contra `*.pooler.supabase.com` es el firewall del hosting bloqueando la salida al puerto 5432.
Para comprobarlo por SSH antes de arrancar: `nc -vz <host-del-pooler> 5432`.
