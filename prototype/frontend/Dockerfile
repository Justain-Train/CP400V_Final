# syntax=docker/dockerfile:1
# check=skip=SecretsUsedInArgOrEnv
# (VITE_DEMO_PASSWORD is the intentionally public, demo-only password of the seeded demo accounts, used by the
#  one-click "Demo sign-in" buttons when VITE_DEMO_MODE=true. It is not a secret. With VITE_DEMO_MODE=false it is
#  blanked before the build, so neither the panel nor the password is in the bundle. Real secrets are Compose
#  secrets files mounted only into db and backend.)
#
# Frontend: React + Vite build in a throwaway Node stage; only dist/ reaches the runtime image, which is the
# NGINX-maintained unprivileged image. No Node process or node_modules in the final container.
# Build context: prototype/ (see compose.yaml).

FROM node:24-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ARG VITE_DEMO_MODE="true"
ARG VITE_DEMO_PASSWORD=""
RUN if [ "$VITE_DEMO_MODE" = "true" ]; then export VITE_DEMO_PASSWORD="$VITE_DEMO_PASSWORD"; \
    else export VITE_DEMO_MODE="false" VITE_DEMO_PASSWORD=""; fi \
 && VITE_DEMO_MODE="$VITE_DEMO_MODE" npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist /usr/share/nginx/html
# The base image already runs as the unprivileged nginx user (UID 101)
USER 101
EXPOSE 8080
