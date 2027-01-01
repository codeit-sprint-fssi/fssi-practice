# [04-02: AI Agent와 Tool Use] 실습 코드

## 준비

[03-01: Redis와 캐싱 전략]에서 설치한 **Docker Desktop**(Windows는 WSL 2 기반)을 그대로 씁니다. 03 교과목과 같은 PostgreSQL 컨테이너를 이 폴더의 `docker-compose.yml`로 켭니다. 이번 단원부터는 **Claude API 키**가 필요합니다. 키를 받는 방법은 운영 안내를 따르고, 자세한 순서는 교재의 "실습 준비"에 있습니다.

## 폴더 구성

| 폴더 | 내용 |
|---|---|
| `docker-compose.yml` | Redis 8.12(6379번 포트)와 PostgreSQL 18.7(5432번 포트). 03 교과목과 같은 컨테이너입니다. |
| `examples/server/` | 강의 예제 서버, 운영 도우미. `src/`는 데이터 조회, 도구, Agent 루프, `public/`은 채팅 화면과 개발 패널, `playground/`는 ⌨️ 함께 실습 때 직접 실행하는 파일, `scripts/`는 강사 시연 스크립트, `prisma/`는 데이터베이스 스키마와 시드 |
| `starter/practice-1/` | [4] 실습 1 시작 코드: 운영 도우미에 조회 도구 붙이기 (`server/`) |
| `starter/practice-2/` | [7] 실습 2 시작 코드: 여러 단계를 스스로 처리하는 운영 도우미 만들기 (`server/`) |

## 설치

```bash
# 저장소 맨 위 폴더에서 시작합니다.

# Redis와 PostgreSQL 켜기 (앞 단원에서 켜 두었다면 그대로 씁니다)
(cd 04-02-agent-tool-use && docker compose up -d)

# 강의 예제 서버 + 데이터베이스 준비 + API 키 파일 (처음 한 번)
(cd 04-02-agent-tool-use/examples/server && npm install && npm run db:setup && cp .env.example .env)

# [4] 실습 1, [7] 실습 2 시작 코드 (실습 시간에 설치해도 됩니다)
(cd 04-02-agent-tool-use/starter/practice-1/server && npm install && npm run db:setup && cp .env.example .env)
(cd 04-02-agent-tool-use/starter/practice-2/server && npm install && npm run db:setup && cp .env.example .env)
```

만든 `.env` 파일을 열어 `ANTHROPIC_API_KEY=` 뒤에 받은 키를 넣습니다. `.env`는 커밋되지 않습니다. Windows PowerShell에서는 `cp` 대신 `copy`를 씁니다.

## 실행

```bash
# 강의 예제
cd 04-02-agent-tool-use/examples/server
npm run dev                             # 서버와 화면 http://localhost:4000
npx tsx playground/01-first-call.ts     # ⌨️ 함께 실습 파일 실행 (목록은 playground/README.md)
npm run psql                            # 강의 예제 데이터베이스에 psql로 접속 (빠져나오기: \q)

# [4] 실습 1: 터미널을 두 개 엽니다
cd 04-02-agent-tool-use/starter/practice-1/server && npm run dev          # 터미널 1: 서버와 화면 http://localhost:4000
cd 04-02-agent-tool-use/starter/practice-1/server && npm run check        # 터미널 2: TODO 자동 확인 (요금 없음)
cd 04-02-agent-tool-use/starter/practice-1/server && npm run check:live   # 터미널 2: 진짜 모델로 확인 (완료 조건에서 한 번)

# [7] 실습 2: 터미널을 두 개 엽니다
cd 04-02-agent-tool-use/starter/practice-2/server && npm run dev          # 터미널 1: 서버와 화면 http://localhost:4000
cd 04-02-agent-tool-use/starter/practice-2/server && npm run check        # 터미널 2: TODO 자동 확인 (요금 없음)
cd 04-02-agent-tool-use/starter/practice-2/server && npm run check:live   # 터미널 2: 진짜 모델로 확인 (완료 조건에서 한 번)
```

- Claude API는 호출할 때마다 요금이 듭니다. 화면에서 질문 하나에 $0.01~0.05 정도입니다. `npm run check`는 진짜 모델 대신 정해진 응답을 돌려주는 가짜 모델로 확인해서 요금이 들지 않습니다.
- 예제 서버와 실습 서버는 4000번 포트를 씁니다. 다른 서버를 켜기 전에 켜 둔 서버를 `Ctrl + C`로 끄세요.
- 강의 예제와 두 실습은 같은 PostgreSQL 안에서 서로 다른 데이터베이스(`bootcamp_agent`, `bootcamp_a1`, `bootcamp_a2`)를 씁니다. 03 교과목의 데이터베이스는 건드리지 않습니다.
- 과제 마감일은 시드를 실행한 날을 기준으로 정해집니다. 며칠 뒤에 실습하면 그 폴더에서 `npm run db:setup`을 다시 실행하세요. 보낸 알림 기록도 함께 지워집니다.
