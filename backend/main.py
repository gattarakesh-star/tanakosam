import os
import re
import shutil
import tempfile
import time
from typing import Any

from fastapi import BackgroundTasks, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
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
    args: dict = {}
    configured = os.getenv("COOKIES_FILE", "cookies.txt")
    candidates = [configured]
    if not os.path.isabs(configured):
        base = os.path.dirname(os.path.abspath(__file__))
        candidates.append(os.path.join(base, configured))
    for path in candidates:
        if path and os.path.exists(path):
            args["cookiefile"] = _writable_cookie_path(path)
            break
    proxy = os.getenv("PROXY") or os.getenv("YTDLP_PROXY")
    if proxy:
        args["proxy"] = proxy
    return args

EXTRACT_CACHE_TTL = 600  # 10 minutes
_extract_cache: dict[str, tuple[float, dict]] = {}

def _cache_get(url: str) -> dict | None:
    hit = _extract_cache.get(url)
    if not hit:
        return None
    ts, payload = hit
    if time.time() - ts > EXTRACT_CACHE_TTL:
        _extract_cache.pop(url, None)
        return None
    return payload

def _cache_put(url: str, payload: dict) -> None:
    if len(_extract_cache) >= 32:
        oldest = min(_extract_cache.items(), key=lambda kv: kv[1][0])[0]
        _extract_cache.pop(oldest, None)
    _extract_cache[url] = (time.time(), payload)

# Render/datacenter IPs often get YouTube player API 403s. These clients are
# less likely to demand a web PO token, so try them before yt-dlp defaults.
YOUTUBE_PLAYER_CLIENT_FALLBACKS = [
    ["android", "android_vr"],       # can yield pre-muxed format 18 with audio
    ["tv_downgraded", "tv"],         # TV clients usually do not need a web PO token
    ["web_embedded", "web"],         # last resort with PO token provider, if present
]

def _with_youtube_player_clients(opts: dict, clients: list[str]) -> dict:
    attempt = dict(opts)
    extractor_args = dict(attempt.get("extractor_args") or {})
    youtube_args = dict(extractor_args.get("youtube") or {})
    youtube_args["player_client"] = clients
    extractor_args["youtube"] = youtube_args
    attempt["extractor_args"] = extractor_args
    return attempt

def _extract_info_with_fallback(url: str, opts: dict, *, youtube_video: bool = False, do_download: bool = False, cleanup_dir: str | None = None) -> dict:
    attempts: list[dict] = [opts]
    if youtube_video:
        attempts.extend(_with_youtube_player_clients(opts, clients) for clients in YOUTUBE_PLAYER_CLIENT_FALLBACKS)

    last_error: Exception | None = None
    for attempt_opts in attempts:
        try:
            with yt_dlp.YoutubeDL(attempt_opts) as ydl:
                info = ydl.extract_info(url, download=do_download)
            if info and (info.get("url") or info.get("formats") or info.get("entries")):
                if youtube_video and not do_download and not _has_usable_media(info):
                    last_error = Exception("No usable video/audio formats returned")
                    continue
                return info
            last_error = Exception("No media data returned")
        except Exception as e:
            last_error = e
            if do_download and cleanup_dir:
                # Partial files from a failed attempt can poison the next one.
                try:
                    for name in os.listdir(cleanup_dir):
                        path = os.path.join(cleanup_dir, name)
                        if os.path.isfile(path):
                            os.remove(path)
                except Exception:
                    pass
    raise last_error or Exception("Failed to extract media")

def _estimate_size_bytes(f: dict, duration: float) -> int | None:
    tbr = f.get("tbr") or 0
    if tbr and duration:
        return int(tbr * 1000 * duration / 8)
    return None

def _is_usable_media_format(f: dict) -> bool:
    if not f.get("url"):
        return False
    ext = (f.get("ext") or "").lower()
    if ext in ("mhtml", "sb", "jpg", "webp"):
        return False
    if "storyboard" in str(f.get("format_note") or "").lower():
        return False
    has_video = f.get("vcodec") not in (None, "none")
    has_audio = f.get("acodec") not in (None, "none")
    return has_video or has_audio

