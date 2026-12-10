# syntax=docker/dockerfile:1
# Backend API (FastAPI). Multi-stage: dependencies are installed in a throwaway stage and only the
# virtualenv and the app code reach the runtime image. Build context: prototype/ (see compose.yaml).

FROM python:3.12-slim AS build
ENV PIP_NO_CACHE_DIR=1 PIP_DISABLE_PIP_VERSION_CHECK=1
RUN python -m venv /opt/venv
COPY backend/requirements.txt /tmp/requirements.txt
RUN /opt/venv/bin/pip install --no-cache-dir --require-virtualenv -r /tmp/requirements.txt

FROM python:3.12-slim AS runtime
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
RUN groupadd --gid 10001 app \
 && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin app
COPY --from=build /opt/venv /opt/venv
COPY backend/app /srv/app
RUN python -m compileall -q /srv/app
WORKDIR /srv
# Non-root (R-SEC-PRIV-1)
USER 10001:10001
EXPOSE 8000
CMD ["python", "-m", "app.main"]
