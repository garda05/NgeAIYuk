FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONUTF8=1 \
    NGEAI_CACHE_DIR=/app/.cache/ngeai-yuk \
    HOST=0.0.0.0 \
    PORT=7860

RUN apt-get update \
    && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY dataset/ ./dataset/
COPY web/ ./web/
COPY alur.py app.py chatbot.py graf.svg katalog.py main.py model_bahasa.py model_lokal.py office_state.py simulasi.py ./

RUN mkdir -p /app/.cache/ngeai-yuk \
    && python -X utf8 -c "from main import CACHE; from katalog import KatalogKursus; KatalogKursus(CACHE)" \
    && chmod -R 777 /app/.cache

EXPOSE 7860

CMD ["python", "-X", "utf8", "app.py"]
