# 코드잇 FSSI 실습 코드

코드잇 풀스택 단기심화(FSSI) 과정의 강의 예제와 실습 시작 코드입니다. 교재는 코드잇 노션 교재 페이지에 있고, 이 저장소에는 교재에서 실행하는 코드가 단원별 폴더로 있습니다.

## 교과목과 단원

| 교과목 | 단원 | 폴더 |
|---|---|---|
| 실시간 통신 | [02-01: WebSocket 개념] | [`02-01-websocket/`](02-01-websocket/) |
| | [02-02: Server-Sent Events와 실시간 패턴] | [`02-02-sse/`](02-02-sse/) |
| 캐싱 및 데이터베이스 최적화 | [03-01: Redis와 캐싱 전략] | [`03-01-redis/`](03-01-redis/) |
| | [03-02: 데이터베이스 성능 최적화] | [`03-02-db-performance/`](03-02-db-performance/) |
| AI Agent와 RAG | [04-01: AI 도구 사용 책임] | (코드 실습 없음) |
| | [04-02: AI Agent와 Tool Use] | [`04-02-agent-tool-use/`](04-02-agent-tool-use/) |
| | [04-03: RAG와 벡터 검색] | [`04-03-rag-vector-search/`](04-03-rag-vector-search/) |
| | [04-04: Agent 안전성과 성능 최적화] | [`04-04-agent-safety-performance/`](04-04-agent-safety-performance/) |
| | [04-05: AI 서비스 통합] | [`04-05-ai-service-integration/`](04-05-ai-service-integration/) |
| 테스트 및 CI | [05-01: 테스트 전략 설계], [05-02: E2E 테스트와 CI 연동] | 준비 중 |
| 모니터링 및 에러 트래킹 | [06-01: 구조화된 로깅과 에러 트래킹], [06-02: 메트릭과 운영 대시보드] | 준비 중 |

단원 코드가 그대로 폴더 이름 앞에 붙습니다. 수업이 진행되면서 단원 폴더가 추가됩니다.

## 준비

- Node.js 20 이상과 npm (교재는 Node.js 24.21에서 확인했습니다)
- Chrome
- Git

단원마다 더 필요한 도구가 있으면 그 단원 폴더의 `README.md`에 적어 둡니다.

## 내려받기

```bash
git clone https://github.com/codeit-sprint-fssi/fssi-practice.git
cd fssi-practice
```

교재의 실행 명령은 모두 **이 저장소의 맨 위 폴더(`fssi-practice/`)에서 연 터미널**을 기준으로 씁니다. 패키지 설치 방법은 단원 폴더의 `README.md`에 있습니다.

## 새 코드 받기

새 단원이 추가되거나 코드가 고쳐지면 맨 위 폴더에서 받습니다.

```bash
git pull
```

`starter/`의 파일을 고친 채로 `git pull`을 하면 충돌이 날 수 있습니다. 실습을 시작하기 전에 자기 브랜치를 만들어 두면 안전합니다.

```bash
git switch -c my-practice      # 실습용 브랜치 만들기 (처음 한 번)
git add -A
git commit -m "실습 내용 저장"   # 실습한 내용 저장
git switch main && git pull    # 새 코드 받기
```

## 포트

단원마다 다르면 단원 폴더의 `README.md`에 적습니다. 서버를 여러 단원에서 같은 포트로 쓰는 경우가 많으니, 다른 단원의 서버를 켜기 전에 켜 둔 서버를 `Ctrl + C`로 끄세요.
