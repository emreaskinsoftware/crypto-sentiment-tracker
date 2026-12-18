import 'package:flutter_test/flutter_test.dart';
import 'package:frontend_mobile/services/api_service.dart';

void main() {
  test('A measured zero is not a missing score', () {
    final dashboard = ApiService.decodeDashboard({
      'assets': [
        for (final score in [null, 0, -0.3, 0.3])
          {
            'id': 1, 'symbol': 'BTC', 'name': 'Bitcoin', 'current_price': 100,
            'change_24h': 0, 'volume_24h': 2, 'market_cap': 0, 'current_score': score,
          },
      ],
      'logs': [
        {
          'id': 2, 'asset_id': 8, 'source': 'Test', 'score': 0,
          'headline': 'Ölçüm', 'analyzed_at': '2026-01-01T00:00:00Z',
        },
      ],
    });
    expect(dashboard.assets.map((a) => a.sentimentLabel),
        ['Unmeasured', 'Neutral', 'Negative', 'Positive']);
    expect(dashboard.logs.single.assetId, '8');
    expect(dashboard.logs.single.headline, 'Ölçüm');
    expect(dashboard.assets.first.sparkline, isEmpty);
  });

  test('An empty snapshot does not fabricate market data', () {
    final dashboard = ApiService.decodeDashboard({'assets': [], 'logs': []});
    expect(dashboard.assets, isEmpty);
    expect(dashboard.logs, isEmpty);
  });
}
