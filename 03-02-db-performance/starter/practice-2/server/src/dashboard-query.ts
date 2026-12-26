// 반 대시보드를 데이터베이스에서 계산하는 함수
// [03-01: Redis와 캐싱 전략] 실습 2와 같은 코드예요. 03-01에서는 결과를 캐시해서 가렸고, 이번에는 캐시 없이 고쳐요.
//
// 외래 키 열에 인덱스가 있어서 쿼리 하나하나는 빨라요. 그런데 과제마다, 수강생마다 쿼리를 따로 보내요.
// 반에 과제가 40개, 수강생이 40명이면 쿼리가 3 + 40 + 40 = 83번이에요.
import { prisma } from "./db.js";

export type Dashboard = {
  class: { slug: string; name: string };
  studentCount: number;
  assignments: { id: number; title: string; dueAt: string; submittedCount: number; averageScore: number | null }[];
  students: { id: number; name: string; submissionCount: number; lastSubmittedAt: string | null }[];
  generatedAt: string; // 이 결과를 계산한 시각
};

/** 평균 점수를 소수점 첫째 자리까지 반올림해요. 제출이 없으면 null이에요. */
const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

/** 반 대시보드를 계산해요. 반이 없으면 null을 돌려줘요. */
export async function getDashboardFromDb(slug: string): Promise<Dashboard | null> {
  const cls = await prisma.class.findUnique({ where: { slug } });
  if (!cls) return null;

  const students = await prisma.student.findMany({
    where: { classId: cls.id },
    orderBy: { id: "asc" },
  });
  const assignments = await prisma.assignment.findMany({
    where: { classId: cls.id },
    orderBy: { dueAt: "asc" },
  });

  // ── TODO 2: 과제마다 제출 수와 평균 점수 ─────────────────────────────
  // 지금은 과제 수만큼 aggregate 쿼리를 보내요. (과제 40개 → 40번)
  // 이 반의 과제 전체를 한 번의 groupBy 쿼리로 묶어 세고, 결과를 과제 id로 찾아 짝지어 주세요.
  // 제출이 하나도 없는 과제는 groupBy 결과에 나오지 않아요. 그런 과제는 제출 수 0, 평균 null이에요.
  const assignmentStats = [];
  for (const a of assignments) {
    const agg = await prisma.submission.aggregate({
      where: { assignmentId: a.id },
      _count: { _all: true },
      _avg: { score: true },
    });
    assignmentStats.push({
      id: a.id,
      title: a.title,
      dueAt: a.dueAt.toISOString(),
      submittedCount: agg._count._all,
      averageScore: round1(agg._avg.score),
    });
  }

  // ── TODO 3: 수강생마다 제출 수와 마지막 제출 시각 ───────────────────────
  // 지금은 수강생 수만큼 aggregate 쿼리를 보내요. (수강생 40명 → 40번)
  // TODO 2처럼 한 번의 쿼리로 바꿔 주세요. 고친 뒤에는 터미널의 쿼리 로그에서 Prisma가 보낸 SQL도 확인하세요.
  const studentStats = [];
  for (const s of students) {
    const agg = await prisma.submission.aggregate({
      where: { studentId: s.id },
      _count: { _all: true },
      _max: { submittedAt: true },
    });
    studentStats.push({
      id: s.id,
      name: s.name,
      submissionCount: agg._count._all,
      lastSubmittedAt: agg._max.submittedAt?.toISOString() ?? null,
    });
  }

  return {
    class: { slug: cls.slug, name: cls.name },
    studentCount: students.length,
    assignments: assignmentStats,
    students: studentStats,
    generatedAt: new Date().toISOString(),
  };
}
