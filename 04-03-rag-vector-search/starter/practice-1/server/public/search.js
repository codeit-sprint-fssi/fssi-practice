// 검색 도구 화면
// 같은 질문을 서버가 제공하는 검색 방법마다 찾아 나란히 보여 줘요. 점수의 뜻은 방법마다 달라요.
const $ = (id) => document.getElementById(id);
const NAMES = {
  vector: "벡터 (코사인 유사도)",
  keyword: "키워드 (글자 조각 유사도)",
  hybrid: "하이브리드 (RRF 점수)",
  rerank: "하이브리드 + 리랭크 (리랭커 점수)",
};
let methods = [];

async function getJson(url) {
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? res.statusText);
  return data;
}

function hitElement(hit, rank) {
  const div = document.createElement("div");
  div.className = "hit";
  const head = document.createElement("div");
  head.className = "head";
  head.innerHTML = `<span class="rank">${rank}</span><span class="ref"></span><span class="score">${hit.score.toFixed(4)}</span>`;
  head.querySelector(".ref").textContent = hit.refs.join(", ");
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = `${hit.title} · ${hit.publishedOn} · 대상 ${hit.audience} · 청크 id ${hit.chunkId}`;
  const content = document.createElement("div");
  content.className = "content";
  content.textContent = hit.content;
  content.title = "누르면 전체를 봅니다";
  content.addEventListener("click", () => content.classList.toggle("open"));
  div.append(head, meta, content);
  return div;
}

async function search(q) {
  const track = $("track")?.value;
  $("results").replaceChildren();
  for (const method of methods) {
    const col = document.createElement("div");
    col.className = "column";
    col.innerHTML = `<h3>${NAMES[method]} <span class="ms">찾는 중…</span></h3>`;
    $("results").append(col);
    const params = new URLSearchParams({ q, method, k: "5", ...(track ? { track } : {}) });
    getJson(`/api/search?${params}`)
      .then((data) => {
        col.querySelector(".ms").textContent = `${data.ms}ms`;
        data.hits.forEach((hit, i) => col.append(hitElement(hit, i + 1)));
        if (data.hits.length === 0) col.append("결과 없음");
      })
      .catch((e) => (col.querySelector(".ms").textContent = `오류: ${e.message}`));
  }
}

async function runEval(method, button) {
  button.disabled = true;
  $("eval-summary").textContent = `${NAMES[method]}: 질문 30개를 검색하는 중… ${method === "rerank" ? "(30초쯤 걸려요)" : ""}`;
  try {
    const track = $("track")?.value;
    const r = await getJson(`/api/eval?method=${method}${track ? `&track=${track}` : ""}`);
    const top1 = r.rows.filter((x) => x.rank === 1).length;
    $("eval-summary").textContent = `${NAMES[method]}: 1위 적중 ${top1}/${r.total} · 상위 ${r.k}개 적중 ${r.hits}/${r.total} (${Math.round(r.hitRate * 100)}%)`;
    const rows = r.rows
      .map((x) => `<tr class="${x.rank ? "" : "miss"}"><td>${x.id}</td><td>${x.type}</td><td>${x.question}</td><td>${x.rank ? `${x.rank}위` : "✗"}</td><td>${x.top.join(" | ")}</td></tr>`)
      .join("");
    $("eval-table").innerHTML = `<tr><th>#</th><th>종류</th><th>질문</th><th>정답 순위</th><th>상위 3개</th></tr>${rows}`;
  } catch (e) {
    $("eval-summary").textContent = `오류: ${e.message}`;
  } finally {
    button.disabled = false;
  }
}

async function init() {
  const config = await getJson("/api/search/config");
  methods = config.methods;
  if (!config.chat) $("chat-link").remove();
  if (!config.track) $("track-label").remove(); // 트랙으로 거르기는 [5]부터 있어요.
  const s = await getJson("/api/chunks/stats");
  $("stats").textContent = `청크 ${s.chunks}개 · 임베딩된 청크 ${s.embedded}개 · 벡터 차원 ${s.dims ?? "-"}`;
  for (const method of methods) {
    const b = document.createElement("button");
    b.textContent = `${NAMES[method]} 적중률 재기`;
    b.addEventListener("click", () => runEval(method, b));
    $("eval-buttons").append(b);
  }
}

$("form").addEventListener("submit", (e) => {
  e.preventDefault();
  const q = $("q").value.trim();
  if (q) search(q);
});
init();
