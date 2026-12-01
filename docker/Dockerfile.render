# Deploy from an allowlisted staging directory containing the app, model, report and APKs.
# Never upload a local database, keystore, raw dataset or .env file.
FROM node:22-alpine AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.5 /uv /bin/uv
WORKDIR /app
RUN useradd --system --uid 10001 --create-home appuser \
    && mkdir -p /var/lib/glucorag && chown appuser /var/lib/glucorag
COPY pyproject.toml README.md ./
COPY glucorag/ ./glucorag/
COPY --from=web /src/glucorag/api/static/ ./glucorag/api/static/
RUN uv pip install --system --no-cache --index-strategy unsafe-best-match \
    --extra-index-url https://download.pytorch.org/whl/cpu .
COPY models/shanghai-v1/ /app/models/shanghai-v1/
COPY reports/sim/report.json /app/reports/sim/report.json
COPY installers/ /app/installers/
ENV GLUCORAG_HOST=0.0.0.0 \
    GLUCORAG_PORT=8000 \
    GLUCORAG_DB_PATH=/var/lib/glucorag/glucorag.sqlite \
    GLUCORAG_MODEL_PATH=/app/models/shanghai-v1 \
    GLUCORAG_SIM_REPORT=/app/reports/sim/report.json \
    GLUCORAG_PHONE_APK=/app/installers/glucorag-phone-demo.apk \
    GLUCORAG_WATCH_APK=/app/installers/glucorag-wear-demo.apk \
    GLUCORAG_COOKIE_SECURE=true \
    GLUCORAG_TEMPORARY_STORAGE=true \
    PYTHONUNBUFFERED=1
EXPOSE 8000
# Free Render demo: SQLite is ephemeral. Use synthetic data only.
USER appuser
CMD ["glucorag-serve"]
