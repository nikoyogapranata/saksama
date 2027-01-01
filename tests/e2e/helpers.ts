import { expect, type Page } from "@playwright/test";

// The whole page is saved as a picture in test-results/screens, for a look by eye.
export const shot = async (page: Page, name: string) => {
  await page.screenshot({ path: `test-results/screens/${name}.png`, fullPage: true });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(overflow, `${name} fits 390 px`).toBe(false);
};
export const start = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Coba kasus Budi" }).click();
};
export const ready = (page: Page) =>
  expect(page.getByRole("heading", { name: /belum menunjukkan nama gedung/ })).toBeVisible();
export const rating = (page: Page) => page.getByRole("region", { name: "Penilaian bukti" });
