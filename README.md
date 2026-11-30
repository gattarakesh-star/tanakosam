# Tanakosam

Clean web downloader for **YouTube, Instagram, X/Twitter, and Facebook**.

## Deploy frontend (Vercel)

1. Import this repo into Vercel.
2. Framework preset: **Next.js** (auto-detected).
3. Deploy.

## Backend (required for extraction)

Vercel hosts the frontend only. Media extraction/download needs a backend running `yt-dlp` + `ffmpeg`.

### Deploy backend on Render

1. Create a new **Web Service** from this repo.
2. Root directory: `backend`
3. Build command: `pip install -r requirements.txt`
4. Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`
5. Add env var if needed: `COOKIES_FILE=cookies.txt` (optional, for YouTube age/region/login-gated videos)

### YouTube cookies (optional)

If YouTube extraction fails, export your browser cookies as `cookies.txt` and provide it to the backend via `COOKIES_FILE`. Do **not** commit cookies to git.

## Configure

Open the deployed site → **Settings** → paste your backend URL (e.g. `https://your-backend.onrender.com`) → Save.
