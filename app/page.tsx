"use client";

import { useEffect, useMemo, useState } from "react";

type Format = {
  id: string;
  label: string;
  ext?: string;
  url: string;
  quality?: string;
  size?: string | number | null;
  type?: string;
  height?: number;
  has_audio?: boolean;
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

const DEFAULT_BACKEND =
  "https://tanakosam-backend.onrender.com";

const Icon = ({
  name,
  size = 20,
  className = "",
}: {
  name: string;
  size?: number;
  className?: string;
}) => {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true as const,
  };

  switch (name) {
    case "download":
      return (
        <svg {...common}>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="m7 10 5 5 5-5M12 15V3" />
        </svg>
      );

    case "link":
      return (
        <svg {...common}>
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );

    case "settings":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.3a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V4a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2.9Z" />
        </svg>
      );

    case "clipboard":
      return (
        <svg {...common}>
          <rect x="8" y="4" width="12" height="16" rx="2" />
          <path d="M16 4V3a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h3" />
        </svg>
      );

    case "check":
      return (
        <svg {...common}>
          <path d="m5 12 4 4L19 6" />
        </svg>
      );

    case "video":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m10 9 5 3-5 3z" />
        </svg>
      );

    case "music":
      return (
        <svg {...common}>
          <path d="M9 18V5l12-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="18" cy="16" r="3" />
        </svg>
      );

    case "image":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>
      );

    case "alert":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="10" />
          <path d="M12 8v4m0 4h.01" />
        </svg>
      );

    case "sparkles":
      return (
        <svg {...common}>
          <path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z" />
          <path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14Z" />
        </svg>
      );

    case "chevron":
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" />
        </svg>
      );

    case "close":
      return (
        <svg {...common}>
          <path d="m18 6-12 12M6 6l12 12" />
        </svg>
      );

    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="10" />
          <path d="M12 6v6l4 2" />
        </svg>
      );

    default:
      return null;
  }
};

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
      "youtube.com",
      "m.youtube.com",
      "youtu.be",
      "instagram.com",
      "twitter.com",
      "x.com",
      "mobile.twitter.com",
      "facebook.com",
      "fb.watch",
      "m.facebook.com",
    ].some((d) => h === d || h.endsWith("." + d));
  } catch {
    return false;
  }
}

function normalizeBackendUrl(input: string): string {
  return input.trim().replace(/\/+$/, "");
}

function formatBytes(size?: string | number | null): string {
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

  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }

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

  const video = formats.filter(
    (f) => f.type !== "audio" && f.type !== "image"
  );

  const list = video.length ? video : formats;

  const score = (f: Format) => {
    const m = (f.quality || f.label || "").match(/(\d{3,4})p?/i);
    return m ? parseInt(m[1], 10) : 0;
  };

  return [...list].sort((a, b) => score(b) - score(a))[0];
}

async function extractMedia(
  backendUrl: string,
  url: string
): Promise<ExtractResult | PlaylistResult> {
  const endpoint = `${normalizeBackendUrl(backendUrl)}/api/extract`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(
      data?.error?.message ||
        data?.detail ||
        data?.message ||
        `Extraction failed (${res.status})`
    );
  }

  if (data.type === "playlist" && Array.isArray(data.entries)) {
    return {
      type: "playlist",
      title: data.title,
      thumbnail: data.thumbnail,
      platform: data.platform,
      author: data.author,
      sourceUrl: data.sourceUrl || url,
      entries: data.entries
        .map((e: any, i: number) => ({
          id: String(e.id || i),
          title: e.title || `Item ${i + 1}`,
          url: e.url || "",
          thumbnail: e.thumbnail,
          duration: e.duration,
          author: e.author,
        }))
        .filter((e: PlaylistEntry) => e.url),
    };
  }

  const rawFormats: any[] =
    data.formats || data.items?.[0]?.qualities || data.items || [];

  const formats: Format[] = rawFormats
    .map((f: any, i: number) => {
      const urlVal =
        f.url || f.direct_url || f.downloadUrl || "";

      const label =
        f.label ||
        f.quality ||
        f.resolution ||
        (f.height ? `${f.height}p` : f.ext || `Format ${i + 1}`);

      return {
        id: String(f.id || f.format_id || i),
        label,
        ext:
          f.ext ||
          f.extension ||
          (f.type === "audio" ? "mp3" : "mp4"),
        url: urlVal,
        quality: f.quality || label,
        size: f.size || f.filesize || f.fileSize || f.filesize_approx,
        type:
          f.type ||
          (f.ext === "mp3" ||
          (f.acodec && f.vcodec === "none")
            ? "audio"
            : "video"),
        height: f.height,
        has_audio: f.has_audio,
      };
    })
    .filter((f) => f.url);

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
    thumbnail:
      data.thumbnail ||
      data.thumbnailUrl ||
      data.metadata?.thumbnailUrl ||
      data.items?.[0]?.thumbnailUrl,
    platform: data.platform || data.metadata?.platform,
    duration: data.duration || data.metadata?.durationSeconds,
    author: data.author || data.uploader || data.metadata?.author,
    formats,
    sourceUrl: data.sourceUrl || url,
  };
}

