FROM oven/bun:1.3.5
WORKDIR /app
# Витрина-копия без сети: принимающий сервер + статика локального интерфейса (public/) + отчёты (cloud/web/) + первый снимок (bundle.json.gz). Без .env/data/Superset/Geoheat/OpenVPN.
# Файлы сервера под обоими именами: Dockerfile-деплой (bun server.ts из /app) и Amvera-корень (bun cloud/server.ts из cloud/).
COPY cloud/server.ts cloud/view.ts cloud/validate.ts cloud/bundle.ts cloud/fields.json cloud/amvera.yml ./
COPY cloud/ ./cloud/
COPY cloud/web ./web
COPY public ./public
COPY tmp/bundle-final.json.gz ./bundle.json.gz
# продублировать server.ts в cloud/ для 'bun cloud/server.ts' (Amvera-корень) и server.ts в /app (Dockerfile-CMD)
RUN cp cloud/server.ts server.ts 2>/dev/null || true
ENV BBA_DATA_DIR=/data PORT=8080
EXPOSE 8080
CMD ["bun","server.ts"]
