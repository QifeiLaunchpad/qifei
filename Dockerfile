# Runs the indexer. Mount a volume at /data so the history survives restarts.
FROM node:22-slim
WORKDIR /app/indexer
COPY indexer/package.json indexer/package-lock.json ./
RUN npm ci --omit=dev
COPY indexer/index.mjs ./
COPY contracts/deployments/196.json /app/contracts/deployments/196.json
RUN mkdir -p /data
ENV DB=/data/qifei.db
CMD ["node", "--disable-warning=ExperimentalWarning", "index.mjs"]
