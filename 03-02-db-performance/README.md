# [03-02: 데이터베이스 성능 최적화] 실습 코드

## 준비

[03-01: Redis와 캐싱 전략]에서 설치한 **Docker Desktop**(Windows는 WSL 2 기반)을 그대로 씁니다. 03-01과 같은 Redis·PostgreSQL 컨테이너를 이 폴더의 `docker-compose.yml`로 켭니다. 자세한 순서는 교재의 "실습 준비"에 있습니다.

## 폴더 구성

| 폴더 | 내용 |
|---|---|
| `docker-compose.yml` | Redis 8.12(6379번 포트)와 PostgreSQL 18.7(5432번 포트). 03-01과 같은 컨테이너에 쿼리 통계 확장(`pg_stat_statements`)을 켭니다. |
| `examples/server/` | 강의 예제 서버. `src/`는 서버 코드와 쿼리 로그 도구, `playground/`는 [6] ⌨️ 함께 실습 때 직접 고치는 파일, `prisma/`는 데이터베이스 스키마와 시드 |
| `starter/practice-1/` | [5] 실습 1 시작 코드: 실행 계획을 보고 느린 쿼리 고치기 (`server/`) |
| `starter/practice-2/` | [7] 실습 2 시작 코드: 반 대시보드의 N+1 고치기 (`server/`) |

## 설치

```bash
# 저장소 맨 위 폴더에서 시작합니다.

# Redis와 PostgreSQL 켜기 (03-01에서 켜 두었다면 PostgreSQL 컨테이너를 한 번 새로 만듭니다. 데이터는 남습니다.)
(cd 03-02-db-performance && docker compose up -d)

# 강의 예제 서버 + 데이터베이스 준비 (처음 한 번)
(cd 03-02-db-performance/examples/server && npm install && npm run db:setup)

# [5] 실습 1, [7] 실습 2 시작 코드 (실습 시간에 설치해도 됩니다)
(cd 03-02-db-performance/starter/practice-1/server && npm install && npm run db:setup)
(cd 03-02-db-performance/starter/practice-2/server && npm install && npm run db:setup)
```

## 실행

```bash
# 강의 예제
cd 03-02-db-performance/examples/server
npm run dev         # 서버 http://localhost:4000 (쿼리 로그가 이 터미널에 찍힙니다)
npm run psql        # 강의 예제 데이터베이스에 psql로 접속 (빠져나오기: \q)

# [5] 실습 1: 터미널을 두 개 엽니다
cd 03-02-db-performance/starter/practice-1/server && npm run dev         # 터미널 1: 서버와 화면 http://localhost:4000
cd 03-02-db-performance/starter/practice-1/server && npm run explain -- recent   # 터미널 2: 실행 계획 보기 (recent, queue, email)
cd 03-02-db-performance/starter/practice-1/server && npm run check       # 터미널 2: TODO 자동 확인

# [7] 실습 2: 터미널을 두 개 엽니다
cd 03-02-db-performance/starter/practice-2/server && npm run dev         # 터미널 1: 서버와 화면 http://localhost:4000
cd 03-02-db-performance/starter/practice-2/server && npm run check       # 터미널 2: TODO 자동 확인
```

- 예제 서버와 실습 서버는 4000번 포트를 씁니다. 다른 서버를 켜기 전에 켜 둔 서버를 `Ctrl + C`로 끄세요.
- 강의 예제와 두 실습은 같은 PostgreSQL 안에서 서로 다른 데이터베이스(`bootcamp_perf`, `bootcamp_p1`, `bootcamp_p2`)를 씁니다. 03-01의 `bootcamp` 데이터베이스는 건드리지 않습니다.
- Redis와 PostgreSQL은 `03-02-db-performance` 폴더에서 `docker compose stop`으로 끕니다. 데이터는 남습니다.
- 데이터나 인덱스가 꼬이면 그 폴더에서 `npm run db:setup`을 다시 실행합니다. 표와 인덱스를 모두 지우고 처음 상태로 되돌립니다. 직접 만든 마이그레이션 파일은 지워지지 않고 다시 적용됩니다.
