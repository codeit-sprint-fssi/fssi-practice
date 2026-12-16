"use client";

import { useEffect, useRef, useState } from "react";
import { useChat, type ConnectionStatus } from "@/hooks/useChat";
import type { Student } from "@/lib/types";
import DevPanel from "./DevPanel";

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connecting: "연결 중",
  connected: "연결됨",
  reconnecting: "재연결 중",
  disconnected: "연결 끊김",
};

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
}

export default function ChatRoom({ student }: { student: Student }) {
  const { items, status, classroom, reconnectAttempt, send } = useChat(student.id);
  const [text, setText] = useState("");
  const listRef = useRef<HTMLUListElement>(null);

  // 반에 입장했고, 연결이 끊겨 다시 연결하는 중이 아닐 때만 보낼 수 있어요.
  const canSend = classroom !== null && status !== "reconnecting" && status !== "disconnected";

  // 새 메시지가 오면 목록 맨 아래로 스크롤해요.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [items]);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    send(text);
    setText("");
  }

  return (
    <>
      <section className="card chat">
        <div className="status-bar">
          <span className={`status status-${status}`}>
            <span className="dot" aria-hidden />
            {STATUS_LABEL[status]}
            {status === "reconnecting" && reconnectAttempt > 0 && ` (${reconnectAttempt}번째 시도)`}
          </span>
          <span className="muted">
            {student.name} · {classroom ? classroom.name : "반 입장 전"}
          </span>
        </div>

        <ul className="message-list" ref={listRef}>
          {items.length === 0 && <li className="empty">아직 메시지가 없어요. 첫 메시지를 보내 보세요.</li>}
          {items.map((item) =>
            item.kind === "system" ? (
              <li key={item.message.id} className="system-message">
                {item.message.text}
              </li>
            ) : (
              <li
                key={item.message.id}
                className={`chat-message ${item.message.authorId === student.id ? "mine" : ""}`}
              >
                <span className="author">{item.message.author}</span>
                <p className="bubble">{item.message.text}</p>
                <time className="muted">{formatTime(item.message.sentAt)}</time>
              </li>
            )
          )}
        </ul>

        <form className="chat-form" onSubmit={handleSubmit}>
          <input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={canSend ? "메시지를 입력하세요" : "반에 입장하면 보낼 수 있어요"}
            aria-label="메시지"
            disabled={!canSend}
          />
          <button disabled={!text.trim() || !canSend}>보내기</button>
        </form>
      </section>

      <DevPanel />
    </>
  );
}
