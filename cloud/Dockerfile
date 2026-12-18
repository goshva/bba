FROM oven/bun:1.3.5
WORKDIR /app
COPY server.ts view.ts validate.ts fields.json ./
COPY web ./web
EXPOSE 8080
CMD ["bun","server.ts"]
