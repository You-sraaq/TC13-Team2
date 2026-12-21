FROM node:24-bookworm-slim
# Prisma migrations need OpenSSL.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Installed before copying the code, so that a code change does not reinstall everything.
COPY package.json package-lock.json prisma.config.js ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY scripts ./scripts
RUN mkdir uploads && chown node:node uploads
USER node
EXPOSE 4000
CMD ["node", "src/server.js"]
