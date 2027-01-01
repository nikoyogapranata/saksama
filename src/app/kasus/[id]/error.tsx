"use client";

export default function CaseError() {
  return (
    <main className="mx-auto min-h-dvh max-w-md px-6 py-16">
      <h1 className="text-3xl font-extrabold">Kasus belum bisa dibuka</h1>
      <p className="mt-4 text-lg leading-relaxed">Ada masalah di server. Datamu tidak berubah.</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="mt-8 min-h-14 w-full rounded-lg bg-marka px-5 text-lg font-bold"
      >
        Coba lagi
      </button>
    </main>
  );
}
