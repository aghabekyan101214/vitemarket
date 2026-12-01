# Admin UI image: the static build, served by unprivileged nginx on port 8080.
# Production: host nginx serves it on the admin hostname and proxies /admin/v1 there to the
# API (infra/nginx/showcase-admin.conf), so the app calls the API on its own origin.

# The build output is plain files, so it runs once on the builder's own platform (no QEMU).
FROM --platform=$BUILDPLATFORM node:24.22.3-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.30.6-alpine
ENV NGINX_ENTRYPOINT_QUIET_LOGS=1
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --start-interval=2s --retries=3 CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
