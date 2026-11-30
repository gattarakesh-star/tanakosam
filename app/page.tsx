"use client";

import { useEffect, useMemo, useState } from "react";

type Format = {
  id: string;
  label: string;
  ext?: string;
  url: string;
  quality?: string;
  size?: string | number;
  type?: "video" | "audio" | "image";
};

type ExtractResult = {
  title?: string;
  thumbnail?: string;
  platform?: string;
  duration?: string | number;
  author?: string;
  formats: Format[];
  sourceUrl: string;
};

type PlaylistEntry = {
  id: string;
  title: string;
  url: string;
  thumbnail?: string;
  duration?: string | number;
  author?: string;
};

type PlaylistResult = {
  type: "playlist";
  title?: string;
  thumbnail?: string;
  platform?: string;
  author?: string;
  sourceUrl: string;
  entries: PlaylistEntry[];
};

const STORAGE_KEY = "tanakosam_backend_url";

function detectPlatform(url: string): string {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, "").toLowerCase();
    if (h.includes("youtube.com") || h === "youtu.be") return "YouTube";
    if (h.includes("instagram.com")) return "Instagram";
    if (h.includes("twitter.com") || h.includes("x.com")) return "X / Twitter";
    if (h.includes("facebook.com") || h.includes("fb.watch")) return "Facebook";
    return "Link";
  } catch {
    return "Link";
  }
}

function isSupportedUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, "").toLowerCase();
    return [
      "youtube.com", "m.youtube.com", "youtu.be",
      "instagram.com", "twitter.com", "x.com", "mobile.twitter.com",
      "facebook.com", "fb.watch", "m.facebook.com",
    ].some(d => h === d || h.endsWith("." + d));
  } catch {
    return false;
  }
}

function normalizeBackendUrl(input: string): string {
  return input.trim().replace(/\/+$/, "");
}

