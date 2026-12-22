import express from "express";
import cors from "cors";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";

const app = express();
app.use(cors());
app.use(express.json({ limit: "32kb" }));

const requestSchema = z.object({ url: z.string().url().max(2048) });
const MAX_IMAGES = 12;

function extractTweetId(input: string): string {
  const url = new URL(input);
  if (!["x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"].includes(url.hostname)) {
    throw new Error("X 게시물 링크만 지원해.");
  }
  const match = url.pathname.match(/\/status\/(\d+)/);
  if (!match) throw new Error("게시물 URL에서 ID를 찾지 못했어.");
  return match[1];
}

async function fetchTweet(id: string): Promise<any> {
  const endpoint = new URL("https://cdn.syndication.twimg.com/tweet-result");
  endpoint.searchParams.set("id", id);
  endpoint.searchParams.set("lang", "ko");
  endpoint.searchParams.set("token", ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, ""));
  const response = await fetch(endpoint, {
    headers: {
      "User-Agent": "Googlebot",
      "Accept": "application/json"
    },
    signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) {
    throw new Error(response.status === 404
      ? "게시물을 찾을 수 없거나 비공개 게시물이야."
      : `X 게시물 조회에 실패했어. (HTTP ${response.status})`);
  }

  const body = await response.text();
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("X가 게시물 JSON 대신 HTML 또는 잘못된 응답을 반환했어.");
  }
}

function extractImageUrls(tweet: any): string[] {
  const details = (tweet.mediaDetails ?? [])
    .filter((item: any) => item?.type === "photo")
    .map((item: any) => item.media_url_https);
  const sources = details.length > 0 ? details : (tweet.photos ?? []).map((item: any) => item?.url);
  return [...new Set<string>(sources.filter(Boolean))].slice(0, MAX_IMAGES);
}

function isImageUrl(url: URL): boolean {
  return url.protocol === "https:" && url.hostname === "pbs.twimg.com";
}

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "merge-illust-api" }));

app.post("/api/post", async (req, res) => {
  try {
    const { url } = requestSchema.parse(req.body);
    const tweet = await fetchTweet(extractTweetId(url));
    const images = extractImageUrls(tweet);
    if (images.length === 0) throw new Error("게시물에서 이미지를 찾지 못했어. 민감한 콘텐츠나 비공개 게시물은 조회되지 않을 수 있어.");
    res.json({ images, source: url });
  } catch (error) {
    const message = error instanceof z.ZodError ? "올바른 게시물 URL을 입력해." : error instanceof Error ? error.message : "알 수 없는 오류가 발생했어.";
    res.status(400).json({ error: message });
  }
});

app.get("/api/image", async (req, res) => {
  try {
    const url = new URL(String(req.query.url ?? ""));
    if (!isImageUrl(url)) {
      res.status(400).json({ error: "허용되지 않은 이미지 주소야." });
      return;
    }
    url.searchParams.set("name", "orig");
    const response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; MergeIllust/0.1)" },
      redirect: "error",
      signal: AbortSignal.timeout(15_000)
    });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !response.body || !type.startsWith("image/")) {
      res.status(502).json({ error: `게시물 이미지 다운로드에 실패했어. (HTTP ${response.status})` });
      return;
    }
    res.set({ "Content-Type": type, "Cache-Control": "public, max-age=86400" });
    await pipeline(Readable.fromWeb(response.body as any), res);
  } catch {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.status(502).json({ error: "게시물 이미지 다운로드에 실패했어." });
  }
});

export default app;

if (!process.env.VERCEL) {
  app.listen(3001, () => console.log("Merge Illust API listening on http://localhost:3001"));
}