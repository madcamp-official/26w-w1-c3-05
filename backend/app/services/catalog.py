"""Load explicitly versioned song and chart metadata into SQLite."""
import argparse
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import BACKEND_ROOT, Settings
from app.core.constants import Difficulty, Instrument
from app.models import Chart, Song
from app.schemas.catalog import CatalogManifest
from app.schemas.scoring import ChartMetadata
from app.services.scoring_service import ScoringValidationError


def load_manifest(path: Path) -> CatalogManifest:
    return CatalogManifest.model_validate_json(path.read_bytes())


def register_manifest(db: Session, manifest: CatalogManifest) -> None:
    """Insert missing versions. Never mutate a registered version or its note count."""
    for model, items in ((Song, manifest.songs), (Chart, manifest.charts)):
        for item in items:
            data = item.model_dump(mode="json")
            existing = db.get(model, data["id"])
            if existing is None:
                db.add(model(**data))
            elif any(getattr(existing, key) != value for key, value in data.items()):
                raise ValueError(f"Registered catalog entry cannot change: {data['id']}")
        db.flush()


class DatabaseCatalog:
    def __init__(self, db: Session):
        self.db = db

    def get(self, chart_id: str) -> ChartMetadata:
        chart = self.db.get(Chart, chart_id)
        if chart is None:
            raise ScoringValidationError("Unknown chart_id")
        return ChartMetadata(chart_id=chart.id, instrument=Instrument(chart.instrument),
                             difficulty=Difficulty(chart.difficulty), total_notes=chart.total_notes)


def songs_with_charts(db: Session) -> list[dict]:
    songs = db.scalars(select(Song).order_by(Song.id)).all()
    charts = db.scalars(select(Chart).order_by(Chart.song_id, Chart.instrument, Chart.difficulty, Chart.version)).all()
    latest = {}
    for chart in charts:
        latest[(chart.song_id, chart.instrument, chart.difficulty)] = chart
    groups = {}
    for chart in latest.values():
        groups.setdefault(chart.song_id, []).append({
            "chart_id": chart.id, "instrument": chart.instrument, "difficulty": chart.difficulty,
            "total_notes": chart.total_notes, "file_path": chart.file_path,
        })
    return [{"song_id": s.id, "title": s.title, "composer": s.composer, "bpm": s.bpm,
             "duration_ms": s.duration_ms, "charts": groups.get(s.id, [])} for s in songs]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path, nargs="?")
    args = parser.parse_args()
    path = args.path or Settings().chart_catalog_path
    if path is None:
        return
    from app.db.database import SessionLocal
    with SessionLocal.begin() as db:
        register_manifest(db, load_manifest(BACKEND_ROOT / path))
    print("Registered catalog metadata")


if __name__ == "__main__":
    main()
