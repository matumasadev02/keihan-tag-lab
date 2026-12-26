import { registerPages } from "./pages.js";
import { registerLobby } from "./lobby.js";
import { Pool } from "pg";
import { buildApp } from "./app.js";

const pool = new Pool({
  max: 4,
  connectionTimeoutMillis: 1500,
  query_timeout: 2000,
  statement_timeout: 1500,
});
pool.on("error", () => console.error("Idle database connection lost"));

const app = buildApp(async () => {
  const result = await pool.query("SELECT version FROM lab.schema_version WHERE id = 1");
  return result.rows[0]?.version === 4;
});
app.register(registerPages);
app.register(async api => registerLobby(api, pool), { prefix: "/api" });
app.addHook("onClose", async () => pool.end());
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => void app.close());
}

await app.listen({ port: 3100, host: process.env.HOST ?? "127.0.0.1" });
