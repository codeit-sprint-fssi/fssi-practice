"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

type ChatMessage = { id: number; author: string; text: string; sentAt: string };

const SERVER_URL = "http://localhost:4000"; // examples/server의 socketio-chat 서버

export default function LiveChat() {
  const [lines, setLines] = useState<string[]>([]);
  const [connected, setConnected] = useState(false);
  const [text, setText] = useState("");
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    // 1) 컴포넌트가 화면에 나타나면 연결해요.
    const socket = io(SERVER_URL);
    socketRef.current = socket;

    // 2) 이벤트를 받을 리스너를 등록해요.
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("system", (text: string) => setLines((prev) => [...prev, `📢 ${text}`]));
    socket.on("chat:message", (message: ChatMessage) =>
      setLines((prev) => [...prev, `${message.author}: ${message.text}`])
    );

    // 3) 컴포넌트가 사라지면(또는 Strict Mode가 한 번 정리하면) 연결을 닫아요.
    return () => {
      socket.disconnect();
    };
  }, []);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    socketRef.current?.emit("chat:send", { author: "React", text });
    setText("");
  }

  return (
    <section className="card">
      <h1>React에서 Socket.io 쓰기</h1>
      <p className="muted">{connected ? "🟢 연결됨" : "🟠 연결 중"}</p>
      <ul>
        {lines.map((line, index) => (
          <li key={index}>{line}</li>
        ))}
      </ul>
      <form onSubmit={handleSubmit}>
        <input value={text} onChange={(event) => setText(event.target.value)} placeholder="메시지" />
        <button>보내기</button>
      </form>
    </section>
  );
}
