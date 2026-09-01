FROM node:22-alpine AS build

WORKDIR /app

RUN corepack enable

# packageManager pins the version, so this layer only rebuilds when the manifest or the lockfile moves.
COPY package.json pnpm-lock.yaml ./
RUN corepack prepare --activate && pnpm install --frozen-lockfile

# build runs tsc -b first, so the dev dependencies above have to stay and the tsconfigs have to come along.
COPY tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
RUN pnpm build


FROM caddy:2-alpine

COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv

EXPOSE 80
