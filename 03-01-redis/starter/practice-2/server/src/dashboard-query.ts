// 반 대시보드를 데이터베이스에서 계산하는 함수
// 이 함수는 일부러 느리게 만들었어요. (인덱스가 없는 열로 찾고, 수강생·과제마다 쿼리를 따로 보내요)
// 왜 느린지와 고치는 방법은 [03-02: 데이터베이스 성능 최적화] 단원에서 다뤄요.
// 이번 단원에서는 이 함수를 고치지 않고, 결과를 Redis에 캐시해서 빠르게 만들어요.
import { prisma } from "./db.js";

export type Dashboard = {
  class: { slug: string; name: string };
  studentCount: number;
  assignments: { id: number; title: string; dueAt: string; submittedCount: number; averageScore: number | null }[];
  students: { id: number; name: string; submissionCount: number; lastSubmittedAt: string | null }[];
  generatedAt: string; // 이 결과를 계산한 시각
};

let dbComputations = 0;
/** 서버가 켜진 뒤 데이터베이스에서 대시보드를 계산한 횟수 (개발 도구와 자동 확인 스크립트에서 써요) */
export const getDbComputations = () => dbComputations;

/** 반 대시보드를 계산해요. 반이 없으면 null을 돌려줘요. */
export async function getDashboardFromDb(slug: string): Promise<Dashboard | null> {
  dbComputations++;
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

  // 과제마다 제출 수와 평균 점수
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
      averageScore: agg._avg.score === null ? null : Math.round(agg._avg.score * 10) / 10,
    });
  }

  // 수강생마다 제출 수와 마지막 제출 시각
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
