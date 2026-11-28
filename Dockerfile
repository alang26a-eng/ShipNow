# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production PORT=3000 LOG_LEVEL=info LOG_FILE_ENABLED=true \
    LOG_DIR=/var/log/shipnow UPLOAD_DIR=/var/lib/shipnow/uploads
WORKDIR /app
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json package-lock.json ./
COPY --chown=node:node src ./src
RUN mkdir -p /var/log/shipnow /var/lib/shipnow/uploads \
    && chown -R node:node /var/log/shipnow /var/lib/shipnow
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/health', {signal: AbortSignal.timeout(2000)}).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
# Mismo script de npm start; Node recibe SIGTERM directamente.
CMD ["node", "src/server.js"]
