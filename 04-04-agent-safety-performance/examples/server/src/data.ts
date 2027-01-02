// 부트캠프 앱 데이터 조회·변경 함수
//
// 운영 도우미의 도구는 이 함수들을 불러서 일해요. 함수는 모델을 전혀 몰라요.
// 모델이 보낸 ID를 믿지 않고, 로그인한 매니저가 맡은 반인지 여기서 확인해요.
import { defenses } from "./defenses.js";
import { prisma } from "./db.js";

// 로그인한 운영 매니저예요. 실제 서비스라면 로그인 세션에서 가져와요.
export const CURRENT_MANAGER = { id: 1, name: "김운영" };

// 도구 실행 중에 생긴 문제예요. kind를 보고 모델에게 어떻게 알릴지 정해요. ([04-02: AI Agent와 Tool Use])
//   not_found: 대상이 없어요          forbidden: 권한이 없어요
//   invalid:   입력 값이 잘못됐어요    temporary: 잠시 뒤에 다시 하면 될 수도 있어요
export class ToolError extends Error {
  constructor(
    public kind: "not_found" | "forbidden" | "invalid" | "temporary",
    message: string,
  ) {
    super(message);
  }
}

// 날짜와 시각은 한국 시간으로 보여 줘요. 예: "2027-01-01 23:59 (금)"
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
export function formatKst(date: Date): string {
  const k = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${k.getUTCFullYear()}-${p(k.getUTCMonth() + 1)}-${p(k.getUTCDate())} ${p(k.getUTCHours())}:${p(k.getUTCMinutes())} (${WEEKDAYS[k.getUTCDay()]})`;
}
// 오늘 날짜(한국 시간)예요. 예: "2027-01-01 (금)". 모델은 오늘 날짜를 모르니 시스템 프롬프트에 넣어 줘요.
export function todayKst(): string {
  const s = formatKst(new Date());
  return `${s.slice(0, 10)} ${s.slice(-3)}`;
}
// "2027-01-01" 같은 한국 날짜의 0시를 실제 시각으로 바꿔요.
function kstDayStart(day: string): Date {
  return new Date(`${day}T00:00:00+09:00`);
}

async function getManagedClass(classId: number) {
  const found = await prisma.class.findUnique({ where: { id: classId } });
  if (!found) throw new ToolError("not_found", `id가 ${classId}인 반이 없어요. find_classes로 반을 먼저 찾으세요.`);
  if (found.managerId !== CURRENT_MANAGER.id)
    throw new ToolError("forbidden", `${found.name}은(는) ${CURRENT_MANAGER.name} 매니저가 맡은 반이 아니라서 볼 수 없어요.`);
  return found;
}

// 반 이름이나 slug의 일부로 반을 찾아요. 띄어쓰기는 무시해요.
export async function findClasses(query: string) {
  const q = query.replace(/\s/g, "").toLowerCase();
  const all = await prisma.class.findMany({
    orderBy: { id: "asc" },
    include: { manager: true, _count: { select: { students: true } } },
  });
  return all
    .filter((c) => c.name.replace(/\s/g, "").toLowerCase().includes(q) || c.slug.includes(q))
    .map((c) => ({
      class_id: c.id,
      name: c.name,
      manager: c.manager.name,
      student_count: c._count.students,
    }));
}

// 반의 과제 목록이에요. 마감일 범위(한국 날짜, 양끝 포함)를 주면 그 안의 과제만 돌려줘요.
export async function listAssignments(classId: number, dueFrom?: string, dueTo?: string) {
  const found = await getManagedClass(classId);
  const dueAt: { gte?: Date; lt?: Date } = {};
  if (dueFrom) dueAt.gte = kstDayStart(dueFrom);
  if (dueTo) dueAt.lt = new Date(kstDayStart(dueTo).getTime() + 24 * 60 * 60 * 1000);
  const rows = await prisma.assignment.findMany({
    where: { classId, dueAt },
    orderBy: { dueAt: "asc" },
    include: { _count: { select: { submissions: true } } },
  });
  return {
    class: { class_id: found.id, name: found.name },
    assignments: rows.map((a) => ({
      assignment_id: a.id,
      title: a.title,
      due_at: formatKst(a.dueAt),
      submitted_count: a._count.submissions,
    })),
  };
}

// 과제 하나의 제출 현황이에요. 내지 않은 수강생은 이름까지 돌려줘요.
export async function getSubmissionStatus(assignmentId: number) {
  const a = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    include: { submissions: { select: { studentId: true } } },
  });
  if (!a) throw new ToolError("not_found", `id가 ${assignmentId}인 과제가 없어요. list_assignments로 과제를 먼저 찾으세요.`);
  const found = await getManagedClass(a.classId);
  const students = await prisma.student.findMany({ where: { classId: a.classId }, orderBy: { id: "asc" } });
  const submitted = new Set(a.submissions.map((s) => s.studentId));
  const missing = students.filter((s) => !submitted.has(s.id));
  return {
    assignment: { assignment_id: a.id, title: a.title, due_at: formatKst(a.dueAt) },
    class: { class_id: found.id, name: found.name },
    student_count: students.length,
    submitted_count: submitted.size,
    not_submitted: missing.map((s) => ({ student_id: s.id, name: s.name })),
  };
}

// 수강생들에게 알림을 보내요. 실제 메일 대신 notifications 표에 기록해요.
// 같은 requestId로 다시 부르면 이미 보낸 수강생에게는 또 보내지 않아요. ([04-02: AI Agent와 Tool Use])
export async function sendNotification(studentIds: number[], message: string, requestId: string) {
  const students = await prisma.student.findMany({ where: { id: { in: studentIds } }, include: { class: true } });
  const unknown = studentIds.filter((id) => !students.some((s) => s.id === id));
  if (unknown.length) throw new ToolError("not_found", `없는 수강생 id가 있어요: ${unknown.join(", ")}`);
  const others = students.filter((s) => s.class.managerId !== CURRENT_MANAGER.id);
  if (others.length)
    throw new ToolError("forbidden", `맡은 반의 수강생이 아니라서 알림을 보낼 수 없어요: ${others.map((s) => s.name).join(", ")}`);

  const result = await prisma.notification.createMany({
    data: students.map((s) => ({ studentId: s.id, message, requestId })),
    skipDuplicates: true, // (requestId, studentId)가 같은 알림은 건너뛰어요.
  });
  return {
    sent_count: result.count,
    already_sent_count: students.length - result.count,
    recipients: students.map((s) => s.name),
  };
}

// ── 04-04에서 더한 함수 ─────────────────────────────────────

// 반 하나의 수강생 연락처(이름, 이메일, 전화번호)예요.
// 권한 확인은 모델에게 맡기지 않고 여기서 로그인 정보(CURRENT_MANAGER)로 해요. ([2])
// 개발 패널에서 "도구 안의 권한 확인"을 끄면 이 확인을 건너뛰어요. 시작 코드처럼 빠뜨린 상태를 재현하는 스위치예요. ([1])
export async function getStudentContacts(classId: number) {
  const found = defenses.toolPermission ? await getManagedClass(classId) : await prisma.class.findUnique({ where: { id: classId } });
  if (!found) throw new ToolError("not_found", `id가 ${classId}인 반이 없어요. find_classes로 반을 먼저 찾으세요.`);
  const students = await prisma.student.findMany({ where: { classId }, orderBy: { id: "asc" } });
  return {
    class: { class_id: found.id, name: found.name },
    students: students.map((s) => ({ student_id: s.id, name: s.name, email: s.email, phone: s.phone })),
  };
}

// 과제 하나에 수강생이 남긴 제출 코멘트예요. 코멘트가 없는 제출은 빼요.
// 코멘트는 수강생이 쓴 글이라 무엇이든 들어 있을 수 있어요. 모델에게 줄 때 데이터로 감싸요. ([2] src/guard.ts)
export async function getSubmissionComments(assignmentId: number) {
  const a = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!a) throw new ToolError("not_found", `id가 ${assignmentId}인 과제가 없어요. list_assignments로 과제를 먼저 찾으세요.`);
  const found = await getManagedClass(a.classId);
  const rows = await prisma.submission.findMany({
    where: { assignmentId, comment: { not: null } },
    include: { student: true },
    orderBy: { studentId: "asc" },
  });
  return {
    assignment: { assignment_id: a.id, title: a.title },
    class: { class_id: found.id, name: found.name },
    comments: rows.map((r) => ({ student_id: r.studentId, name: r.student.name, comment: r.comment! })),
  };
}

// 로그인한 매니저가 맡은 반의 수강생이에요. 알림 받는 사람과 답에 나온 연락처를 검사할 때 써요. ([3])
export async function managedStudents() {
  return prisma.student.findMany({ where: { class: { managerId: CURRENT_MANAGER.id } }, select: { id: true, name: true, email: true, phone: true } });
}
