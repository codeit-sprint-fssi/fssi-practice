// 운영 도우미 화면
// 왼쪽은 채팅, 오른쪽 개발 패널은 서버가 모델과 주고받은 내용을 보여 줘요.
// 개발 패널에서 방어 층과 프롬프트 캐싱을 켜고 끄고, 모델 호출마다 토큰(캐시 포함)과 요금을 봐요. ([1], [5])
// 문서를 근거로 한 답에는 문장 뒤에 출처(예: 규정 제9조)를 붙여요. 출처에 마우스를 올리면 인용한 글이 보여요.
const $ = (id) => document.getElementById(id);
let conversationId = null;

function addMessage(role, text) {
  const li = document.createElement("li");
  li.className = role;
  li.textContent = text;
  $("messages").append(li);
  li.scrollIntoView();
  return li;
}

// 답의 글 블록마다 인용한 출처를 뒤에 붙여요.
// 모델의 답에 있는 **굵게** 표시만 굵은 글씨로 바꿔요. 나머지는 글자 그대로 보여 줘요. (HTML로 넣지 않아요)
function appendText(parent, text) {
  text.split(/(\*\*[^*]+\*\*)/).forEach((part) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      const strong = document.createElement("strong");
      strong.textContent = part.slice(2, -2);
      parent.append(strong);
    } else parent.append(part);
  });
}

function addReply(blocks) {
  const li = addMessage("assistant", "");
  for (const b of blocks) {
    appendText(li, b.text);
    const seen = new Set();
    for (const c of b.citations) {
      if (seen.has(c.source)) continue;
      seen.add(c.source);
      const span = document.createElement("span");
      span.className = "cite";
      span.textContent = c.source;
      span.title = `${c.title ?? ""}\n\n${c.cited_text}`;
      li.append(span);
    }
  }
}

function details(summary, value) {
  const d = document.createElement("details");
  const s = document.createElement("summary");
  s.textContent = summary;
  const pre = document.createElement("pre");
  pre.textContent = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  d.append(s, pre);
  return d;
}

function showTrace(trace) {
  for (const e of trace) {
    const li = document.createElement("li");
    if (e.type === "model") {
      const r = e.response;
      const calls = r.content.filter((b) => b.type === "tool_use").map((b) => b.name);
      li.append(`모델 호출 ${e.iteration}: stop_reason=${r.stop_reason}` + (calls.length ? ` → ${calls.join(", ")}` : ""));
      li.append(details(`요청: messages ${e.request.message_count}개 중 마지막`, e.request.last_message));
      const u = e.usage;
      li.append(` (${e.ms}ms, ${u.cost.toFixed(4)}달러)`);
      li.append(details(`응답 (입력 ${u.input} + 캐시 저장 ${u.cacheWrite} + 캐시 읽기 ${u.cacheRead} → 출력 ${u.output})`, r));
    } else if (e.type === "tool") {
      li.className = e.is_error ? "error" : "";
      li.append(`도구 실행: ${e.name} ${JSON.stringify(e.input)} (${e.ms}ms)${e.is_error ? " 실패" : ""}`);
      li.append(details("결과", tryPretty(e.result)));
    } else if (e.type === "approval") {
      li.append(`매니저 ${e.approved ? "승인" : "거절"}: ${e.tool_uses.map((t) => t.name).join(", ")}`);
    } else if (e.type === "blocked") {
      li.className = "blocked";
      li.append(`승인 화면에 올리기 전에 막음: ${e.name}`);
      li.append(details("막은 이유", e.problems.join("\n")));
      li.append(details("모델이 보내려던 입력", e.input));
    } else if (e.type === "filtered") {
      li.className = "filtered";
      li.append(`답에서 ${e.removed.length}개를 지우거나 가림`);
      li.append(details("지운 것", e.removed.join("\n")));
    }
    $("trace").append(li);
  }
}

function showUsage(turn, total) {
  const row = (label, u, cost) => {
    const tr = document.createElement("tr");
    for (const v of [label, u.input, u.cacheWrite, u.cacheRead, u.output, cost]) {
      const td = document.createElement("td");
      td.textContent = v;
      tr.append(td);
    }
    return tr;
  };
  $("usage").tBodies[0].replaceChildren(row("이번 질문", turn.usage, turn.cost), row("대화 전체", total, total.cost));
  $("turn-summary").textContent = `이번 질문: 모델 호출 ${turn.calls}번, 모델을 기다린 시간 ${(turn.ms / 1000).toFixed(1)}초`;
}

function tryPretty(text) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function handle(data) {
  showTrace(data.trace ?? []);
  if (data.usage) showUsage(data.turn, data.usage);
  $("approval").hidden = true;
  if (data.status === "done") addReply(data.blocks ?? [{ text: data.reply, citations: [] }]);
  if (data.status === "stopped") addMessage("system", data.reason);
  if (data.status === "approval") {
    $("approval-body").textContent = data.toolUses
      .map((t) => `받는 수강생: ${(t.recipients ?? t.input.student_ids).join(", ")}\n메시지: ${t.input.message}`)
      .join("\n\n");
    $("approval").hidden = false;
  }
  if (data.error) addMessage("system", `오류: ${data.error}`);
  loadDev();
}

async function post(url, body) {
  const thinking = addMessage("thinking", "생각하는 중…");
  $("form").querySelector("button").disabled = true;
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return await res.json();
  } finally {
    thinking.remove();
    $("form").querySelector("button").disabled = false;
  }
}

async function newConversation() {
  const res = await fetch("/api/conversations", { method: "POST" });
  const data = await res.json();
  conversationId = data.id;
  $("messages").replaceChildren();
  $("trace").replaceChildren();
  $("approval").hidden = true;
  $("model").textContent = data.model;
  $("usage").tBodies[0].replaceChildren();
  $("turn-summary").textContent = "";
  $("setup").textContent = `system:\n${data.system}\n\ntools:\n${JSON.stringify(data.tools, null, 2)}`;
}

async function loadDev() {
  const data = await (await fetch("/api/dev")).json();
  $("failing").value = data.failingTool ?? "";
  for (const box of document.querySelectorAll("[data-defense]")) box.checked = data.defenses[box.dataset.defense];
  $("prompt-cache").checked = data.promptCache;
  $("notifications").replaceChildren(
    ...data.notifications.map((n) => {
      const li = document.createElement("li");
      li.textContent = `${n.student.name}: ${n.message}`;
      return li;
    }),
  );
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("input").value.trim();
  if (!text) return;
  $("input").value = "";
  addMessage("user", text);
  $("trace").replaceChildren();
  handle(await post(`/api/conversations/${conversationId}/messages`, { text }));
});
$("approve").addEventListener("click", async () => handle(await post(`/api/conversations/${conversationId}/approval`, { approved: true })));
$("reject").addEventListener("click", async () => handle(await post(`/api/conversations/${conversationId}/approval`, { approved: false })));
$("new").addEventListener("click", newConversation);
$("failing").addEventListener("change", async () => {
  await fetch("/api/dev/failing-tool", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool: $("failing").value }) });
});

// 방어 층을 바꾸면 새 대화를 시작해요. 시스템 프롬프트(데이터 태그 안내)는 대화를 시작할 때 정해지기 때문이에요.
for (const box of document.querySelectorAll("[data-defense]")) {
  box.addEventListener("change", async () => {
    const body = { [box.dataset.defense]: box.checked };
    await fetch("/api/dev/defenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    newConversation();
  });
}
$("prompt-cache").addEventListener("change", async () => {
  await fetch("/api/dev/prompt-cache", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on: $("prompt-cache").checked }) });
});

newConversation();
loadDev();
