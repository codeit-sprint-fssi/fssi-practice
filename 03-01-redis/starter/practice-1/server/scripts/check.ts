// ─────────────────────────────────────────────────────────────
// 실습 자동 확인 스크립트
//   Redis(docker compose up -d)와 서버(npm run dev)를 켜 둔 상태에서, 다른 터미널에서 실행하세요.
//   $ npm run check
//
// 확인 과정에서 '[자동 확인]' 공지가 100개 넘게 등록돼요. 수강생 화면에 많이 보여도 놀라지 마세요!
// 마지막 확인에서는 4001번 포트에 서버를 하나 더 띄웠다가 꺼요.
// ─────────────────────────────────────────────────────────────
import { spawn } from "node:child_process";
import { createClient } from "redis";

const BASE_URL = "http://localhost:4000";
const SECOND_URL = "http://localhost:4001";
const TIMEOUT_MS = 2000;
const LAST_ID_KEY = "notices:last-id";
const NOTICES_KEY = "notices";
const MAX_NOTICES = 100;

type Notice = { id: number; message: string; createdAt: string };

const redis = createClient({ url: process.env.REDIS_URL ?? "redis://localhost:6379" });
redis.on("error", () => {});

async function postNotice(message: string, base = BASE_URL): Promise<Notice> {
  const res = await fetch(`${base}/notices`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  return res.json();
}

async function getNotices(base = BASE_URL): Promise<Notice[]> {
  const res = await fetch(`${base}/notices`);
  return res.json();
}

/** Last-Event-ID를 보내 SSE에 연결하고, ms 동안 받은 notice 이벤트의 id를 모아요. */
async function replayedIds(lastEventId: number, ms = 800): Promise<number[]> {
  const controller = new AbortController();
  const ids: number[] = [];
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(`${BASE_URL}/events`, {
      headers: { "Last-Event-ID": String(lastEventId) },
      signal: controller.signal,
    });
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of res.body!) {
      buffer += decoder.decode(chunk, { stream: true });
      let end: number;
      while ((end = buffer.indexOf("\n\n")) !== -1) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const id = block.match(/^id: (\d+)$/m)?.[1];
        if (id && /^event: notice$/m.test(block)) ids.push(Number(id));
      }
    }
  } catch {
    // 시간이 다 되면 abort()로 끊어서 여기로 와요.
  } finally {
    clearTimeout(timer);
  }
  return ids;
}

type Check = { todo: string; title: string; hint: string; run: () => Promise<boolean> };

