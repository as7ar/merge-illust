import express from "express";
import cors from "cors";
import sharp from "sharp";
import { z } from "zod";

const app = express();
app.use(cors());
app.use(express.json({ limit: "32kb" }));

const requestSchema = z.object({ url: z.string().url().max(2048) });
const MAX_IMAGES = 12;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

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

async function downloadImage(url: string): Promise<Buffer> {
  const parsed = new URL(url);
  if (!["pbs.twimg.com", "video.twimg.com"].includes(parsed.hostname)) {
    throw new Error("허용되지 않은 이미지 주소야.");
  }
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; MergeIllust/0.1)" },
    signal: AbortSignal.timeout(15_000)
  });
  if (!response.ok) throw new Error("게시물 이미지 다운로드에 실패했어.");
  const declaredSize = Number(response.headers.get("content-length") ?? 0);
  if (declaredSize > MAX_IMAGE_BYTES) throw new Error("이미지 파일이 너무 커.");
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length > MAX_IMAGE_BYTES) throw new Error("이미지 파일이 너무 커.");
  return data;
}

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "merge-illust-api" }));

app.post("/api/stitch", async (req, res) => {
  try {
    const { url } = requestSchema.parse(req.body);
    const id = extractTweetId(url);
    const tweet = await fetchTweet(id);
    const mediaSources = [
      tweet.mediaDetails,
      tweet.extended_entities?.media,
      tweet.entities?.media,
      tweet.photos
    ];
    const media = mediaSources
      .filter(Array.isArray)
      .flat()
      .filter((item: any) => item && (
        item.type === "photo" || item.media_url_https || item.media_url || item.url
      ))
      .filter((item: any, index: number, items: any[]) => {
        const source = item.media_url_https ?? item.media_url ?? item.url;
        return source && items.findIndex((candidate: any) =>
          (candidate.media_url_https ?? candidate.media_url ?? candidate.url) === source
        ) === index;
      })
      .slice(0, MAX_IMAGES);

    if (media.length === 0) throw new Error("게시물에서 이미지를 찾지 못했어.");

    const images = await Promise.all(media.map(async (item: any) => {
      const source = String(item.media_url_https ?? item.media_url ?? item.url ?? "");
      if (!source) throw new Error("이미지 주소를 찾지 못했어.");
      const imageUrl = new URL(source);
      imageUrl.searchParams.set("name", "orig");
      const buffer = await downloadImage(imageUrl.toString());
      const metadata = await sharp(buffer).metadata();
      if (!metadata.width || !metadata.height) throw new Error("이미지 형식을 읽지 못했어.");
      return { buffer, width: metadata.width, height: metadata.height };
    }));

    const totalPixels = images.reduce((sum, image) => sum + image.width * image.height, 0);
    if (totalPixels > 90_000_000) throw new Error("전체 이미지 해상도가 너무 커.");

    const sameHeight = images.every(image => image.height === images[0].height);
    const sameWidth = images.every(image => image.width === images[0].width);
    if (images.length === 1) {
      const image = images[0];
      const output = await sharp(image.buffer).png().toBuffer();
      return res.json({
        image: `data:image/png;base64,${output.toString("base64")}`,
        count: 1, source: url, width: image.width, height: image.height
      });
    }

    if (!sameHeight && !sameWidth) {
      throw new Error("이미지 조각의 배치를 자동으로 확정하지 못했어. 현재는 같은 높이 또는 같은 너비로 분할된 이미지부터 지원해.");
    }

    const ordered = [...images];
    if (sameHeight) ordered.sort((a, b) => a.width - b.width);
    else ordered.sort((a, b) => a.height - b.height);

    const width = sameHeight ? ordered.reduce((sum, image) => sum + image.width, 0) : ordered[0].width;
    const height = sameWidth ? ordered.reduce((sum, image) => sum + image.height, 0) : ordered[0].height;
    if (width * height > 90_000_000) throw new Error("조립 결과 해상도가 너무 커.");

    let offset = 0;
    const composites = ordered.map(image => {
      const position = sameHeight ? { left: offset, top: 0 } : { left: 0, top: offset };
      offset += sameHeight ? image.width : image.height;
      return { input: image.buffer, ...position };
    });
    const output = await sharp({
      create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
    }).composite(composites).png().toBuffer();

    res.json({
      image: `data:image/png;base64,${output.toString("base64")}`,
      count: images.length, source: url, width, height
    });
  } catch (error) {
    const message = error instanceof z.ZodError ? "올바른 게시물 URL을 입력해." : error instanceof Error ? error.message : "알 수 없는 오류가 발생했어.";
    res.status(400).json({ error: message });
  }
});

export default app;

if (!process.env.VERCEL) {
  app.listen(3001, () => console.log("Merge Illust API listening on http://localhost:3001"));
}