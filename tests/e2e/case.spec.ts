import { expect, test, type Page } from "@playwright/test";

// The whole page is saved as a picture in test-results/screens, for a look by eye.
const shot = async (page: Page, name: string) => {
  await page.screenshot({ path: `test-results/screens/${name}.png`, fullPage: true });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow, `${name} fits 390 px`).toBe(false);
};
const start = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Coba kasus Budi" }).click();
};
const ready = (page: Page) =>
  expect(page.getByRole("heading", { name: /belum menunjukkan nama gedung/ })).toBeVisible();
const rating = (page: Page) => page.getByRole("region", { name: "Penilaian bukti" });

test("Budi goes from Belum jelas to Kuat with the sample photo", async ({ page }) => {
  await start(page);
  await ready(page);
  await expect(rating(page)).toContainText("Belum jelas");
  await expect(page.getByText("Foto menunjukkan jam 12.36").first()).toBeVisible();
  await expect(page.getByText("Aturan fiktif untuk demo")).toBeVisible();
  await shot(page, "3-missing-evidence");

  await page.getByRole("button", { name: "Tambah bukti" }).click();
  await shot(page, "3b-add-evidence");
  await page.getByRole("button", { name: "Pakai foto contoh" }).click();
  await expect(rating(page)).toContainText("Kuat");
  await expect(rating(page)).toContainText("bukan jaminan");
  await expect(page.getByRole("button", { name: "Tulis banding (segera)" })).toBeDisabled();
  await shot(page, "6-complete");

  await page.reload();
  await expect(rating(page)).toContainText("Kuat");
  await page.getByText("Lihat gambar").nth(1).click();
  const image = page.getByRole("img", { name: "Gambar bukti: Riwayat pesanan" });
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
});

test("Saya tidak punya keeps the case at Belum jelas", async ({ page }) => {
  await start(page);
  await ready(page);
  await page.getByRole("button", { name: "Saya tidak punya" }).click();
  await expect(page.getByText("Jawabanmu: Saya tidak punya.")).toBeVisible();
  await expect(page.getByText("Dipilih oleh aturan aplikasi")).toBeVisible();
  await expect(rating(page)).toContainText("Belum jelas");
});

test("a file above 4 MB is refused before it is sent", async ({ page }) => {
  await start(page);
  await ready(page);
  await page.getByRole("button", { name: "Tambah bukti" }).click();
  await page.getByLabel("Pilih gambar").setInputFiles({
    name: "besar.png", mimeType: "image/png", buffer: Buffer.alloc(4 * 1024 * 1024 + 1),
  });
  await expect(page.getByText("Ukuran paling besar 4 MB.", { exact: false }).last()).toBeVisible();
});

test("loading", async ({ page, request }) => {
  await page.goto("/");
  await request.post("http://localhost:3199/slow");
  await page.getByRole("button", { name: "Coba kasus Budi" }).click();
  await expect(page.getByText("Membuka kasus…")).toBeVisible();
  await shot(page, "1-loading");
  await ready(page);
});

test("reading", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let reads = 0;
  await page.route("**/api/cases/*/read", async (route) => {
    if (++reads > 2) await held;
    await route.continue();
  });
  await start(page);
  await expect(page.getByText("2 dari 6 gambar sudah dibaca")).toBeVisible();
  await shot(page, "2-reading");
  release();
  await ready(page);
});

// The two answers below are the real ones of the API (see tests/unit/case-api.test.ts).
// They are replayed here, because the mock model never fails.
test("error, then another try works", async ({ page }) => {
  let fail = true;
  await page.route("**/api/cases/*/read", (route) =>
    fail
      ? route.fulfill({
          status: 503,
          json: { error: "ai_unavailable", message: "AI sedang tidak bisa dipakai. Coba lagi nanti." },
        })
      : route.continue(),
  );
  await start(page);
  await expect(page.getByRole("alert").filter({ hasText: "AI sedang tidak bisa dipakai" })).toBeVisible();
  await shot(page, "4-error");
  fail = false;
  await page.getByRole("button", { name: "Coba lagi" }).click();
  await ready(page);
});

test("limit reached keeps the results", async ({ page }) => {
  await start(page);
  await ready(page);
  await page.route("**/api/cases/*/read", (route) =>
    route.fulfill({
      status: 429,
      json: { error: "session_limit", message: "Batas pemakaian AI untuk sesi ini sudah habis." },
    }),
  );
  await page.getByRole("button", { name: "Baca ulang dengan AI" }).first().click();
  await expect(page.getByText("Batas tercapai")).toBeVisible();
  await expect(rating(page)).toContainText("Belum jelas");
  await expect(page.getByRole("button", { name: "Coba lagi" })).toHaveCount(0);
  await shot(page, "5-limit-reached");
});

test("another visitor cannot open the case", async ({ page, browser }) => {
  await start(page);
  await page.waitForURL("**/kasus/*");
  const stranger = await browser.newContext();
  const other = await stranger.newPage();
  await other.goto(page.url());
  await expect(other.getByRole("heading", { name: "Kasus tidak ditemukan" })).toBeVisible();
  await stranger.close();
});
