import { THUMBNAILS, PALETTES } from "@/config";

const EXTENSION = /\.png$/i;

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function findThumbnail(filename) {
  if (!EXTENSION.test(filename)) return null;
  const base = filename.replace(EXTENSION, "").trim();
  const lowerBase = base.toLowerCase();

  const palettes = PALETTES.filter((p) => p.name !== "DEFAULT");
  for (const palette of palettes) {
    const suffix = ` ${palette.name}`.toLowerCase();
    if (!lowerBase.endsWith(suffix)) continue;
    const name = lowerBase.slice(0, -suffix.length);
    const match = (THUMBNAILS[palette.name] ?? []).find(
      (thumbnail) => thumbnail.for.toLowerCase() === name
    );
    if (match) return match;
  }

  return (THUMBNAILS.DEFAULT ?? []).find(
    (thumbnail) => thumbnail.for.toLowerCase() === lowerBase
  ) ?? null;
}

function getOriginalSrc(src) {
  return src.replace(/-\d+x\d+(\.\w+)$/, "$1");
}

async function fetchImage(url) {
  try {
    const response = await fetch(url);
    return response.ok && response.body ? response : null;
  } catch {
    return null;
  }
}

export async function GET(request, { params }) {
  const { filename: rawFilename } = await params;
  const filename = safeDecode(rawFilename);
  const thumbnail = findThumbnail(filename);

  if (!thumbnail) {
    return new Response("Thumbnail not found", { status: 404 });
  }

  const original = getOriginalSrc(thumbnail.src);
  const upstream =
    (await fetchImage(original)) ??
    (original !== thumbnail.src ? await fetchImage(thumbnail.src) : null);

  if (!upstream) {
    return new Response("Unable to fetch the thumbnail", { status: 502 });
  }

  const headers = new Headers({
    "Content-Type": upstream.headers.get("content-type") ?? "image/png",
    "Content-Disposition":
      `attachment; filename="${filename.replace(/["\\]/g, "")}"; ` +
      `filename*=UTF-8''${encodeURIComponent(filename)}`,
    "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400"
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);

  return new Response(upstream.body, { status: 200, headers });
}
