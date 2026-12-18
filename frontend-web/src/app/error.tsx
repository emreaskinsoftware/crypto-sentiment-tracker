"use client";

export default function DashboardError({ reset }: { reset: () => void }) {
  return (
    <section role="alert" className="border-l-4 border-trace bg-paper p-6">
      <h2 className="text-xl font-semibold">Veri bağlantısı kesildi</h2>
      <p className="my-3">Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.</p>
      <button className="bg-ink px-5 py-3 text-paper" onClick={reset}>Tekrar dene</button>
    </section>
  );
}
