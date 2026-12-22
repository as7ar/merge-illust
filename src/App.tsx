import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowUpRight, Check, ImagePlus, Link2, LoaderCircle, ScanSearch, Sparkles, X } from "lucide-react";

type Result = { image: string; count: number; source: string; width: number; height: number };
type Post = { images: string[]; source: string };
type Layout = "auto" | "row" | "column" | "grid";

const API_URL = import.meta.env.DEV ? "http://127.0.0.1:3001" : "";
const LAYOUTS: [Layout, string][] = [["auto", "자동"], ["row", "가로"], ["column", "세로"], ["grid", "격자"]];

async function readError(response: Response): Promise<string> {
  const data = await response.json().catch(() => null);
  return data?.error ?? `API 요청에 실패했어. (HTTP ${response.status})`;
}

async function loadImage(source: string): Promise<ImageBitmap> {
  const response = await fetch(`${API_URL}/api/image?url=${encodeURIComponent(source)}`);
  if (!response.ok) throw new Error(await readError(response));
  return createImageBitmap(await response.blob());
}

async function stitch(images: ImageBitmap[], layout: Layout, source: string): Promise<Result> {
  const sameHeight = images.every(image => image.height === images[0].height);
  const sameWidth = images.every(image => image.width === images[0].width);
  if (layout === "auto" && !sameHeight && !sameWidth) {
    throw new Error("배치를 자동으로 정하지 못했어. 가로, 세로, 격자 중에서 골라줘.");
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
  if (width * height > 90_000_000) throw new Error("조립 결과 해상도가 너무 커.");

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("캔버스를 만들지 못했어.");
  images.forEach((image, index) => context.drawImage(image, positions[index].x, positions[index].y));
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("이미지가 너무 커서 PNG로 만들지 못했어.");
  return { image: URL.createObjectURL(blob), count: images.length, source, width, height };
}

export default function App() {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [layout, setLayout] = useState<Layout>("auto");

  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.image);
  }, [result]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const response = await fetch(`${API_URL}/api/post`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url })
      });
      if (!response.ok) throw new Error(await readError(response));
      const post = await response.json() as Post;
      const images = await Promise.all(post.images.map(loadImage));
      setResult(await stitch(images, layout, post.source));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "처리 중 오류가 발생했어.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="shell">
      <nav className="topbar">
        <a className="brand" href="#"><span className="brand-mark"><Sparkles size={17} /></span> merge<span>illust</span></a>
        <span className="top-note">IMAGE RECONSTRUCTION TOOL</span>
      </nav>

      <section className="hero">
        <div className="eyebrow"><span /> FROM POST TO PICTURE</div>
        <h1>흩어진 일러스트를<br /><em>하나의 그림</em>으로.</h1>
        <p className="intro">분할된 이미지가 올라온 게시물 링크를 붙여넣어 봐.<br />이미지를 찾아 하나의 캔버스로 조립해 줄게.</p>

        <form className="url-form" onSubmit={handleSubmit}>
          <div className="input-wrap">
            <Link2 size={19} />
            <input value={url} onChange={event => setUrl(event.target.value)} placeholder="X 게시물 링크를 붙여넣어" type="url" required />
            {url && <button className="clear" type="button" onClick={() => setUrl("")} aria-label="링크 지우기"><X size={16} /></button>}
          </div>
          <button className="submit" disabled={loading || !url.trim()} type="submit">
            {loading ? <LoaderCircle className="spin" size={18} /> : <ScanSearch size={18} />}
            {loading ? "분석 중" : "일러스트 조립"}
          </button>
        </form>
        <div className="form-hint">
          <label>배치 <select value={layout} onChange={event => setLayout(event.target.value as Layout)}>
            {LAYOUTS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
        </div>
        <div className="form-hint"><span><Check size={13} /> 이미지 업로드 불필요</span><span><Check size={13} /> 공개 게시물 지원</span></div>
      </section>

      {error && <div className="error"><X size={17} /> {error}</div>}

      <section className="workspace">
        <div className="section-head">
          <div><div className="section-kicker">PREVIEW</div><h2>결과 미리보기</h2></div>
          {result && <span className="image-meta">{result.width} × {result.height} · {result.count}개 이미지</span>}
        </div>
        <div className={`preview ${result ? "has-result" : ""}`}>
          {result ? (
            <img src={result.image} alt="조립된 일러스트" />
          ) : (
            <div className="empty-state">
              <div className="empty-icon"><ImagePlus size={25} strokeWidth={1.5} /></div>
              <strong>아직 조립된 이미지가 없어</strong>
              <span>위에 게시물 링크를 입력하면 여기에 결과가 표시돼.</span>
            </div>
          )}
        </div>
        {result && <div className="result-actions">
          <a className="download" href={result.image} download="merged-illust.png"><ArrowDownToLine size={17} /> PNG 다운로드</a>
          <a className="source-link" href={result.source} target="_blank" rel="noreferrer">원본 게시물 <ArrowUpRight size={14} /></a>
        </div>}
      </section>

      <footer><span>MERGE ILLUST</span><span>MADE FOR ARTWORKS THAT BELONG TOGETHER.</span></footer>
    </main>
  );
}