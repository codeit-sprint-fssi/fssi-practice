"use client";

import { useNoticeStream } from "@/hooks/useNoticeStream";
import { STATUS_LABEL } from "@/lib/types";

export default function NoticeFeed() {
  const { notices, status } = useNoticeStream();

  return (
    <section className="card">
      <h1>실시간 공지 (cleanup 있음)</h1>
      <p className="muted">{STATUS_LABEL[status]}</p>
      <ul>
        {notices.map((notice) => (
          <li key={notice.id}>
            #{notice.id} {notice.message}
          </li>
        ))}
      </ul>
    </section>
  );
}
