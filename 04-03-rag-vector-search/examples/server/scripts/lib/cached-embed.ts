// 시연 스크립트용 임베딩 캐시
// 같은 글을 다시 임베딩하지 않도록 결과를 .cache/embeddings.json에 저장해 둬요. (두 번째 실행부터 빨라요)
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { embed, EMBEDDING_MODEL } from "../../src/embedding.js";

const FILE = new URL("../../.cache/embeddings.json", import.meta.url);
const cache: Record<string, number[]> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
const key = (text: string) => createHash("sha1").update(`${EMBEDDING_MODEL}\n${text}`).digest("hex");

export async function cachedEmbed(texts: string[]): Promise<number[][]> {
  const missing = [...new Set(texts.filter((t) => !cache[key(t)]))];
  if (missing.length) {
    const vectors = await embed(missing);
    missing.forEach((t, i) => (cache[key(t)] = vectors[i].map((x) => Math.round(x * 1e6) / 1e6)));
    mkdirSync(new URL("../../.cache/", import.meta.url), { recursive: true });
    writeFileSync(FILE, JSON.stringify(cache));
  }
  return texts.map((t) => cache[key(t)]);
}
