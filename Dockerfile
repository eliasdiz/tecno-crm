FROM node:22-bookworm-slim AS base
ENV PUPPETEER_SKIP_DOWNLOAD=true \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build \
    && npm prune --omit=dev \
    && rm -rf .next/cache

FROM base AS runner
RUN apt-get update \
    && apt-get install -y --no-install-recommends chromium fonts-liberation fonts-noto-color-emoji ca-certificates \
    && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    CHROME_PATH=/usr/bin/chromium \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app ./
RUN mkdir -p .wwebjs_auth .wwebjs_cache storage \
    && chown node:node /app .wwebjs_auth .wwebjs_cache storage
USER node
EXPOSE 3000
CMD ["node", "node_modules/next/dist/bin/next", "start"]
