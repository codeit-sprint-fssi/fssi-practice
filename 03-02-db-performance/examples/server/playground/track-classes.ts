// [6] 강사 시연: 트랙의 반 목록과 반별 수강생 수
//   GET /api/tracks/:track/classes   (track: frontend, backend, fullstack, ai, data)
//
// 반 목록을 한 번 가져온 뒤, 반마다 수강생 수를 따로 세요. (N+1)
import { prisma } from "../src/db.js";

export async function getTrackClasses(track: string) {
  const classes = await prisma.class.findMany({
    where: { slug: { startsWith: `${track}-` } },
    orderBy: { id: "asc" },
  });

  const result = [];
  for (const c of classes) {
    const studentCount = await prisma.student.count({ where: { classId: c.id } });
    result.push({ slug: c.slug, name: c.name, studentCount });
  }
  return result;
}
