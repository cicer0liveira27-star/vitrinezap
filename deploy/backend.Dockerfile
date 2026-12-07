FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 TZ=America/Recife
WORKDIR /app
COPY backend/requirements.txt /tmp/requirements.txt
# Remove pacotes que só existem/servem no Emergent ou em testes
RUN grep -viE '^(emergentintegrations|pytest|pytest-xdist|black|isort|flake8|mypy|jq|pandas|numpy|typer)([=<> ]|$)' /tmp/requirements.txt > /tmp/req.txt \
 && pip install --no-cache-dir -r /tmp/req.txt segno
COPY backend/ /app/
RUN rm -f /app/.env
EXPOSE 8001
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8001", "--proxy-headers", "--forwarded-allow-ips", "*"]
