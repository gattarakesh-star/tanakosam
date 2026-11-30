import os
import re
import shutil
import tempfile
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import yt_dlp

app = FastAPI(title="Tanakosam Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

SUPPORTED_DOMAINS = [
    "youtube.com", "youtu.be", "m.youtube.com",
    "instagram.com", "www.instagram.com",
    "twitter.com", "x.com", "mobile.twitter.com",
    "facebook.com", "m.facebook.com", "fb.watch", "www.facebook.com",
]

class ExtractRequest(BaseModel):
    url: str

def is_supported(url: str) -> bool:
    return any(d in url.lower() for d in SUPPORTED_DOMAINS)

def _writable_cookie_path(path: str) -> str:
    """yt-dlp may try to update cookies; copy read-only secret files to /tmp."""
    if os.access(path, os.W_OK):
        return path
    tmp_path = os.path.join(tempfile.gettempdir(), "yt_cookies.txt")
    try:
        shutil.copyfile(path, tmp_path)
        os.chmod(tmp_path, 0o600)
        return tmp_path
    except Exception:
        return path

def cookies_args() -> dict:
    configured = os.getenv("COOKIES_FILE", "cookies.txt")
    candidates = [configured]
    if not os.path.isabs(configured):
        base = os.path.dirname(os.path.abspath(__file__))
        candidates.append(os.path.join(base, configured))
    for path in candidates:
        if path and os.path.exists(path):
            return {"cookiefile": _writable_cookie_path(path)}
    return {}

def pick_formats(info: dict) -> list[dict[str, Any]]:
    formats = info.get("formats") or []
    out = []
    seen = set()

    for f in formats:
        url = f.get("url")
        if not url:
            continue
        vcodec = f.get("vcodec")
        acodec = f.get("acodec")
        ext = (f.get("ext") or "mp4").lower()
        height = f.get("height") or 0
        format_id = str(f.get("format_id") or f.get("format") or len(out))
        has_video = vcodec not in (None, "none")
        has_audio = acodec not in (None, "none")

        if has_video:
            label = f"{height}p" if height else (f.get("format_note") or f.get("resolution") or "Video")
            quality = f"{height}p" if height else label
            key = ("video", int(height), ext, format_id)
            if key in seen:
                continue
            seen.add(key)
            out.append({
                "id": format_id,
                "label": label,
                "quality": quality,
                "ext": ext if ext in ["mp4", "webm", "mkv", "mov"] else "mp4",
                "url": url,
                "size": f.get("filesize") or f.get("filesize_approx"),
                "type": "video",
                "height": int(height),
                "has_audio": has_audio,
            })
        elif has_audio:
            abr = f.get("abr") or 0
            label = f"Audio {int(abr)}kbps" if abr else "Audio"
            key = ("audio", int(abr), ext)
            if key in seen:
                continue
            seen.add(key)
            out.append({
                "id": format_id,
                "label": label,
                "quality": label,
                "ext": "mp3" if ext == "mp3" else ext,
                "url": url,
                "size": f.get("filesize") or f.get("filesize_approx"),
                "type": "audio",
                "height": 0,
                "has_audio": True,
            })

    if not out and info.get("url"):
        out.append({
            "id": "direct",
            "label": info.get("format_note") or info.get("resolution") or "Video",
            "quality": info.get("format_note") or "Video",
            "ext": info.get("ext") or "mp4",
            "url": info["url"],
            "size": info.get("filesize") or info.get("filesize_approx"),
            "type": "video",
            "height": info.get("height") or 0,
            "has_audio": True,
        })

    # Prefer combined video+audio, then video, then audio
    out.sort(key=lambda x: (x.get("type") != "video", not x.get("has_audio", False), -(x.get("height") or 0)))
    dedup = []
    seen2 = set()
    for f in out:
        k = (f["label"], f["ext"], f["type"])
        if k in seen2:
            continue
        seen2.add(k)
        clean = {k2: v2 for k2, v2 in f.items() if k2 not in ("height", "has_audio")}
        dedup.append(clean)
    return dedup[:12]


@app.get("/health")
def health():
    return {"ok": True, "cookiesLoaded": bool(cookies_args().get("cookiefile"))}

@app.post("/api/extract")
def extract(req: ExtractRequest):
    url = req.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")
    if not is_supported(url):
        raise HTTPException(status_code=400, detail="Unsupported URL. Use YouTube, Instagram, X/Twitter, or Facebook links.")

    base_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
        **cookies_args(),
    }
    format_attempts = ["bv*+ba/b", "bestvideo+bestaudio/best", "best"]
    last_err = None
    info = None
    for fmt in format_attempts:
        ydl_opts = {**base_opts, "format": fmt, "merge_output_format": "mp4"}
        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=False)
                if info:
                    break
        except Exception as e:
            last_err = e
            msg = str(e)
            if "Requested format is not available" not in msg and "No video formats found" not in msg:
                msg = re.sub(r"\x1b\[[0-9;]*m", "", msg)
                raise HTTPException(status_code=400, detail=msg[:300] or "Failed to extract media")
    if not info:
        msg = str(last_err) if last_err else "Failed to extract media"
        msg = re.sub(r"\x1b\[[0-9;]*m", "", msg)
        raise HTTPException(status_code=400, detail=msg[:300] or "Failed to extract media")

    if not info:
        raise HTTPException(status_code=404, detail="No media found")

    formats = pick_formats(info)
    # If yt-dlp gives a single direct url
    if not formats and info.get("url"):
        formats = [{
            "id": "direct",
            "label": info.get("format_note") or "Default",
            "quality": info.get("format_note") or "Default",
            "ext": info.get("ext") or "mp4",
            "url": info["url"],
            "size": info.get("filesize") or info.get("filesize_approx"),
            "type": "video",
        }]

    return {
        "title": info.get("title"),
        "thumbnail": info.get("thumbnail"),
        "platform": info.get("extractor_key") or info.get("extractor"),
        "duration": info.get("duration"),
        "author": info.get("uploader") or info.get("channel"),
        "sourceUrl": url,
        "formats": formats,
    }

@app.get("/api/download")
def download(url: str, title: str = "video", ext: str = "mp4"):
    if not url:
        raise HTTPException(status_code=400, detail="url is required")
    # Simple redirect/proxy behavior: for direct URLs, redirect. For safety, only allow http(s).
    if not url.startswith("http://") and not url.startswith("https://"):
        raise HTTPException(status_code=400, detail="Invalid URL")
    # Stream through backend to avoid CORS/download issues
    import urllib.request
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        resp = urllib.request.urlopen(req, timeout=30)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Download failed: {str(e)[:200]}")

    filename = re.sub(r"[^a-zA-Z0-9._-]+", "_", title).strip("._") or "video"
    ext = re.sub(r"[^a-zA-Z0-9]+", "", ext) or "mp4"
    headers = {
        "Content-Disposition": f'attachment; filename="{filename}.{ext}"'
    }
    content_type = resp.headers.get("Content-Type", "application/octet-stream")
    return StreamingResponse(resp, media_type=content_type, headers=headers)
