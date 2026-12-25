import cors from "cors";
import express from "express";
import { findClassroom, findStudent } from "./data.js";
import { addNotification } from "./notification-store.js";
import { deliver, dropAllConnections, getStats, handleEvents } from "./sse.js";
import type { Target } from "./types.js";

const PORT = 4000;
const CLIENT_ORIGIN = "http://localhost:3000"; // Next.js 개발 서버 주소

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json());

/** 요청 본문의 target이 올바른 대상인지 확인해요. */
function parseTarget(value: unknown): Target | null {
  const target = value as Partial<Record<string, string>> | undefined;
  if (target?.scope === "all") return { scope: "all" };
  if (target?.scope === "class" && target.classId && findClassroom(target.classId)) {
    return { scope: "class", classId: target.classId };
  }
  if (target?.scope === "student" && target.studentId && findStudent(target.studentId)) {
    return { scope: "student", studentId: target.studentId };
  }
  return null;
}

// 알림 보내기 → 저장하고, 대상에 맞는 연결에만 실시간으로 보내요.
app.post("/notifications", (req, res) => {
  const target = parseTarget(req.body?.target);
  const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
  if (!target || !message) {
    res.status(400).json({ error: "대상과 내용을 확인해 주세요." });
    return;
  }

  const notification = addNotification(target, message);
  deliver(notification);
  res.status(201).json(notification);
});

// SSE 연결: GET /events?student=s1
app.get("/events", handleEvents);

// ── 개발용: 실습 결과 확인에 사용해요 ──────────────────────────
const DROP_RETRY_MS = 10_000;

// 색인별 연결 수 확인
app.get("/dev/stats", (_req, res) => {
  res.json(getStats());
});

// 모든 SSE 연결 끊기 (10초 뒤 재접속)
app.post("/dev/drop-connections", (_req, res) => {
  const dropped = dropAllConnections(DROP_RETRY_MS);
  console.log(`[DEV] SSE 연결 ${dropped}개를 끊었어요. ${DROP_RETRY_MS / 1000}초 뒤 재접속해요.`);
  res.json({ dropped, retryAfterMs: DROP_RETRY_MS });
});

app.listen(PORT, () => {
  console.log(`알림 서버 실행 중: http://localhost:${PORT}`);
});
