FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund
COPY server.mjs studio.mjs content.json cloudinary.json ./
USER node
ENV NODE_ENV=production
RUN node --check server.mjs && node --check studio.mjs
EXPOSE 10000
CMD ["node", "server.mjs"]
