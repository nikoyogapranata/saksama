const events = [
  { time: "12.04", text: "Makanan diambil", proven: true },
  { time: "12.21", text: "Sampai di lobi", proven: true },
  { time: "12.22", text: "Menelepon pelanggan 5 kali", proven: true },
  { time: "12.36", text: "Dititipkan ke satpam. Gedung mana?", proven: false },
  { time: "12.37", text: "Memberi tahu pelanggan lewat chat", proven: true },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col">
      <header className="bg-aspal px-6 pt-10 pb-12 text-white">
        <p className="text-lg font-bold">Saksama</p>
        <h1 className="mt-10 text-4xl leading-tight font-extrabold text-balance">
          Satu kesempatan. Periksa dengan saksama.
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-white/85">
          Akun ojol kena sanksi? Saksama membantu memeriksa buktimu dan menulis
          banding. Kamu yang memutuskan kapan dikirim.
        </p>
      </header>

      <section className="px-6 py-10" aria-labelledby="contoh">
        <h2 id="contoh" className="text-xl font-bold">
          Contoh: kasus Budi
        </h2>
        <p className="mt-1 text-redup">
          Dituduh tidak mengantar makanan. Satu buktinya belum jelas.
        </p>

        <ol className="mt-6">
          {events.map((event, index) => (
            <li key={event.time} className="relative flex gap-4 pb-6 last:pb-0">
              {index < events.length - 1 && (
                <span
                  aria-hidden="true"
                  className="absolute top-5 bottom-0 left-[9px] border-l-2 border-dashed border-aspal/40"
                />
              )}
              <span
                aria-hidden="true"
                className={`relative mt-0.5 size-5 shrink-0 rounded-full border-2 border-aspal ${
                  event.proven ? "bg-marka" : "bg-kabut"
                }`}
              />
              <div>
                <p>
                  <span className="font-bold tabular-nums">{event.time}</span>{" "}
                  {event.text}
                </p>
                <p className="text-sm text-redup">
                  {event.proven ? "Ada bukti" : "Bukti belum lengkap"}
                </p>
              </div>
            </li>
          ))}
        </ol>

        <button
          type="button"
          disabled
          className="mt-10 min-h-14 w-full rounded-lg bg-marka px-5 text-lg font-bold disabled:cursor-not-allowed"
        >
          Coba kasus Budi (segera)
        </button>
        <p className="mt-4 text-sm leading-relaxed text-redup">
          Demo ini memakai data tiruan dan platform fiktif. Jangan unggah data
          asli.
        </p>
      </section>
    </main>
  );
}
