# syntax=docker.io/docker/dockerfile:1

FROM node:26-alpine AS base
# Node 26 no longer ships Corepack, which this project uses to run Yarn 4.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install -g corepack && corepack enable

# Install dependencies only when needed
FROM base AS deps
# Check https://github.com/nodejs/docker-node/tree/b4117f9333da4138b03a546ec926ef50a31506c3#nodealpine to understand why libc6-compat might be needed.
RUN apk add --no-cache libc6-compat
WORKDIR /app
# Heap cap for this stage. Override with build-arg NODE_MAX_OLD_SPACE_SIZE
# (Dokploy env of the same name is wired in docker-compose.prod.yaml).
ARG NODE_MAX_OLD_SPACE_SIZE=1280
ENV NODE_OPTIONS="--max-old-space-size=${NODE_MAX_OLD_SPACE_SIZE}"
ENV YARN_CACHE_FOLDER=/root/.yarn/cache
# Install dependencies based on the preferred package manager
COPY package.json yarn.lock* .yarnrc.yml ./
RUN --mount=type=cache,target=/root/.yarn/cache \
    yarn install --immutable

# GENERATE PRISMA BINARY
COPY ./prisma ./prisma

RUN yarn prisma generate


# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
ARG NODE_MAX_OLD_SPACE_SIZE=1280
ENV NODE_OPTIONS="--max-old-space-size=${NODE_MAX_OLD_SPACE_SIZE}"
# One webpack worker and webpack's lower-memory mode. See next.config.ts.
ENV LOW_MEMORY_BUILD=1
ENV RAYON_NUM_THREADS=1
COPY . .
COPY --from=deps /app/node_modules ./node_modules
# Prisma client generated in the deps stage (generated/ is gitignored, so a clean clone lacks it)
COPY --from=deps /app/generated ./generated

# Webpack uses less RAM than the default Turbopack production build.
# The cache mount keeps rebuilds from redoing unchanged compilation.
RUN --mount=type=cache,target=/app/.next/cache \
    yarn next build --webpack

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

ENV PORT=3000

# server.js is created by next build from the standalone output
# https://nextjs.org/docs/pages/api-reference/next-config-js/output
ENV HOSTNAME="0.0.0.0"
CMD ["node", "server.js"]
