# syntax=docker/dockerfile:1

FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @agent-pr-guard/core build
RUN pnpm --filter @agent-pr-guard/github-app build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN corepack enable
COPY --from=build /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/github-app/package.json ./apps/github-app/package.json
COPY --from=build /app/apps/github-app/dist ./apps/github-app/dist
RUN pnpm install --prod --frozen-lockfile --filter @agent-pr-guard/github-app...
USER node
EXPOSE 3000
CMD ["node", "apps/github-app/dist/index.js"]
