// 수강생 프로필 API
import { Router } from "express";
import { cacheDel, cacheGet, cacheSet, keys } from "../cache.js";
import { prisma } from "../db.js";

export type StudentProfile = { id: number; name: string; email: string; bio: string; classSlug: string };

/** 프로필 캐시는 자주 읽히고 바뀔 때 바로 맞아야 해요. 쓰기 때마다 갱신하므로 TTL은 하루로 넉넉하게 둬요. */
const STUDENT_TTL_SECONDS = 24 * 60 * 60;

async function loadProfile(id: number): Promise<StudentProfile | null> {
  const s = await prisma.student.findUnique({ where: { id }, include: { class: true } });
  return s && { id: s.id, name: s.name, email: s.email, bio: s.bio, classSlug: s.class.slug };
}

export const studentsRouter = Router();

// 프로필 조회: 캐시를 먼저 봐요. (Write-Through에서 읽기는 캐시에서 해요)
studentsRouter.get("/api/students/:id", async (req, res) => {
  const id = Number(req.params.id);
  const key = keys.student(id);

  const cached = await cacheGet<StudentProfile>(key);
  if (cached) {
    res.set("X-Cache", "HIT").json(cached);
    return;
  }
  // 캐시에 없으면(처음 읽을 때, TTL이 지났을 때) 데이터베이스에서 읽어서 채워요.
  const profile = await loadProfile(id);
  if (!profile) {
    res.status(404).json({ error: `수강생을 찾을 수 없어요: ${id}` });
    return;
  }
  await cacheSet(key, profile, STUDENT_TTL_SECONDS);
  res.set("X-Cache", "MISS").json(profile);
});

// 프로필 수정: { name?, bio? }
studentsRouter.put("/api/students/:id", async (req, res) => {
  const id = Number(req.params.id);
  const data: { name?: string; bio?: string } = {};
  if (typeof req.body?.name === "string" && req.body.name.trim()) data.name = req.body.name.trim();
  if (typeof req.body?.bio === "string") data.bio = req.body.bio.trim();

  const exists = await prisma.student.findUnique({ where: { id } });
  if (!exists) {
    res.status(404).json({ error: `수강생을 찾을 수 없어요: ${id}` });
    return;
  }

  // 원본(데이터베이스)을 먼저 바꿔요.
  await prisma.student.update({ where: { id }, data });
  const profile = (await loadProfile(id))!;

  // [TODO 4-1] Write-Through: 바뀐 프로필(profile)을 캐시에도 바로 써요.
  //   그러면 다음 읽기는 처음부터 캐시 HIT이고 새 값이에요. TTL은 STUDENT_TTL_SECONDS를 써요.

  // [TODO 4-2] 바뀐 이름이 보이는 다른 화면이 있나요? 있다면 그 캐시도 지워요.

  res.json(profile);
});
