import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
// Sin la variable el proceso igual arranca (sirve el front) y /api/salud avisa qué falta, en vez de morir sin dejar rastro en el hosting.
export const FALTA_DATABASE_URL = !databaseUrl;
if (FALTA_DATABASE_URL) {
  console.error("Falta la variable de entorno DATABASE_URL (cadena del Session pooler de Supabase).");
}

// Supabase exige SSL. El Postgres local de docker-compose no lo tiene: DATABASE_SSL=false para usarlo.
const conSsl = process.env.DATABASE_SSL !== "false";
const conexion = { connectionString: databaseUrl, ssl: conSsl ? { rejectUnauthorized: false } : false };

// Las consultas del tablero solo leen: cada conexión queda en modo solo lectura, así un error de código no puede escribir en la base.
export const pool = new pg.Pool({
  ...conexion,
  max: 5,
  onConnect: async (cliente) => {
    await cliente.query("set session characteristics as transaction read only");
  },
});

// Única escritura del BFF: guardar los mensajes de contacto. Pool aparte y chico para que no se mezcle con el de lectura.
export const poolContacto = new pg.Pool({ ...conexion, max: 1 });
