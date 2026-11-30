# Tanakosam

Clean web downloader for **YouTube, Instagram, X/Twitter, and Facebook**.

## Vercel (frontend)

1. Import this repo into Vercel as a **Next.js** project.
2. Deploy. 

### Zero-config for users

Deploy the backend once, then set this in Vercel → Project Settings → Environment Variables:

- `NEXT_PUBLIC_BACKEND_URL` = `https://your-backend.onrender.com`

Redeploy. Users can then just paste a link and download - no settings needed.

## Backend (required for extraction)

Vercel cannot run `yt-dlp`/`ffmpeg`. Deploy the included `backend/` separately.

### Render (easy)

- Use `render.yaml` in this repo, or create a Web Service with:
  - Root directory: `backend`
  - Build: `pip install -r requirements.txt`
  - Start: `uvicorn main:app --host 0.0.0.0 --port $PORT`
- Optional env: `COOKIES_FILE=cookies.txt`

### YouTube cookies

If YouTube extraction fails, provide `cookies.txt` to the backend (secret file/mount) and set `COOKIES_FILE`. Do **not** commit cookies.
