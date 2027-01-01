import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockModel } from "@/lib/mock-model";
import { savedDraftsSchema } from "@/lib/draft";
import { sampleCase } from "@/lib/samples";
import { savedReadingsSchema } from "@/lib/saved-readings";
import { CHOICE_PROMPT_VERSION, savedChoicesSchema } from "@/lib/choose-step";
import { captureChoice, captureDraft, captureReadings } from "../live/capture";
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

  it("does not save a photo 07 reading that is not enough for R5", async () => {
    await run(mockModel());
    const readings = saved().filter(({ file }) => !file.startsWith("07"));
    writeFileSync(join(folder, "saved.json"), JSON.stringify(readings));
    const nameOnly = { type: "place", statement: "Nama gedung terlihat.", time: null, orderCode: null,
      place: "Graha Lintang Sembada", sourceText: "GRAHA LINTANG SEMBADA", confidence: "high" };
    expect(await run(fakeModel({ facts: [nameOnly] }))).toEqual([
      "07-foto-gedung.jpg: does not prove the place (R5 is unverified)",
    ]);
    expect(saved()).toHaveLength(6);
  });

  it("captures one real next step, once, and only the expected one", async () => {
    await run(mockModel());
    const choose = (model: ReturnType<typeof fakeModel>) =>
      captureChoice({
        model: { name: "test-model", model }, sample: sampleCase("budi"), expected: "ask:R5",
        readingsPath: join(folder, "saved.json"), savePath: join(folder, "choices.json"),
        pause: async () => {}, log: () => {},
      });
    expect(await choose(fakeModel({ optionId: "continue", reason: "Lanjut saja." }))).toHaveLength(1);
    const real = { optionId: "ask:R5", reason: "Nama gedung belum terlihat." };
    const old = { ...real, situation: "s", promptVersion: "old", model: "m", madeAt: "2027-01-01T00:00:00Z" };
    writeFileSync(join(folder, "choices.json"), JSON.stringify([old]));
    expect(await choose(fakeModel(real))).toEqual([]);
    expect(await choose(fakeModel())).toEqual([]); // no second call
    const choices = savedChoicesSchema.parse(JSON.parse(readFileSync(join(folder, "choices.json"), "utf8")));
    expect(choices).toHaveLength(1); // the old one is replaced
    expect(choices).toMatchObject([{ ...real, model: "test-model", promptVersion: CHOICE_PROMPT_VERSION }]);
  });

  it("captures one draft, once, and only one that passes the checks", async () => {
    await run(mockModel());
    const write = (model: ReturnType<typeof fakeModel>) =>
      captureDraft({
        model: { name: "test-model", model }, sample: sampleCase("budi"),
        readingsPath: join(folder, "saved.json"), savePath: join(folder, "drafts.json"),
        pause: async () => {}, log: (line) => lines.push(line),
      });
    const lines: string[] = [];
    const wrong = {
      opening: "Saya mengajukan banding.", request: "Mohon ditinjau kembali.",
      claims: [{ text: "Saya tiba jam 09.00.", sources: ["Riwayat pesanan"] }],
    };
    expect(await write(fakeModel(wrong, wrong))).toContain(
      'draft: Claim 1: "Riwayat pesanan" is not a valid source code.',
    );
    expect(lines[0]).toContain('claim 1: Saya tiba jam 09.00.\n    sources given: ["Riwayat pesanan"]');
    expect(lines[0]).toContain("valid sources: B1 Riwayat pesanan, B2 Riwayat lokasi");
    expect(await write(mockModel())).toEqual([]);
    expect(await write(fakeModel())).toEqual([]); // no second call
    const drafts = savedDraftsSchema.parse(JSON.parse(readFileSync(join(folder, "drafts.json"), "utf8")));
    expect(drafts).toMatchObject([{ scenario: "budi", model: "test-model" }]);
    expect(drafts[0].claims).toHaveLength(6);
  });
});
