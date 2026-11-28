# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim

ENV NODE_ENV=production PORT=3000 LOG_LEVEL=info LOG_FILE_ENABLED=false
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --chown=node:node src ./src

USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/health', {signal: AbortSignal.timeout(2000)}).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
# Equivale a npm start; Node recibe SIGTERM directamente para cerrar HTTP y MongoDB.
CMD ["node", "src/server.js"]
