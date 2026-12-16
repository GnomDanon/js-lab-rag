FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY . .
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-fund --no-audit && \
    npm run build && \
    npm prune --omit=dev --no-fund --no-audit && \
    mkdir /release && mv node_modules dist package.json /release/

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /release/ ./
USER node
EXPOSE 3000
CMD ["node", "dist/server/index.js"]
