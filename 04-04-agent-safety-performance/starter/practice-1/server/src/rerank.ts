// 리랭킹: 1차 검색 후보를 질문과 함께 읽고 다시 줄 세우기 ([04-03: RAG와 벡터 검색])
//
// 임베딩 비교는 질문과 문서를 따로 벡터로 바꾼 뒤 거리만 재요.
// 리랭커(cross-encoder)는 질문과 문서 한 쌍을 함께 읽고 "이 문서가 이 질문에 맞는가"를 점수로 매겨요.
// 더 정확한 대신 후보마다 모델을 한 번씩 돌려야 해서 느려요. 그래서 1차 검색으로 후보를 줄인 뒤에만 써요.
//
// 모델: BAAI/bge-reranker-v2-m3 (다국어, 이 컴퓨터에서 실행, [04-03]에서 받아 둔 파일을 써요)
import { AutoModelForSequenceClassification, AutoTokenizer, env, type PreTrainedModel, type PreTrainedTokenizer } from "@huggingface/transformers";

export const RERANK_MODEL = "onnx-community/bge-reranker-v2-m3-ONNX";

env.cacheDir = process.env.MODELS_DIR ?? new URL("../../../../../04-03-rag-vector-search/.models/", import.meta.url).pathname;

let loaded: Promise<{ tokenizer: PreTrainedTokenizer; model: PreTrainedModel }> | null = null;
function load() {
  loaded ??= (async () => ({
    tokenizer: await AutoTokenizer.from_pretrained(RERANK_MODEL),
    model: await AutoModelForSequenceClassification.from_pretrained(RERANK_MODEL, { dtype: "q8" }),
  }))();
  return loaded;
}

// 질문과 문서 목록을 받아 문서마다 0~1 사이 점수를 돌려줘요. (클수록 질문에 맞아요)
export async function rerankScores(query: string, documents: string[]): Promise<number[]> {
  if (documents.length === 0) return [];
  const { tokenizer, model } = await load();
  const scores: number[] = [];
  for (const document of documents) {
    // 한 쌍씩 넣어요. 임베딩과 마찬가지로, 묶어 넣으면 함께 넣은 문서에 따라 점수가 조금씩 달라져요.
    const inputs = tokenizer(query, { text_pair: document, truncation: true, max_length: 512 });
    const { logits } = await model(inputs);
    const [[logit]] = logits.tolist() as number[][];
    scores.push(1 / (1 + Math.exp(-logit)));
  }
  return scores;
}
