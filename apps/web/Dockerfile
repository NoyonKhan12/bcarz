FROM node:24-bookworm-slim
WORKDIR /app
COPY apps/web/package.json ./
RUN npm install --no-audit --no-fund
COPY apps/web/ ./
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3300
ENV NEXT_PUBLIC_SITE_URL=${NEXT_PUBLIC_SITE_URL}
ENV API_ORIGIN=http://api:4000
RUN NEXT_TELEMETRY_DISABLED=1 npm run build
USER node
CMD ["npm", "start", "--", "--hostname", "0.0.0.0"]
