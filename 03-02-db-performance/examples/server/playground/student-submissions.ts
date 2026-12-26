// [6] 함께 실습: 수강생 한 명의 제출 기록
//   GET /api/students/:id/submissions
//
// 제출 목록을 한 번 가져온 뒤, 제출마다 과제 제목을 따로 가져와요. (N+1)
// [6]의 안내를 따라 이 파일을 고쳐 보세요. 저장하면 서버가 다시 켜져요.
import { prisma } from "../src/db.js";

export async function getStudentSubmissions(studentId: number) {
  const submissions = await prisma.submission.findMany({
    where: { studentId },
    orderBy: { submittedAt: "desc" },
  });

  const result = [];
  for (const s of submissions) {
    const assignment = await prisma.assignment.findUnique({ where: { id: s.assignmentId } });
    result.push({
      id: s.id,
      assignmentTitle: assignment?.title ?? null,
      score: s.score,
      submittedAt: s.submittedAt,
    });
  }
  return result;
}
