// 공지 저장소 (Redis)
// [02-02: Server-Sent Events와 실시간 패턴] 실습 1에서는 공지를 서버 메모리(배열)에 저장했어요.
// 이번에는 Redis에 저장해서, 서버를 재시작해도 공지가 남고 서버 여러 대가 같은 이력을 읽게 해요.
//
// 사용하는 Redis 키
//   notices:last-id  (String)      마지막으로 발급한 공지 번호
//   notices          (Sorted Set)  공지 이력. 점수(score) = 공지 번호, 값(member) = 공지를 JSON 문자열로 바꾼 것
import { redis } from "./redis.js";

export type Notice = {
  id: number; // 1부터 1씩 증가하는 공지 번호. SSE 이벤트의 id로도 그대로 사용해요.
  message: string;
  createdAt: string; // ISO 8601 문자열
};

const LAST_ID_KEY = "notices:last-id";
const NOTICES_KEY = "notices";
/** 이력에 남겨 둘 공지 수. 이보다 오래된 공지는 지워요. */
export const MAX_NOTICES = 100;

/** 새 공지를 저장하고, 저장된 공지를 돌려줘요. */
export async function addNotice(message: string): Promise<Notice> {
  // [TODO 1] 공지 번호를 INCR로 발급해요.
  //   LAST_ID_KEY의 값을 1 올리고, 올린 값을 공지 번호로 써요.
  //   힌트: redis.incr(키)는 1 올린 뒤의 값을 돌려줘요. (키가 없으면 0에서 시작해 1을 돌려줘요)
  const id = 0; // ← 이 줄을 고쳐 주세요.

  const notice: Notice = { id, message, createdAt: new Date().toISOString() };

  // [TODO 2] 공지를 Sorted Set(NOTICES_KEY)에 저장해요. 점수는 공지 번호, 값은 공지를 JSON 문자열로 바꾼 것이에요.
  //   힌트: redis.zAdd(키, { score: 점수, value: 문자열 })

  // [TODO 4] 최근 MAX_NOTICES개만 남기고 오래된 공지를 지워요.
  //   Sorted Set은 점수가 낮은 것부터 순위가 0, 1, 2, …이고, 뒤에서부터 세면 -1, -2, …예요.
  //   힌트: redis.zRemRangeByRank(키, 시작 순위, 끝 순위)는 그 순위 범위를 지워요.

  return notice;
}

/** 저장된 공지 전체를 번호 순서로 돌려줘요. */
export async function getNotices(): Promise<Notice[]> {
  const values = await redis.zRange(NOTICES_KEY, 0, -1);
  return values.map((value) => JSON.parse(value) as Notice);
}

/** id가 afterId보다 큰 공지만 번호 순서로 돌려줘요. (놓친 공지를 다시 보낼 때 사용) */
export async function getNoticesAfter(afterId: number): Promise<Notice[]> {
  // [TODO 3] 점수(공지 번호)가 afterId보다 큰 공지를 꺼내요.
  //   힌트: redis.zRange(키, 최소, 최대, { BY: "SCORE" })는 점수가 최소~최대인 값을 점수 순서로 돌려줘요.
  //         최소에 "("를 붙이면 그 값은 빼고(초과), 최대에 "+inf"를 쓰면 끝까지예요.
  const values: string[] = []; // ← 이 줄을 고쳐 주세요.
  return values.map((value) => JSON.parse(value) as Notice);
}
