import type { Classroom, Student } from "./types";

// 서버의 src/data.ts와 같은 목록이에요. 화면에서 수강생을 고르고, 반 이름을 보여 줄 때 써요.
export const CLASSROOMS: Classroom[] = [
  { id: "frontend-1", name: "프론트엔드 1반" },
  { id: "backend-1", name: "백엔드 1반" },
];

export const STUDENTS: Student[] = [
  { id: "s1", name: "김하늘", classId: "frontend-1" },
  { id: "s2", name: "이도윤", classId: "frontend-1" },
  { id: "s3", name: "박서연", classId: "backend-1" },
  { id: "s4", name: "최민준", classId: "backend-1" },
];

export function findStudent(id: string | undefined) {
  return STUDENTS.find((student) => student.id === id);
}

export function classroomName(id: string) {
  return CLASSROOMS.find((classroom) => classroom.id === id)?.name ?? id;
}
