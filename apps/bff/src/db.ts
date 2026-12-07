import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("Falta la variable de entorno DATABASE_URL (cadena del Session pooler de Supabase).");
}

// El BFF solo lee: cada conexión queda en modo solo lectura, así un error de código no puede escribir en la base.
export const pool = new pg.Pool({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false },
  max: 5,
  onConnect: async (cliente) => {
    await cliente.query("set session characteristics as transaction read only");
  },
});
