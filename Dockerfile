# syntax=docker/dockerfile:1
# One image for every city. It holds a page and the tiles of each city whose tiles are published (its
# cities/<id>/tiles.env names an address), under /app/built/<id>/, and CITY picks one when a container starts:
#   docker run -e CITY=miami ...
# Hosts that mount nothing (Vercel) need the tiles inside the image, so they are put there unless the build says
# WITH_CITY=0, as compose.yaml and CI do: there one city's tiles are mounted at /app/built/<CITY>/city and survive
# rebuilds. (Vercel passes no build arguments to a service's image, which is why the city is not chosen at build.)
# A host that can choose neither a container's environment nor its command, but can choose a stage, takes one of the
# city stages at the end: a Vercel service with "entrypoint": "Dockerfile#miami" starts as Miami.
FROM node:22-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci
# the city a container shows when it is not told: a folder under cities/. Its page is built even without published tiles.
ARG CITY=boston
COPY tsconfig.json ./
COPY shared shared
COPY registry registry
COPY cities cities
COPY server server
COPY tests tests
COPY web web
# the city's facts are part of its page, so every city gets a page of its own
RUN npx tsc --noEmit -p tsconfig.json && \
    for c in $( { echo "$CITY"; for f in cities/*/tiles.env; do grep -q '^CITY_URL=.' "$f" && basename "$(dirname "$f")"; done; } | sort -u ); do \
      echo "page of $c" && CITY=$c DIST_DIR=built/$c/dist npx vite build --config web/vite.config.ts --logLevel warn || exit 1; done && \
    npm prune --omit=dev

# which tiles to fetch, as one small file: the downloads below are made again only when this list changes
FROM node:22-slim AS list
COPY cities /cities
RUN for f in /cities/*/tiles.env; do CITY_URL=; . "$f"; [ -z "$CITY_URL" ] || echo "$(basename "$(dirname "$f")") $CITY_URL/$CITY_FILE $CITY_SHA256"; done > /tiles.list; cat /tiles.list

# every city's tiles, downloaded from where its tiles.env says and checked against its checksum, or an empty folder
FROM node:22-slim AS city
ARG WITH_CITY=1
COPY --from=list /tiles.list /tiles.list
RUN mkdir /built && if [ "$WITH_CITY" != 0 ]; then \
      apt-get update -q && apt-get install -yq --no-install-recommends curl ca-certificates >/dev/null && \
      while read -r c url sha; do \
        echo "tiles of $c" && curl -fsSL --retry 3 -o /tmp/city.tar "$url" && echo "$sha  /tmp/city.tar" | sha256sum -c - && \
        mkdir -p "/built/$c/city" && tar -xf /tmp/city.tar -C "/built/$c/city" --strip-components=1 && rm /tmp/city.tar || exit 1; \
      done < /tiles.list; chmod -R a+rX /built; fi

FROM node:22-slim AS app
WORKDIR /app
ARG CITY=boston
ENV NODE_ENV=production CITY=$CITY DATA_DIR=data BUILT_DIR=built NODE_OPTIONS=--max-old-space-size=640
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/built ./built
COPY --chown=node:node server server
COPY --chown=node:node shared shared
COPY --chown=node:node registry registry
COPY --chown=node:node cities cities
COPY --chown=node:node tenants tenants
COPY --from=city /built ./built
RUN mkdir -p data "built/$CITY/city" && chown node:node data
USER node
EXPOSE 8787
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/health').then(r=>r.ok?r.json():process.exit(1)).then(h=>process.exit(h.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--import", "tsx", "server/src/main.ts"]

# the same image, started as one city: a stage each, for hosts that pick a stage (see the top)
FROM app AS miami
ENV CITY=miami
FROM app AS tampa
ENV CITY=tampa
FROM app AS san-diego
ENV CITY=san-diego
FROM app AS san-francisco
ENV CITY=san-francisco
FROM app AS houston
ENV CITY=houston
FROM app AS austin
ENV CITY=austin
FROM app AS raleigh
ENV CITY=raleigh

# and the image itself, which is what a build without a target makes
FROM app
