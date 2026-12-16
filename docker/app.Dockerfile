# The app from the Linux package (scripts/baue-linux-paket.mjs): already built, nothing is downloaded here.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3200 HOST=0.0.0.0 WEB_DIR=/app/web
COPY app ./
USER node
EXPOSE 3200
CMD ["node", "main.js"]
