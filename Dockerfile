# Servidor de WhatsApp (worker/supervisor.js): los procesos de WhatsApp de
# todas las tiendas. La web va en Vercel; esto va en la VPS (docker-compose.yml).
FROM node:24-bookworm-slim

# Chromium del sistema para whatsapp-web.js (puppeteer no descarga el suyo).
# Fuentes para que las páginas de WhatsApp Web rendericen bien.
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium fonts-liberation fonts-noto-color-emoji ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PUPPETEER_SKIP_DOWNLOAD=1 \
    CHROME_PATH=/usr/bin/chromium \
    TZ=America/Bogota

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src
COPY worker ./worker

# Las sesiones de WhatsApp viven en un volumen: sobreviven a cada despliegue.
RUN mkdir -p .wwebjs_auth .wwebjs_cache && chown -R node:node /app/.wwebjs_auth /app/.wwebjs_cache
USER node

CMD ["node", "worker/supervisor.js"]
