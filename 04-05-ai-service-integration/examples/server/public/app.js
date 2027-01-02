// 운영 도우미 화면
// 왼쪽은 채팅, 오른쪽 개발 패널은 서버가 모델과 주고받은 내용과 토큰, 요금을 보여 줘요.
//
// 04-05에서 바뀐 것: 답을 한 번에 받지 않고 흘려 받아요.
//   - 질문을 POST로 보내고, 응답(SSE)을 readEvents로 읽으면서 이벤트마다 화면을 바꿔요.
//   - 도구를 실행하는 동안 "⏳ 제출 현황 조회…" 같은 진행 표시를 보여 줘요.
//   - 중지 버튼을 누르면 요청을 끊어요. 서버는 연결이 끊긴 것을 보고 모델 요청도 끊어요.
import { readEvents } from "./sse.js";

const $ = (id) => document.getElementById(id);
let conversationId = null;
let controller = null; // 지금 받는 중인 요청. 중지 버튼이 이것을 끊어요.

function addMessage(role, text) {
  const li = document.createElement("li");
  li.className = role;
  li.textContent = text;
  $("messages").append(li);
  li.scrollIntoView();
  return li;
}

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

// 거른 답(done 이벤트)으로 말풍선의 글을 바꾸고, 글 블록마다 인용한 출처를 붙여요.
function renderReply(answer, blocks) {
  answer.replaceChildren();
  for (const b of blocks) {
    appendText(answer, b.text);
    const seen = new Set();
    for (const c of b.citations) {
      if (seen.has(c.source)) continue;
      seen.add(c.source);
      const span = document.createElement("span");
      span.className = "cite";
      span.textContent = c.source;
      span.title = `${c.title ?? ""}\n\n${c.cited_text}`;
      answer.append(span);
    }
  }
}

// 답 하나를 받는 말풍선이에요. 위에서부터 도구 진행 표시(steps), 지금 하는 일(status), 답(answer)이 들어가요.
function createBubble() {
  const li = addMessage("assistant", "");
  const steps = document.createElement("ul");
  steps.className = "steps";
  const status = document.createElement("div");
  status.className = "status";
  status.textContent = "보내는 중…";
  const answer = document.createElement("div");
  answer.className = "answer";
  li.append(steps, status, answer);
  return { li, steps, status, answer };
}

// 질문이나 승인 결정을 보내고, 흘러오는 이벤트로 말풍선을 채워요.
async function streamRequest(url, body) {
  const bubble = createBubble();
  const started = performance.now();
  let firstText = null;
  setBusy(true);
  controller = new AbortController();

  const onEvent = (e) => {
    if (e.type === "status") bubble.status.textContent = e.text;
    if (e.type === "text") {
      if (firstText === null) firstText = performance.now() - started;
      bubble.status.hidden = true;
      // 글자 조각을 답 뒤에 이어 붙여요. textContent로 넣어서 HTML로 해석되지 않게 해요.
      bubble.answer.append(e.text);
      bubble.li.scrollIntoView({ block: "end" });
    }
    if (e.type === "tool_start") {
      // 도구 실행을 진행 표시에 한 줄 더해요. 끝나면 찾아서 바꾸려고 id를 적어 둬요.
      const step = document.createElement("li");
      step.dataset.id = e.id;
      step.dataset.label = e.label;
      step.textContent = `⏳ ${e.label}…`;
      bubble.steps.append(step);
      bubble.status.hidden = true;
    }
    if (e.type === "tool_end") {
      const step = bubble.steps.querySelector(`[data-id="${e.id}"]`);
      if (step) step.textContent = `${e.ok ? "✔" : "✖"} ${step.dataset.label}${e.ok ? "" : " 실패"} (${e.ms}ms)`;
      bubble.status.textContent = "생각하는 중…"; // 도구 결과를 받은 모델이 다음 일을 정하는 동안 보여 줘요.
      bubble.status.hidden = false;
    }
    if (e.type === "done") {
      bubble.status.hidden = true;
      renderReply(bubble.answer, e.blocks);
    }
    if (e.type === "approval") {
      bubble.status.textContent = "매니저의 승인을 기다려요.";
      $("approval-body").textContent = e.toolUses
        .map((t) => `받는 수강생: ${(t.recipients ?? t.input.student_ids).join(", ")}\n메시지: ${t.input.message}`)
        .join("\n\n");
      $("approval").hidden = false;
    }
    if (e.type === "stopped") {
      bubble.status.hidden = true;
      addMessage("system", e.reason);
    }
    if (e.type === "error") {
      bubble.status.hidden = true;
      addMessage("system", `오류: ${e.message}`);
    }
    if (e.trace) showTrace(e.trace);
    if (e.usage) showUsage(e.turn, e.usage);
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal, // 중지 버튼이 이 요청을 끊을 수 있게 signal을 넘겨요.
    });
    if (!res.ok) {
      // SSE를 시작하기 전의 오류(대화 없음 등)는 JSON으로 와요.
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error ?? `HTTP ${res.status}`);
    }
    await readEvents(res, onEvent);
  } catch (e) {
    bubble.status.hidden = true;
    if (e.name === "AbortError") addMessage("system", "답을 중지했어요.");
    else addMessage("system", `오류: ${e.message}`);
  } finally {
    controller = null;
    setBusy(false);
    const total = ((performance.now() - started) / 1000).toFixed(1);
    $("timing").textContent = `첫 글자 ${firstText === null ? "-" : (firstText / 1000).toFixed(1) + "초"} · 끝 ${total}초 (브라우저에서 잰 시간)`;
    loadDev();
  }
}

