/**
 * Temporary evidence images for the Budi case, as plain HTML.
 * Every name is invented. Show clock times only, never a date.
 */

const phone = (title, body) => `
<style>
  * { box-sizing: border-box; margin: 0 }
  body { width: 390px; min-height: 844px; background: #f3f5f6; color: #1f2937;
    font: 17px/1.45 "Segoe UI", Roboto, Arial, sans-serif }
  header { background: #1f4e5f; color: #fff; padding: 22px 20px }
  header small { display: block; opacity: .85; font-size: 14px }
  header b { font-size: 21px }
  main { padding: 16px }
  .card { background: #fff; border-radius: 12px; padding: 16px; margin-bottom: 14px }
  .label { color: #5b6470; font-size: 14px }
  .row { display: flex; justify-content: space-between; gap: 12px; padding: 12px 0;
    border-bottom: 1px solid #e5e7eb }
  .row:last-child { border: 0 }
  h2 { font-size: 19px; margin-bottom: 6px }
</style>
<header><small>OjekNusa Mitra</small><b>${title}</b></header>
<main>${body}</main>`;

const field = (label, value) =>
  `<div style="margin-top:12px"><div class="label">${label}</div><b>${value}</b></div>`;

const notice = (c) =>
  phone(
    "Pemberitahuan sanksi",
    `<div class="card">
      <h2>Akun kamu dinonaktifkan</h2>
      <p>Halo ${c.driver}, pelanggan melaporkan bahwa makanan pada pesanan ini tidak diterima.</p>
      ${field("Nomor pesanan", c.orderCode)}
      ${field("Tuduhan", "Makanan tidak diterima pelanggan")}
      ${field("Laporan pelanggan masuk", `Pukul ${c.notice.reportTime}, pada hari pesanan`)}
      ${field("Sanksi", "Akun dinonaktifkan")}
      ${field("Sanksi mulai berlaku", `Pukul ${c.sanctionTime}, sehari setelah pesanan`)}
    </div>
    <div class="card"><b>Banding</b><p>Kamu punya 1 kesempatan banding untuk sanksi ini.</p></div>`,
  );

const order = (c) =>
  phone(
    "Riwayat pesanan",
    `<div class="card">
      <div class="label">Nomor pesanan</div><h2>${c.orderCode}</h2>
      ${field("Restoran", c.restaurant)}
      ${field("Tujuan", c.destination)}
      ${field("Pelanggan", c.customer)}
      ${field("Isi pesanan", "2 nasi ayam, 1 es teh")}
    </div>
    <div class="card"><div class="row"><span>Makanan diambil dari restoran</span><b>12.04</b></div></div>`,
  );

const location = (c) =>
  phone(
    "Riwayat lokasi",
    `<svg viewBox="0 0 358 300" style="display:block;border-radius:12px;margin-bottom:14px">
      <rect width="358" height="300" fill="#dfe8df"/>
      <g stroke="#fff" stroke-width="16"><path d="M0 90H358M0 215H358M80 0V300M250 0V300"/></g>
      <path d="M80 280V215H250V90" fill="none" stroke="#1f4e5f" stroke-width="7" stroke-dasharray="12 8"/>
      <circle cx="80" cy="280" r="9" fill="#1f4e5f"/>
      <path d="M250 92c-30-36-24-62 0-62s30 26 0 62z" fill="#b3372b"/>
      <circle cx="250" cy="55" r="9" fill="#fff"/>
    </svg>
    <div class="card">
      <div class="label">Pesanan ${c.orderCode}</div>
      <div class="row"><span>Sampai di lobi<br><b>${c.destination}</b></span><b>12.21</b></div>
    </div>`,
  );

