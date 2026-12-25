"use client";

// 관리자 화면: 대상을 골라 알림을 보내고, 실습 결과를 확인하는 개발용 도구를 제공해요.
// 이 파일은 실습에서 수정하지 않아도 돼요.

import { useEffect, useRef, useState } from "react";
import { API_URL } from "@/lib/config";
import { CLASSROOMS, STUDENTS, classroomName } from "@/lib/students";
import type { Notification, Target } from "@/lib/types";

type Stats = { connections: number; classes: Record<string, number>; students: Record<string, number> };

const SAMPLES: Record<Target["scope"], string[]> = {
  all: ["오늘 오후 3시에 현직자 특강이 있어요.", "점심시간이 12시 30분으로 바뀌었어요."],
  class: ["이번 주 과제 마감이 금요일 6시로 바뀌었어요.", "내일 오전 수업은 3층 강의실에서 해요."],
  student: ["과제에 피드백이 달렸어요.", "상담 신청이 확정되었어요."],
};

/** <select>의 값("all", "class:frontend-1", "student:s1")을 Target으로 바꿔요. */
function toTarget(value: string): Target {
  const [scope, id] = value.split(":");
  if (scope === "class") return { scope: "class", classId: id };
  if (scope === "student") return { scope: "student", studentId: id };
  return { scope: "all" };
}

function describe(target: Target) {
  if (target.scope === "all") return "전체";
  if (target.scope === "class") return classroomName(target.classId);
  return `${STUDENTS.find((student) => student.id === target.studentId)?.name}에게만`;
}

export default function AdminPage() {
  const [targetValue, setTargetValue] = useState("all");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState<Notification[]>([]);
  const [info, setInfo] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const sampleIndex = useRef(0);

  async function send(text: string) {
    const target = toTarget(targetValue);
    const res = await fetch(`${API_URL}/notifications`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ target, message: text }),
    });
    const data = await res.json();
    if (!res.ok) {
      setInfo(data.error ?? "알림을 보내지 못했어요.");
      return;
    }
    setSent((prev) => [data, ...prev]);
    setInfo(`#${data.id}를 ${describe(target)} 보냈어요.`);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await send(message);
    setMessage("");
  }

  async function handleSample() {
    const samples = SAMPLES[toTarget(targetValue).scope];
    await send(samples[sampleIndex.current++ % samples.length]);
  }

  async function handleDrop() {
    const res = await fetch(`${API_URL}/dev/drop-connections`, { method: "POST" });
    const data = await res.json();
    setInfo(`SSE 연결 ${data.dropped}개를 끊었어요. ${data.retryAfterMs / 1000}초 안에 알림을 보내 보세요!`);
  }

  // 개발용: 색인별 연결 수를 2초마다 확인해요.
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/dev/stats`);
        setStats(await res.json());
      } catch {
        setStats(null);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  const count = (record: Record<string, number> | undefined, key: string) => record?.[key] ?? 0;

  return (
    <>
      <section className="card">
        <h2>알림 보내기</h2>
        <form onSubmit={handleSubmit} className="notice-form">
          <select value={targetValue} onChange={(e) => setTargetValue(e.target.value)} aria-label="받는 대상">
            <option value="all">전체</option>
            {CLASSROOMS.map((classroom) => (
              <option key={classroom.id} value={`class:${classroom.id}`}>
                {classroom.name}
              </option>
            ))}
            {STUDENTS.map((student) => (
              <option key={student.id} value={`student:${student.id}`}>
                {student.name}에게만
              </option>
            ))}
          </select>
          <input
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="보낼 내용을 입력하세요"
          />
          <button type="submit" disabled={!message.trim()}>
            보내기
          </button>
          <button type="button" className="secondary" onClick={handleSample}>
            예시 보내기
          </button>
        </form>
        {info && <p className="info">{info}</p>}
      </section>

      <section className="card">
        <h2>🛠 개발 도구</h2>
        {stats === null ? (
          <p>서버 상태: 확인 중…</p>
        ) : (
          <table className="stats">
            <tbody>
              <tr>
                <th>전체 연결</th>
                <td>{stats.connections}개</td>
              </tr>
              {CLASSROOMS.map((classroom) => (
                <tr key={classroom.id}>
                  <th>{classroom.name}</th>
                  <td>
                    {count(stats.classes, classroom.id)}개
                    <span className="muted">
                      {" ("}
                      {STUDENTS.filter((student) => student.classId === classroom.id)
                        .map((student) => `${student.name} ${count(stats.students, student.id)}`)
                        .join(", ")}
                      {")"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted">2초마다 갱신해요. 서버 색인 원본: <code>{stats ? JSON.stringify(stats) : "-"}</code></p>
        <button type="button" className="danger" onClick={handleDrop}>
          모든 연결 끊기 (10초 뒤 재접속)
        </button>
      </section>

      {sent.length > 0 && (
        <section className="card">
          <h2>보낸 알림</h2>
          <ul className="notice-list">
            {sent.map((notification) => (
              <li key={notification.id} className={`notice ${notification.kind}`}>
                <span className="notice-id">
                  #{notification.id} <span className="tag">{describe(notification.target)}</span>
                </span>
                <p className="notice-message">{notification.message}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
