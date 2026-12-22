import { useEffect, useState } from "react";
import { Download, ExternalLink, LoaderCircle } from "lucide-react";

type Result = { image: string; width: number; height: number };
type Post = { images: string[]; source: string };
type Loaded = { bitmaps: ImageBitmap[]; source: string };
type Layout = "auto" | "row" | "column" | "grid";

const API_URL = import.meta.env.DEV ? "http://127.0.0.1:3001" : "";
const LAYOUTS: [Layout, string][] = [["auto", "Auto"], ["row", "Row"], ["column", "Column"], ["grid", "Grid"]];

async function readError(response: Response): Promise<string> {
  const data = await response.json().catch(() => null);
  return data?.error ?? `Request failed (HTTP ${response.status}).`;
}

async function loadImage(source: string): Promise<ImageBitmap> {
  const response = await fetch(`${API_URL}/api/image?url=${encodeURIComponent(source)}`);
  if (!response.ok) throw new Error(await readError(response));
  return createImageBitmap(await response.blob());
}

async function stitch(images: ImageBitmap[], layout: Layout): Promise<Result> {
  const sameHeight = images.every(image => image.height === images[0].height);
  const sameWidth = images.every(image => image.width === images[0].width);
  if (layout === "auto" && !sameHeight && !sameWidth) {
    throw new Error("Auto layout can’t fit these images. Choose Row, Column, or Grid.");
  }
  const columns = layout === "row" || (layout === "auto" && sameHeight) ? images.length : layout === "grid" ? 2 : 1;
  const cellWidth = Math.max(...images.map(image => image.width));
  const cellHeight = Math.max(...images.map(image => image.height));
  let x = 0;
  let y = 0;
  let width = 0;
  let rowHeight = 0;
  const positions = images.map((image, index) => {
    if (index > 0 && index % columns === 0) {
      x = 0;
      y += rowHeight;
      rowHeight = 0;
    }
    const position = layout === "grid" ? { x: (index % columns) * cellWidth, y: Math.floor(index / columns) * cellHeight } : { x, y };
    x += image.width;
    width = Math.max(width, position.x + image.width);
    rowHeight = Math.max(rowHeight, image.height);
    return position;
  });
  const height = Math.max(...images.map((image, index) => positions[index].y + image.height));
  if (width * height > 90_000_000) throw new Error("The merged image is too large.");

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser couldn’t create a canvas.");
  images.forEach((image, index) => context.drawImage(image, positions[index].x, positions[index].y));
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The image is too large to export as PNG.");
  return { image: URL.createObjectURL(blob), width, height };
}

export default function App() {
  const [url, setUrl] = useState("");
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [layout, setLayout] = useState<Layout>("auto");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setResult(null);
    if (!loaded) return;
    let cancelled = false;
    let image = "";
    setError("");
    stitch(loaded.bitmaps, layout)
      .then(next => {
        image = next.image;
        if (cancelled) {
          URL.revokeObjectURL(image);
          return;
        }
        setResult(next);
      })
      .catch((cause: Error) => {
        if (!cancelled) setError(cause.message);
      });
    return () => {
      cancelled = true;
      if (image) URL.revokeObjectURL(image);
    };
  }, [loaded, layout]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setLoaded(null);
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/post`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url })
      });
      if (!response.ok) throw new Error(await readError(response));
      const post = await response.json() as Post;
      setLoaded({ bitmaps: await Promise.all(post.images.map(loadImage)), source: post.source });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="shell">
      <h1>Merge Illust</h1>

      <form className="url-form" onSubmit={handleSubmit}>
        <input value={url} onChange={event => setUrl(event.target.value)} placeholder="Paste an X post link" aria-label="X post link" type="url" required />
        <button disabled={loading || !url.trim()} type="submit">
          {loading && <LoaderCircle className="spin" size={16} />}
          {loading ? "Merging" : "Merge"}
        </button>
      </form>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Layout">
          {LAYOUTS.map(([value, label]) => <button key={value} type="button" aria-pressed={layout === value} onClick={() => setLayout(value)}>{label}</button>)}
        </div>
        {result && loaded && <div className="actions">
          <span>{result.width} × {result.height}</span>
          <a href={loaded.source} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Post</a>
          <a className="download" href={result.image} download="merged-illust.png"><Download size={15} /> Download</a>
        </div>}
      </div>

      <div className="preview">
        {result ? <img src={result.image} alt="Merged illustration" /> : <p>{loading ? "Loading images…" : "The merged image appears here."}</p>}
      </div>
    </main>
  );
}