def _has_usable_media(info: dict) -> bool:
    return any(_is_usable_media_format(f) for f in (info.get("formats") or [])) or _is_usable_media_format(info)

def pick_formats(info: dict) -> list[dict[str, Any]]:
    formats = info.get("formats") or []
    duration = info.get("duration") or 0
    out = []
    seen = set()

    for f in formats:
        if not _is_usable_media_format(f):
            continue
        url = f.get("url")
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
            key = ("video", int(height), ext, bool(has_audio))
            if key in seen:
                continue
            seen.add(key)
            out.append({
                "id": format_id,
                "label": label,
                "quality": quality,
                "ext": ext if ext in ["mp4", "webm", "mkv", "mov"] else "mp4",
                "url": url,
                "size": f.get("filesize") or f.get("filesize_approx") or _estimate_size_bytes(f, f.get("duration") or duration),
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
                "size": f.get("filesize") or f.get("filesize_approx") or _estimate_size_bytes(f, f.get("duration") or duration),
                "type": "audio",
                "height": 0,
                "has_audio": True,
            })

    if not out and _is_usable_media_format(info):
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
    out.sort(key=lambda x: (x.get("type") != "video", -(x.get("height") or 0), not x.get("has_audio", False)))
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
    import shutil as _shutil
    import urllib.request
    deno = _shutil.which("deno")
    try:
        import yt_dlp.version as _v
        yv = getattr(_v, "__version__", "unknown")
    except Exception:
        yv = "unknown"

    # Probe the bgutil PO token provider server on its default port.
    pot = "unreachable"
    try:
        with urllib.request.urlopen("http://127.0.0.1:4416/ping", timeout=3) as r:
            pot = "up" if r.status == 200 else f"http {r.status}"
    except Exception as ex:
        pot = f"down ({type(ex).__name__})"

    # Check that the yt-dlp PO token provider plugin module is importable.
    plugin_loaded = False
    try:
        from yt_dlp.extractor.youtube.pot.provider import PoTokenProvider  # noqa: F401
        plugin_loaded = True
    except Exception:
        pass

    return {
        "ok": True,
        "cookiesLoaded": bool(cookies_args().get("cookiefile")),
        "proxySet": bool(os.getenv("PROXY") or os.getenv("YTDLP_PROXY")),
        "yt_dlp": yv,
        "deno": bool(deno),
        "potProvider": pot,
        "potPluginLoaded": plugin_loaded,
    }

@app.get("/api/debug/formats")
def debug_formats(url: str = ""):
    """TEMPORARY: raw yt-dlp format diagnostics for a single video URL."""
    if not url or not is_supported(url):
        raise HTTPException(status_code=400, detail="valid url required")
    base_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
        "format": "all",
        "js_runtimes": {"deno": {}},
        "remote_components": ["ejs:github"],
        **cookies_args(),
    }
    attempts = [("default", base_opts)]
    if "youtube.com/watch" in url.lower() or "youtu.be/" in url.lower():
        attempts.extend(
            ("+".join(clients), _with_youtube_player_clients(base_opts, clients))
            for clients in YOUTUBE_PLAYER_CLIENT_FALLBACKS
        )

    results = []
    for name, opts in attempts:
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(url, download=False)
            rows = []
            for f in (info.get("formats") or []):
                u = f.get("url") or ""
                rows.append({
                    "id": f.get("format_id"),
                    "ext": f.get("ext"),
                    "protocol": f.get("protocol"),
                    "note": f.get("format_note"),
                    "vcodec": f.get("vcodec"),
                    "acodec": f.get("acodec"),
                    "height": f.get("height"),
                    "fps": f.get("fps"),
                    "tbr": f.get("tbr"),
                    "url_present": bool(u),
                    "url_len": len(u),
                    "url_prefix": u[:120],
                    "usable": _is_usable_media_format(f),
                })
            top = {
                "url_present": bool(info.get("url")),
                "ext": info.get("ext"),
                "protocol": info.get("protocol"),
                "note": info.get("format_note"),
                "vcodec": info.get("vcodec"),
                "acodec": info.get("acodec"),
                "height": info.get("height"),
                "usable": _is_usable_media_format(info),
            }
            results.append({
                "attempt": name,
                "title": info.get("title"),
                "count": len(rows),
                "top_level": top,
                "formats": rows[:30],
            })
        except Exception as e:
            msg = re.sub(r"\x1b\[[0-9;]*m", "", str(e))
            results.append({"attempt": name, "error": msg[:400]})
    return {"url": url, "results": results}

