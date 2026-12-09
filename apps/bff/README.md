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

### Una sola vez, en el panel

1. En el dominio o subdominio que va a servir la API, abrí **Node.js** y activalo con:
   - **Node.js Version**: 22 (o la 20 o más nueva que ofrezca el panel).
   - **Application Mode**: production.
   - **Application Root**: la carpeta donde va a vivir el BFF, por ejemplo `/bff` dentro del dominio. Esa ruta completa es tu `DEPLOY_DIR`.
   - **Document Root**: una subcarpeta de la anterior, por ejemplo `/bff/public` (Plesk la exige aunque la API no sirva archivos).
   - **Application Startup File**: `dist/server.js`.
2. En **Custom environment variables** agregá `DATABASE_URL` con la cadena del Session pooler de Supabase. No hace falta `PORT`: Passenger lo asigna.
3. Confirmá que tenés acceso SSH al servidor con tu usuario.

### Cada deploy, desde tu Mac

```bash
DEPLOY_SSH=usuario@servidor DEPLOY_DIR=/var/www/vhosts/<dominio>/bff apps/bff/deploy.sh
```

El script compila, sube `dist` y los `package*.json`, instala dependencias de producción en el servidor y reinicia la app.
Si `npm` de Plesk está en otra carpeta, pasala con `DEPLOY_NODE_BIN` (buscala con `ls /opt/plesk/node/`).

### Probarlo

```bash
curl https://<dominio>/api/salud
curl "https://<dominio>/api/votaciones/resumen?anios=2025,2026"
```

Si `/api/salud` falla, mirá el log de la app en Plesk (Node.js > Logs). Un error de conexión a la base suele ser el firewall del hosting bloqueando la salida al puerto del pooler (5432).
