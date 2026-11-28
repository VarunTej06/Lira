# The hosted edition's API. Build from the repository root, with the database folder as a second context:
#   docker build --build-context database=database -t <registry>.azurecr.io/liraspaces-api:v1 api
# Debian, not Alpine: the password-hashing library ships ready-made binaries for it.

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# migrations, views, functions and procedures; the API finds them at /database, next to /app
COPY --from=database . /database
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:8080/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
