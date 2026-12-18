from pydantic import BaseModel

from app.schemas.asset import AssetResponse
from app.schemas.sentiment import SentimentLogResponse


class DashboardSummary(BaseModel):
    total_assets: int
    total_market_cap: float
    avg_sentiment_score: float
    bullish_count: int
    bearish_count: int
    neutral_count: int


class TopMoversResponse(BaseModel):
    gainers: list[AssetResponse]
    losers: list[AssetResponse]


class Channel(AssetResponse):
    # A measured zero and the absence of an observation are distinct.
    current_score: float | None


class DashboardSnapshot(BaseModel):
    assets: list[Channel]
    summary: DashboardSummary
    logs: list[SentimentLogResponse]
