// Uploads the shared sample images once: npm run samples [-- --list-only]
// --list-only updates src/data/sample-images.json and uploads nothing.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { extname } from "node:path";
import { createClient } from "@supabase/supabase-js";

const root = new URL("../../", import.meta.url);
const evidence = new URL("evidence/", root);
const types = { ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

const images = {};
const shared = new Map();
for (const scenario of readdirSync(evidence).sort()) {
  const folder = new URL(`${scenario}/`, evidence);
  if (!existsSync(new URL("case.json", folder))) continue;
  const sample = JSON.parse(readFileSync(new URL("case.json", folder), "utf8"));
  images[scenario] = {};
  for (const { file, addedLater } of [sample.notice, ...sample.evidence]) {
    const bytes = readFileSync(new URL(file, folder));
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    images[scenario][file] = sha256;
    // The name is the hash, so a new image never replaces one an open case uses.
    if (!addedLater) shared.set(`samples/${sha256}${extname(file)}`, { file, bytes });
  }
}
writeFileSync(new URL("src/data/sample-images.json", root), `${JSON.stringify(images, null, 2)}\n`);
console.log("updated  src/data/sample-images.json");

if (!process.argv.includes("--list-only")) {
  process.loadEnvFile(new URL(".env.local", root));
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  const bucket = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).storage.from("evidence");
  for (const [path, { file, bytes }] of shared) {
    const { error } = await bucket.upload(path, bytes, {
      contentType: types[extname(file)],
      upsert: false,
    });
    const exists = error && /already exists/i.test(error.message);
    if (error && !exists) throw new Error(`${file}: ${error.message}`);
    console.log(`${exists ? "kept    " : "uploaded"} ${file}`);
  }
}
