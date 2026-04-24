# ── Stage 1: Build React app ──────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .

# Build-time env vars (ต้อง pass ตอน docker build หรือใช้ runtime injection)
ARG REACT_APP_API_URL=/api
ARG REACT_APP_WS_URL

ENV REACT_APP_API_URL=$REACT_APP_API_URL
ENV REACT_APP_WS_URL=$REACT_APP_WS_URL

RUN npm run build

# ── Stage 2: Serve with nginx ─────────────────────────
FROM nginx:1.27-alpine

# ลบ default config
RUN rm /etc/nginx/conf.d/default.conf

# Copy React build output
COPY --from=builder /app/build /usr/share/nginx/html

# nginx config สำหรับ SPA (handle client-side routing)
COPY nginx-spa.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
