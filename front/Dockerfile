# 1. Build the React app.
FROM node:24-bookworm-slim AS build
WORKDIR /app
# Installed before copying the code, so that a code change does not reinstall everything.
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2. Serve the built files with nginx, which also forwards /api to the API container.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
