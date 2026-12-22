import { useState } from "react";
import { ArrowDownToLine, ArrowUpRight, Check, ImagePlus, Link2, LoaderCircle, ScanSearch, Sparkles, X } from "lucide-react";

type Result = { image: string; count: number; source: string; width: number; height: number };
type ApiError = { error: string };

export default function App() {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const apiUrl = import.meta.env.DEV ? "http://127.0.0.1:3001" : "";
      const response = await fetch(`${apiUrl}/api/stitch`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url })
      });
      const body = await response.text();
      let data: Result | ApiError;
      try {
        data = JSON.parse(body) as Result | ApiError;
      } catch {
        const contentType = response.headers.get("content-type") ?? "알 수 없음";
        throw new Error(
          `API가 JSON이 아닌 응답을 반환했어. HTTP ${response.status}, Content-Type: ${contentType}. 개발 환경에서는 npm run dev로 프론트엔드와 API 서버를 함께 실행해야 해.`
        );
      }
      if (!response.ok) {
        throw new Error("error" in data ? data.error : `이미지를 가져오지 못했어. (HTTP ${response.status})`);
      }
      if (!("image" in data) || typeof data.image !== "string") {
        throw new Error("서버 응답에 조립된 이미지가 없어.");
      }
      setResult(data);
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