const checks: Check[] = [
  {
    todo: "TODO 1",
    title: "공지 번호를 Redis의 notices:last-id에서 1씩 올려 발급해요",
    hint: "addNotice()에서 redis.incr(LAST_ID_KEY)로 번호를 받고, 그 값을 공지의 id로 썼는지 확인하세요.",
    run: async () => {
      const before = Number((await redis.get(LAST_ID_KEY)) ?? 0);
      const a = await postNotice("[자동 확인] 번호 발급 1");
      const b = await postNotice("[자동 확인] 번호 발급 2");
      const after = Number(await redis.get(LAST_ID_KEY));
      return a.id === before + 1 && b.id === before + 2 && after === b.id;
    },
  },
  {
    todo: "TODO 2",
    title: "공지를 Sorted Set(notices)에 공지 번호를 점수로 저장해요",
    hint: "redis.zAdd(NOTICES_KEY, { score: id, value: JSON.stringify(notice) })처럼 점수에는 번호를, 값에는 공지 전체를 JSON 문자열로 넣었는지 확인하세요.",
    run: async () => {
      const notice = await postNotice("[자동 확인] 저장");
      if ((await redis.type(NOTICES_KEY)) !== "zset") return false;
      const [value] = await redis.zRange(NOTICES_KEY, notice.id, notice.id, { BY: "SCORE" });
      if (!value) return false;
      const saved = JSON.parse(value) as Notice;
      return saved.id === notice.id && saved.message === notice.message && typeof saved.createdAt === "string";
    },
  },
  {
    todo: "TODO 2",
    title: "GET /notices가 Redis에 저장된 공지를 번호 순서로 돌려줘요",
    hint: "TODO 2에서 저장한 값이 JSON 문자열인지 확인하세요. getNotices()는 저장된 값을 JSON.parse()해서 돌려줘요.",
    run: async () => {
      const notice = await postNotice("[자동 확인] 목록");
      const list = await getNotices();
      const ids = list.map((n) => n.id);
      return ids.includes(notice.id) && ids.every((id, i) => i === 0 || ids[i - 1] < id);
    },
  },
  {
    todo: "TODO 3",
    title: "Last-Event-ID를 보내면 그 뒤의 공지만 번호 순서로 다시 보내줘요",
    hint: "getNoticesAfter()에서 redis.zRange(NOTICES_KEY, `(${afterId}`, \"+inf\", { BY: \"SCORE\" })로 afterId보다 큰 점수만 꺼냈는지 확인하세요. \"(\"를 빼면 afterId 공지까지 다시 와요.",
    run: async () => {
      const first = await postNotice("[자동 확인] 놓친 공지 1");
      const second = await postNotice("[자동 확인] 놓친 공지 2");
      const third = await postNotice("[자동 확인] 놓친 공지 3");
      const ids = await replayedIds(first.id);
      return ids.length === 2 && ids[0] === second.id && ids[1] === third.id;
    },
  },
  {
    todo: "TODO 4",
    title: `이력이 ${MAX_NOTICES}개를 넘으면 오래된 공지부터 지워요`,
    hint: `addNotice()에서 redis.zRemRangeByRank(NOTICES_KEY, 0, -(MAX_NOTICES + 1))로 뒤에서 ${MAX_NOTICES}개만 남겼는지 확인하세요. 저장(zAdd)한 다음에 지워야 해요.`,
    run: async () => {
      console.log(`   (확인용 공지 ${MAX_NOTICES + 5}개를 올리는 중이에요…)`);
      let last: Notice | undefined;
      for (let i = 1; i <= MAX_NOTICES + 5; i++) last = await postNotice(`[자동 확인] 개수 제한 ${i}`);
      const count = await redis.zCard(NOTICES_KEY);
      const [oldest] = await redis.zRangeWithScores(NOTICES_KEY, 0, 0);
      return count === MAX_NOTICES && oldest?.score === last!.id - (MAX_NOTICES - 1);
    },
  },
  {
    todo: "TODO 1~3",
    title: "서버를 하나 더 켜도(4001번 포트) 같은 이력을 읽고, 이어지는 번호를 발급해요",
    hint: "공지 번호와 이력을 서버 변수가 아니라 Redis에서만 읽고 쓰는지 확인하세요. 서버가 두 대여도 Redis는 하나라서 같은 데이터를 봐요.",
    run: async () => {
      const child = spawn(process.execPath, ["--import", "tsx", "src/index.ts", "--port=4001"], {
        stdio: "ignore",
      });
      try {
        let ready = false;
        for (let i = 0; i < 100 && !ready; i++) {
          await new Promise((r) => setTimeout(r, 100));
          ready = await fetch(`${SECOND_URL}/notices`).then((r) => r.ok, () => false);
        }
        if (!ready) return false;
        const fromFirst = await postNotice("[자동 확인] 서버 A에서 올린 공지");
        const listOnSecond = await getNotices(SECOND_URL);
        const fromSecond = await postNotice("[자동 확인] 서버 B에서 올린 공지", SECOND_URL);
        return listOnSecond.some((n) => n.id === fromFirst.id) && fromSecond.id === fromFirst.id + 1;
      } finally {
        child.kill();
      }
    },
  },
];

async function main() {
  console.log(`\nRedis 실습 1 자동 확인 (${BASE_URL})\n`);

  const timer = setTimeout(() => {
    console.log("❌ Redis에 연결할 수 없어요. 03-01-redis 폴더에서 docker compose up -d로 Redis를 켰는지 확인하세요.\n");
    process.exit(1);
  }, 3000);
  await redis.connect();
  clearTimeout(timer);

  try {
    await fetch(`${BASE_URL}/notices`);
  } catch {
    console.log("❌ 서버에 연결할 수 없어요. 먼저 다른 터미널에서 npm run dev로 서버를 켜 주세요.\n");
    process.exit(1);
  }

  let passed = 0;
  for (const check of checks) {
    let ok = false;
    try {
      ok = await check.run();
    } catch {
      ok = false;
    }
    if (ok) {
      passed++;
      console.log(`✅ [${check.todo}] ${check.title}`);
    } else {
      console.log(`❌ [${check.todo}] ${check.title}`);
      console.log(`   💡 ${check.hint}`);
    }
  }

  await redis.close();
  console.log(`\n결과: ${checks.length}개 중 ${passed}개 통과${passed === checks.length ? " 🎉" : ""}\n`);
  process.exit(passed === checks.length ? 0 : 1);
}

main();
