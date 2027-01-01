import { describe, expect, it } from "vitest";
import { checkEvidence } from "@/lib/checklist";
import { claimsDelivery, mentionsDesk, namesHandover, saysFoodWasLeft, saysHandover } from "@/lib/words";
import { budi, fact, facts, PLACE } from "./case-facts";

const r6 = (sourceText: string | null, statement = "Mengirim pesan ke pelanggan.") =>
  checkEvidence(facts({ message: { ...budi.message, sourceText, statement } })).find((c) => c.item === "R6")?.result;

describe("R6: the chat says that the food was left", () => {
  it.each([
    "Saya menitipkan makanan di lobi.", "Makanan dititipkan di lobi.", "Saya titipkan di lobi ya kak.",
    "Saya titip di lobi ya", "Saya nitip di lobi ya", "sy titipin di lobi", "udah dititipin ya kak",
    "makanannya sy nitipin di bawah", "sdh ditipkan di lobi kak", "dititipkn di lobi",
    "Makanan di satpam ya", "ada di security", "ada di sekuriti", "ada di pos jaga", "ada di resepsionis ya kak",
    "di satpamnya ya kak",
    // "tidak" belongs to something else
    "Kak, saya sudah telepon 5 kali tapi tidak diangkat. Makannya saya titipkan di meja satpam lobi ya.",
    "gak diangkat sy titipin di lobi", "Kalau tidak ada, saya titip di lobi", "kalau gak ada saya titip di lobi",
    "saya gak bisa naik jadi saya titip di lobi", "Tidak lupa saya titipkan di lobi",
    "Saya titipkan di resepsionis karena tidak ada satpam",
    "Tidak saya titipkan ke tetangga, tapi saya titipkan ke satpam",
  ])("counts: %s", (text) => expect(r6(text)).toBe("met"));

  it.each([
    "Tidak saya titipkan.", "tidak saya titipkan di satpam", "Makanan belum saya titipkan ke security",
    "gak sy titipin kak", "ga jadi nitip", "nggak dititipin", "gak bisa dititipkan di resepsionis",
    "Bukan saya titipkan di satpam", "lupa sy titipin", "satpam tidak mau dititipi", "Satpam tidak ada",
    "tidak ada satpam", "tidak ada yang dititipkan", "tidak saya taruh di pos jaga", "blm sy serahin ke sekuriti",
    "Saya titipkan di satpam. Eh, tidak jadi saya titipkan.", "Makanan tidak saya titipkan, satpamnya galak",
    "Saya sudah sampai.", "Maaf kak, terima kasih.",
  ])("does not count: %s", (text) => expect(r6(text)).toBe("unverified"));

  it("believes the driver's words before the AI's summary", () => {
    expect(r6("Tidak saya titipkan.", "Driver menitipkan makanan di satpam.")).toBe("unverified");
    expect(r6(null, "Driver menitipkan makanan di satpam.")).toBe("met");
  });
});

describe("R5: the desk in the photo", () => {
  const r5 = (statement: string, sourceText: string | null = null) =>
    checkEvidence(facts({}, fact({ evidenceId: "p7", type: "place", place: PLACE, statement: "Nama gedung terlihat." }),
      fact({ evidenceId: "p7", statement, sourceText }))).find((c) => c.item === "R5")?.result;
  it.each(["Meja satpam.", "Meja security.", "Meja sekuriti.", "Ada pos jaga.", "Meja resepsionis.", "Petugas keamanan."])(
    "counts: %s", (text) => expect(r5(text)).toBe("met"),
  );
  it.each(["Meja satpam tidak terlihat.", "Tidak ada meja satpam.", "Tidak terlihat pos jaga.", "Meja makan."])(
    "does not count: %s", (text) => expect(r5(text)).toBe("unverified"),
  );
  it("reads a sign", () => expect(r5("Ada meja.", "SECURITY")).toBe("met"));
});

describe("delivery words", () => {
  it.each(["Saya menyerahkan makanan.", "makanan diserahkan", "sy serahin", "saya taruh di meja", "sy naruh di meja",
    "ditaroh di meja", "Pesanan diletakkan di meja.", "saya meletakkan makanan", "saya menyimpan makanan", "saya tinggalkan di lobi"])(
    "a handover: %s", (text) => expect(saysHandover(text)).toBe(true),
  );
  it.each(["Makanan tidak diserahkan.", "blm sy taruh", "Gedung terletak di kota.", "Saya menyerah.", "Saya tinggal di sini."])(
    "no handover: %s", (text) => expect(saysHandover(text)).toBe(false),
  );
  it.each(["sudah saya antar", "udah dianterin", "telah diserahkan", "sdh sy titipin"])(
    "claims delivery: %s", (text) => expect(claimsDelivery(text)).toBe(true),
  );
  it.each(["belum saya antar", "tidak sudah saya antar", "di antara dua gedung", "saya mengantar makanan"])(
    "does not claim delivery: %s", (text) => expect(claimsDelivery(text)).toBe(false),
  );
  it("the strict check also sees refused words", () => {
    expect(namesHandover("Tidak saya titipkan.")).toBe(true);
    expect(saysFoodWasLeft("Saya sampai.")).toBeNull();
    expect(mentionsDesk("Saya sampai.")).toBe(false);
  });
});
