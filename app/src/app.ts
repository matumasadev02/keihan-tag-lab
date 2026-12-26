import Fastify from "fastify";

export function buildApp(checkDatabase: () => Promise<boolean>) {
  const app = Fastify();
  app.get("/health/live", async () => ({ status: "ok" }));
  app.get("/health/ready", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
    try {
      if (await checkDatabase()) return { status: "ready" };
    } catch {
      // Keep connection errors and credentials out of HTTP responses.
    }
    return reply.code(503).send({ status: "unavailable" });
  });
  return app;
}
