from __future__ import annotations

from pydantic import BaseModel, Field


class AssessRequest(BaseModel):
    geometry: dict | None = Field(None, description="GeoJSON Point / Polygon / MultiPolygon")
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    asset_type: str = "office"


class GeocodeRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=300)


class SitePatch(BaseModel):
    name: str | None = Field(None, max_length=200)
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    asset_type: str | None = None
    value: float | None = Field(None, ge=0)
    address: str | None = Field(None, max_length=400)
    geometry: dict | None = None
    clear_geometry: bool = False


class SiteCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)
    address: str | None = None
    asset_type: str = "office"
    value: float | None = Field(None, ge=0)
    geometry: dict | None = None


class PortfolioPatch(BaseModel):
    name: str | None = Field(None, min_length=1, max_length=160)
    entity: str | None = Field(None, max_length=160)
