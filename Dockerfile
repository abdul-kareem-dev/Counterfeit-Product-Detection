# Stage 1: Build React frontend
FROM node:22 AS frontend

WORKDIR /app

COPY package.json bun.lock ./

RUN npm install

COPY . .

RUN npm run build


# Stage 2: Python backend
FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt
RUN pip install gunicorn

COPY . .

COPY --from=frontend /app/dist ./dist

RUN mkdir -p data models

ENV PYTHONUNBUFFERED=1

CMD sh -c 'gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 120'
