FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY core/package.json core/
COPY server/package.json server/
COPY web/package.json web/
COPY ai/package.json ai/
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN npm run build

FROM node:26-alpine AS runtime
RUN apk upgrade --no-cache && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
WORKDIR /app

FROM runtime AS ai
ARG VERSION
# Published ports only reach a process that listens beyond the container's loopback
ENV NODE_ENV=production HOST=0.0.0.0 AI_VERSION=${VERSION:-dev}
COPY --from=build /app/ai/dist ai/dist
USER node
EXPOSE 3702
CMD ["node", "ai/dist/index.js"]

# The console stays last: a build without --target gives it
FROM runtime
ARG VERSION
ENV NODE_ENV=production STATIC_DIR=/app/web/dist CONSOLE_VERSION=${VERSION:-dev}
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/web/dist web/dist
USER node
EXPOSE 3701
LABEL io.floci.console.contract="1" \
      io.floci.console.name="Local Console" \
      io.floci.console.url="https://ngtrthvu3007.github.io/local-console/"
CMD ["node", "server/dist/index.js"]
