import 'dart:convert';
import 'dart:ui';
import 'package:flutter/foundation.dart' show kIsWeb, defaultTargetPlatform, TargetPlatform;
import 'package:http/http.dart' as http;
import '../models/crypto_asset.dart';
import 'auth_service.dart';

// Platform bazlı API URL seçimi
String get _baseUrl {
  if (kIsWeb) return 'http://localhost:8000/api/v1';
  switch (defaultTargetPlatform) {
    case TargetPlatform.android:
      return 'http://10.0.2.2:8000/api/v1'; // Android emülatör
    case TargetPlatform.windows:
    case TargetPlatform.macOS:
    case TargetPlatform.linux:
      return 'http://localhost:8000/api/v1';
    default:
      return 'http://localhost:8000/api/v1';
  }
}

class DashboardData {
  final List<CryptoAsset> assets;
  final List<SentimentLog> logs;
  const DashboardData(this.assets, this.logs);
}

class ApiService {
  static const _headers = {'Content-Type': 'application/json'};

  // ── Assets ────────────────────────────────────────────────────────────────

  static Future<List<CryptoAsset>> fetchAssets() async {
    try {
      final res = await http.get(Uri.parse('$_baseUrl/assets/'));
      if (res.statusCode != 200) return [];
      final List<dynamic> data = json.decode(res.body);
      return data.map((e) => _mapAsset(e as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
  }

  static DashboardData decodeDashboard(Map<String, dynamic> data) {
    final assets = (data['assets'] as List<dynamic>).map((entry) {
      final row = entry as Map<String, dynamic>;
      return _withSentiment(_mapAsset(row), (row['current_score'] as num?)?.toDouble());
    }).toList();
    final logs = (data['logs'] as List<dynamic>).map(_mapLog).toList();
    return DashboardData(assets, logs);
  }

  static Future<DashboardData> fetchDashboard() async {
    final res = await http.get(Uri.parse('$_baseUrl/dashboard/snapshot'))
        .timeout(const Duration(seconds: 8));
    if (res.statusCode == 200) {
      return decodeDashboard(json.decode(utf8.decode(res.bodyBytes)) as Map<String, dynamic>);
    }
    // Only older servers need the legacy requests. Do not fan out on 429 or 5xx.
    if (res.statusCode != 404) throw StateError('Panel verileri alınamadı.');
    final assets = await _legacyAssets();
    return DashboardData(assets, await fetchRecentLogs());
  }

  static Future<List<CryptoAsset>> _legacyAssets() async {
    final assets = await fetchAssets();
    if (assets.isEmpty) return [];
    final scores = await _fetchAllSentimentScores(assets);
    return assets.map((a) {
      return _withSentiment(a, scores[a.symbol]);
    }).toList();
  }

  static CryptoAsset _withSentiment(CryptoAsset a, double? score) {
    final label = score == null
        ? 'Unmeasured'
        : score >= 0.3
            ? 'Positive'
            : score <= -0.3
                ? 'Negative'
                : 'Neutral';
    return CryptoAsset(
      id: a.id,
      symbol: a.symbol,
      name: a.name,
      price: a.price,
      change24h: a.change24h,
      volume24h: a.volume24h,
      marketCap: a.marketCap,
      sentimentScore: score,
      sentimentLabel: label,
      sparkline: a.sparkline,
      isWatchlisted: a.isWatchlisted,
      symbolColor: a.symbolColor,
    );
  }

  // Eski sunucular için yedek yol. Sentiment sembol başına bir istek gerektirir (20 sembol = 20 istek) ve
  // /assets/{symbol}/sentiment-summary 60/dakika ile sınırlıdır. Ekran 30
  // saniyede bir yenilendiği için istekler sınırı aşar; 429 yutulup skor 0.0
  // ("Neutral") olarak gösterilirdi. Skorlar sentiment pipeline'ı 15 dakikada
  // bir çalıştığı için bu TTL boyunca cache'lenir ve başarısız sembollerde son
  // bilinen skor korunur.
  static final Map<String, double> _sentimentCache = {};
  static DateTime? _sentimentCachedAt;
  static const _sentimentTtl = Duration(minutes: 5);

  static Future<Map<String, double>> _fetchAllSentimentScores(
      List<CryptoAsset> assets) async {
    final cachedAt = _sentimentCachedAt;
    if (cachedAt != null && DateTime.now().difference(cachedAt) < _sentimentTtl) {
      return Map.of(_sentimentCache);
    }

    final scores = <String, double>{};
    await Future.wait(assets.map((asset) async {
      try {
        final res = await http.get(
          Uri.parse('$_baseUrl/assets/${asset.symbol}/sentiment-summary'),
        );
        if (res.statusCode == 200) {
          final data = json.decode(res.body) as Map<String, dynamic>;
          final value = (data['current_score'] as num).toDouble();
          final count = (data['news_count_last_hour'] as num?)?.toInt() ?? 0;
          // Gerçekten ölçülmüş mü? Sıfır skor + sıfır haber = ölçüm yok.
          if (count > 0 || value != 0) scores[asset.symbol] = value;
        }
      } catch (_) {}
    }));

    // İsteği başarısız olan sembol için son bilinen skoru koru — aksi hâlde
    // gerçek skor 0.0/"Neutral" olarak gösterilir.
    for (final entry in _sentimentCache.entries) {
      scores.putIfAbsent(entry.key, () => entry.value);
    }

    if (scores.isNotEmpty) {
      _sentimentCache
        ..clear()
        ..addAll(scores);
      _sentimentCachedAt = DateTime.now();
    }
    return scores;
  }

  // ── Sentiment Logs ────────────────────────────────────────────────────────

  static SentimentLog _mapLog(dynamic entry) {
    final m = entry as Map<String, dynamic>;
    return SentimentLog(
      id: m['id'].toString(),
      assetId: m['asset_id'].toString(),
      score: (m['score'] as num).toDouble(),
      source: m['source'] as String,
      headline: m['headline'] as String,
      timestamp: DateTime.parse(m['analyzed_at'] as String),
    );
  }

  static Future<List<SentimentLog>> fetchSentimentLogs(
      int assetId, {int limit = 10}) async {
    try {
      final res = await http.get(
        Uri.parse('$_baseUrl/assets/$assetId/sentiment?limit=$limit'),
      );
      if (res.statusCode != 200) return [];
      final List<dynamic> data = json.decode(res.body);
      return data.map(_mapLog).toList();
    } catch (_) {
      return [];
    }
  }

  static Future<List<SentimentLog>> fetchRecentLogs() async {
    final results = await Future.wait([
      fetchSentimentLogs(1, limit: 5),
      fetchSentimentLogs(2, limit: 5),
    ]);
    final combined = [...results[0], ...results[1]];
    combined.sort((a, b) => b.timestamp.compareTo(a.timestamp));
    return combined.take(10).toList();
  }

  // ── Auth ──────────────────────────────────────────────────────────────────

  /// Hata gövdesinden kullanıcıya gösterilebilir tek bir mesaj çıkarır.
  ///
  /// 422'de FastAPI'nin `detail` alanı bir Pydantic hata listesidir ve her
  /// eleman kullanıcının gönderdiği ham değeri (`input` — yani şifresini)
  /// taşır. Gövde asla doğrudan string'e çevrilmez; sadece `msg` alanları
  /// alınır. slowapi 429'da `detail` yerine `error` döndürdüğü için o da
  /// ayrıca ele alınır.
  static String _errorDetail(String responseBody, String fallback) {
    try {
      final body = json.decode(responseBody);
      if (body is! Map<String, dynamic>) return fallback;

      final detail = body['detail'];
      if (detail is String && detail.isNotEmpty) return detail;
      if (detail is List) {
        final messages = detail
            .map((e) => e is Map && e['msg'] is String ? e['msg'] as String : null)
            .whereType<String>()
            .toList();
        if (messages.isNotEmpty) return messages.join(', ');
      }

      // slowapi rate limit: {"error": "Rate limit exceeded: ..."}
      final error = body['error'];
      if (error is String && error.isNotEmpty) return error;
    } catch (_) {}
    return fallback;
  }

  /// Login yapar, başarıda {'access_token': ..., 'refresh_token': ...} döner.
  /// Hata durumunda {'error': '<mesaj>'} döner.
  static Future<Map<String, String>> login(String email, String password) async {
    try {
      final res = await http.post(
        Uri.parse('$_baseUrl/auth/login'),
        headers: _headers,
        body: json.encode({'email': email, 'password': password}),
      );
      if (res.statusCode == 200) {
        final data = json.decode(res.body) as Map<String, dynamic>;
        return {
          'access_token': data['access_token'] as String,
          'refresh_token': data['refresh_token'] as String,
        };
      }
      return {'error': _errorDetail(res.body, 'E-posta veya şifre hatalı.')};
    } catch (_) {
      return {'error': 'Sunucuya bağlanılamadı.'};
    }
  }

  /// Kayıt yapar. Başarıda null, hata durumunda hata mesajı döner.
  static Future<String?> register(String email, String password, String fullName) async {
    try {
      final res = await http.post(
        Uri.parse('$_baseUrl/auth/register'),
        headers: _headers,
        body: json.encode({'email': email, 'password': password, 'full_name': fullName}),
      );
      if (res.statusCode == 201) return null;
      return _errorDetail(res.body, 'Kayıt başarısız.');
    } catch (_) {
      return 'Sunucuya bağlanılamadı.';
    }
  }

  // ── Watchlist (auth required) ─────────────────────────────────────────────

  /// Watchlist'i çeker. 401'de sessizce token yeniler ve bir kez daha dener;
  /// yenileme de başarısızsa AuthService logout yapar ve ekran giriş formuna
  /// döner (aksi hâlde süresi dolmuş token kalıcı olarak boş liste gösterirdi).
  static Future<List<CryptoAsset>> fetchWatchlist() async {
    try {
      final res = await authedRequest((token) => http.get(
            Uri.parse('$_baseUrl/watchlist/'),
            headers: {'Authorization': 'Bearer $token'},
          ));
      if (res.statusCode != 200) return [];
      final List<dynamic> data = json.decode(res.body);
      return data
          .map((e) => _mapAsset((e as Map<String, dynamic>)['asset'] as Map<String, dynamic>))
          .toList();
    } catch (_) {
      return [];
    }
  }

  /// Watchlist'e ekler. Başarıda true, hata varsa exception fırlatır (mesajıyla).
  static Future<bool> addToWatchlist(String token, String symbol) async {
    try {
      final res = await http.post(
        Uri.parse('$_baseUrl/watchlist/'),
        headers: {'Authorization': 'Bearer $token', ..._headers},
        body: json.encode({'asset_symbol': symbol}),
      );
      if (res.statusCode == 201) return true;
      final body = json.decode(res.body) as Map<String, dynamic>;
      if (res.statusCode == 401) throw Exception('Oturumunuz sona erdi. Ayarlar\'dan tekrar giriş yapın.');
      if (res.statusCode == 409) throw Exception('$symbol zaten watchlist\'inizde.');
      throw Exception(body['detail'] ?? 'Eklenemedi.');
    } on Exception {
      rethrow;
    } catch (_) {
      throw Exception('Sunucuya bağlanılamadı.');
    }
  }

  static Future<void> removeFromWatchlist(String token, String symbol) async {
    try {
      await http.delete(
        Uri.parse('$_baseUrl/watchlist/$symbol'),
        headers: {'Authorization': 'Bearer $token'},
      );
    } catch (_) {}
  }

  // ── FCM Token (auth required) ─────────────────────────────────────────────

  static Future<bool> registerFcmToken(String token, String fcmToken) async {
    try {
      final res = await http.post(
        Uri.parse('$_baseUrl/devices/fcm-token'),
        headers: {'Authorization': 'Bearer $token', ..._headers},
        body: json.encode({'fcm_token': fcmToken}),
      );
      return res.statusCode == 200;
    } catch (_) {
      return false;
    }
  }

  static Future<void> unregisterFcmToken(String token) async {
    try {
      await http.delete(
        Uri.parse('$_baseUrl/devices/fcm-token'),
        headers: {'Authorization': 'Bearer $token'},
      );
    } catch (_) {}
  }

  // ── Alerts (auth required) ───────────────────────────────────────────────

  /// Alarmları çeker. fetchWatchlist gibi 401'de token yenileyip tekrar dener.
  static Future<List<Map<String, dynamic>>> fetchAlerts() async {
    try {
      final res = await authedRequest((token) => http.get(
          Uri.parse('$_baseUrl/alerts/'),
          headers: {'Authorization': 'Bearer $token'}));
      if (res.statusCode != 200) return [];
      return List<Map<String, dynamic>>.from(json.decode(res.body));
    } catch (_) {
      return [];
    }
  }

  static Future<bool> createAlert(String token, String symbol, String condition, double threshold) async {
    try {
      final res = await http.post(Uri.parse('$_baseUrl/alerts/'),
          headers: {'Authorization': 'Bearer $token', ..._headers},
          body: json.encode({'asset_symbol': symbol, 'condition': condition, 'threshold': threshold}));
      return res.statusCode == 201;
    } catch (_) {
      return false;
    }
  }

  static Future<void> patchAlert(String token, int alertId, Map<String, dynamic> payload) async {
    try {
      await http.patch(Uri.parse('$_baseUrl/alerts/$alertId'),
          headers: {'Authorization': 'Bearer $token', ..._headers},
          body: json.encode(payload));
    } catch (_) {}
  }

  static Future<void> deleteAlert(String token, int alertId) async {
    try {
      await http.delete(Uri.parse('$_baseUrl/alerts/$alertId'),
          headers: {'Authorization': 'Bearer $token'});
    } catch (_) {}
  }

  // ── Add Asset (auth required) ────────────────────────────────────────────

  /// Yeni bir kripto sembolü ekler. Başarıda asset map, hata varsa exception fırlatır.
  static Future<Map<String, dynamic>> addAsset(String token, String symbol) async {
    final res = await http.post(
      Uri.parse('$_baseUrl/assets/add'),
      headers: {'Authorization': 'Bearer $token', ..._headers},
      body: json.encode({'symbol': symbol.trim().toUpperCase()}),
    );
    final body = json.decode(res.body) as Map<String, dynamic>;
    if (res.statusCode == 201 || res.statusCode == 200) return body;
    throw Exception(body['detail'] ?? 'Bilinmeyen hata');
  }

  // ── Pipeline ─────────────────────────────────────────────────────────────

  static Future<Map<String, dynamic>> triggerPipeline(String token) async {
    try {
      final res = await http.post(
        Uri.parse('$_baseUrl/pipeline/trigger'),
        headers: {'Authorization': 'Bearer $token'},
      );
      return json.decode(res.body) as Map<String, dynamic>;
    } catch (_) {
      return {'status': 'error', 'message': 'Sunucuya bağlanılamadı.'};
    }
  }

  static Future<Map<String, dynamic>> getPipelineStatus() async {
    try {
      final res = await http.get(Uri.parse('$_baseUrl/pipeline/status'));
      if (res.statusCode != 200) return {'running': false, 'cooldown_remaining_seconds': 0};
      return json.decode(res.body) as Map<String, dynamic>;
    } catch (_) {
      return {'running': false, 'cooldown_remaining_seconds': 0};
    }
  }

  // ── Live prices (Binance anlık) ──────────────────────────────────────────

  /// /assets/live-prices endpoint'inden anlık fiyat ve change_24h çeker.
  /// Başarısızlık durumunda boş map döner.
  static Future<Map<String, Map<String, double>>> fetchLivePrices() async {
    try {
      final res = await http.get(Uri.parse('$_baseUrl/assets/live-prices')).timeout(const Duration(seconds: 8));
      if (res.statusCode != 200) return {};
      final List<dynamic> data = json.decode(res.body);
      return {
        for (final e in data)
          (e['symbol'] as String): {
            'price': (e['price'] as num).toDouble(),
            'change_24h': (e['change_24h'] as num).toDouble(),
          }
      };
    } catch (_) {
      return {};
    }
  }

  // ── Raw asset list (id+symbol+name+price için) ───────────────────────────

  static Future<List<Map<String, dynamic>>> fetchRawAssets() async {
    try {
      final res = await http.get(Uri.parse('$_baseUrl/assets/'));
      if (res.statusCode != 200) return [];
      return List<Map<String, dynamic>>.from(json.decode(res.body));
    } catch (_) {
      return [];
    }
  }

  // ── Sentiment summary ────────────────────────────────────────────────────

  static Future<Map<String, dynamic>?> fetchSentimentSummary(String symbol) async {
    try {
      final res = await http.get(Uri.parse('$_baseUrl/assets/$symbol/sentiment-summary'));
      if (res.statusCode != 200) return null;
      return json.decode(res.body) as Map<String, dynamic>;
    } catch (_) {
      return null;
    }
  }

  // ── Chart data ───────────────────────────────────────────────────────────

  static Future<Map<String, dynamic>?> fetchChartData(String symbol, {String timeframe = '24h'}) async {
    try {
      final res = await http.get(Uri.parse('$_baseUrl/assets/$symbol/chart-data?timeframe=$timeframe'));
      if (res.statusCode != 200) return null;
      return json.decode(res.body) as Map<String, dynamic>;
    } catch (_) {
      return null;
    }
  }

  // ── Auth-retry wrapper ────────────────────────────────────────────────────

  /// Token gerektiren her HTTP çağrısı için wrapper.
  /// 401 gelirse sessizce refresh yapar ve bir kez daha dener.
  static Future<http.Response> authedRequest(
    Future<http.Response> Function(String token) makeRequest,
  ) async {
    final token = AuthService.instance.token;
    if (token == null) {
      return http.Response('{"detail":"Unauthorized"}', 401);
    }
    var res = await makeRequest(token);
    if (res.statusCode == 401) {
      final refreshed = await AuthService.instance.silentRefresh();
      if (refreshed && AuthService.instance.token != null) {
        res = await makeRequest(AuthService.instance.token!);
      }
    }
    return res;
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  static CryptoAsset _mapAsset(Map<String, dynamic> e) {
    final change = (e['change_24h'] as num).toDouble();
    final price = (e['current_price'] as num).toDouble();
    final symbol = e['symbol'] as String;
    return CryptoAsset(
      id: e['id'].toString(),
      symbol: symbol,
      name: e['name'] as String,
      price: price,
      change24h: change,
      volume24h: (e['volume_24h'] as num).toDouble(),
      marketCap: (e['market_cap'] as num).toDouble(),
      sentimentScore: null,
      sentimentLabel: 'Unmeasured',
      sparkline: const [],
      isWatchlisted: false,
      symbolColor: _symbolColor(symbol),
    );
  }

  /// Kayıt cihazında marka renkli çip yok; kanal etiketi mürekkeple basılır.
  static Color _symbolColor(String symbol) => const Color(0xFF241E19);
}
