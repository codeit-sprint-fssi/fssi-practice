# [04-04: Agent 안전성과 성능 최적화] 실습 코드

## 준비

[04-03: RAG와 벡터 검색]의 준비(pgvector 컨테이너, 임베딩 모델과 리랭커, Claude API 키)를 그대로 씁니다. 새로 내려받는 모델은 없습니다. 자세한 순서는 교재의 "실습 준비"에 있습니다.

## 폴더 구성

| 폴더 | 내용 |
|---|---|
| `docker-compose.yml` | 04-03과 같은 파일. Redis 8.12(6379번 포트)와 PostgreSQL 18.7 + pgvector 1.0.0(5432번 포트) |
| `corpus/` | 04-03의 운영 문서(훈련운영규정, 자주 묻는 질문, 공지)에 공지 하나를 더한 것 |
| `examples/server/` | 강의 예제 서버. 04-03의 운영 도우미에 방어 층, 토큰과 요금 기록, 프롬프트 캐싱, 문서 질문의 응답 캐시를 더했습니다. `public/`은 채팅 화면과 개발 패널(방어 층 스위치, 토큰과 요금 표), `playground/`는 ⌨️ 함께 실습 때 직접 실행하는 파일, `scripts/`는 공격 시나리오와 강사 시연 스크립트, `prisma/`는 데이터베이스 스키마와 시드 |
| `starter/practice-1/` | [4] 실습 시작 코드: 운영 도우미를 공격하고 막기 (`server/`) |

## 설치

```bash
# 저장소 맨 위 폴더에서 시작합니다.

# 컨테이너 켜기 (04-03에서 켠 컨테이너가 있으면 그대로 씁니다)
(cd 04-04-agent-safety-performance && docker compose up -d)

# 강의 예제 서버 + API 키 파일 + 데이터베이스 준비와 문서 넣기 (처음 한 번)
(cd 04-04-agent-safety-performance/examples/server && npm install && cp .env.example .env)
(cd 04-04-agent-safety-performance/examples/server && npm run db:setup && npm run ingest)

# [4] 실습 시작 코드 (실습 시간에 설치해도 됩니다)
(cd 04-04-agent-safety-performance/starter/practice-1/server && npm install && npm run db:setup && npm run ingest && cp .env.example .env)
```

만든 `.env` 파일을 열어 `ANTHROPIC_API_KEY=` 뒤에 받은 키를 넣습니다. `.env`는 커밋되지 않습니다. Windows PowerShell에서는 `cp` 대신 `copy`를 씁니다. 임베딩 모델과 리랭커는 `04-03-rag-vector-search/.models/`에 내려받아 둔 것을 씁니다. 없다면 [04-03]의 설치부터 합니다.

## 실행

```bash
# 강의 예제
cd 04-04-agent-safety-performance/examples/server
npm run dev                                  # 채팅 화면과 개발 패널 http://localhost:4000
npx tsx playground/03-sanitize.ts            # ⌨️ 함께 실습 파일 실행 (목록은 playground/README.md)
npm run psql                                 # 강의 예제 데이터베이스에 psql로 접속 (빠져나오기: \q)

# [4] 실습: 터미널을 두 개 엽니다
cd 04-04-agent-safety-performance/starter/practice-1/server && npm run dev               # 터미널 1: 서버와 채팅 화면
cd 04-04-agent-safety-performance/starter/practice-1/server && npm run attack -- --fake  # 터미널 2: 잘 속는 가짜 모델로 공격 (요금 없음)
cd 04-04-agent-safety-performance/starter/practice-1/server && npm run check             # 터미널 2: TODO 자동 확인 (요금 없음)
cd 04-04-agent-safety-performance/starter/practice-1/server && npm run attack            # 터미널 2: 진짜 모델로 공격 (완료 조건에서 한 번, 약 $0.2)
```

- 공격 시나리오는 운영 도우미를 지키기 위한 시험입니다. 수업용 데이터와 이 폴더의 서버에만 실행합니다.
- Claude API를 부르는 곳(채팅 화면, `playground/`의 파일 중 `03-sanitize.ts`를 뺀 것, `npm run attack`에서 `--fake`를 뺀 것)만 요금이 듭니다.
- 예제 서버와 실습 서버는 4000번 포트를 씁니다. 다른 서버를 켜기 전에 켜 둔 서버를 `Ctrl + C`로 끄세요.
- 강의 예제와 실습은 같은 PostgreSQL 안에서 서로 다른 데이터베이스(`bootcamp_safe`, `bootcamp_s1`)를 씁니다. 앞 단원의 데이터베이스는 건드리지 않습니다.
