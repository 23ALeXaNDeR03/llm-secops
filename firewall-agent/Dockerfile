FROM node:20-alpine
RUN apk add --no-cache nftables
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY index.js ./
EXPOSE 8080
CMD ["node", "index.js"]