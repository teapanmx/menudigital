# Imagen ligera Node.js 22 LTS (SQLite nativo + cero npm install necesario)
FROM node:22-alpine

ENV NODE_ENV=production
ENV PORT=3000
ENV HOST=0.0.0.0
ENV TRUST_PROXY=true

WORKDIR /app

# Copiar código fuente del proyecto
COPY package.json ./
COPY public ./public
COPY server ./server
COPY database ./database

# Crear directorio persistente de base de datos
RUN mkdir -p /app/data /app/certs && chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health | grep -q '"ok":true' || exit 1

CMD ["node", "server/server.js"]
