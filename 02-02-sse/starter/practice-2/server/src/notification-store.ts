import type { Notification, Target } from "./types.js";

// 알림 저장소 (메모리)
// 실습 1의 공지 저장소와 같아요. 전체·반·개인 알림을 한 배열에 하나의 일련번호로 저장해요.
// 서버를 재시작하면 모두 사라진다는 점도 같아요. (교재 [9] 참고)

const notifications: Notification[] = [];
let lastId = 0;

/** 새 알림을 저장하고, 저장된 알림을 돌려줘요. */
export function addNotification(target: Target, message: string): Notification {
  const notification: Notification = {
    id: ++lastId,
    kind: target.scope === "student" ? "personal" : "notice",
    target,
    message,
    createdAt: new Date().toISOString(),
  };
  notifications.push(notification);
  return notification;
}

/** id가 afterId보다 큰 알림만 돌려줘요. (놓친 알림을 다시 보낼 때 사용) */
export function getNotificationsAfter(afterId: number): Notification[] {
  return notifications.filter((notification) => notification.id > afterId);
}