@app.post("/api/extract")
def extract(req: ExtractRequest):
    url = req.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="URL is required")
    if not is_supported(url):
        raise HTTPException(status_code=400, detail="Unsupported URL. Use YouTube, Instagram, X/Twitter, or Facebook links.")

    is_playlist_page = "youtube.com/playlist?" in url.lower() or bool(re.search(r"[?&]list=RD[\w-]+", url))
    if is_playlist_page:
        m = re.search(r"[?&]list=([\w-]+)", url)
        list_id = m.group(1) if m else ""
        if list_id.startswith("RD"):
            # RD mixes are unviewable as /playlist?list=; keep original URL form.
            pass
        elif m:
            url = f"https://www.youtube.com/playlist?list={m.group(1)}"

    cached = _cache_get(url)
    if cached:
        return cached

    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": not is_playlist_page,
        # We list available formats ourselves; avoid yt-dlp's default selector
        # failing on sessions where only some formats are usable.
        "format": "all",
        "format_sort": ["res:1080", "fps", "codec:h264"],
        "js_runtimes": {"deno": {}},
        "remote_components": ["ejs:github"],
        **cookies_args(),
    }
    if is_playlist_page:
        ydl_opts["extract_flat"] = True
        ydl_opts["playlistend"] = 50
        # IMPORTANT: do NOT skip authcheck for mixes/RD playlists; webpage session sets required consent cookies.

    youtube_video = ("youtube.com/watch" in url.lower() or "youtu.be/" in url.lower())
    try:
        info = _extract_info_with_fallback(url, ydl_opts, youtube_video=youtube_video)
    except Exception as e:
        msg = re.sub(r"\x1b\[[0-9;]*m", "", str(e))
        if is_playlist_page and ("403" in msg or "Unable to download API page" in msg):
            retry_opts = {**ydl_opts}
            retry_opts.pop("extractor_args", None)
            retry_opts["extract_flat"] = True
            # Force full session: webpage first, then API with consent cookies.
            retry_opts["extractor_args"] = {"youtubetab": {"skip": []}}
            try:
                info = _extract_info_with_fallback(url, retry_opts, youtube_video=False)
            except Exception as e2:
                msg2 = re.sub(r"\x1b\[[0-9;]*m", "", str(e2))
                raise HTTPException(status_code=400, detail=msg2[:300] or "Failed to extract media")
        else:
            raise HTTPException(status_code=400, detail=msg[:300] or "Failed to extract media")

    if not info:
        raise HTTPException(status_code=404, detail="No media found")

    if info.get("_type") == "playlist" or (is_playlist_page and "entries" in info):
        entries = []
        for e in (info.get("entries") or []):
            if not e:
                continue
            vid = e.get("id") or ""
            raw = e.get("url") or ""
            if raw.startswith("http"):
                entry_url = raw
            elif vid:
                entry_url = f"https://www.youtube.com/watch?v={vid}"
            elif raw:
                entry_url = f"https://www.youtube.com/watch?v={raw}"
            else:
                entry_url = e.get("webpage_url") or ""
            thumb = e.get("thumbnail")
            thumbs = e.get("thumbnails") or []
            if not thumb and thumbs:
                thumb = thumbs[-1].get("url")
            entries.append({
                "id": str(vid or len(entries)),
                "title": e.get("title") or "Untitled",
                "url": entry_url,
                "thumbnail": thumb,
                "duration": e.get("duration"),
                "author": e.get("uploader") or e.get("channel"),
            })
        if not entries:
            raise HTTPException(status_code=400, detail="Playlist found but no entries could be extracted. Try again or use a different playlist.")
        response = {
            "type": "playlist",
            "title": info.get("title") or "Playlist",
            "thumbnail": info.get("thumbnail"),
            "platform": info.get("extractor_key") or info.get("extractor") or "YouTube",
            "author": info.get("uploader") or info.get("channel"),
            "sourceUrl": url,
            "entries": entries,
        }
        _cache_put(url, response)
        return response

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


    response = {
        "title": info.get("title"),
        "thumbnail": info.get("thumbnail"),
        "platform": info.get("extractor_key") or info.get("extractor"),
        "duration": info.get("duration"),
        "author": info.get("uploader") or info.get("channel"),
        "sourceUrl": url,
        "formats": formats,
    }
    _cache_put(url, response)
    return response

