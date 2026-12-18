FROM oven/bun:1.3.5
WORKDIR /app
COPY cloud/server.ts cloud/view.ts cloud/validate.ts cloud/fields.json ./
COPY cloud/web ./web
EXPOSE 8080
CMD ["bun","server.ts"]
