FROM node:24-bookworm-slim
WORKDIR /app
COPY apps/backend/package.json ./
RUN npm install --no-audit --no-fund
COPY apps/backend/ ./
RUN npm run build
USER node
CMD ["npm", "start"]
