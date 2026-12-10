# BFF de Cule.ar

API de solo lectura (Express + TypeScript) que lee la base de Supabase y se la sirve al front.
Cada conexión a la base queda en modo solo lectura: el BFF no puede escribir aunque el usuario de la cadena tenga permisos.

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
| `GET /api/leyes?anio=2025` | Capa de detalle: cada ley del año (número, fechas de sanción y Boletín Oficial, título, resumen, artículos) con `urlTexto`, su texto original en argentina.gob.ar. |

Parámetros de `/api/votaciones/resumen` (opcionales):

- `camara`: `diputados` (por defecto) o `senado`.
- `anios`: lista separada por comas, por ejemplo `anios=2024,2025,2026`. Sin este parámetro trae todos los años.

El año se cuenta en hora argentina. Cada año trae su lista `fuentes` (nombre, organismo, URL, si es oficial y cuándo se descargó), para mostrarla siempre al lado del dato.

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
2. **Node.js**: activalo en el mismo dominio con:
   - **Application Root**: la carpeta del repo (`/cule`).
   - **Document Root**: `/cule/apps/web/dist` (el front compilado; Plesk exige que esté dentro de la Application Root).
   - **Application Startup File**: `app.js` (en la raíz; carga `apps/bff/dist/server.js`). LiteSpeed busca `app.js` aunque el panel diga otra cosa.
   - **Application Mode**: production.
   - **Node.js Version**: la 24 si el panel la ofrece. El script usa la de nodenv igual, pero Passenger arranca la app con la que elijas acá.
3. En **Custom environment variables** agregá `DATABASE_URL` con la cadena del Session pooler de Supabase. No hace falta `PORT`: Passenger lo asigna.

### Cada deploy

Pull desde el panel (Git > Pull now), después **Node.js > Run script** con `deploy` (corre `bash deploy.sh` desde el `package.json` de la raíz; no hace falta SSH) y por último **Node.js > Restart App**.

### Probarlo

```bash
curl https://<dominio>/api/salud
curl "https://<dominio>/api/votaciones/resumen?anios=2025,2026"
```

Si `/api/salud` devuelve `{"error":"Error interno"}`, mirá el log de la app en Plesk (Node.js > Logs).
Un `ETIMEDOUT` o `ECONNREFUSED` contra `*.pooler.supabase.com` es el firewall del hosting bloqueando la salida al puerto 5432.
Para comprobarlo por SSH antes de arrancar: `nc -vz <host-del-pooler> 5432`.
