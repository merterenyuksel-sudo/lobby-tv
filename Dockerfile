FROM node:22-alpine
WORKDIR /app
COPY server.js news.js content.default.json ./
COPY admin ./admin
COPY player ./player
RUN mkdir -p data player/media && chown -R node:node data player/media
ENV PORT=8080 NODE_ENV=production
EXPOSE 8080
USER node
CMD ["node", "server.js"]