function formatBytes(size?: string | number): string {
  if (size === undefined || size === null || size === "") return "";
  if (typeof size === "string") {
    if (/kb|mb|gb/i.test(size)) return size;
    const n = Number(size);
    if (!Number.isFinite(n)) return size;
    size = n;
  }
  if (!size || size <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let v = size;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function formatDuration(duration?: string | number): string {
  if (duration === undefined || duration === null || duration === "") return "";
  const n = typeof duration === "string" ? Number(duration) : duration;
  if (!Number.isFinite(n) || n < 0) return "";
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const s = Math.floor(n % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function pickBestFormat(formats: Format[]): Format | null {
  if (!formats.length) return null;
  const video = formats.filter(f => f.type !== "audio" && f.type !== "image");
  const list = video.length ? video : formats;
  const score = (f: Format) => {
    const m = (f.quality || f.label || "").match(/(\d{3,4})p?/i);
    return m ? parseInt(m[1], 10) : 0;
  };
  return [...list].sort((a, b) => score(b) - score(a))[0];
}

async function extractMedia(backendUrl: string, url: string): Promise<ExtractResult | PlaylistResult> {
  const endpoint = `${normalizeBackendUrl(backendUrl)}/api/extract`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || data?.detail || data?.message || `Extraction failed (${res.status})`);
  }

  if (data.type === "playlist" && Array.isArray(data.entries)) {
    return {
      type: "playlist",
      title: data.title,
      thumbnail: data.thumbnail,
      platform: data.platform,
      author: data.author,
      sourceUrl: data.sourceUrl || url,
      entries: data.entries.map((e: any, i: number) => ({
        id: String(e.id || i),
        title: e.title || `Item ${i + 1}`,
        url: e.url || "",
        thumbnail: e.thumbnail,
        duration: e.duration,
        author: e.author,
      })).filter((e: PlaylistEntry) => e.url),
    };
  }

  const rawFormats: any[] = data.formats || data.items?.[0]?.qualities || data.items || [];
  const formats: Format[] = rawFormats.map((f: any, i: number) => {
    const urlVal = f.url || f.direct_url || f.downloadUrl || "";
    const label = f.label || f.quality || f.resolution || (f.height ? `${f.height}p` : f.ext || `Format ${i + 1}`);
    return {
      id: String(f.id || f.format_id || i),
      label,
      ext: f.ext || f.extension || (f.type === "audio" ? "mp3" : "mp4"),
      url: urlVal,
      quality: f.quality || label,
      size: f.size || f.filesize || f.fileSize || f.filesize_approx,
      type: f.type || (f.ext === "mp3" || f.acodec && f.vcodec === "none" ? "audio" : "video"),
    };
  }).filter(f => f.url);

  if (!formats.length && (data.downloadUrl || data.url || data.download_url)) {
    formats.push({
      id: "default",
      label: data.quality || "Default",
      url: data.downloadUrl || data.url || data.download_url,
      ext: data.ext || "mp4",
      type: "video",
    });
  }

  return {
    title: data.title || data.metadata?.title || data.items?.[0]?.title,
    thumbnail: data.thumbnail || data.thumbnailUrl || data.metadata?.thumbnailUrl || data.items?.[0]?.thumbnailUrl,
    platform: data.platform || data.metadata?.platform,
    duration: data.duration || data.metadata?.durationSeconds,
    author: data.author || data.uploader || data.metadata?.author,
    formats,
    sourceUrl: url,
  };
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [backendUrl, setBackendUrl] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ExtractResult | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistResult | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [downloadMode, setDownloadMode] = useState<"video" | "audio" | "thumbnail">("video");

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY) || process.env.NEXT_PUBLIC_BACKEND_URL || "https://tanakosam-backend.onrender.com";
    if (saved) setBackendUrl(saved);
  }, []);

  const platform = useMemo(() => detectPlatform(url), [url]);
  const visibleFormats = useMemo(() => {
    if (!result) return [];
    if (downloadMode === "audio") return result.formats.filter(f => f.type === "audio");
    if (downloadMode === "thumbnail") return [];
    return result.formats.filter(f => f.type !== "audio");
  }, [result, downloadMode]);

  const selectedFormat = useMemo(
    () => visibleFormats.find(f => f.id === selected) || null,
    [visibleFormats, selected]
  );

  useEffect(() => {
    if (downloadMode === "thumbnail") { setSelected(""); return; }
    if (!visibleFormats.length) { setSelected(""); return; }
    if (!visibleFormats.some(f => f.id === selected)) {
      const best = pickBestFormat(visibleFormats);
      setSelected(best?.id || visibleFormats[0].id);
    }
  }, [downloadMode, visibleFormats]);

  const saveBackend = () => {
    const v = normalizeBackendUrl(backendUrl);
    setBackendUrl(v);
    localStorage.setItem(STORAGE_KEY, v);
    setShowSettings(false);
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) setUrl(text.trim());
    } catch {}
  };

  const onExtract = async () => {
    const trimmed = url.trim();
    if (!trimmed) return setError("Paste a video link first.");
    if (!isSupportedUrl(trimmed)) return setError("Please paste a valid YouTube, Instagram, X/Twitter, or Facebook link.");
    if (!normalizeBackendUrl(backendUrl)) {
      setError("Set your backend URL in Settings first.");
      setShowSettings(true);
      return;
    }
    setError("");
    setLoading(true);
    setResult(null);
    setPlaylist(null);
    setSelected("");
    setDownloadMode("video");
    try {
      const data = await extractMedia(backendUrl, trimmed);
      if ("type" in data && data.type === "playlist") {
        if (!data.entries.length) throw new Error("No playlist entries found.");
        setPlaylist(data);
      } else {
        const r = data as ExtractResult;
        if (!r.formats.length) throw new Error("No downloadable formats found for this link.");
        setResult(r);
        const best = pickBestFormat(r.formats);
        if (best) setSelected(best.id);
      }
    } catch (e: any) {
      setError(e?.message || "Failed to fetch media. Check the link or backend.");
    } finally {
      setLoading(false);
    }
  };

  const onSelectPlaylistEntry = async (entryUrl: string) => {
    setUrl(entryUrl);
    setPlaylist(null);
    setResult(null);
    setError("");
    setLoading(true);
    try {
      const data = await extractMedia(backendUrl, entryUrl);
      if ("type" in data && data.type === "playlist") {
        setPlaylist(data);
      } else {
        const r = data as ExtractResult;
        if (!r.formats.length) throw new Error("No downloadable formats found for this link.");
        setResult(r);
        const best = pickBestFormat(r.formats);
        if (best) setSelected(best.id);
      }
    } catch (e: any) {
      setError(e?.message || "Failed to fetch media. Check the link or backend.");
    } finally {
      setLoading(false);
    }
  };

  const onDownload = () => {
    if (downloadMode === "thumbnail") {
      if (!result?.thumbnail) return;
      const a = document.createElement("a");
      a.href = result.thumbnail;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.download = "";
      document.body.appendChild(a);
      a.click();
      a.remove();
      return;
    }
    if (!selectedFormat?.url) return;
    const base = normalizeBackendUrl(backendUrl);
    const title = (result?.title || "video").slice(0, 80);
    const ext = downloadMode === "audio" ? "mp3" : (selectedFormat.ext || "mp4");
    const formatId = selectedFormat.quality || selectedFormat.label || selectedFormat.id;
    const source = result?.sourceUrl || url;
    const href = base
      ? `${base}/api/download?source=${encodeURIComponent(source)}&format_id=${encodeURIComponent(formatId)}&title=${encodeURIComponent(title)}&ext=${encodeURIComponent(ext)}&mode=${encodeURIComponent(downloadMode)}`
      : selectedFormat.url;
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <main className="min-h-screen px-4 py-8 md:py-14">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8 flex items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1 text-xs text-muted">
              <span className="h-2 w-2 rounded-full bg-accent" />
              Fast • Clean • No ads
            </div>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight md:text-5xl">
              Tanako<span className="text-accent">sam</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm text-muted md:text-base">
              Download videos from YouTube, Instagram, X/Twitter, and Facebook. Paste a link, pick quality, download.
            </p>
          </div>
          <button
            onClick={() => setShowSettings(v => !v)}
            className="rounded-xl border border-border bg-card px-4 py-2 text-sm text-muted hover:text-text hover:border-accent/40 transition"
          >
            Settings
          </button>
        </header>

        {showSettings && (
          <section className="mb-6 rounded-2xl border border-border bg-card p-5 shadow-glow">
            <h2 className="text-sm font-medium">Backend URL</h2>
            <p className="mt-1 text-xs text-muted">
              Media extraction runs on a backend (FastAPI + yt-dlp). The site owner can set <code className="text-accent2">NEXT_PUBLIC_BACKEND_URL</code> in Vercel, or you can paste a backend URL here.
            </p>
            <a href="https://render.com/deploy" target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs text-accent2 hover:underline">
              Deploy backend on Render →
            </a>
            <div className="mt-3 flex flex-col gap-3 sm:flex-row">
              <input
                value={backendUrl}
                onChange={e => setBackendUrl(e.target.value)}
                placeholder="https://your-backend.onrender.com"
                className="w-full rounded-xl border border-border bg-bg px-4 py-3 text-sm outline-none focus:border-accent/60"
              />
              <button onClick={saveBackend} className="rounded-xl bg-accent px-5 py-3 text-sm font-medium text-white hover:opacity-90 transition">
                Save
              </button>
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-border bg-card/80 p-5 md:p-6 backdrop-blur">
          <label className="text-sm text-muted">Video URL</label>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row">
            <input
              value={url}
              onChange={e => setUrl(e.target.value)}
              onKeyDown={e => e.key === "Enter" && onExtract()}
              placeholder="Paste YouTube, Instagram, or X link..."
              className="w-full rounded-xl border border-border bg-bg px-4 py-3.5 text-sm outline-none focus:border-accent/60"
            />
            <button onClick={pasteFromClipboard} className="rounded-xl border border-border bg-card2 px-4 py-3.5 text-sm text-muted hover:text-text transition sm:w-auto">
              Paste
            </button>
            <button
              onClick={onExtract}
              disabled={loading}
              className="rounded-xl bg-accent px-6 py-3.5 text-sm font-medium text-white hover:opacity-90 transition disabled:opacity-60 sm:w-auto"
            >
              {loading ? "Fetching..." : "Fetch"}
            </button>
          </div>

          <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">
            {["YouTube", "Instagram", "X / Twitter", "Facebook"].map(p => (
              <span key={p} className={`rounded-full border px-3 py-1 ${platform === p ? "border-accent/50 text-accent2 bg-accent/10" : "border-border bg-bg/40"}`}>
                {p}
              </span>
            ))}
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}
        </section>

        {playlist && (
          <section className="mt-6 rounded-2xl border border-border bg-card p-5 md:p-6">
            <div className="flex flex-col gap-4 sm:flex-row">
              {playlist.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={playlist.thumbnail} alt="" className="h-44 w-full rounded-xl object-cover sm:w-72 bg-bg" />
              ) : (
                <div className="h-44 w-full rounded-xl bg-bg sm:w-72" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs text-accent2">{playlist.platform || "Playlist"}</div>
                <h2 className="mt-1 text-lg font-medium leading-snug break-words">{playlist.title || "Playlist"}</h2>
                {playlist.author && <p className="mt-1 text-sm text-muted">{playlist.author}</p>}
                <p className="mt-2 text-sm text-muted">{playlist.entries.length} videos{playlist.entries.length >= 50 ? " (showing first 50)" : ""}</p>
              </div>
            </div>
            <div className="mt-5 space-y-2">
              {playlist.entries.map((entry, i) => (
                <button
                  key={entry.id + "-" + i}
                  onClick={() => onSelectPlaylistEntry(entry.url)}
                  className="flex w-full items-center gap-3 rounded-xl border border-border bg-bg/30 p-3 text-left hover:border-accent/30 transition"
                >
                  {entry.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={entry.thumbnail} alt="" className="h-16 w-28 rounded-lg object-cover bg-bg shrink-0" />
                  ) : (
                    <div className="h-16 w-28 rounded-lg bg-bg shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium line-clamp-2">{entry.title}</div>
                    <div className="mt-1 text-xs text-muted">{[entry.author, formatDuration(entry.duration)].filter(Boolean).join(" • ")}</div>
                  </div>
                  <div className="text-xs text-accent2 shrink-0">Fetch →</div>
                </button>
              ))}
            </div>
          </section>
        )}

        {result && (
          <section className="mt-6 rounded-2xl border border-border bg-card p-5 md:p-6">
            <div className="flex flex-col gap-4 sm:flex-row">
              {result.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={result.thumbnail} alt="" className="h-44 w-full rounded-xl object-cover sm:w-72 bg-bg" />
              ) : (
                <div className="h-44 w-full rounded-xl bg-bg sm:w-72" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs text-accent2">{result.platform || platform}</div>
                <h2 className="mt-1 text-lg font-medium leading-snug break-words">{result.title || "Untitled media"}</h2>
                {result.author && <p className="mt-1 text-sm text-muted">{result.author}</p>}
                <p className="mt-3 text-xs text-muted break-all">{result.sourceUrl}</p>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-2 text-sm text-muted">Download type</div>
              <select
                value={downloadMode}
                onChange={(e) => setDownloadMode(e.target.value as "video" | "audio" | "thumbnail")}
                className="w-full rounded-xl border border-border bg-bg px-4 py-3 text-sm outline-none focus:border-accent/60"
              >
                <option value="video">Video + Audio</option>
                <option value="audio">Audio Only</option>
                <option value="thumbnail">Thumbnail</option>
              </select>
            </div>

            {downloadMode !== "thumbnail" && (
              <div className="mt-5">
                <div className="mb-2 text-sm text-muted">{downloadMode === "audio" ? "Choose audio quality" : "Choose video quality"}</div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {visibleFormats.map(f => (
                    <button
                      key={f.id}
                      onClick={() => setSelected(f.id)}
                      className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
                        selected === f.id ? "border-accent bg-accent/10" : "border-border bg-bg/30 hover:border-accent/30"
                      }`}
                    >
                      <div>
                        <div className="text-sm font-medium">{f.label}</div>
                        <div className="text-xs text-muted uppercase">{f.ext || "mp4"}{f.type === "audio" ? " • audio" : ""}</div>
                      </div>
                      <div className="text-xs text-muted">{formatBytes(f.size) || (f.type === "audio" ? "" : "")}</div>
                    </button>
                  ))}
                  {!visibleFormats.length && (
                    <div className="text-sm text-muted">No formats available for this mode.</div>
                  )}
                </div>
              </div>
            )}

            {downloadMode === "thumbnail" && result.thumbnail && (
              <div className="mt-5">
                <div className="mb-2 text-sm text-muted">Thumbnail preview</div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={result.thumbnail} alt="Thumbnail" className="max-h-80 w-full rounded-xl object-contain bg-bg" />
              </div>
            )}

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                onClick={onDownload}
                disabled={downloadMode === "thumbnail" ? !result.thumbnail : !selectedFormat}
                className="rounded-xl bg-accent px-6 py-3.5 text-sm font-medium text-white hover:opacity-90 transition disabled:opacity-50"
              >
                {downloadMode === "thumbnail" ? "Download Thumbnail" : `Download ${selectedFormat?.label ? `(${selectedFormat.label})` : ""}`}
              </button>
              {downloadMode !== "thumbnail" && selectedFormat?.url && (
                <a href={selectedFormat.url} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-border px-6 py-3.5 text-center text-sm text-muted hover:text-text transition">
                  Open direct link
                </a>
              )}
            </div>
          </section>
        )}

        <footer className="mt-10 pb-6 text-center text-xs text-muted">
          Only download content you own or have permission to use.
        </footer>
      </div>
    </main>
  );
}
