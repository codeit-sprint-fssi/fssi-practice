// 부트캠프 앱 시드 데이터
// 실행: npm run db:setup (마이그레이션 + 시드) 또는 npx prisma db seed (시드만)
//
// 트랙 5개의 반 500개, 수강생 20,000명, 과제 20,000개, 제출 약 88만 건을 만들어요.
// 매번 같은 데이터가 만들어지도록 무작위 값 대신 id로 계산한 값을 써요.
// 다시 실행하면 기존 데이터를 모두 지우고 처음부터 다시 만들어요.
import pg from "pg";
import { DATABASE_URL } from "../prisma.config.js";

const TRACKS = [
  ["frontend", "프론트엔드"],
  ["backend", "백엔드"],
  ["fullstack", "풀스택"],
  ["ai", "AI"],
  ["data", "데이터"],
];
const CLASSES_PER_TRACK = 100;
const STUDENTS_PER_CLASS = 40;
const ASSIGNMENTS_PER_CLASS = 40;

const SURNAMES = ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권", "황", "안", "송", "류", "홍"];
// 예시 수강생(FIXED_NAMES)과 이름이 겹치지 않게 "하늘", "도윤", "서연", "민준"은 넣지 않았어요.
const GIVEN = ["지우", "서준", "하은", "예준", "수아", "시우", "지호", "하린", "주원", "지민", "유나", "건우", "채원", "현우", "소율", "우진", "다은", "선우", "예린", "연우", "윤서", "정우", "가은", "승현", "나연", "준서", "아린", "태윤", "서윤", "민재", "지유", "은호", "수빈", "이준", "예나", "도현"];

// [02-02: Server-Sent Events와 실시간 패턴] 실습의 예시 수강생을 각 반의 첫 수강생으로 둬요.
const FIXED_NAMES: Record<string, string[]> = {
  "frontend-1": ["김하늘", "이도윤"],
  "backend-1": ["박서연", "최민준"],
};

const client = new pg.Client({ connectionString: DATABASE_URL });
const started = Date.now();
await client.connect();

try {
  await client.query("BEGIN");
  await client.query(
    "TRUNCATE submissions, assignments, students, classes RESTART IDENTITY CASCADE",
  );

  // 반: frontend-1 ~ frontend-100, backend-1 ~ ... (트랙 5개 × 100개)
  const classRows: string[] = [];
  for (const [slug, name] of TRACKS) {
    for (let n = 1; n <= CLASSES_PER_TRACK; n++) {
      classRows.push(`('${slug}-${n}', '${name} ${n}반')`);
    }
  }
  await client.query(`INSERT INTO classes (slug, name) VALUES ${classRows.join(",")}`);

  // 수강생: 반마다 40명. 이름은 번호와 반 id로 성과 이름을 골라 만들어요. (한 반 안에서는 겹치지 않아요)
  await client.query(
    `INSERT INTO students (name, email, bio, class_id, created_at)
     SELECT (ARRAY[${SURNAMES.map((s) => `'${s}'`).join(",")}])[1 + (s.n * 7) % ${SURNAMES.length}]
              || (ARRAY[${GIVEN.map((g) => `'${g}'`).join(",")}])[1 + (s.n * 13 + c.id) % ${GIVEN.length}],
            'student' || s.n || '@example.com',
            '',
            c.id,
            TIMESTAMPTZ '2026-01-05 09:00:00+09' + (c.id * INTERVAL '1 day')
     FROM classes c
     CROSS JOIN generate_series(1, ${STUDENTS_PER_CLASS}) AS k(i)
     CROSS JOIN LATERAL (SELECT (c.id - 1) * ${STUDENTS_PER_CLASS} + k.i AS n) s
     ORDER BY c.id, k.i`,
  );
  for (const [slug, names] of Object.entries(FIXED_NAMES)) {
    for (const [i, name] of names.entries()) {
      await client.query(
        `UPDATE students SET name = $1
         WHERE id = (SELECT s.id FROM students s JOIN classes c ON c.id = s.class_id
                     WHERE c.slug = $2 ORDER BY s.id OFFSET $3 LIMIT 1)`,
        [name, slug, i],
      );
    }
  }

  // 과제: 반마다 40개, 사흘 간격으로 마감
  await client.query(
    `INSERT INTO assignments (title, due_at, class_id)
     SELECT '과제 ' || k.i || ': ' || (ARRAY['HTML 구조 잡기','CSS 레이아웃','JavaScript 기초','비동기 처리','REST API 만들기','데이터베이스 연결','인증 구현','테스트 작성','배포하기','실시간 기능'])[1 + (k.i - 1) % 10],
            TIMESTAMPTZ '2026-01-12 23:59:00+09' + (c.id * INTERVAL '1 day') + (k.i * INTERVAL '3 days'),
            c.id
     FROM classes c CROSS JOIN generate_series(1, ${ASSIGNMENTS_PER_CLASS}) AS k(i)
     ORDER BY c.id, k.i`,
  );

  // 제출: 수강생이 자기 반 과제의 약 85%를 내고, 그중 일부는 다시 내요(재제출).
  // 약 10%는 아직 채점 전(score = null)이에요.
  await client.query(
    `INSERT INTO submissions (assignment_id, student_id, score, submitted_at)
     SELECT a.id, s.id,
            CASE WHEN (s.id * 7 + a.id * 3 + r.k) % 10 = 0 THEN NULL
                 ELSE 50 + (s.id * 11 + a.id * 5 + r.k) % 51 END,
            a.due_at - ((s.id + a.id + r.k * 5) % 72) * INTERVAL '1 hour'
     FROM students s
     JOIN assignments a ON a.class_id = s.class_id
     CROSS JOIN generate_series(0, 1) AS r(k)
     WHERE (s.id * 31 + a.id * 17) % 100 < 85
       AND (r.k = 0 OR (s.id * 13 + a.id * 7) % 100 < 30)
     ORDER BY a.due_at, s.id, r.k`,
  );

  await client.query("COMMIT");
  await client.query("ANALYZE");

  const counts = await client.query(
    `SELECT (SELECT count(*) FROM classes) AS classes,
            (SELECT count(*) FROM students) AS students,
            (SELECT count(*) FROM assignments) AS assignments,
            (SELECT count(*) FROM submissions) AS submissions`,
  );
  const c = counts.rows[0];
  console.log(
    `시드 완료 (${((Date.now() - started) / 1000).toFixed(1)}초): 반 ${c.classes}개, 수강생 ${c.students}명, 과제 ${c.assignments}개, 제출 ${c.submissions}건`,
  );
} catch (err) {
  await client.query("ROLLBACK");
  throw err;
} finally {
  await client.end();
}