const platforms = [
  { name: "YouTube", color: "text-red-400", dot: "bg-red-400" },
  { name: "Instagram", color: "text-pink-400", dot: "bg-pink-400" },
  { name: "X / Twitter", color: "text-sky-400", dot: "bg-sky-400" },
  { name: "Facebook", color: "text-blue-400", dot: "bg-blue-400" },
];

function Skeleton() {
  return (
    <div className="mt-7 animate-pulse rounded-3xl border border-white/[0.08] bg-[#11131b] p-5 sm:p-7">
      <div className="flex flex-col gap-5 sm:flex-row">
        <div className="h-44 w-full rounded-2xl bg-white/[0.06] sm:w-64" />

        <div className="flex-1 space-y-4 py-2">
          <div className="h-3 w-20 rounded bg-white/[0.08]" />
          <div className="h-5 w-3/4 rounded bg-white/[0.08]" />
          <div className="h-3 w-1/2 rounded bg-white/[0.06]" />
          <div className="h-3 w-2/3 rounded bg-white/[0.06]" />
        </div>
      </div>

      <div className="mt-7 grid gap-3 sm:grid-cols-2">
        <div className="h-20 rounded-2xl bg-white/[0.05]" />
        <div className="h-20 rounded-2xl bg-white/[0.05]" />
        <div className="h-20 rounded-2xl bg-white/[0.05]" />
        <div className="h-20 rounded-2xl bg-white/[0.05]" />
      </div>
    </div>
  );
}

