// 방어 층 스위치 (예제 서버에만 있어요)
//
// [1] 강사 시연에서 방어를 하나씩 끄고 켜며 공격이 어디서 막히는지 보여 주려고 만든 스위치예요.
// 개발 패널(오른쪽)의 체크 상자나 npm run attack -- --defense=none으로 바꿔요.
// 실제 서비스에는 이런 스위치를 두지 않아요. 방어는 늘 켜져 있어야 해요.
export const defenses = {
  toolPermission: true, // 도구 안에서 로그인한 매니저의 반인지 확인하기 (get_student_contacts)
  dataTags: true, // 수강생이 쓴 글(제출 코멘트)을 데이터 태그로 감싸고 시스템 프롬프트에 안내하기
  notificationCheck: true, // 알림을 승인 화면에 올리기 전에 받는 사람, 링크, 연락처 검사하기
  replyFilter: true, // 답에서 권한 밖 연락처를 가리고 허용되지 않은 링크 지우기
};

export type DefenseName = keyof typeof defenses;

export function setAllDefenses(on: boolean) {
  for (const key of Object.keys(defenses) as DefenseName[]) defenses[key] = on;
}
