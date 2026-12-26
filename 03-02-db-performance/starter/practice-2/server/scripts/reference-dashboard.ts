// 자동 확인에서 '고치기 전' 결과를 만드는 기준 함수예요. 이 파일은 고치지 마세요.
// 실습 시작 때의 getDashboardFromDb()와 같은 계산을 해요.
import { prisma } from "../src/db.js";

export async function referenceDashboard(slug: string) {
  const cls = await prisma.class.findUnique({ where: { slug } });
  if (!cls) return null;
  const students = await prisma.student.findMany({ where: { classId: cls.id }, orderBy: { id: "asc" } });
  const assignments = await prisma.assignment.findMany({ where: { classId: cls.id }, orderBy: { dueAt: "asc" } });
  const assignmentStats = [];
  for (const a of assignments) {
    const agg = await prisma.submission.aggregate({ where: { assignmentId: a.id }, _count: { _all: true }, _avg: { score: true } });
    const avg = agg._avg.score;
    assignmentStats.push({
      id: a.id,
      title: a.title,
      dueAt: a.dueAt.toISOString(),
      submittedCount: agg._count._all,
      averageScore: avg === null ? null : Math.round(avg * 10) / 10,
    });
  }
  const studentStats = [];
  for (const s of students) {
    const agg = await prisma.submission.aggregate({ where: { studentId: s.id }, _count: { _all: true }, _max: { submittedAt: true } });
    studentStats.push({
      id: s.id,
      name: s.name,
      submissionCount: agg._count._all,
      lastSubmittedAt: agg._max.submittedAt?.toISOString() ?? null,
    });
  }
  return { class: { slug: cls.slug, name: cls.name }, studentCount: students.length, assignments: assignmentStats, students: studentStats };
}
