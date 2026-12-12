# Keep in sync with `packageManager` in package.json (CI reads the pin itself).
FROM oven/bun:1.4.4 AS build

COPY package.json package.json
COPY bun.lock bun.lock
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

FROM nginx:alpine

COPY --from=build dist /usr/share/nginx/html
