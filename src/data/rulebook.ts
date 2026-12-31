/**
 * Rules of OjekNusa, a fictional platform made for this demo.
 * Always show "Aturan fiktif untuk demo" next to these rules.
 */
export const APPEAL_WINDOW_DAYS = 14;
export const REPLY_WORKING_DAYS = 3;

export const rules = {
  "ON-01": "Satu sanksi hanya bisa dibanding satu kali.",
  "ON-02": `Banding harus dikirim paling lambat ${APPEAL_WINDOW_DAYS} hari setelah sanksi diberikan.`,
  "ON-03": `OjekNusa menjawab dalam ${REPLY_WORKING_DAYS} hari kerja. Jawaban itu bersifat final.`,
  "ON-04":
    "Makanan boleh dititipkan ke petugas keamanan jika mitra sudah mencoba menelepon dan memberi tahu pelanggan.",
  "ON-05":
    "Menandai pesanan selesai tanpa menyerahkan barang adalah pelanggaran berat.",
} as const;

export type RuleCode = keyof typeof rules;
