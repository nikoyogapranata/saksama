import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto min-h-dvh max-w-md px-6 py-16">
      <h1 className="text-3xl font-extrabold">Kasus tidak ditemukan</h1>
      <p className="mt-4 text-lg leading-relaxed">
        Kasus demo hanya disimpan 24 jam dan hanya bisa dibuka di peramban yang membuatnya.
      </p>
      <Link
        href="/"
        className="mt-8 flex min-h-14 items-center justify-center rounded-lg bg-marka px-5 text-lg font-bold"
      >
        Mulai lagi
      </Link>
    </main>
  );
}
