# Duygu

[Haberler](https://duygu.emreaskin.com.tr/haberler.html) · [Piyasa](https://duygu.emreaskin.com.tr/) · [Yöntem](https://duygu.emreaskin.com.tr/rehber.html#finbert)

## Kurulum

Node.js 24 ile bu klasörden çalışın.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
npm test
```

İlk derlemede model ve tokenizer Hugging Face üzerinden indirilir. Sonraki derlemeler, dosya özetleri doğruysa yerel kopyaları kullanır. Testler derlemeden sonra RSS ağına ihtiyaç duymaz. Model dosyaları Git'e eklenmez. Vercel proje kökü `studio` olmalıdır. Önizleme için bu klasörden `vercel deploy` çalıştırın. Yalnızca `dist` klasörünün dağıtılması sunucu işlevini dışarıda bırakır.

## Haber analizi

- `api/haberler.mjs` tek bir GET/HEAD uç noktasıdır. Harici adres, metin, model veya kullanıcı parametresi kabul etmez. İstekler aynı sunucu örneği içinde birleştirilir. Vercel ve süreç önbelleği yaklaşık 15 dakika boyunca aynı sonuçları kullanır. Süre dolduğunda gelen ilk istek yenilemeyi başlatır. Açık ve görünür bir sekme ayrıca 15 dakikada bir kontrol eder. Daima çalışan bir görev yoktur.
- `server/feeds.mjs` sekiz yayıncıdan RSS alır. Kaynaklar CoinDesk, Cointelegraph, CryptoNews, Decrypt, The Block, CryptoSlate, NewsBTC ve Bitcoinist. Konu akışları da dahildir. İstek süresi, veri boyutu, yönlendirme ve alan adı sınırlıdır. Tarihi belirsiz, gelecekteki, yedi günden eski ve sponsorlu olduğu işaretlenen başlıklar atlanır. Haber linki ya da normalleştirilmiş başlık tekrar ederse en yeni tek kayıt kalır. Arşiv, yayıncıların döndürdüğü son haberlerle sınırlıdır.
- `coins.json` 100 varlığın ad ve sembollerini listeler. `server/targets.mjs` bir cümledeki birden fazla coini ayırır, ortak eylemleri ve açık karşılaştırmaları işler. Düşük bağlamlı sembollerde yanlış pozitifleri azaltmak için bazı eşleşmeler elenir. Tek hedefle ilişkili RSS özetinin ilk cümlesi isteğe bağlı olarak modele dahil edilir. Ham özetler istemciye gönderilmez.
- `server/finbert.mjs` [ProsusAI/finbert](https://huggingface.co/ProsusAI/finbert) modelinin [Xenova tarafından dönüştürülmüş ONNX sürümünü](https://huggingface.co/Xenova/finbert) CPU üzerinde çalıştırır. Bu depodaki Python analizörünün olumlu eksi olumsuz olasılık kuralı korunur. Ek eğitim veya ücretli çıkarım servisi yoktur. Dağıtılan sürüm Python sunucusuna veya Celery'ye bağlı değildir.
- `metrics.mjs` −0,15 ile +0,15 dahil aralığı nötr sayar. İlgili her haber aynı ağırlıktadır. 24/72/168 saat içinde eşleşen haber yoksa puan null kalır. Ekran 100 kat büyütülmüş değeri gösterir. Puan modelin haber diline ilişkin değerlendirmesidir. Getiri, güven oranı ve yatırım önerisi olarak yorumlanmamalıdır.
- En fazla 220 ayrı ifade değerlendirilir. Bir veya daha çok akışın erişilemediği durum bildirilir. Yenileme tümden başarısız olursa varsa en fazla altı saatlik önceki kayıt uyarıyla sunulur. Bu mümkün değilse yanıt 503 döner. Puan oluşturmak için örnek veriye geçilmez.

## Diğer ekranlar

Piyasa ve geçmiş grafikleri Alternative.me günlük Bitcoin endeksini Kraken USD fiyatlarıyla eşleştirir. Dosya inceleyici bağımsız, çevrimdışı bir araçtır. Yalnız burada örnek TEST serisi gösterilir. Archivo fontunun lisansı Archivo.txt içindedir.
