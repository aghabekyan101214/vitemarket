#!/bin/sh
# Regenerate openapi.json from the backend code (no database needed), then the TypeScript
# types the admin is checked against (src/api/schema.ts). Run after any backend API change.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/../backend"
APP_ENV=local \
DATABASE_URL=postgresql+asyncpg://openapi:openapi@localhost:1/openapi \
JWT_SECRET=openapi-export-only-not-a-secret-0123456789 \
STORAGE_ENDPOINT_URL=http://localhost:8333 STORAGE_ACCESS_KEY_ID=x STORAGE_SECRET_ACCESS_KEY=x \
STORAGE_BUCKET=media STORAGE_PUBLIC_BASE_URL=http://localhost:8333/media \
  uv run --frozen python -m app.cli openapi > "$ROOT/openapi.json"
cd "$ROOT"
npx openapi-typescript openapi.json -o src/api/schema.ts
