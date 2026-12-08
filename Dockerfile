# syntax=docker/dockerfile:1
# Application only. The baked city (about 200 MB) is mounted at /app/web/public/city so it survives rebuilds.
# On Vercel, which mounts nothing, the city is put into the image instead: that happens when Vercel builds it (VERCEL is
# set), or with --build-arg WITH_CITY=1. WITH_CITY=0 leaves it out everywhere.
FROM node:22-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci
# the place to build for: a folder under cities/
ARG CITY=boston
ENV CITY=$CITY
COPY tsconfig.json ./
COPY shared shared
COPY registry registry
COPY cities cities
COPY server server
COPY tests tests
COPY web web
RUN npm run build && npm prune --omit=dev

# the city, downloaded from where cities/<CITY>/tiles.env says and checked against its checksum, or an empty folder
FROM node:22-slim AS city
ARG CITY=boston
ARG WITH_CITY=
ARG VERCEL=
COPY cities/${CITY}/tiles.env /tiles.env
RUN mkdir /city && want=${WITH_CITY:-${VERCEL:+1}}; if [ "$want" = 1 ]; then \
      apt-get update -q && apt-get install -yq --no-install-recommends curl ca-certificates >/dev/null && . /tiles.env && \
      curl -fsSL --retry 3 -o /tmp/city.tar "$CITY_URL/$CITY_FILE" && echo "$CITY_SHA256  /tmp/city.tar" | sha256sum -c - && \
      tar -xf /tmp/city.tar -C /city --strip-components=1 && rm /tmp/city.tar && chmod -R a+rX /city; fi

FROM node:22-slim
WORKDIR /app
ARG CITY=boston
ENV NODE_ENV=production CITY=$CITY DATA_DIR=data NODE_OPTIONS=--max-old-space-size=640
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node server server
COPY --chown=node:node shared shared
COPY --chown=node:node registry registry
COPY --chown=node:node cities cities
RUN mkdir -p data web/public/city && chown -R node:node data web
COPY --from=city /city web/public/city
USER node
EXPOSE 8787
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/health').then(r=>r.ok?r.json():process.exit(1)).then(h=>process.exit(h.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--import", "tsx", "server/src/main.ts"]
