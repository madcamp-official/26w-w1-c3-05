from pathlib import PurePosixPath

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.constants import Difficulty, Instrument


class CatalogSchema(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class SongMetadata(CatalogSchema):
    id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1)
    composer: str = Field(min_length=1)
    bpm: int = Field(gt=0, strict=True)
    duration_ms: int = Field(gt=0, strict=True)


class ChartEntry(CatalogSchema):
    id: str = Field(min_length=1, max_length=100)
    song_id: str = Field(min_length=1, max_length=100)
    instrument: Instrument
    difficulty: Difficulty
    version: int = Field(gt=0, strict=True)
    total_notes: int = Field(gt=0, strict=True)
    file_path: str

    @field_validator("file_path")
    @classmethod
    def validate_asset_path(cls, value: str) -> str:
        path = PurePosixPath(value)
        if (path.is_absolute() or ".." in path.parts or "\\" in value
                or len(path.parts) < 2 or path.parts[0] != "scores"
                or path.suffix != ".json" or value != path.as_posix()
                or any(c not in "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-/." for c in value)):
            raise ValueError("Expected a relative scores/...json asset path")
        return value


class CatalogManifest(CatalogSchema):
    songs: list[SongMetadata]
    charts: list[ChartEntry]

    @model_validator(mode="after")
    def validate_catalog(self):
        songs = {song.id for song in self.songs}
        chart_ids = {chart.id for chart in self.charts}
        versions = {(chart.song_id, chart.instrument, chart.difficulty, chart.version) for chart in self.charts}
        if len(songs) != len(self.songs) or len(chart_ids) != len(self.charts) or len(versions) != len(self.charts):
            raise ValueError("Duplicate song, chart ID, or chart version")
        if any(chart.song_id not in songs for chart in self.charts):
            raise ValueError("Unknown chart song")
        return self


class ChartPublic(BaseModel):
    chart_id: str
    instrument: Instrument
    difficulty: Difficulty
    total_notes: int
    file_path: str


class SongPublic(BaseModel):
    song_id: str
    title: str
    composer: str
    bpm: int
    duration_ms: int
    charts: list[ChartPublic]


class SongsResponse(BaseModel):
    items: list[SongPublic]
