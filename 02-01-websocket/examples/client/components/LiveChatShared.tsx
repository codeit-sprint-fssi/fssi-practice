"use client";

import { useEffect, useState } from "react";
import { socket } from "@/lib/socket";

type ChatMessage = { id: number; author: string; text: string; sentAt: string };

export default function LiveChatShared() {
  const [lines, setLines] = useState<string[]>([]);
  const [connected, setConnected] = useState(socket.connected);
  const [text, setText] = useState("");

  useEffect(() => {
    // 리스너 함수에 이름을 붙여 둬야 cleanup에서 같은 함수를 뗄 수 있어요.
    function onConnect() {
      setConnected(true);
    }
    function onDisconnect() {
      setConnected(false);
    }
    function onSystem(text: string) {
      setLines((prev) => [...prev, `📢 ${text}`]);
    }
    function onChatMessage(message: ChatMessage) {
      setLines((prev) => [...prev, `${message.author}: ${message.text}`]);
    }

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("system", onSystem);
    socket.on("chat:message", onChatMessage);
    socket.connect();

    return () => {
      // 소켓은 계속 남아 있으니, 이 컴포넌트가 붙인 리스너를 꼭 떼요.
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("system", onSystem);
      socket.off("chat:message", onChatMessage);
      socket.disconnect();
    };
  }, []);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    socket.emit("chat:send", { author: "React", text });
    setText("");
  }

  return (
    <section className="card">
      <h1>소켓을 함께 쓰는 버전</h1>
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
