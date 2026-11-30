FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg curl unzip ca-certificates aria2 git gnupg \
    build-essential python3 pkg-config libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev \
    && rm -rf /var/lib/apt/lists/*
# Node.js 22 for bgutil PO token provider server
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*
# yt-dlp uses an external JS runtime for YouTube challenges.
RUN curl -fsSL https://deno.land/install.sh | DENO_INSTALL=/usr/local sh
# bgutil PO token provider server (helps with YouTube player 403s on datacenter IPs)
RUN git clone --depth 1 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /opt/pot-provider \
    && cd /opt/pot-provider/server \
    && npm ci \
    && npx tsc
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8000
CMD ["sh", "-c", "cd /opt/pot-provider/server && node build/main.js & cd /app && sleep 2 && uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
