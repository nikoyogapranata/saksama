export default function Loading() {
  return (
    <main className="mx-auto min-h-dvh max-w-md" aria-busy="true">
      <header className="bg-aspal px-6 pt-10 pb-8 text-white">
        <p className="text-lg font-bold">Saksama</p>
        <h1 className="mt-6 text-3xl font-extrabold">Kasus Budi</h1>
      </header>
      <div className="px-6 py-8">
        <p role="status" className="text-lg font-bold">
          Membuka kasus…
        </p>
        <div aria-hidden="true" className="mt-6 space-y-4 motion-safe:animate-pulse">
          <div className="h-28 rounded-lg bg-aspal/10" />
          <div className="h-5 w-3/4 rounded bg-aspal/10" />
          <div className="h-5 w-1/2 rounded bg-aspal/10" />
          <div className="h-40 rounded-lg bg-aspal/10" />
        </div>
      </div>
    </main>
  );
}
