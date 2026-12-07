# 1) Compila o site (React)
FROM node:20-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/yarn.lock* ./
# Pacotes do editor visual do Emergent não são necessários fora dele
RUN node -e "const fs=require('fs');const p=require('./package.json');for(const k of Object.keys(p.devDependencies||{}))if(k.startsWith('@emergentbase/'))delete p.devDependencies[k];fs.writeFileSync('package.json',JSON.stringify(p,null,2))" \
 && yarn install --network-timeout 600000
COPY frontend/ ./
COPY deploy/limpar-index.js /tmp/limpar-index.js
RUN rm -f .env .env.local && node /tmp/limpar-index.js public/index.html
# API no mesmo endereço do site (https://dominio/api)
ENV REACT_APP_BACKEND_URL="" GENERATE_SOURCEMAP=false CI=false DISABLE_ESLINT_PLUGIN=true NODE_OPTIONS=--max-old-space-size=1536
RUN printf 'REACT_APP_BACKEND_URL=\n' > .env.production.local && yarn build

# 2) Servidor web com HTTPS automático
FROM caddy:2-alpine
COPY --from=build /app/build /srv
COPY deploy/Caddyfile /etc/caddy/Caddyfile
