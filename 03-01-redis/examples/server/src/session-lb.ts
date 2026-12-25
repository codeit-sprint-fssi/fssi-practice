// [8] 강의 예제: 아주 단순한 로드 밸런서
// 실행: npm run session:lb
// http://localhost:4000 으로 들어온 요청을 4001번과 4002번 서버에 번갈아 보내요(라운드 로빈).
// 실제 서비스에서는 Nginx, 클라우드 로드 밸런서 같은 도구가 이 역할을 해요.
import http from "node:http";

const PORT = 4000;
const UPSTREAMS = [4001, 4002];
let next = 0;

http
  .createServer((req, res) => {
    const target = UPSTREAMS[next];
    next = (next + 1) % UPSTREAMS.length;

    const proxyReq = http.request(
      { host: "localhost", port: target, path: req.url, method: req.method, headers: req.headers },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode ?? 502, { ...proxyRes.headers, "x-upstream": String(target) });
        proxyRes.pipe(res);
      },
    );
    proxyReq.on("error", () => {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
      res.end(`서버 ${target}에 연결하지 못했어요. 그 서버가 켜져 있는지 확인하세요.`);
    });
    req.pipe(proxyReq);
    console.log(`${req.method} ${req.url} → ${target}`);
  })
  .listen(PORT, () => {
    console.log(`로드 밸런서: http://localhost:${PORT} → ${UPSTREAMS.join(", ")} 번갈아 보내기`);
  });
