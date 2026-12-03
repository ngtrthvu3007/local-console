FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY core/package.json core/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build -w web

FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY core/package.json core/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev -w server

# Node 26 chạy thẳng .ts nên server không cần build
FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production STATIC_DIR=/app/web/dist
COPY --from=deps /app/node_modules ./node_modules
COPY server/package.json server/
# MCP gọi facade của core: node_modules/@localconsole/core là symlink tới core/
COPY core/package.json core/
COPY core/src core/src
COPY server/src server/src
COPY --from=build /app/web/dist web/dist
USER node
EXPOSE 3701
LABEL io.floci.console.contract="1" \
      io.floci.console.name="Local Console" \
      io.floci.console.url="https://ngtrthvu3007.github.io/local-console/"
CMD ["node", "server/src/index.ts"]
