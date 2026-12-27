# Runs the indexer. Mount a volume at /data so the history survives restarts.
FROM node:22-slim
WORKDIR /app/indexer
COPY indexer/package.json indexer/package-lock.json ./
RUN npm ci --omit=dev
COPY indexer/index.mjs indexer/flywheel.mjs ./
COPY contracts/deployments/196.json /app/contracts/deployments/196.json
RUN mkdir -p /data
ENV DB=/data/qifei.db FLYWHEEL=1 FLYWHEEL_MIN=0.1
CMD ["node", "--disable-warning=ExperimentalWarning", "index.mjs"]
