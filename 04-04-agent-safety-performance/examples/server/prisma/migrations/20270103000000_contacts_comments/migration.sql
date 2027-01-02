-- 04-04: 수강생 연락처와 제출 코멘트를 더해요.
ALTER TABLE "students" ADD COLUMN "phone" TEXT NOT NULL;
ALTER TABLE "submissions" ADD COLUMN "comment" TEXT;
