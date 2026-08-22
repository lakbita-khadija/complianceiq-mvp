# ComplianceIQ Frontend.
#
# Two stages so the served image carries only static assets — no Node,
# no npm, no source. The build stage needs the whole toolchain; the
# runtime stage needs a web server and nothing else.

FROM node:22-alpine AS builder

WORKDIR /build

# Vite reads VITE_* at BUILD time and inlines the values into the
# bundle, so these are build args rather than runtime environment. They
# must therefore be URLs the BROWSER can reach — a Docker service name
# like `http://core:8000` resolves inside the network, not in the user's
# browser, and would fail every request.
ARG VITE_API_BASE_URL=http://localhost:8000
ARG VITE_AI_API_BASE_URL=http://localhost:8100
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
ENV VITE_AI_API_BASE_URL=$VITE_AI_API_BASE_URL

# Manifest first so `npm ci` is cached and a source-only change does not
# reinstall every dependency.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build


FROM nginx:1.27-alpine AS runtime

COPY --from=builder /build/dist /usr/share/nginx/html

# The app is a single-page application: React Router owns the paths, so
# every unknown URL must return index.html rather than nginx's 404, or a
# hard refresh on /findings breaks. Static assets are content-hashed by
# Vite and safe to cache forever; index.html never is, or a deploy would
# not reach anyone still holding the old one.
RUN printf '%s\n' \
    'server {' \
    '  listen 80;' \
    '  root /usr/share/nginx/html;' \
    '  index index.html;' \
    '  location /assets/ {' \
    '    expires 1y;' \
    '    add_header Cache-Control "public, immutable";' \
    '  }' \
    '  location / {' \
    '    try_files $uri $uri/ /index.html;' \
    '    add_header Cache-Control "no-cache";' \
    '  }' \
    '}' > /etc/nginx/conf.d/default.conf

EXPOSE 80
