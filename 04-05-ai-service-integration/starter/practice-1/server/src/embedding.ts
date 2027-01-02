// 임베딩: 글을 숫자 1024개(벡터)로 바꾸기 ([04-03: RAG와 벡터 검색])
//
// 임베딩 모델은 Claude가 아니에요. 이 컴퓨터에서 실행하는 공개 다국어 모델 BAAI/bge-m3를 써요.
//   - API 키와 요금이 없고, 같은 입력이면 늘 같은 결과가 나와요.
//   - 모델 파일(약 570MB)은 [04-03: RAG와 벡터 검색]에서 받아 둔 것을 써요. 없으면 npm run models:download
//   - 문서와 질문은 반드시 같은 모델로 임베딩해야 해요. 모델이 다르면 숫자의 뜻이 달라요.
import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

export const EMBEDDING_MODEL = "Xenova/bge-m3"; // BAAI/bge-m3를 Node.js에서 돌릴 수 있게 바꾼 파일
export const EMBEDDING_DIM = 1024; // 벡터의 길이(차원). 표의 vector(1024)와 같아야 해요.

// 모델 파일은 [04-03: RAG와 벡터 검색]에서 받아 둔 04-03-rag-vector-search/.models/를 그대로 써요.
env.cacheDir = process.env.MODELS_DIR ?? new URL("../../../../../04-03-rag-vector-search/.models/", import.meta.url).pathname;

let extractor: Promise<FeatureExtractionPipeline> | null = null;
function load() {
  // dtype "q8": 숫자를 8비트로 줄인 파일이에요. 원본(2.2GB)보다 작고 빠르며, 검색 결과는 거의 같아요.
  extractor ??= pipeline("feature-extraction", EMBEDDING_MODEL, { dtype: "q8" });
  return extractor;
}

// 글 여러 개를 임베딩해요. 결과 벡터는 길이가 1이 되도록 정규화되어 있어요.
export async function embed(texts: string[]): Promise<number[][]> {
  const model = await load();
  const vectors: number[][] = [];
  for (const text of texts) {
    // 한 번에 하나씩 넣어요. 여러 개를 묶어 넣으면 q8 파일에서는 함께 넣은 글에 따라 숫자가 조금씩 달라져서,
    // 하나씩 넣어야 같은 글이 언제나 같은 벡터가 돼요. (이 모델에서는 하나씩이 더 빠르기도 해요)
    const output = await model(text, { pooling: "cls", normalize: true });
    vectors.push((output.tolist() as number[][])[0]);
  }
  return vectors;
}

export async function embedOne(text: string): Promise<number[]> {
  const [vector] = await embed([text]);
  return vector;
}

// pgvector에 넣을 때 쓰는 글자 모양이에요. 예: "[0.012,-0.034,...]"
export const toSql = (vector: number[]) => `[${vector.join(",")}]`;

// 두 벡터의 코사인 유사도예요. 정규화된 벡터라서 내적(곱해서 더하기)과 같아요.
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return dot;
}
