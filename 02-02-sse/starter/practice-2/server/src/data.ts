import type { Classroom, Student } from "./types.js";

// 부트캠프의 반 목록이에요. 반 id를 채널 이름으로 써요. (02-01 실습과 같은 목록이에요)
export const CLASSROOMS: Classroom[] = [
  { id: "frontend-1", name: "프론트엔드 1반" },
  { id: "backend-1", name: "백엔드 1반" },
];

// 예시 수강생이에요. 로그인 대신 화면에서 이 중 한 명을 골라요. 반은 서버가 이 목록에서 정해요.
export const STUDENTS: Student[] = [
  { id: "s1", name: "김하늘", classId: "frontend-1" },
  { id: "s2", name: "이도윤", classId: "frontend-1" },
  { id: "s3", name: "박서연", classId: "backend-1" },
  { id: "s4", name: "최민준", classId: "backend-1" },
];

export function findStudent(id: string) {
  return STUDENTS.find((student) => student.id === id);
}

export function findClassroom(id: string) {
  return CLASSROOMS.find((classroom) => classroom.id === id);
}
