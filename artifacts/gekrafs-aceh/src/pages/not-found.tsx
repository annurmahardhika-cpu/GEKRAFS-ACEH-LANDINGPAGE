const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

export default function NotFound() {
  return (
    <main className="not-found-page">
      <header className="not-found-brand">
        <img src={`${basePath}/logo-gekrafs.png`} alt="Logo GEKRAFS Aceh" />
        <span><strong>GEKRAFS</strong><small>ACEH</small></span>
      </header>
      <section className="not-found-content" aria-labelledby="not-found-title">
        <span className="not-found-index">GEKRAFS ACEH <i /> 404</span>
        <div className="not-found-number" aria-hidden="true">404</div>
        <h1 id="not-found-title">404 — Halaman Tidak Ditemukan</h1>
        <p>Halaman yang Anda cari tidak tersedia atau tautannya sudah berubah.</p>
      </section>
      <div className="not-found-orbit orbit-a" aria-hidden="true" />
      <div className="not-found-orbit orbit-b" aria-hidden="true" />
    </main>
  );
}
