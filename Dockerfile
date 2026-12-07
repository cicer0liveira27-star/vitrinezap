# GestorBarber: site (React) + sistema (FastAPI) num único serviço. Um serviço por barbearia.
# Usado pelo Render (render.yaml); também roda em qualquer servidor com Docker.

# 1) Compila o site
FROM node:20-alpine AS site
WORKDIR /app
COPY frontend/package.json frontend/yarn.lock* ./
# Pacotes do editor visual do Emergent não são necessários (nem existem) fora dele
RUN node -e "const fs=require('fs');const p=require('./package.json');for(const g of ['dependencies','devDependencies'])for(const k of Object.keys(p[g]||{}))if(k.startsWith('@emergentbase/'))delete p[g][k];fs.writeFileSync('package.json',JSON.stringify(p,null,2))" \
 && yarn install --network-timeout 600000
COPY frontend/ ./
COPY deploy/limpar-index.js /tmp/limpar-index.js
RUN rm -f .env .env.local && node /tmp/limpar-index.js public/index.html
# API no mesmo endereço do site (https://dominio/api)
ENV REACT_APP_BACKEND_URL="" GENERATE_SOURCEMAP=false CI=false DISABLE_ESLINT_PLUGIN=true NODE_OPTIONS=--max-old-space-size=2048
RUN printf 'REACT_APP_BACKEND_URL=\n' > .env.production.local && yarn build

# 2) Sistema
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 TZ=America/Recife PORT=8001
WORKDIR /app
COPY backend/requirements.txt /tmp/requirements.txt
RUN grep -viE '^(emergentintegrations|pytest|pytest-xdist|black|isort|flake8|mypy|jq|pandas|numpy|typer)([=<> ]|$)' /tmp/requirements.txt > /tmp/req.txt \
 && pip install --no-cache-dir -r /tmp/req.txt segno dnspython tzdata
COPY backend/ /app/
RUN rm -f /app/.env
COPY --from=site /app/build /app/static_site
EXPOSE 8001
CMD ["sh", "-c", "uvicorn server:app --host 0.0.0.0 --port ${PORT:-8001} --proxy-headers --forwarded-allow-ips '*'"]
