import { ReadoutBar } from "@/components/ui/Readout";
import { PenTrace, type TracePoint } from "@/components/dashboard/PenTrace";
import { CryptoTable } from "@/components/dashboard/CryptoTable";
import { SentimentFeed } from "@/components/dashboard/SentimentFeed";
import { TopMovers } from "@/components/dashboard/TopMovers";
import { DashboardHeader } from "@/components/dashboard/DashboardHeader";
import {
  fetchDashboardSnapshot,
  fetchChartData,
  type DashboardChannel,
} from "@/lib/api";
import type { CryptoAsset, SentimentLog } from "@/lib/mock-data";

function mapAsset(asset: DashboardChannel): CryptoAsset {
  const score = asset.current_score;
  return {
    id: asset.id.toString(),
    symbol: asset.symbol,
    name: asset.name,
    price: asset.current_price,
    change24h: asset.change_24h,
    volume24h: asset.volume_24h,
    marketCap: asset.market_cap,
    sentimentScore: score,
    sentimentLabel: score !== null && score >= 0.3 ? "Positive"
      : score !== null && score <= -0.3 ? "Negative" : "Neutral",
    sparkline: [],
    isWatchlisted: false,
  };
}

export default async function DashboardPage() {
  const { assets, summary, logs } = await fetchDashboardSnapshot();
  const cryptoAssets = assets.map(mapAsset);
  const withSentiment = assets.filter((asset) => asset.current_score !== null);

  // Şeridin taşıyıcı kanalı. market_cap Binance public API'de her zaman 0
  // geldiği için sıralama ölçütü hacim; BTC varsa referans kanal olarak öncelikli.
  const lead =
    assets.find((a) => a.symbol === "BTC") ??
    [...assets].sort((a, b) => b.volume_24h - a.volume_24h)[0];

  // 24 saatte yeterli örnek yoksa pencereyi 7 güne aç — cihaz seyrek
  // çalıştığında şerit iki noktalık düz bir çizgiye düşmesin.
  let traceWindow: "24h" | "7d" = "24h";
  let chart = lead ? await fetchChartData(lead.symbol, "24h") : null;
  const scoredIn = (c: typeof chart) =>
    c?.data.filter((p) => p.sentiment_score !== null).length ?? 0;

  if (lead && scoredIn(chart) < 6) {
    const wider = await fetchChartData(lead.symbol, "7d");
    if (scoredIn(wider) > scoredIn(chart)) {
      chart = wider;
      traceWindow = "7d";
    }
  }

  const tracePoints: TracePoint[] =
    chart?.data.map((p) => ({
      t: p.timestamp,
      sentiment: p.sentiment_score,
      price: p.price,
    })) ?? [];

  const sentimentLogs: SentimentLog[] = logs.map((log) => ({
      id: log.id.toString(),
      assetId: log.asset_id.toString(),
      score: log.score,
      source: log.source,
      headline: log.headline,
      timestamp: log.analyzed_at,
    }));

  const avg = summary.avg_sentiment_score;
  const scored = chart?.data.filter((p) => p.sentiment_score !== null).length ?? 0;

  return (
    <div className="space-y-5">
      <DashboardHeader />

      {/* İmza: iki kanallı şerit kaydı */}
      {lead && (
        <PenTrace
          symbol={lead.symbol}
          name={lead.name}
          points={tracePoints}
          window={traceWindow}
        />
      )}

      <ReadoutBar
        items={[
          {
            label: "Ölçülen kanal",
            value: `${withSentiment.length}/${assets.length}`,
            note:
              !assets.length ? "varlık kaydı yok" : withSentiment.length < assets.length
                ? `${assets.length - withSentiment.length} kanalda henüz haber yok`
                : "tüm kanallar ölçülüyor",
          },
          {
            label: "Ortalama duygu",
            value: !withSentiment.length ? "—" : `${avg > 0 ? "+" : ""}${avg.toFixed(2)}`,
            note: withSentiment.length ? "−1.00 … +1.00" : "ölçüm bekleniyor",
            tone: avg >= 0.3 ? "trace-alt" : avg <= -0.3 ? "trace" : "ink",
          },
          {
            label: "Pozitif kanal",
            value: withSentiment.length ? `${summary.bullish_count}/${withSentiment.length}` : "—",
            note: `${summary.bearish_count} negatif · ${summary.neutral_count} nötr`,
          },
          {
            label: "Şeritteki örnek",
            value: scored > 0 ? String(scored) : "—",
            note: lead
              ? `${lead.symbol} · ${traceWindow === "7d" ? "son 7 gün" : "son 24 saat"}`
              : "veri yok",
          },
        ]}
      />

      <TopMovers assets={cryptoAssets} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <CryptoTable assets={cryptoAssets} />
        </div>
        <SentimentFeed logs={sentimentLogs} />
      </div>
    </div>
  );
}
