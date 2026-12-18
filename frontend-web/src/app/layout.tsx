import type { Metadata } from "next";
import "@fontsource-variable/archivo";
import "@fontsource-variable/newsreader";
import "@fontsource-variable/newsreader/wght-italic.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./globals.css";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { AlertToastProvider } from "@/components/ui/AlertToastProvider";

export const metadata: Metadata = {
  title: "CryptoSentiment — kayıt cihazı",
  description:
    "Kripto haberlerinin duygusunu 15 dakikada bir kaydeden ve fiyatla karşılaştıran ölçüm aracı.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="tr"
      className="instrument"
    >
      <body className="antialiased bg-paper text-ink">
        <div className="flex h-screen overflow-hidden">
          {/* Cihaz gövdesi */}
          <Sidebar />

          {/* Kağıt yolu */}
          <div className="flex flex-1 overflow-hidden">
            {/* Sürekli form kağıdın delikli kenarı */}
            <div
              className="sprocket hidden sm:block w-7 shrink-0"
              aria-hidden="true"
            />

            <div className="flex flex-1 flex-col overflow-hidden">
              <Header />
              <main className="paper-grid flex-1 overflow-y-auto scrollbar-hide">
                <div className="px-5 py-6 sm:px-8 sm:py-8">{children}</div>
              </main>
            </div>
          </div>
        </div>
        <AlertToastProvider />
      </body>
    </html>
  );
}