function setBusy(busy) {
  $("form").querySelector("button").disabled = busy;
  $("stop").hidden = !busy;
  if (busy) $("approval").hidden = true;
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
      li.append(` (${e.ms}ms${e.firstTextMs !== null ? `, 첫 글자 ${e.firstTextMs}ms` : ""}, ${u.cost.toFixed(4)}달러)`);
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
    } else if (e.type === "filtered") {
      li.className = "filtered";
      li.append(`답에서 ${e.removed.length}개를 지우거나 가림`);
      li.append(details("지운 것", e.removed.join("\n")));
    } else if (e.type === "aborted") {
      li.className = "error";
      li.append(`모델 호출 ${e.iteration}: 중지해서 모델 요청을 끊음 (${e.ms}ms)`);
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

async function newConversation() {
  controller?.abort();
  const res = await fetch("/api/conversations", { method: "POST" });
  const data = await res.json();
  conversationId = data.id;
  $("messages").replaceChildren();
  $("trace").replaceChildren();
  $("approval").hidden = true;
  $("model").textContent = data.model;
  $("usage").tBodies[0].replaceChildren();
  $("turn-summary").textContent = "";
  $("timing").textContent = "";
  $("setup").textContent = `system:\n${data.system}\n\ntools:\n${JSON.stringify(data.tools, null, 2)}`;
}

async function loadDev() {
  const data = await (await fetch("/api/dev")).json();
  $("failing").value = data.failingTool ?? "";
  $("slow-text").checked = data.slowText;
  $("fail-model").checked = data.failModel;
  $("one-shot").checked = data.oneShot;
  $("notifications").replaceChildren(
    ...data.notifications.map((n) => {
      const li = document.createElement("li");
      li.textContent = `${n.student.name}: ${n.message}`;
      return li;
    }),
  );
}

const setFlags = (body) => fetch("/api/dev/flags", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = $("input").value.trim();
  if (!text || controller) return;
  $("input").value = "";
  addMessage("user", text);
  $("trace").replaceChildren();
  await streamRequest(`/api/conversations/${conversationId}/messages`, { text });
});
$("approve").addEventListener("click", () => streamRequest(`/api/conversations/${conversationId}/approval`, { approved: true }));
$("reject").addEventListener("click", () => streamRequest(`/api/conversations/${conversationId}/approval`, { approved: false }));
// 중지 버튼을 누르면 지금 받는 요청을 끊어요.
$("stop").addEventListener("click", () => controller?.abort());
$("new").addEventListener("click", newConversation);
$("failing").addEventListener("change", () => setFlags({ failingTool: $("failing").value }));
$("slow-text").addEventListener("change", () => setFlags({ slowText: $("slow-text").checked }));
$("fail-model").addEventListener("change", () => setFlags({ failModel: $("fail-model").checked }));
$("one-shot").addEventListener("change", () => setFlags({ oneShot: $("one-shot").checked }));

newConversation();
loadDev();
