FROM python:3.11-slim-bookworm
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 libgomp1 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt
RUN useradd --create-home --uid 10001 ocr
COPY server.py ./
USER ocr
ENV OCR_HOST=0.0.0.0 OCR_PORT=8866 PYTHONUNBUFFERED=1
EXPOSE 8866
CMD ["python", "server.py", "--warmup"]
