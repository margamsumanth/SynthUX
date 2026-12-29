# Node 22 Debian base + Playwright Chromium & required Linux OS libraries
FROM node:22-bookworm-slim

WORKDIR /app

COPY package*.json ./
RUN npm ci

# Install Chromium and OS dependencies matching exact installed Playwright version
RUN npx playwright install --with-deps chromium

COPY prisma ./prisma
RUN npx prisma generate

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

ENV NODE_ENV=production
EXPOSE 4000

CMD ["npm", "run", "start:prod"]
