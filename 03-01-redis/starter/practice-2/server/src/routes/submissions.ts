// 과제 제출 API
import { Router } from "express";
import { cacheDel, keys } from "../cache.js";
import { prisma } from "../db.js";

export const submissionsRouter = Router();

// 과제 제출: { studentId, assignmentId }
submissionsRouter.post("/api/submissions", async (req, res) => {
  const studentId = Number(req.body?.studentId);
  const assignmentId = Number(req.body?.assignmentId);
  const student = await prisma.student.findUnique({ where: { id: studentId }, include: { class: true } });
  const assignment = await prisma.assignment.findUnique({ where: { id: assignmentId } });
  if (!student || !assignment || assignment.classId !== student.classId) {
    res.status(400).json({ error: "수강생과 그 반의 과제를 골라 주세요." });
    return;
  }

  // 원본(데이터베이스)을 먼저 바꿔요.
  const submission = await prisma.submission.create({ data: { studentId, assignmentId } });

  // [TODO 3] 이 제출 때문에 내용이 바뀌는 캐시를 지워요. (무효화)
  //   어느 화면의 숫자가 바뀌는지 생각해 보세요. 캐시 키는 keys에서 만들고, cacheDel(키)로 지워요.

  res.status(201).json(submission);
});
