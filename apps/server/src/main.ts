import { existsSync } from "node:fs";
import { join } from "node:path";
import fastifyStatic from "@fastify/static";
import { readConfig } from "./config.ts";
import { connectCouch } from "./couch.ts";
import { createStore, type TournamentIndexDoc } from "./store.ts";
import { installValidation } from "./tournamentDb.ts";
import { buildApp } from "./app.ts";
import { emptyTrash } from "./trash.ts";

const cfg = readConfig();

// CouchDB may still be starting (Docker, a freshly booted machine): wait up to a minute, then fail
// with the real error. A wrong password or disabled proxy authentication fails at once.
async function connectWithWait() {
  for (let attempt = 1; ; attempt++) {
    try {
      return await connectCouch(cfg);
    } catch (err) {
      const unreachable = err instanceof TypeError; // fetch: connection refused, DNS, ...
      if (!unreachable || attempt >= 30) throw err;
      console.log(`CouchDB not reachable yet, retrying (${attempt}/30) ...`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}
const couch = await connectWithWait();
const store = createStore(couch, cfg.dbPrefix);
await store.init();

// Refresh the validation rules of every tournament: a changed permissions table takes effect on the
// next start, everywhere.
for (const t of await store.findAll<TournamentIndexDoc>({ docType: "tindex" })) {
  await installValidation(couch, cfg.dbPrefix, t.tournamentId);
}

const app = await buildApp(cfg, couch, store);

// Single-process mode (local installation, Docker): the server also serves the web app.
if (cfg.webDir && existsSync(cfg.webDir)) {
  await app.register(fastifyStatic, { root: cfg.webDir, wildcard: false });
  app.setNotFoundHandler((req, reply) => {
    // A missing script must be an error: the page in its place would be kept by the browser as that script.
    if (req.method === "GET" && !/^\/(api|db|assets)\//.test(req.url)) {
      return reply.type("text/html").sendFile("index.html", join(cfg.webDir!));
    }
    return reply.code(404).send({ error: "Not found" });
  });
}

const clearTrash = () => emptyTrash({ cfg, couch, store }).catch((err) => app.log.error(err, "emptying the trash failed"));
await clearTrash();
setInterval(clearTrash, 6 * 60 * 60 * 1000).unref();

await app.listen({ port: cfg.port, host: cfg.host });
