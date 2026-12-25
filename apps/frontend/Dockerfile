# Production image: build tĩnh bằng Vite, phục vụ qua Nginx. DÙNG CHUNG cho môi trường dev và product.
#
# VITE_API_URL để trống (mặc định): frontend gọi API bằng đường dẫn tương đối "/api/v1" trên cùng tên miền,
# Caddy chuyển /api sang backend (xem deploy/Caddyfile). Vì vậy không phải build lại cho từng môi trường.
# Môi trường (dải "DEV") đọc lúc chạy từ GET /api/v1/meta, không bake lúc build.
# Image được GitHub Actions build sẵn (.github/workflows/build-images.yml) - KHÔNG build trên VPS 2GB RAM.

FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

ARG VITE_API_URL=
ENV VITE_API_URL=$VITE_API_URL

RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
