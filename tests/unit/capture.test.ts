import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockModel } from "@/lib/mock-model";
import { sampleCase } from "@/lib/samples";
import { savedReadingsSchema } from "@/lib/saved-readings";
import { captureReadings } from "../live/capture";
import { apiError, fakeModel } from "./fake-model";

const evidence = new URL("../../evidence/budi/", import.meta.url);

describe("npm run capture", () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "saksama-"));
  });
  afterEach(() => rmSync(folder, { recursive: true }));

  const run = (model: ReturnType<typeof fakeModel>) =>
    captureReadings({
      model: { name: "test-model", model },
      sample: sampleCase("budi"),
      readImage: (file) => readFileSync(new URL(file, evidence)),
      savePath: join(folder, "saved.json"),
      pause: async () => {},
      log: () => {},
    });
  const saved = () =>
    savedReadingsSchema.parse(JSON.parse(readFileSync(join(folder, "saved.json"), "utf8")));

  const notice = {
    orderCode: "OJN-482913",
    accusationType: "makanan_tidak_diterima",
    accusation: "Tidak diterima.",
    sanction: "Dinonaktifkan.",
    reportTime: "13.10",
    sanctionTime: "09.00",
  };

  it("continues where it stopped and includes photo 07", async () => {
    await expect(run(fakeModel(notice, apiError(503), apiError(503)))).rejects.toThrow(/HTTP 503/);
    expect(saved()).toHaveLength(1);

    const model = mockModel();
    expect(await run(model)).toEqual([]);
    expect(model.doGenerateCalls).toHaveLength(6);
    expect(saved().map(({ file }) => file.slice(0, 2))).toEqual([
      "01", "02", "03", "04", "05", "06", "07",
    ]);
    expect(saved()[0]).toMatchObject({ kind: "notice", model: "test-model", seen: notice });
  });

  it("does not save a wrong answer", async () => {
    const wrong = fakeModel({ ...notice, sanctionTime: "13.10" }, apiError(503), apiError(503));
    await expect(run(wrong)).rejects.toThrow();
    expect(() => saved()).toThrow(/ENOENT/);
  });
});