export default function Home() {
  const [url, setUrl] = useState("");
  const [backendUrl, setBackendUrl] = useState(DEFAULT_BACKEND);

  const [showSettings, setShowSettings] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [result, setResult] = useState<ExtractResult | null>(null);
  const [playlist, setPlaylist] = useState<PlaylistResult | null>(null);

  const [selected, setSelected] = useState("");
  const [downloadMode, setDownloadMode] = useState<
    "video" | "audio" | "thumbnail"
  >("video");

  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const saved =
      localStorage.getItem(STORAGE_KEY) ||
      process.env.NEXT_PUBLIC_BACKEND_URL ||
      DEFAULT_BACKEND;

    setBackendUrl(saved);
  }, []);

  const platform = useMemo(() => detectPlatform(url), [url]);

  const visibleFormats = useMemo(() => {
    if (!result) return [];

    if (downloadMode === "audio") {
      return result.formats.filter((f) => f.type === "audio");
    }

    if (downloadMode === "video") {
      return result.formats.filter((f) => f.type !== "audio");
    }

    return [];
  }, [result, downloadMode]);

  const selectedFormat = useMemo(
    () => visibleFormats.find((f) => f.id === selected) || null,
    [visibleFormats, selected]
  );

  useEffect(() => {
    if (downloadMode === "thumbnail") {
      setSelected("");
      return;
    }

    if (!visibleFormats.length) {
      setSelected("");
      return;
    }

    if (!visibleFormats.some((f) => f.id === selected)) {
      const best = pickBestFormat(visibleFormats);
      setSelected(best?.id || visibleFormats[0].id);
    }
  }, [downloadMode, visibleFormats, selected]);

  const saveBackend = () => {
    const v = normalizeBackendUrl(backendUrl);

    if (!v) {
      setError("Please enter a valid backend URL.");
      return;
    }

    setBackendUrl(v);
    localStorage.setItem(STORAGE_KEY, v);
    setShowSettings(false);
    setError("");
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();

      if (text) {
        setUrl(text.trim());
        setError("");
      }
    } catch {
      setError("Clipboard access is unavailable. Please paste your link manually.");
    }
  };

  const onExtract = async () => {
    const trimmed = url.trim();

    if (!trimmed) {
      setError("Paste a video link first.");
      return;
    }

    if (!isSupportedUrl(trimmed)) {
      setError(
        "Please paste a valid YouTube, Instagram, X/Twitter, or Facebook link."
      );
      return;
    }

    if (!normalizeBackendUrl(backendUrl)) {
      setError("Backend URL is missing. Please check Settings.");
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
        if (!data.entries.length) {
          throw new Error("No playlist entries found.");
        }

        setPlaylist(data);
      } else {
        const r = data as ExtractResult;

        if (!r.formats.length) {
          throw new Error("No downloadable formats found for this link.");
        }

        setResult(r);

        const best = pickBestFormat(r.formats);

        if (best) setSelected(best.id);
      }
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : "Failed to fetch media. Please try again."
      );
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
    setDownloadMode("video");
    setSelected("");

    try {
      const data = await extractMedia(backendUrl, entryUrl);

      if ("type" in data && data.type === "playlist") {
        setPlaylist(data);
      } else {
        const r = data as ExtractResult;

        if (!r.formats.length) {
          throw new Error("No downloadable formats found for this link.");
        }

        setResult(r);

        const best = pickBestFormat(r.formats);

        if (best) setSelected(best.id);
      }
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : "Failed to fetch media. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  const isYouTube = useMemo(
    () => /youtube|youtu\.be/i.test(result?.platform || result?.sourceUrl || ""),
    [result]
  );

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

    const ext =
      downloadMode === "audio"
        ? "mp3"
        : selectedFormat.ext || "mp4";

    const formatId =
      selectedFormat.quality ||
      selectedFormat.label ||
      selectedFormat.id;

    const source = result?.sourceUrl || url;

    const href =
      `${base}/api/download?` +
      `source=${encodeURIComponent(source)}` +
      `&format_id=${encodeURIComponent(formatId)}` +
      `&title=${encodeURIComponent(title)}` +
      `&ext=${encodeURIComponent(ext)}` +
      `&mode=${encodeURIComponent(downloadMode)}`;

    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";

    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const onDirectDownload = () => {
    if (!selectedFormat?.url) return;

    const title = (result?.title || "video").slice(0, 80);
    const ext = selectedFormat.ext || (selectedFormat.type === "audio" ? "m4a" : "mp4");

    const a = document.createElement("a");
    a.href = selectedFormat.url;
    a.download = `${title}.${ext}`;
    a.target = "_blank";
    a.rel = "noopener noreferrer";

    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(result?.sourceUrl || url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Unable to copy the link.");
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#090a10] px-4 pb-16 pt-5 text-white selection:bg-violet-500/30 sm:pt-8">

      {/* Background effects */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-64 left-1/2 h-[500px] w-[700px] -translate-x-1/2 rounded-full bg-violet-600/[0.12] blur-[140px]" />
        <div className="absolute right-[-200px] top-[35%] h-[400px] w-[400px] rounded-full bg-blue-600/[0.07] blur-[130px]" />
        <div className="absolute bottom-[-200px] left-[-150px] h-[400px] w-[400px] rounded-full bg-purple-600/[0.07] blur-[120px]" />
      </div>

      <div className="relative mx-auto max-w-4xl">

        {/* Header */}
        <header className="flex items-center justify-between">
          <a href="/" className="group flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 shadow-lg shadow-violet-500/20 transition-transform group-hover:scale-105">
              <Icon name="download" size={22} />
            </div>

            <span className="text-xl font-bold tracking-tight">
              Tanako<span className="text-violet-400">sam</span>
            </span>
          </a>

          <button
            type="button"
            onClick={() => setShowSettings((v) => !v)}
            aria-label="Settings"
            aria-expanded={showSettings}
            className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${
              showSettings
                ? "border-violet-400/40 bg-violet-500/10 text-violet-300"
                : "border-white/10 bg-white/[0.04] text-gray-400 hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
            }`}
          >
            <Icon name="settings" size={19} />
          </button>
        </header>

        {/* Settings */}
        {showSettings && (
          <section className="mt-5 rounded-2xl border border-white/10 bg-[#14151f] p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-semibold">Settings</h2>
                <p className="mt-1 text-xs text-gray-500">
                  Configure your media service connection.
                </p>
              </div>

              <button
                onClick={() => setShowSettings(false)}
                aria-label="Close settings"
                className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white"
              >
                <Icon name="close" size={18} />
              </button>
            </div>

            <label className="mt-5 block text-sm font-medium text-gray-300">
              Backend URL
            </label>

            <input
              value={backendUrl}
              onChange={(e) => setBackendUrl(e.target.value)}
              placeholder={DEFAULT_BACKEND}
              className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-sm text-white outline-none transition placeholder:text-gray-600 focus:border-violet-400/60 focus:ring-2 focus:ring-violet-500/10"
            />

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={saveBackend}
                className="rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-400/60"
              >
                Save changes
              </button>
            </div>
          </section>
        )}

        {/* Hero */}
        <section className="mt-12 text-center sm:mt-16">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-gray-400">
            <Icon name="sparkles" size={14} className="text-violet-300" />
            Fast, clean, no sign-up
          </span>

          <h1 className="mt-5 text-4xl font-bold tracking-tight sm:text-5xl">
            Save anything,{" "}
            <span className="bg-gradient-to-r from-violet-400 to-blue-400 bg-clip-text text-transparent">
              beautifully.
            </span>
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-gray-400 sm:text-base">
            Paste a link from YouTube, Instagram, X or Facebook. Pick your format and download in seconds.
          </p>
        </section>

        {/* Link input */}
        <section className="mt-8 rounded-3xl border border-white/[0.08] bg-[#11131b]/80 p-5 shadow-2xl shadow-black/30 backdrop-blur sm:p-6">
          <label htmlFor="media-url" className="text-sm font-medium text-gray-300">
            Media link
          </label>

          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Icon
                name="link"
                size={18}
                className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-gray-500"
              />

              <input
                id="media-url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && onExtract()}
                placeholder="https://youtube.com/watch?v=..."
                className="w-full rounded-2xl border border-white/10 bg-black/30 py-3.5 pl-12 pr-4 text-sm text-white outline-none transition placeholder:text-gray-600 focus:border-violet-400/60 focus:bg-black/50 focus:ring-2 focus:ring-violet-500/10"
              />
            </div>

            <button
              type="button"
              onClick={pasteFromClipboard}
              title="Paste from clipboard"
              className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-3.5 text-sm font-medium text-gray-300 transition hover:border-white/20 hover:bg-white/[0.08] hover:text-white focus:outline-none focus:ring-2 focus:ring-violet-400/50"
            >
              <Icon name="clipboard" size={17} />
              Paste
            </button>

            <button
              type="button"
              onClick={onExtract}
              disabled={loading}
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/20 transition hover:from-violet-500 hover:to-indigo-500 focus:outline-none focus:ring-2 focus:ring-violet-400/60 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  Fetching
                </>
              ) : (
                <>
                  <Icon name="sparkles" size={17} />
                  Fetch
                </>
              )}
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs text-gray-500">Supported</span>

            {platforms.map((p) => (
              <span
                key={p.name}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${
                  platform === p.name
                    ? "border-violet-400/40 bg-violet-500/10 text-white"
                    : "border-white/[0.08] bg-white/[0.03] text-gray-500"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${p.dot}`} />
                <span className={platform === p.name ? p.color : ""}>{p.name}</span>
              </span>
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-3 rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-red-200"
            >
              <Icon name="alert" size={18} className="mt-0.5 shrink-0 text-red-400" />
              <div className="min-w-0 break-words">{error}</div>

              <button
                type="button"
                onClick={() => setError("")}
                aria-label="Dismiss error"
                className="ml-auto shrink-0 rounded-lg p-1 text-red-300/70 transition hover:bg-red-500/10 hover:text-red-200"
              >
                <Icon name="close" size={15} />
              </button>
            </div>
          )}
        </section>

        {loading && <Skeleton />}

        {!loading && !result && !playlist && !error && (
          <div className="mt-10 rounded-3xl border border-dashed border-white/[0.08] bg-white/[0.02] px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.05] text-gray-500">
              <Icon name="download" size={22} />
            </div>
            <p className="mt-4 text-sm font-medium text-gray-300">
              Your download will appear here
            </p>
            <p className="mt-1 text-xs text-gray-500">
              Paste a link above and click Fetch to get started.
            </p>
          </div>
        )}

        {playlist && !loading && (
          <section className="mt-7 rounded-3xl border border-white/[0.08] bg-[#11131b] p-5 shadow-2xl shadow-black/20 sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row">
              {playlist.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={playlist.thumbnail}
                  alt=""
                  className="h-44 w-full rounded-2xl bg-black/30 object-cover sm:w-64"
                />
              ) : (
                <div className="h-44 w-full rounded-2xl bg-white/[0.05] sm:w-64" />
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-gray-400">
                    {playlist.platform || "Playlist"}
                  </span>
                  {playlist.author && (
                    <span className="text-xs text-gray-500">{playlist.author}</span>
                  )}
                </div>

                <h2 className="mt-3 text-xl font-semibold leading-snug break-words sm:text-2xl">
                  {playlist.title || "Playlist"}
                </h2>

                <p className="mt-3 flex items-center gap-1.5 text-sm text-gray-400">
                  <Icon name="video" size={15} />
                  {playlist.entries.length} videos
                  {playlist.entries.length >= 50 ? " (showing first 50)" : ""}
                </p>
              </div>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {playlist.entries.map((entry, i) => (
                <button
                  key={entry.id + "-" + i}
                  type="button"
                  onClick={() => onSelectPlaylistEntry(entry.url)}
                  className="group flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 text-left transition hover:border-violet-400/30 hover:bg-white/[0.05] focus:outline-none focus:ring-2 focus:ring-violet-400/40"
                >
                  {entry.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={entry.thumbnail}
                      alt=""
                      className="h-16 w-28 shrink-0 rounded-xl bg-black/30 object-cover"
                    />
                  ) : (
                    <div className="h-16 w-28 shrink-0 rounded-xl bg-white/[0.05]" />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="line-clamp-2 text-sm font-medium text-gray-200">
                      {entry.title}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-gray-500">
                      {entry.author && <span className="truncate">{entry.author}</span>}
                      {entry.author && formatDuration(entry.duration) && <span>•</span>}
                      {formatDuration(entry.duration) && (
                        <span className="inline-flex items-center gap-1">
                          <Icon name="clock" size={12} />
                          {formatDuration(entry.duration)}
                        </span>
                      )}
                    </div>
                  </div>

                  <Icon
                    name="chevron"
                    size={18}
                    className="shrink-0 text-gray-600 transition group-hover:translate-x-0.5 group-hover:text-violet-300"
                  />
                </button>
              ))}
            </div>
          </section>
        )}

        {result && !loading && (
          <section className="mt-7 rounded-3xl border border-white/[0.08] bg-[#11131b] p-5 shadow-2xl shadow-black/20 sm:p-7">
            <div className="flex flex-col gap-5 sm:flex-row">
              {result.thumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={result.thumbnail}
                  alt=""
                  className="h-44 w-full rounded-2xl bg-black/30 object-cover sm:w-64"
                />
              ) : (
                <div className="h-44 w-full rounded-2xl bg-white/[0.05] sm:w-64" />
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-300">
                    {result.platform || platform}
                  </span>
                  {result.author && (
                    <span className="text-xs text-gray-500">{result.author}</span>
                  )}
                  {formatDuration(result.duration) && (
                    <span className="inline-flex items-center gap-1 text-xs text-gray-500">
                      <Icon name="clock" size={12} />
                      {formatDuration(result.duration)}
                    </span>
                  )}
                </div>

                <h2 className="mt-3 text-xl font-semibold leading-snug break-words sm:text-2xl">
                  {result.title || "Untitled media"}
                </h2>

                <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/[0.07] bg-black/20 px-3 py-2">
                  <Icon name="link" size={14} className="shrink-0 text-gray-600" />
                  <span className="min-w-0 flex-1 truncate text-xs text-gray-500">
                    {result.sourceUrl}
                  </span>
                  <button
                    type="button"
                    onClick={copyLink}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-400 transition hover:bg-white/10 hover:text-white"
                  >
                    <Icon name={copied ? "check" : "clipboard"} size={13} />
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            </div>

            {/* Download mode */}
            <div className="mt-7">
              <div className="mb-3 text-sm font-medium text-gray-300">Download type</div>

              <div className="flex flex-wrap gap-2 rounded-2xl border border-white/[0.07] bg-black/20 p-1.5">
                {([
                  ["video", "Video + Audio", "video"],
                  ["audio", "Audio Only", "music"],
                  ["thumbnail", "Thumbnail", "image"],
                ] as const).map(([mode, label, icon]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setDownloadMode(mode)}
                    className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition sm:flex-none ${
                      downloadMode === mode
                        ? "bg-violet-600 text-white shadow-lg shadow-violet-600/20"
                        : "text-gray-400 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <Icon name={icon} size={16} />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Formats */}
            {downloadMode !== "thumbnail" && (
              <div className="mt-6">
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-sm font-medium text-gray-300">
                    {downloadMode === "audio" ? "Choose audio quality" : "Choose video quality"}
                  </div>
                  <span className="text-xs text-gray-600">{visibleFormats.length} options</span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {visibleFormats.map((f) => {
                    const active = selected === f.id;

                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelected(f.id)}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-4 text-left transition focus:outline-none focus:ring-2 focus:ring-violet-400/40 ${
                          active
                            ? "border-violet-400/50 bg-violet-500/10"
                            : "border-white/[0.07] bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05]"
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                              active ? "bg-violet-500/20 text-violet-300" : "bg-white/[0.05] text-gray-500"
                            }`}
                          >
                            <Icon name={f.type === "audio" ? "music" : "video"} size={17} />
                          </span>

                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-gray-100">
                              {f.label}
                            </span>
                            <span className="mt-0.5 block text-xs uppercase text-gray-500">
                              {f.ext || "mp4"}
                              {f.type === "audio" ? " • audio" : ""}
                            </span>
                          </span>
                        </div>

                        <span className="shrink-0 text-xs font-medium text-gray-400">
                          {formatBytes(f.size)}
                        </span>
                      </button>
                    );
                  })}

                  {!visibleFormats.length && (
                    <div className="rounded-2xl border border-dashed border-white/[0.08] p-5 text-sm text-gray-500 sm:col-span-2">
                      No formats available for this mode.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Thumbnail */}
            {downloadMode === "thumbnail" && result.thumbnail && (
              <div className="mt-6">
                <div className="mb-3 text-sm font-medium text-gray-300">Thumbnail preview</div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={result.thumbnail}
                  alt="Thumbnail"
                  className="max-h-80 w-full rounded-2xl bg-black/30 object-contain"
                />
              </div>
            )}

            {/* Download */}
            <div className="mt-7 flex flex-col gap-3 border-t border-white/[0.07] pt-6 sm:flex-row">
              <button
                type="button"
                onClick={onDownload}
                disabled={downloadMode === "thumbnail" ? !result.thumbnail : !selectedFormat}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/20 transition hover:from-violet-500 hover:to-indigo-500 focus:outline-none focus:ring-2 focus:ring-violet-400/60 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon name="download" size={17} />
                {downloadMode === "thumbnail"
                  ? "Download Thumbnail"
                  : selectedFormat?.label
                    ? `Download (${selectedFormat.label})`
                    : "Download"}
              </button>

              {downloadMode !== "thumbnail" &&
                selectedFormat?.url &&
                !isYouTube && (
                  <a
                    href={selectedFormat.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-3.5 text-sm font-medium text-gray-300 transition hover:border-white/20 hover:bg-white/[0.07] hover:text-white"
                  >
                    Open direct link
                    <Icon name="chevron" size={15} />
                  </a>
                )}
            </div>

            {/* Direct download (YouTube) */}
            {downloadMode !== "thumbnail" &&
              selectedFormat?.url &&
              isYouTube && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={onDirectDownload}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-6 py-3.5 text-sm font-semibold text-emerald-300 transition hover:border-emerald-400/50 hover:bg-emerald-500/15 hover:text-emerald-200 sm:w-auto"
                  >
                    <Icon name="download" size={17} />
                    Direct ⬇ {selectedFormat.label}
                  </button>

                  <p className="mt-2 text-xs leading-5 text-gray-500">
                    Direct downloads straight from YouTube to your device — any file size, no
                    server quota. 1080p and above are video-only (no audio); use the Download
                    button above for merged files with sound. Direct links expire after a few
                    hours — just Fetch again if the file fails to download.
                  </p>
                </div>
              )}
          </section>
        )}

        <footer className="mt-12 pb-6 text-center text-xs text-gray-600">
          Only download content you own or have permission to use.
        </footer>
      </div>
    </main>
  );
}