const calls = (c) =>
  phone(
    "Log panggilan",
    `<div class="card">
      <div class="label">Pesanan ${c.orderCode}</div>
      <h2>${c.customer} (pelanggan)</h2>
      ${["12.33", "12.30", "12.27", "12.24", "12.22"]
        .map(
          (time) =>
            `<div class="row"><span>Panggilan keluar<br><span class="label">Tidak dijawab</span></span><b>${time}</b></div>`,
        )
        .join("")}
    </div>`,
  );

// The chat must not name the building, or the gap in the story disappears.
const chat = (c) =>
  phone(
    `${c.customer} (pelanggan)`,
    `<div class="label" style="text-align:center;margin:8px 0 20px">Chat pesanan ${c.orderCode}</div>
    <div style="margin-left:56px;background:#d5ebe3;border-radius:14px 14px 2px 14px;padding:14px">
      Kak, saya sudah telepon 5 kali tapi tidak diangkat. Makanannya saya titipkan di meja satpam lobi ya. Terima kasih.
      <div class="label" style="text-align:right;margin-top:6px">12.37 · Terkirim</div>
    </div>`,
  );

/** The same desk in both photos, so photo 07 can be matched with photo 05. */
const desk = `
  <rect y="760" width="900" height="440" fill="#b9b2a6"/>
  <rect x="90" y="640" width="720" height="360" fill="#7a5638"/>
  <rect x="60" y="600" width="780" height="50" rx="8" fill="#98704b"/>
  <rect x="300" y="720" width="300" height="90" rx="8" fill="#22333b"/>
  <text x="450" y="782" font-size="50" font-weight="700" fill="#fff" text-anchor="middle">SATPAM</text>
  <g>
    <path d="M480 420h200l16 180H464z" fill="#c99455"/>
    <path d="M480 420h200l-14 34H494z" fill="#a97539"/>
    <path d="M540 420c0-60 80-60 80 0" fill="none" stroke="#8a5d2b" stroke-width="10"/>
    <text x="580" y="540" font-size="34" font-weight="700" fill="#5a3a17" text-anchor="middle">MAKANAN</text>
  </g>
  <g>
    <path d="M250 470h100l-8 130h-84z" fill="#e7f1f4"/>
    <path d="M256 510h88l-6 90h-76z" fill="#b8742f"/>
    <path d="M305 470l20-70" stroke="#b3372b" stroke-width="8"/>
  </g>`;

const photo = (content) => `
<style>body { margin: 0 } svg { display: block }</style>
<svg width="900" height="1200" viewBox="0 0 900 1200" font-family="Segoe UI, Arial, sans-serif">
  <rect width="900" height="1200" fill="#d9d5cc"/>${content}
</svg>`;

const deskPhoto = () =>
  photo(`${desk}
  <rect x="640" y="1090" width="230" height="84" rx="8" fill="#000" opacity=".65"/>
  <text x="755" y="1153" font-size="60" font-weight="700" fill="#ffd54a" text-anchor="middle">12.36</text>`);

const buildingPhoto = (c) =>
  photo(`
  <rect x="50" y="110" width="800" height="150" rx="10" fill="#22333b"/>
  <text x="450" y="205" font-size="54" font-weight="700" fill="#f2dfa7" text-anchor="middle"
    textLength="720" lengthAdjust="spacingAndGlyphs">${c.destination.toUpperCase()}</text>
  ${desk}`);

const PHONE = { width: 390, height: 844, scale: 2 };
const PHOTO = { width: 900, height: 1200, scale: 1 };

export const budiImages = [
  { file: "01-surat-sanksi.png", html: notice, size: PHONE },
  { file: "02-riwayat-pesanan.png", html: order, size: PHONE },
  { file: "03-riwayat-lokasi.png", html: location, size: PHONE },
  { file: "04-log-panggilan.png", html: calls, size: PHONE },
  { file: "05-foto-satpam.jpg", html: deskPhoto, size: PHOTO },
  { file: "06-chat.png", html: chat, size: PHONE },
  { file: "07-foto-gedung.jpg", html: buildingPhoto, size: PHOTO },
];
