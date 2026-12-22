# This single image serves both the `api` and `worker` compose services (worker overrides CMD
# with `npm run start:worker`), so the healthcheck below probes whichever of the two ports is
# actually listening rather than assuming one process.

FROM node:24-bookworm-slim AS builder
WORKDIR /app
COPY apps/backend/package.json ./
RUN npm install --no-audit --no-fund
COPY apps/backend/ ./
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY apps/backend/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/data ./data
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "\
  const probe = (url) => fetch(url).then((response) => { if (!response.ok) throw new Error(String(response.status)); }); \
  Promise.any([ \
    probe('http://127.0.0.1:' + (process.env.PORT || 4000) + '/v1/health'), \
    probe('http://127.0.0.1:' + (process.env.WORKER_HEALTH_PORT || 4001) + '/health'), \
  ]).then(() => process.exit(0), () => process.exit(1));\
"]
CMD ["npm", "start"]
