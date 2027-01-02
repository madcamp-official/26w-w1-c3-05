FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    DATABASE_URL=sqlite:////data/orchestra.db

WORKDIR /app
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt \
    && groupadd --gid 10001 orchestra \
    && useradd --uid 10001 --gid orchestra --no-create-home orchestra \
    && install -d -o orchestra -g orchestra /data

COPY alembic.ini ./
COPY alembic/ ./alembic/
COPY app/ ./app/

USER orchestra
EXPOSE 8000
CMD ["sh", "-ec", "python -m alembic upgrade head && python -m app.services.catalog app/data/catalog.json && exec python -m uvicorn app.main:app --host 0.0.0.0 --port 8000"]
