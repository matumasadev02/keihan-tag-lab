FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY app/package.json app/package-lock.json ./
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi && \
    npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=1
COPY app/web/package.json app/web/package-lock.json web/
RUN --mount=type=secret,id=npm_ca \
    if [ -f /run/secrets/npm_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/npm_ca; fi && \
    npm ci --prefix web --ignore-scripts --no-audit --no-fund --fetch-retries=1
COPY app/web/ web/
RUN npm --prefix web run build
COPY app/tsconfig.json ./
COPY engine/ /engine/
COPY scripts/ /scripts/
COPY data/ /data/
COPY app/src/ src/
COPY app/test/ test/
RUN npm test && npm prune --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules/ node_modules/
COPY --from=build /app/dist/ dist/
COPY --from=build /app/web/dist/ web/dist/
COPY --from=build --chmod=0555 /engine /engine
COPY --from=build --chmod=0555 /scripts /scripts
COPY --from=build --chmod=0555 /data /data
USER node
CMD ["node", "dist/server.js"]
