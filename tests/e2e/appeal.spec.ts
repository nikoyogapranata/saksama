import { expect, test, type Page } from "@playwright/test";
import { rating, ready, shot, start } from "./helpers";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const write = async (page: Page) => {
  await button(page, "Tulis banding").click();
  await expect(page.getByRole("heading", { name: "Surat banding" })).toBeVisible();
};
const completeCase = async (page: Page) => {
  await start(page);
  await ready(page);
  await button(page, "Tambah bukti").click();
  await button(page, "Pakai foto contoh").click();
  await expect(rating(page)).toContainText("Kuat");
};
const incompleteCase = async (page: Page) => {
  await start(page);
  await ready(page);
  await button(page, "Saya tidak punya").click();
  await write(page);
};

test("Budi's full story, from the home page to the reply, then Ulangi demo", async ({ page }) => {
  await completeCase(page);
  await write(page);
  await expect(page.getByText("Data tiruan, bukan AI").first()).toBeVisible();
  await shot(page, "7-review");

  // A claim opens its evidence.
  await page.getByText("Lihat bukti").first().click();
  const image = page.getByRole("img", { name: "Gambar bukti: Riwayat pesanan" });
  await expect.poll(() => image.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

  await button(page, "Ubah").click();
  await expect(page.getByText("Tulis hanya yang benar-benar terjadi.")).toBeVisible();
  await page.getByLabel("Tambah penjelasanmu").fill("Saya menunggu di lobi sebelum menitipkan makanan.");
  await shot(page, "8-edit");
  await button(page, "Simpan perubahan").click();
  await expect(page.getByText("Saya menunggu di lobi")).toBeVisible();
  await expect(page.getByText("Pernyataanmu")).toBeVisible();

  await button(page, "Setujui dan kirim").click();
  const dialog = page.getByRole("dialog", { name: "Banding hanya bisa dikirim satu kali. Kirim sekarang?" });
  await expect(dialog).toBeVisible();
  await page.screenshot({ path: "test-results/screens/9-confirm.png" });
  // "Kembali" sends nothing.
  await dialog.getByRole("button", { name: "Kembali" }).click();
  await expect(dialog).toHaveCount(0);
  await button(page, "Setujui dan kirim").click();
  await dialog.getByRole("button", { name: "Ya, kirim" }).click();

  await expect(page.getByRole("heading", { name: "Status banding" })).toBeVisible();
  const sent = page.getByRole("region", { name: "Surat yang terkirim" });
  await expect(sent).toContainText("Saya menunggu di lobi sebelum menitipkan makanan. (Pernyataan saya)");
  await shot(page, "10-sent");
  await button(page, "Majukan waktu simulasi").click();
  await expect(page.locator("[aria-current=step]")).toContainText("Sedang ditinjau");
  await page.reload();
  await expect(page.locator("[aria-current=step]")).toContainText("Sedang ditinjau");
  await button(page, "Majukan waktu simulasi").click();
  await expect(page.getByRole("heading", { name: "Banding diterima" })).toBeVisible();
  await expect(page.getByText("Balasan simulasi, bukan AI")).toBeVisible();
  await shot(page, "11-accepted");

  const first = page.url();
  await button(page, "Ulangi demo").click();
  await ready(page);
  expect(page.url()).not.toContain(first.split("/")[4]);
});

test("Belum jelas warns first, and can still be sent", async ({ page }) => {
  await incompleteCase(page);
  await expect(page.getByRole("heading", { name: "Ini satu-satunya bandingmu" })).toBeVisible();
  await expect(page.getByText("Saya belum bisa membuktikan bahwa tempat penitipan")).toBeVisible();
  await shot(page, "12-review-incomplete");
  await button(page, "Setujui dan kirim").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Tempat penitipan adalah gedung tujuan");
  await dialog.getByRole("button", { name: "Ya, kirim" }).click();
  await button(page, "Majukan waktu simulasi").click();
  await expect(page.locator("[aria-current=step]")).toContainText("Sedang ditinjau");
  await button(page, "Majukan waktu simulasi").click();
  await expect(page.getByRole("heading", { name: "Banding ditolak" })).toBeVisible();
  await expect(page.getByText("Belum terbukti: Tempat penitipan adalah gedung tujuan.")).toBeVisible();
  await shot(page, "13-rejected");
});

test("Tambah bukti dulu goes back to the case, and a new letter can be written", async ({ page }) => {
  await incompleteCase(page);
  await button(page, "Tambah bukti dulu").click();
  await expect(page.getByRole("heading", { name: "Kasus Budi" })).toBeVisible();
  await button(page, "Tambah bukti").click();
  await button(page, "Pakai foto contoh").click();
  await expect(rating(page)).toContainText("Kuat");
  await write(page);
  await expect(page.getByText("Saya belum bisa membuktikan")).toHaveCount(0);
});

test("Batalkan says that the appeal is unused", async ({ page }) => {
  await completeCase(page);
  await write(page);
  await button(page, "Batalkan").click();
  await button(page, "Ya, batalkan").click();
  await expect(page.getByText("Tidak ada yang dikirim", { exact: true })).toBeVisible();
  await expect(page.getByText("Kesempatan bandingmu belum terpakai.")).toBeVisible();
  await shot(page, "14-cancelled");
});

test("writing shows what happens, and a failure can be tried again", async ({ page }) => {
  await completeCase(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let calls = 0;
  // The answer is the real one of the API (see tests/unit/appeal-api.test.ts).
  await page.route("**/api/cases/*/draft", async (route) => {
    if (++calls > 1) return route.continue();
    await held;
    await route.fulfill({
      status: 503,
      json: { error: "draft_failed", message: "Draf belum berhasil ditulis. Kasusmu tidak berubah. Coba lagi." },
    });
  });
  await button(page, "Tulis banding").click();
  await expect(page.getByText("Menulis draf…")).toBeVisible();
  await expect(button(page, "Setujui dan kirim")).toHaveCount(0);
  await shot(page, "15-writing");
  release();
  await expect(page.getByText("Kasusmu tidak berubah.")).toBeVisible();
  expect(calls).toBe(1);
  await button(page, "Coba lagi").click();
  await expect(page.getByRole("heading", { name: "Surat banding" })).toBeVisible();
});
