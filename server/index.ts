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
    throw new Error("Only X post links are supported.");
  }
  const match = url.pathname.match(/\/status\/(\d+)/);
  if (!match) throw new Error("No post ID found in that link.");
  return match[1];
}

async function fetchImageUrls(id: string): Promise<string[]> {
  const response = await fetch(`https://api.fxtwitter.com/status/${id}`, {
    headers: { "User-Agent": "MergeIllust/0.1 (+https://github.com/as7ar/merge-illust)", "Accept": "application/json" },
    signal: AbortSignal.timeout(12_000)
  });
  if (response.status === 401) throw new Error("Posts from private accounts can’t be loaded.");
  if (response.status === 404) throw new Error("Post not found.");
  if (!response.ok) throw new Error(`Couldn’t load the post (HTTP ${response.status}).`);

  const data: any = await response.json().catch(() => null);
  if (!data?.tweet) throw new Error("Couldn’t read the post response.");
  const photos: any[] = data.tweet.media?.photos ?? [];
  return [...new Set<string>(photos.map(photo => photo?.url).filter(Boolean))].slice(0, MAX_IMAGES);
}

function isImageUrl(url: URL): boolean {
  return url.protocol === "https:" && url.hostname === "pbs.twimg.com";
}

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "merge-illust-api" }));

app.post("/api/post", async (req, res) => {
  try {
    const { url } = requestSchema.parse(req.body);
    const images = await fetchImageUrls(extractTweetId(url));
    if (images.length === 0) throw new Error("No images found. Sensitive or private posts may not load.");
    res.json({ images, source: url });
  } catch (error) {
    const message = error instanceof z.ZodError ? "Enter a valid post link." : error instanceof Error ? error.message : "Something went wrong.";
    res.status(400).json({ error: message });
  }
});

app.get("/api/image", async (req, res) => {
  try {
    const url = new URL(String(req.query.url ?? ""));
    if (!isImageUrl(url)) {
      res.status(400).json({ error: "That image address isn’t allowed." });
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
      res.status(502).json({ error: `Couldn’t download the image (HTTP ${response.status}).` });
      return;
    }
    res.set({ "Content-Type": type, "Cache-Control": "public, max-age=86400" });
    await pipeline(Readable.fromWeb(response.body as any), res);
  } catch {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.status(502).json({ error: "Couldn’t download the image." });
  }
});

export default app;

if (!process.env.VERCEL) {
  app.listen(3001, () => console.log("Merge Illust API listening on http://localhost:3001"));
}