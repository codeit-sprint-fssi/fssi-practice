# [04-03: RAG와 벡터 검색] 실습 코드

## 준비

[04-02: AI Agent와 Tool Use]의 준비(Docker Desktop, PostgreSQL 컨테이너, Claude API 키)를 그대로 씁니다. 이번 단원에서 새로 하는 일은 세 가지입니다. 자세한 순서는 교재의 "실습 준비"에 있습니다.

1. PostgreSQL 이미지를 pgvector가 들어 있는 이미지로 바꿉니다. 이 폴더의 `docker-compose.yml`로 켜면 컨테이너가 새로 만들어지고, 앞 단원의 데이터는 그대로 남습니다.
2. 임베딩 모델과 리랭커 파일(약 1.1GB)을 한 번 내려받습니다. 이 컴퓨터에서 실행하는 공개 모델이라 요금이 없습니다.
3. 데이터베이스를 준비하고 운영 문서를 임베딩해 넣습니다.

## 폴더 구성

| 폴더 | 내용 |
|---|---|
| `docker-compose.yml` | Redis 8.12(6379번 포트)와 PostgreSQL 18.7 + pgvector 1.0.0(5432번 포트). 앞 단원과 같은 컨테이너이고 PostgreSQL 이미지만 바뀌었습니다. |
| `corpus/` | 가상의 운영 문서(훈련운영규정, 자주 묻는 질문, 공지)와 평가용 질문 세트 |
| `examples/server/` | 강의 예제 서버. `src/`는 청킹, 임베딩, 검색, 리랭크, 운영 도우미, `public/`은 채팅 화면과 검색 도구, `playground/`는 ⌨️ 함께 실습 때 직접 실행하는 파일, `scripts/`는 문서 넣기와 강사 시연 스크립트, `prisma/`는 데이터베이스 스키마와 시드 |
| `starter/practice-1/` | [4] 실습 1 시작 코드: 운영 문서를 임베딩해 의미로 검색하기 (`server/`) |
| `starter/practice-2/` | [8] 실습 2 시작 코드: 운영 도우미에 문서 검색 도구 붙이기 (`server/`) |

## 설치

```bash
# 저장소 맨 위 폴더에서 시작합니다.

# PostgreSQL을 pgvector 이미지로 바꿔 켜기 (앞 단원의 컨테이너가 새로 만들어집니다)
(cd 04-03-rag-vector-search && docker compose up -d)

# 강의 예제 서버 + 모델 내려받기 + API 키 파일 + 데이터베이스 준비와 문서 넣기 (처음 한 번)
(cd 04-03-rag-vector-search/examples/server && npm install && npm run models:download && cp .env.example .env)
(cd 04-03-rag-vector-search/examples/server && npm run db:setup && npm run ingest)

# [4] 실습 1, [8] 실습 2 시작 코드 (실습 시간에 설치해도 됩니다. 실습 1은 API 키가 필요 없습니다)
(cd 04-03-rag-vector-search/starter/practice-1/server && npm install && npm run db:setup)
(cd 04-03-rag-vector-search/starter/practice-2/server && npm install && npm run db:setup && cp .env.example .env)
```

만든 `.env` 파일을 열어 `ANTHROPIC_API_KEY=` 뒤에 받은 키를 넣습니다. `.env`는 커밋되지 않습니다. Windows PowerShell에서는 `cp` 대신 `copy`를 씁니다. 내려받은 모델은 `04-03-rag-vector-search/.models/`에 저장되고, 예제와 실습 서버가 함께 씁니다.

## 실행

```bash
# 강의 예제
cd 04-03-rag-vector-search/examples/server
npm run dev                                  # 채팅 화면 http://localhost:4000, 검색 도구 http://localhost:4000/search.html
npx tsx playground/02-embed.ts               # ⌨️ 함께 실습 파일 실행 (목록은 playground/README.md)
npm run psql                                 # 강의 예제 데이터베이스에 psql로 접속 (빠져나오기: \q)

# [4] 실습 1: 터미널을 두 개 엽니다
cd 04-03-rag-vector-search/starter/practice-1/server && npm run dev          # 터미널 1: 서버와 검색 도구
cd 04-03-rag-vector-search/starter/practice-1/server && npm run ingest       # 터미널 2: 문서 넣기 (TODO 1을 푼 뒤)
cd 04-03-rag-vector-search/starter/practice-1/server && npm run check        # 터미널 2: TODO 자동 확인

# [8] 실습 2: 터미널을 두 개 엽니다
cd 04-03-rag-vector-search/starter/practice-2/server && npm run dev          # 터미널 1: 서버, 채팅 화면과 검색 도구
cd 04-03-rag-vector-search/starter/practice-2/server && npm run compare      # 터미널 2: 검색 방법별 적중률
cd 04-03-rag-vector-search/starter/practice-2/server && npm run check        # 터미널 2: TODO 자동 확인 (요금 없음)
cd 04-03-rag-vector-search/starter/practice-2/server && npm run check:live   # 터미널 2: 진짜 모델로 확인 (완료 조건에서 한 번)
```

- 임베딩과 리랭크는 이 컴퓨터에서 실행하므로 요금이 없고, 같은 입력이면 늘 같은 결과가 나옵니다. Claude API를 부르는 곳(채팅 화면, `playground/07-search-result.ts`, `npm run check:live`)만 요금이 듭니다.
- 예제 서버와 실습 서버는 4000번 포트를 씁니다. 다른 서버를 켜기 전에 켜 둔 서버를 `Ctrl + C`로 끄세요.
- 강의 예제와 두 실습은 같은 PostgreSQL 안에서 서로 다른 데이터베이스(`bootcamp_rag`, `bootcamp_r1`, `bootcamp_r2`)를 씁니다. 앞 단원의 데이터베이스는 건드리지 않습니다.
- 앞 단원 폴더에서 `docker compose up -d`를 다시 실행하면 PostgreSQL이 공식 이미지로 돌아가 벡터 검색이 동작하지 않습니다. 이번 단원부터는 이 폴더의 `docker-compose.yml`로 켜세요.
