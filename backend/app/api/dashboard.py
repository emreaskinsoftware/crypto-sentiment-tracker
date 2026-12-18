from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.assets import CURATED_SYMBOLS

from app.core.database import get_db
from app.core.limiter import limiter
from app.models.asset import Asset
from app.models.sentiment_log import SentimentLog
from app.schemas.dashboard import Channel, DashboardSnapshot, DashboardSummary, TopMoversResponse

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


def _channels(db: Session, *, curated: bool) -> list[Channel]:
    latest_score = (
        select(SentimentLog.score)
        .where(SentimentLog.asset_id == Asset.id)
        .order_by(SentimentLog.analyzed_at.desc(), SentimentLog.id.desc())
        .limit(1)
        .scalar_subquery()
    )
    query = db.query(Asset, latest_score)
    if curated:
        query = query.filter(Asset.symbol.in_(CURATED_SYMBOLS))
    return [
        Channel.model_validate({**vars(asset), "current_score": score})
        for asset, score in query.order_by(Asset.market_cap.desc(), Asset.id).all()
    ]


def _summarize(assets: list[Channel]) -> DashboardSummary:
    total_market_cap = sum(a.market_cap for a in assets)
    sentiment_scores = [a.current_score for a in assets if a.current_score is not None]
    avg_sentiment = round(sum(sentiment_scores) / len(sentiment_scores), 4) if sentiment_scores else 0.0
    bullish = sum(1 for s in sentiment_scores if s >= 0.3)
    bearish = sum(1 for s in sentiment_scores if s <= -0.3)
    neutral = len(sentiment_scores) - bullish - bearish

    return DashboardSummary(
        total_assets=len(assets),
        total_market_cap=total_market_cap,
        avg_sentiment_score=avg_sentiment,
        bullish_count=bullish,
        bearish_count=bearish,
        neutral_count=neutral,
    )


@router.get("/summary", response_model=DashboardSummary)
@limiter.limit("60/minute")
def get_dashboard_summary(request: Request, db: Session = Depends(get_db)):
    return _summarize(_channels(db, curated=False))


@router.get("/snapshot", response_model=DashboardSnapshot)
@limiter.limit("60/minute")
def get_snapshot(request: Request, db: Session = Depends(get_db)):
    """Return the visible channels, their summary and the latest eight headlines."""
    assets = _channels(db, curated=True)
    logs = (
        db.query(SentimentLog)
        .filter(SentimentLog.asset_id.in_([a.id for a in assets]))
        .order_by(SentimentLog.analyzed_at.desc(), SentimentLog.id.desc())
        .limit(8)
        .all()
    )
    return DashboardSnapshot(assets=assets, summary=_summarize(assets), logs=logs)


@router.get("/top-movers", response_model=TopMoversResponse)
@limiter.limit("60/minute")
def get_top_movers(request: Request, limit: int = Query(default=3, ge=1, le=20), db: Session = Depends(get_db)):
    gainers = (
        db.query(Asset)
        .order_by(Asset.change_24h.desc())
        .limit(limit)
        .all()
    )
    losers = (
        db.query(Asset)
        .order_by(Asset.change_24h.asc())
        .limit(limit)
        .all()
    )
    return TopMoversResponse(gainers=gainers, losers=losers)
