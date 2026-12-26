// 실습 1: 느린 쿼리 세 개
//   각 함수가 보내는 SQL과 실행 계획은 이렇게 볼 수 있어요.
//   $ npm run explain -- recent    (1. 과제별 최근 제출)
//   $ npm run explain -- queue     (2. 채점 대기열)
//   $ npm run explain -- email     (3. 이메일로 수강생 찾기)
import { prisma } from "./db.js";

/** 1. 과제별 최근 제출 20개 (과제 상세 화면) */
export function getRecentSubmissions(assignmentId: number) {
  // TODO 2: 이 함수는 고치지 않아요. prisma/schema.prisma에 인덱스를 선언해서 빠르게 만들어요.
  return prisma.submission.findMany({
    where: { assignmentId },
    orderBy: { submittedAt: "desc" },
    take: 20,
    select: { id: true, studentId: true, score: true, submittedAt: true },
  });
}

/** 2. 채점 대기열: 채점 전(score가 null) 제출을 오래 기다린 순서로 50개 (채점 조교 화면) */
export function getGradingQueue() {
  // TODO 3: 이 함수도 고치지 않아요. prisma/schema.prisma에 부분 인덱스를 선언해요.
  return prisma.submission.findMany({
    where: { score: null },
    orderBy: { submittedAt: "asc" },
    take: 50,
    select: { id: true, assignmentId: true, studentId: true, submittedAt: true },
  });
}

/**
 * 3. 이메일로 수강생 찾기 (로그인, 수강생 검색)
 * 사용자가 대소문자를 섞어 입력하거나 앞뒤에 공백을 넣어도 찾아야 해요.
 * 가입할 때 이메일은 앞뒤 공백을 지우고 소문자로 바꿔 저장해요. (시드 데이터도 모두 소문자예요)
 */
export function findStudentByEmail(email: string) {
  // TODO 4: email 열에는 유니크 인덱스(students_email_key)가 있는데, 이 쿼리는 그 인덱스를 쓰지 못해요.
  //   npm run explain -- email 로 실행 계획을 보고, 인덱스를 쓸 수 있는 조건으로 바꾸세요.
  return prisma.student.findFirst({
    where: { email: { equals: email.trim(), mode: "insensitive" } },
    select: { id: true, name: true, email: true, classId: true },
  });
}

// 실행 계획 보기(npm run explain)와 자동 확인(npm run check)에서 쓰는 예시 값이에요.
export const SAMPLE = { assignmentId: 123, email: "  Student18765@Example.COM " };
