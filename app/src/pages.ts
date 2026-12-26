import { readFile, readdir } from "node:fs/promises";
import type { FastifyInstance } from "fastify";

// Register the build output explicitly, with no request-controlled filesystem paths.
export async function registerPages(app: FastifyInstance) {
  const root = new URL("../web/dist/", import.meta.url);
  const files = ["index.html", ...(await readdir(new URL("assets/", root))).map(f => "assets/" + f)];
  for (const file of files) {
    const content = await readFile(new URL(file, root));
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : "text/css";
    app.get(file === "index.html" ? "/" : "/" + file, async (_request, reply) =>
      reply.type(type + "; charset=utf-8")
        .header("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
        .header("Cache-Control", file === "index.html" ? "no-store" : "public, max-age=31536000, immutable")
        .send(content));
  }
}
