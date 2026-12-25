// 캐시 도우미 함수
// 라우트에서는 redis를 직접 쓰지 않고 이 함수들을 써요.
// 캐시는 없어도 서비스가 동작해야 하므로, Redis 오류가 API 에러로 번지지 않게 여기서 막아요.
import { redis } from "./redis.js";

/** 캐시 키 이름은 한곳에서 만들어요. 키 이름이 흩어지면 무효화할 때 빠뜨리기 쉬워요. */
export const keys = {
  dashboard: (slug: string) => `dashboard:class:${slug}`,
  student: (id: number) => `student:${id}`,
};

/** 캐시에서 값을 읽어요. 없으면 null이에요. */
export async function cacheGet<T>(key: string): Promise<T | null> {
  // [TODO 5] Redis 오류가 나면 에러를 던지지 않고 null(캐시 미스)로 돌려주도록 고쳐요.
  //   지금은 Redis가 꺼져 있으면 여기서 에러가 나고, 그 에러가 API 500 응답으로 이어져요.
  //   힌트: try { … } catch (err) { console.warn(…); return null; }
  const value = await redis.get(key);
  return value === null ? null : (JSON.parse(value) as T);
}

/** 캐시에 값을 넣어요. ttlSeconds를 주면 그 시간이 지나면 사라져요. */
export async function cacheSet(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  // [TODO 5] Redis 오류가 나면 에러를 던지지 않고 넘어가도록 고쳐요.
  const json = JSON.stringify(value);
  if (ttlSeconds === undefined) {
    await redis.set(key, json);
  } else {
    await redis.set(key, json, { expiration: { type: "EX", value: ttlSeconds } });
  }
}

/** 캐시에서 키를 지워요. */
export async function cacheDel(key: string): Promise<void> {
  // [TODO 5] Redis 오류가 나면 에러를 던지지 않고 넘어가도록 고쳐요.
  await redis.del(key);
}
