FROM node:22-alpine

RUN npm install --global npm@12.2.3 --no-audit --no-fund

WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund \
    && npm install-scripts approve esbuild \
    && npm rebuild esbuild

COPY client ./client
COPY server ./server
COPY vite.config.js ./

EXPOSE 5000 5173
CMD ["npm", "run", "dev"]