def _cleanup_path(path: str):
    try:
        if os.path.isdir(path):
            shutil.rmtree(path, ignore_errors=True)
        elif os.path.exists(path):
            os.remove(path)
    except Exception:
        pass

@app.get("/api/download")
def download(background_tasks: BackgroundTasks, url: str = "", title: str = "video", ext: str = "mp4", source: str = "", format_id: str = "", mode: str = "video"):
    # Server-side merged download when source (original page URL) is provided.
    if source:
        if not is_supported(source):
            raise HTTPException(status_code=400, detail="Unsupported source URL")
        tmpdir = tempfile.mkdtemp(prefix="dl-")
        outtmpl = os.path.join(tmpdir, "%(title).80s.%(ext)s")
        fmt = "bv*+ba/best"
        ydl_opts_extra = {}
        if mode == "audio" or format_id == "bestaudio":
            fmt = "bestaudio/best"
            ydl_opts_extra = {
                "postprocessors": [{
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "192",
                }],
            }
        elif format_id:
            m = re.match(r"^(\d{3,4})p?$", format_id)
            if m:
                h = m.group(1)
                fmt = f"bv*[height<={h}]+ba/b[height<={h}]/bv*+ba/best"
            elif format_id not in ("direct", "default", "best"):
                fmt = f"{format_id}+bestaudio/{format_id}/bv*+ba/best"
        ydl_opts = {
            "quiet": True,
            "no_warnings": True,
            "noplaylist": True,
            "format": fmt,
            "merge_output_format": "mp4",
            "outtmpl": outtmpl,
            "concurrent_fragment_downloads": 4,
            "js_runtimes": {"deno": {}},
            "remote_components": ["ejs:github"],
            **cookies_args(),
            **ydl_opts_extra,
        }
        try:
            youtube_video = ("youtube.com/watch" in source.lower() or "youtu.be/" in source.lower())
            info = _extract_info_with_fallback(
                source, ydl_opts, youtube_video=youtube_video, do_download=True, cleanup_dir=tmpdir
            )
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                filename = ydl.prepare_filename(info)
            # merge_output_format may change ext
            base, _ = os.path.splitext(filename)
            mp4_candidate = base + ".mp4"
            if os.path.exists(mp4_candidate):
                filename = mp4_candidate
        except Exception as e:
            _cleanup_path(tmpdir)
            msg = re.sub(r"\x1b\[[0-9;]*m", "", str(e))
            raise HTTPException(status_code=400, detail=msg[:300] or "Download failed")

        if not os.path.exists(filename):
            # pick any file in tmpdir
            files = [os.path.join(tmpdir, f) for f in os.listdir(tmpdir)]
            files = [f for f in files if os.path.isfile(f)]
            if not files:
                _cleanup_path(tmpdir)
                raise HTTPException(status_code=500, detail="Download failed: file not created")
            filename = max(files, key=os.path.getsize)

        background_tasks.add_task(_cleanup_path, tmpdir)
        download_name = os.path.basename(filename)
        return FileResponse(filename, filename=download_name, media_type="application/octet-stream")

    if not url:
        raise HTTPException(status_code=400, detail="url is required")
    if not url.startswith("http://") and not url.startswith("https://"):
        raise HTTPException(status_code=400, detail="Invalid URL")
    return RedirectResponse(url=url, status_code=302)
