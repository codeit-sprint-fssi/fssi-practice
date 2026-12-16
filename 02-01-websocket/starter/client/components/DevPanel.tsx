"use client";

import { useState } from "react";
import { API_URL } from "@/lib/config";

type Stats = { connections: number; rooms: Record<string, number> };

// 실습 결과를 확인할 때 쓰는 개발 도구예요.
export default function DevPanel() {
  const [info, setInfo] = useState("");

  async function dropConnections() {
    const res = await fetch(`${API_URL}/dev/drop-connections`, { method: "POST" });
    const { dropped } = await res.json();
    setInfo(`연결 ${dropped}개를 끊었어요. 잠시 뒤 자동으로 다시 연결돼요.`);
  }

  async function showStats() {
    const res = await fetch(`${API_URL}/dev/stats`);
    const stats: Stats = await res.json();
    const rooms = Object.entries(stats.rooms)
      .map(([room, count]) => `${room} ${count}명`)
      .join(", ");
    setInfo(`연결 ${stats.connections}개 · ${rooms}`);
  }

  return (
    <section className="card dev-panel">
      <h2>🛠 개발 도구</h2>
      <div className="dev-actions">
        <button className="secondary" onClick={showStats}>
          서버 상태 보기
        </button>
        <button className="danger" onClick={dropConnections}>
          모든 연결 끊기
        </button>
      </div>
      {info && <p className="info">{info}</p>}
    </section>
  );
}
