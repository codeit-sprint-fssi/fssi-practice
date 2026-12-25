# [03-01: Redis와 캐싱 전략] 실습 코드

## 준비

이 단원은 Node.js 말고도 **Docker Desktop**이 필요합니다(Windows는 WSL 2 기반). Redis와 PostgreSQL을 `docker-compose.yml` 하나로 함께 띄웁니다. 자세한 순서는 교재의 "실습 준비"에 있습니다.

## 폴더 구성

| 폴더 | 내용 |
|---|---|
| `docker-compose.yml` | Redis 8.12(6379번 포트)와 PostgreSQL 18.7(5432번 포트) |
| `examples/server/` | 강의 예제 서버. `src/`는 완성 코드, `playground/`는 ⌨️ 함께 실습 때 코드를 직접 쓰는 폴더, `prisma/`는 데이터베이스 스키마와 시드, `public/`은 예제 페이지 |
| `starter/practice-1/` | [3] 실습 1 시작 코드: 공지 이력을 Redis에 저장하기 (`server/`, `client/`) |
| `starter/practice-2/` | [7] 실습 2 시작 코드: 반 대시보드에 캐시 적용하기 (`server/`) |

## 설치

```bash
# 저장소 맨 위 폴더에서 시작합니다.

# Redis와 PostgreSQL 켜기
(cd 03-01-redis && docker compose up -d)

# 강의 예제 서버 + 데이터베이스 준비 (처음 한 번)
(cd 03-01-redis/examples/server && npm install && npm run db:setup)

# [3] 실습 1, [7] 실습 2 시작 코드 (실습 시간에 설치해도 됩니다)
(cd 03-01-redis/starter/practice-1/server && npm install)
(cd 03-01-redis/starter/practice-1/client && npm install)
(cd 03-01-redis/starter/practice-2/server && npm install)
```

## 실행

```bash
# 강의 예제 (교재의 각 장에 나오는 이름으로 실행합니다)
cd 03-01-redis/examples/server
npm run basics      # incr, dashboard, dashboard:ttl, dashboard:invalidate, race, stampede,
                    # session:memory:a, session:redis:a, session:lb, memory-full 등 (package.json의 scripts)

# [3] 실습 1: 터미널을 세 개 엽니다
cd 03-01-redis/starter/practice-1/server && npm run dev     # 터미널 1: 서버 http://localhost:4000
cd 03-01-redis/starter/practice-1/client && npm run dev     # 터미널 2: 화면 http://localhost:3000
cd 03-01-redis/starter/practice-1/server && npm run check   # 터미널 3: TODO 자동 확인

# [7] 실습 2: 터미널을 두 개 엽니다
cd 03-01-redis/starter/practice-2/server && npm run dev     # 터미널 1: 서버와 화면 http://localhost:4000
cd 03-01-redis/starter/practice-2/server && npm run check   # 터미널 2: TODO 자동 확인
```

- 예제 서버와 실습 서버는 4000번 포트를 씁니다. 다른 서버를 켜기 전에 켜 둔 서버를 `Ctrl + C`로 끄세요. [8]의 세션 예제는 4001번과 4002번도 씁니다.
- Redis와 PostgreSQL은 `03-01-redis` 폴더에서 `docker compose stop`으로 끕니다. 데이터는 남습니다.
- 데이터가 꼬이면 `examples/server`나 `starter/practice-2/server`에서 `npm run db:setup`을 다시 실행합니다.
