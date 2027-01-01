FROM node:24-bookworm-slim AS browser
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY public/js ./public/js
RUN npm run build:js && test -s public/build/index.js

FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --chown=node:node . .
COPY --from=browser /app/public/build ./public/build
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "server.js"]
