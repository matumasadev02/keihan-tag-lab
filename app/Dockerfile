FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi && \
    npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=1
COPY web/package.json web/package-lock.json web/
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi && \
    npm ci --prefix web --ignore-scripts --no-audit --no-fund --fetch-retries=1
COPY web/ web/
RUN npm --prefix web run build
COPY tsconfig.json ./
COPY src/ src/
COPY test/ test/
RUN npm test && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules/ node_modules/
COPY --from=build /app/dist/ dist/
COPY --from=build /app/web/dist/ web/dist/
USER node
CMD ["node", "dist/server.js"]
