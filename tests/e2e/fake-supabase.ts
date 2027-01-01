// A small stand-in for Supabase, so the phone tests never touch the real project.
// The SQL is real: it runs our migrations in an in-memory Postgres.
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { migratedPostgres, rpcOn } from "../unit/postgres.ts";

const call = rpcOn(await migratedPostgres());
const files = new Map<string, Buffer>();
let slowUntil = 0;
const folder = new URL("../../evidence/budi/", import.meta.url);
for (const name of readdirSync(folder).filter((file) => /\.(png|jpg)$/.test(file))) {
  const bytes = readFileSync(new URL(name, folder));
  files.set(`samples/${createHash("sha256").update(bytes).digest("hex")}${name.slice(-4)}`, bytes);
}

createServer(async (request, response) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const path = decodeURIComponent(request.url ?? "");
  const json = (status: number, data: unknown) =>
    response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));

  // For the picture of the loading screen: opening a case is slow for a moment.
  if (path === "/slow") {
    slowUntil = Date.now() + 4000;
    return json(200, {});
  }
  const rpc = /^\/rest\/v1\/rpc\/(\w+)$/.exec(path);
  if (rpc) {
    if (rpc[1] === "get_case" && Date.now() < slowUntil) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
    }
    try {
      return json(200, (await call(rpc[1], JSON.parse(body.toString()))) ?? null);
    } catch (error) {
      return json(400, { code: "TEST", message: String(error) });
    }
  }
  const file = files.get(path.replace(/^\/storage\/v1\/object\/(authenticated\/)?evidence\//, ""));
  if (request.method === "GET" && file) return response.writeHead(200).end(file);
  return json(path === "/" ? 200 : 404, {});
}).listen(Number(process.env.PORT ?? 3199));
