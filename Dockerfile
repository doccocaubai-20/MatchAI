FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig*.json ./
COPY src ./src
COPY browser ./browser
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY src/openapi.json ./src/openapi.json
COPY static ./static
ENV ROOMMATE_DB=/data/roommate.db ROOMMATE_HOST=0.0.0.0
VOLUME /data
EXPOSE 8000
CMD ["node", "dist/src/server.js"]
