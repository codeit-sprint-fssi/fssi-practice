"use client";

import { useNotifications } from "@/hooks/useNotifications";
import { classroomName } from "@/lib/students";
import type { ConnectionStatus, Notification, Student } from "@/lib/types";

const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connecting: "연결 중",
  open: "연결됨",
  reconnecting: "재연결 중",
  closed: "연결 끊김",
};

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

/** 알림의 대상을 짧은 꼬리표로 보여 줘요. */
function targetLabel(notification: Notification) {
  const { target } = notification;
  if (target.scope === "all") return "전체";
  if (target.scope === "class") return classroomName(target.classId);
  return "나에게";
}

function NotificationList({ items, empty }: { items: Notification[]; empty: string }) {
  if (items.length === 0) return <p className="empty">{empty}</p>;
  return (
    <ul className="notice-list">
      {items.map((notification) => (
        // 서버를 재시작하면 번호가 1부터 다시 시작해서, id만으로는 key가 겹칠 수 있어요.
        <li key={`${notification.id}-${notification.createdAt}`} className={`notice ${notification.kind}`}>
          <span className="notice-id">
            #{notification.id} <span className="tag">{targetLabel(notification)}</span>
          </span>
          <p className="notice-message">{notification.message}</p>
          <time className="muted">{formatTime(notification.createdAt)}</time>
        </li>
      ))}
    </ul>
  );
}

export default function NotificationBoard({ student }: { student: Student }) {
  const { notices, personal, status, lastEventId } = useNotifications(student.id);

  return (
    <>
      <section className="card">
        <div className="status-bar">
          <strong>
            {student.name} · {classroomName(student.classId)}
          </strong>
          <span className={`status status-${status}`}>
            <span className="dot" aria-hidden />
            {STATUS_LABEL[status]}
          </span>
          <span className="muted">
            마지막으로 받은 이벤트 ID: <code>{lastEventId || "없음"}</code>
          </span>
        </div>
        <h2>🔔 나에게 온 알림 ({personal.length})</h2>
        <NotificationList items={personal} empty="아직 나에게 온 알림이 없어요." />
      </section>

      <section className="card">
        <h2>📢 공지 ({notices.length})</h2>
        <NotificationList items={notices} empty="아직 받은 공지가 없어요. 관리자 화면에서 보내 보세요." />
      </section>

      <p className="muted">
        <a href="/">다른 수강생으로 바꾸기</a> · <a href="/admin" target="_blank">관리자 화면 열기</a>
      </p>
    </>
  );
}
