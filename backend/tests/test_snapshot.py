from datetime import datetime, timedelta, timezone

from sqlalchemy import event
from sqlalchemy.orm import Session

from app.api.assets import CURATED_SYMBOLS
from app.core.database import engine
from app.models.asset import Asset
from app.models.price_history import PriceHistory
from app.models.sentiment_log import SentimentLog


def test_snapshot_cost_and_missing_scores(client):
    now = datetime.now(timezone.utc)
    with Session(engine) as db:
        for i, symbol in enumerate([*CURATED_SYMBOLS, "OTHER"], 1):
            db.add(Asset(id=i, symbol=symbol, name=symbol))
        for i, score in [(1, 0.7), (1, 0.0), (2, -0.5), (21, 1.0)]:
            db.add(SentimentLog(asset_id=i, score=score, source="test", headline="news", analyzed_at=now))
        db.commit()

    queries = []

    def record(conn, cursor, statement, *args):
        if statement.lstrip().upper().startswith("SELECT"):
            queries.append(statement)

    event.listen(engine, "before_cursor_execute", record)
    try:
        data = client.get("/api/v1/dashboard/snapshot").json()
        assert len(queries) == 2
        assert len(data["assets"]) == 20
        assert [a["current_score"] for a in data["assets"][:3]] == [0.0, -0.5, None]
        assert data["summary"]["avg_sentiment_score"] == -0.25
        assert data["summary"]["neutral_count"] == 1
        assert len(data["logs"]) == 3
        queries.clear()
        assert client.get("/api/v1/dashboard/summary").json()["total_assets"] == 21
        assert len(queries) == 1
    finally:
        event.remove(engine, "before_cursor_execute", record)


def test_chart_nearest_tie_and_strict_window(client):
    start = datetime.now(timezone.utc) - timedelta(hours=10)
    with Session(engine) as db:
        db.add(Asset(id=1, symbol="BTC", name="Bitcoin"))
        for hour, score in [(2, -0.5), (4, 0.7)]:
            db.add(SentimentLog(asset_id=1, score=score, source="test", headline="news",
                                analyzed_at=start + timedelta(hours=hour)))
        for hour in [0, 1, 3, 4, 5, 6]:
            db.add(PriceHistory(asset_id=1, price=10, recorded_at=start + timedelta(hours=hour)))
        db.commit()
    data = client.get("/api/v1/assets/BTC/chart-data").json()["data"]
    assert [p["sentiment_score"] for p in data] == [None, -0.5, -0.5, 0.7, 0.7, None]
