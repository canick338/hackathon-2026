FROM node:22-bookworm-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src ./src
ENV VITE_FORUM_SERVER=1
RUN npm run build

FROM python:3.12-slim-bookworm AS runtime
WORKDIR /app
COPY --from=frontend /usr/local/bin/node /usr/local/bin/node
COPY backend/requirements*.txt ./backend/
RUN pip install --no-cache-dir -r backend/requirements-asr.txt
COPY backend ./backend
COPY package.json ./package.json
COPY src ./src
COPY --from=frontend /app/dist ./dist
ENV PYTHONUNBUFFERED=1 FORUM_DATA_DIR=/data HF_HOME=/models
WORKDIR /app/backend
CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
