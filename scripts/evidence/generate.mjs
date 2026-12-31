// Makes the temporary evidence images: npm run evidence [-- --force]
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { budiImages } from "./screens.mjs";

const folder = new URL("../../evidence/budi/", import.meta.url);
const force = process.argv.includes("--force");
const caseData = JSON.parse(readFileSync(new URL("case.json", folder), "utf8"));

const browser = await chromium.launch();
try {
  for (const { file, html, size } of budiImages) {
    const path = fileURLToPath(new URL(file, folder));
    // A real image may already be here, so never replace one by accident.
    if (existsSync(path) && !force) {
      console.log(`kept     ${file}`);
      continue;
    }
    const page = await browser.newPage({
      viewport: { width: size.width, height: size.height },
      deviceScaleFactor: size.scale,
    });
    await page.setContent(`<!doctype html><html lang="id"><body>${html(caseData)}</body></html>`);
    const options = file.endsWith(".jpg") ? { type: "jpeg", quality: 88 } : { type: "png" };
    await page.screenshot({ path, ...options });
    await page.close();
    console.log(`created  ${file}`);
  }
} finally {
  await browser.close();
}
