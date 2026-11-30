const API_DEFAULT = "http://127.0.0.1:8010";
const state = {
  view: "assistant",
  apiBase: sessionStorage.getItem("mathknow.v2.apiBase") || API_DEFAULT,
  token: sessionStorage.getItem("mathknow.v2.token") || "",
  connected: false,
  health: null,
  stats: null,
  graphEnabled: true,
  messages: [],
  sessionId: sessionStorage.getItem("mathknow.v2.session") || "",
  busy: false,
  controller: null,
  activeMessageId: null,
  runs: [],
  error: "",
  notice: "",
};

const $ = (selector, root = document) => root.querySelector(selector);
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, ch => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[ch]));

function icon(name) {
  const paths = {
    spark: '<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z"/>',
    chat: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5Z"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.8M18 14a5.5 5.5 0 0 1 3.5 5"/>',
    graph: '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="m10.8 7.2-4.5 8.5m6.9-8.5 4.5 8.5M7.5 18h9"/>',
    report: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7m-7 4h7"/>',
    runs: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    settings: '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2m12-12-2 2"/>',
    send: '<path d="m22 2-7 20-4-9-9-4 20-7Z"/><path d="M22 2 11 13"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 3H20v19H6.5A2.5 2.5 0 0 1 4 19.5v-14A2.5 2.5 0 0 1 6.5 3Z"/>',
    plus: '<path d="M12 5v14m-7-7h14"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    network: '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="m7 11 10-5M7 13l10 5"/>',
  };
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + (paths[name] || paths.spark) + '</svg>';
}

function setNotice(message = "", isError = false) {
  state.notice = isError ? "" : message;
  state.error = isError ? message : "";
  const box = $("#toast");
  if (box) {
    box.textContent = message;
    box.className = "toast show" + (isError ? " is-error" : "");
    window.clearTimeout(setNotice.timer);
    setNotice.timer = window.setTimeout(() => box.className = "toast", 5200);
  }
}

function authHeaders(extra = {}) {
  const headers = { ...extra };
  if (state.token.trim()) headers.Authorization = "Bearer " + state.token.trim();
  return headers;
}

async function request(path, options = {}) {
  const base = state.apiBase.replace(/\/$/, "");
  const response = await fetch(base + path, {
    ...options,
    headers: authHeaders(options.headers || {}),
  });
  if (!response.ok) {
    let message = "请求失败（" + response.status + "）";
    try {
      const data = await response.json();
      const detail = data.detail || data.error?.message || data.error || data.message;
      if (typeof detail === "string") message = detail;
      else if (detail) message = JSON.stringify(detail);
    } catch {}
    if (response.status === 401 || response.status === 403) message = "访问令牌无效或缺失。请检查连接设置。";
    throw new Error(message);
  }
  return response;
}

async function connect(silent = false) {
  state.apiBase = ($("#api-base")?.value || state.apiBase || API_DEFAULT).trim().replace(/\/$/, "");
  state.token = $("#api-token")?.value ?? state.token;
  sessionStorage.setItem("mathknow.v2.apiBase", state.apiBase);
  sessionStorage.setItem("mathknow.v2.token", state.token);
  try {
    const health = await (await fetch(state.apiBase + "/health")).json();
    state.health = health;
    const statsResponse = await request("/api/v1/stats");
    state.stats = await statsResponse.json();
    state.connected = true;
    render();
    if (!silent) setNotice("已连接 MathKnow API：" + (state.stats.llm_model || state.stats.llm_provider));
  } catch (error) {
    state.connected = false;
    state.stats = null;
    render();
    if (!silent) setNotice(error.message || "连接失败，请检查 API 地址、令牌和服务状态。", true);
  }
}

function currentMessage() {
  return state.messages.find(message => message.id === state.activeMessageId) ||
    [...state.messages].reverse().find(message => message.role === "assistant") || null;
}

function demoGraph() {
  return `
    <svg class="graph-svg" viewBox="0 0 720 250" role="img" aria-label="数学人物与概念关系图示意">
      <defs>
        <radialGradient id="graphGlow"><stop stop-color="#3978ff" stop-opacity=".38"/><stop offset="1" stop-color="#3978ff" stop-opacity="0"/></radialGradient>
        <linearGradient id="nodeGlow" x1="0" x2="1"><stop stop-color="#385dcb"/><stop offset="1" stop-color="#7656d9"/></linearGradient>
      </defs>
      <circle cx="360" cy="125" r="120" fill="url(#graphGlow)"/>
      <g stroke="#5575bd" stroke-opacity=".7" stroke-width="1.5" fill="none">
        <path d="M165 125 350 54 555 125 360 207Z"/>
        <path d="M165 125 555 125" stroke-dasharray="5 5"/>
        <path d="M350 54 360 207" stroke-dasharray="4 6" opacity=".6"/>
      </g>
      <g fill="#9db7f7" font-size="12" text-anchor="middle">
        <text x="248" y="75">人物 / 概念关联（示意）</text>
        <text x="456" y="75">研究主题关联（示意）</text>
        <text x="360" y="151">关系待真实数据确认</text>
      </g>
      <g class="graph-node" data-entity="贾宪" transform="translate(165 125)">
        <circle r="37" fill="#101d3a" stroke="#5c7fff" stroke-width="2"/><circle r="29" fill="url(#nodeGlow)" opacity=".65"/>
        <text y="5" fill="#fff" text-anchor="middle" font-size="14" font-weight="700">贾宪</text>
      </g>
      <g class="graph-node" data-entity="开方术" transform="translate(350 54)">
        <circle r="32" fill="#171c3c" stroke="#9a78ff" stroke-width="2"/><text y="5" fill="#fff" text-anchor="middle" font-size="13">开方术</text>
      </g>
      <g class="graph-node" data-entity="秦九韶" transform="translate(555 125)">
        <circle r="37" fill="#101d3a" stroke="#5c7fff" stroke-width="2"/><circle r="29" fill="url(#nodeGlow)" opacity=".65"/>
        <text y="5" fill="#fff" text-anchor="middle" font-size="14" font-weight="700">秦九韶</text>
      </g>
      <g class="graph-node" data-entity="数书九章" transform="translate(360 207)">
        <circle r="31" fill="#171c3c" stroke="#9a78ff" stroke-width="2"/><text y="5" fill="#fff" text-anchor="middle" font-size="12">《数书九章》</text>
      </g>
    </svg>`;
}

function shell() {
  const labels = [
    ["assistant", "AI 研究助手", "chat"],
    ["people", "人物研究", "people"],
    ["graph", "知识图谱", "graph"],
    ["reports", "研究报告", "report"],
    ["runs", "Agent 运行记录", "runs"],
  ];
  const active = labels.find(item => item[0] === state.view) || labels[0];
  const titles = {
    assistant: ["AI RESEARCH ASSISTANT", "AI 研究助手", "把问题交给研究智能体，查看检索证据与执行过程。"],
    people: ["PEOPLE EXPLORER", "人物研究", "围绕人物、著作、领域与师承关系开展可追溯研究。"],
    graph: ["KNOWLEDGE GRAPH", "知识图谱", "通过人物、著作和数学概念发现关联路径。"],
    reports: ["RESEARCH REPORTS", "研究报告", "将多轮检索与图谱证据组织成结构化研究报告。"],
    runs: ["AGENT OBSERVABILITY", "Agent 运行记录", "查看每次任务的工具调用、耗时、状态与证据数量。"],
  };
  const title = titles[state.view] || titles.assistant;
  $("#app").innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-mark"><span>数</span><i>✦</i></div>
          <div><strong>MathKnow AI</strong><small>数学知识研究智能体</small></div>
        </div>
        <div class="workspace-label">WORKSPACE</div>
        <nav class="nav-list">
          ${labels.map(([id, label, ico]) => `<button class="nav-item ${state.view === id ? "active" : ""}" data-view="${id}">${icon(ico)}<span>${label}</span>${state.view === id ? '<b></b>' : ""}</button>`).join("")}
        </nav>
        <div class="sidebar-spacer"></div>
        <div class="sidebar-status">
          <span class="status-dot ${state.connected ? "online" : ""}"></span>
          <div><strong>${state.connected ? "API 已连接" : "演示模式"}</strong><small>${state.connected ? escapeHtml(state.stats?.llm_model || state.stats?.llm_provider || "模型服务") : "连接后启用真实检索"}</small></div>
        </div>
        <button class="settings-entry" id="open-settings">${icon("settings")}<span>连接设置</span><kbd>API</kbd></button>
        <div class="sidebar-foot">基于可追溯知识的数学史研究助手<br/><span>MathKnow · V2 Preview</span></div>
      </aside>
      <main class="workspace">
        <header class="topbar">
          <div class="crumb"><span>工作台</span><i>/</i><strong>${title[1]}</strong></div>
          <div class="top-actions">
            <span class="connection-pill ${state.connected ? "connected" : ""}"><i></i>${state.connected ? "在线" : "未连接"}</span>
            <button class="model-pill" id="open-settings">◈ <span>${escapeHtml(state.stats?.llm_model || "DeepSeek API")}</span><b>⌄</b></button>
            <span class="avatar">研</span>
          </div>
        </header>
        <div class="page-heading"><div><span class="eyebrow">${title[0]}</span><h1>${title[1]}</h1><p>${title[2]}</p></div><div class="heading-badges"><span class="tag tag-blue">RAG</span><span class="tag tag-violet">Agent</span><span class="tag tag-teal">Knowledge Graph</span></div></div>
        <section id="page-body"></section>
      </main>
      <div class="toast" id="toast"></div>
      <div class="modal-backdrop" id="settings-modal" hidden>
        <div class="modal">
          <div class="modal-head"><div><span class="eyebrow">CONNECTION</span><h2>连接 MathKnow API</h2></div><button class="icon-button" id="close-settings" aria-label="关闭">${icon("close")}</button></div>
          <p class="modal-description">连接现有 FastAPI 服务，启用真实问答、RAG 检索、引用与 Agent 工具轨迹。</p>
          <label>API Base URL</label><input id="api-base" class="text-input" value="${escapeHtml(state.apiBase)}" placeholder="http://127.0.0.1:8010"/>
          <label>应用访问令牌（不是模型 API Key）</label><input id="api-token" class="text-input" type="password" value="${escapeHtml(state.token)}" placeholder="如服务未启用鉴权，可留空"/>
          <div class="security-note">${icon("check")} 模型 API Key 仍保存在后端环境变量中；不要把 DeepSeek 模型密钥填入浏览器。</div>
          <div class="modal-actions"><button class="button button-quiet" id="cancel-settings">取消</button><button class="button button-primary" id="connect-api">测试连接并保存</button></div>
        </div>
      </div>
    </div>`;
  bindShell();
  renderPage();
}

function bindShell() {
  document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => {
    state.view = button.dataset.view;
    shell();
  }));
  document.querySelectorAll("#open-settings").forEach(button => button.addEventListener("click", () => {
    $("#settings-modal").hidden = false;
    $("#api-base").value = state.apiBase;
    $("#api-token").value = state.token;
  }));
  $("#close-settings")?.addEventListener("click", closeSettings);
  $("#cancel-settings")?.addEventListener("click", closeSettings);
  $("#settings-modal")?.addEventListener("click", event => { if (event.target.id === "settings-modal") closeSettings(); });
  $("#connect-api")?.addEventListener("click", () => void connect());
}
function closeSettings() { const modal = $("#settings-modal"); if (modal) modal.hidden = true; }

function renderPage() {
  const body = $("#page-body");
  if (!body) return;
  if (state.view === "assistant") renderAssistant(body);
  else if (state.view === "people") renderPeople(body);
  else if (state.view === "graph") renderGraph(body);
  else if (state.view === "reports") renderReports(body);
  else renderRuns(body);
}

function renderAssistant(body) {
  const message = currentMessage();
  const citations = message?.meta?.citations || [];
  const trace = message?.meta?.agent_trace || [];
  body.innerHTML = `
    <div class="assistant-grid">
      <div class="main-column">
        <section class="conversation-card panel">
          <div class="panel-heading"><div><span class="panel-icon blue">${icon("spark")}</span><div><h2>研究对话</h2><small>支持多轮提问 · 工具调用 · 文献溯源</small></div></div><button class="button button-quiet button-small" id="new-chat">${icon("plus")} 新建研究</button></div>
          <div id="chat-log" class="chat-log">
            ${state.messages.length ? state.messages.map(item => `
              <article class="message ${item.role}">
                <div class="message-avatar">${item.role === "user" ? "我" : "数"}</div>
                <div class="message-body">
                  <div class="message-meta"><strong>${item.role === "user" ? "你" : "MathKnow Agent"}</strong><span>${item.role === "user" ? "研究问题" : item.meta?.engine ? escapeHtml(item.meta.engine) : (item.loading ? "正在执行" : "研究回答")}</span></div>
                  <div class="message-text">${item.loading && !item.text ? '<span class="typing"><i></i><i></i><i></i> 正在规划并检索证据…</span>' : escapeHtml(item.text || "")}</div>
                  ${item.incomplete ? `<div class="inline-error">${escapeHtml(item.incomplete)}</div>` : ""}
                </div>
              </article>`).join("") : `
              <div class="demo-conversation">
                <div class="demo-question"><span>你</span><p>秦九韶与贾宪在开方术发展中有什么联系？</p></div>
                <div class="message assistant">
                  <div class="message-avatar">数</div><div class="message-body">
                    <div class="message-meta"><strong>MathKnow Agent</strong><span class="demo-label">界面演示 · 非真实检索结论</span></div>
                    <p class="demo-answer">连接知识库后，Agent 将综合人物传记检索、数学史文献与图谱关系，回答人物之间的历史联系，并为每项事实附上可核查的原文依据。</p>
                    <div class="demo-bullets"><div>01 <span>识别问题中的人物与研究主题</span></div><div>02 <span>检索人物资料并查询图谱关系</span></div><div>03 <span>核对证据后生成带引用的回答</span></div></div>
                  </div>
                </div>
              </div>`}
          </div>
          <form class="composer" id="ask-form">
            <textarea id="question" maxlength="500" rows="2" placeholder="输入研究问题，例如：贾宪的增乘开方法在后世如何发展？"></textarea>
            <div class="composer-footer">
              <label class="toggle"><input type="checkbox" id="graph-toggle" ${state.graphEnabled ? "checked" : ""}/><span class="toggle-ui"></span>图谱增强</label>
              <span class="composer-hint">Enter 发送 · Shift + Enter 换行</span>
              ${state.busy ? '<button class="button button-stop" id="stop-generation" type="button">停止生成</button>' : '<button class="send-button" type="submit" aria-label="发送">' + icon("send") + '</button>'}
            </div>
          </form>
          <div class="composer-footnote">${state.connected ? "已连接真实 API。回答内容由当前模型与知识库产生。" : "当前为界面预览模式。连接 API 后才能进行真实检索与模型问答。"}</div>
        </section>
        <section class="graph-panel panel">
          <div class="panel-heading"><div><span class="panel-icon violet">${icon("network")}</span><div><h2>知识关系探索</h2><small>${citations.some(c => String(c.chunk_id).startsWith("graph:")) ? "当前回答包含图谱证据" : "人物 · 著作 · 数学概念"}</small></div></div><button class="text-link" id="open-graph">打开知识图谱 ${icon("arrow")}</button></div>
          <div class="graph-canvas">
            <div class="graph-caption"><span class="live-dot"></span> 关系示意图 · 非实时数据，真实证据请查看引用与工具轨迹</div>
            ${demoGraph()}
            <div class="graph-legend"><span><i class="legend-person"></i>人物</span><span><i class="legend-concept"></i>概念 / 著作</span><span>点击节点可发起追问</span></div>
          </div>
        </section>
      </div>
      <aside class="side-column">
        <section class="panel evidence-panel">
          <div class="side-heading"><div><span class="panel-icon cyan">${icon("book")}</span><h2>证据与来源</h2></div><span class="count-pill">${citations.length}</span></div>
          <p class="side-subtitle">回答引用的检索结果，供回到原文核查。</p>
          ${citations.length ? `<div class="source-list">${citations.map(c => `
            <article class="source-card">
              <div class="source-top"><span class="source-index">[${Number(c.index) || "·"}]</span><strong>${escapeHtml(c.person || "知识库资料")}</strong><span class="source-type">${(String(c.chunk_id).startsWith("graph:") || String(c.chunk_id).startsWith("react-graph:")) ? "图谱" : "原文"}</span></div>
              <p>${escapeHtml(c.snippet || "")}</p>
              <div class="source-meta">${escapeHtml(c.section || "正文")}${c.page ? " · 第 " + escapeHtml(c.page) + " 页" : ""}</div>
              <small>${escapeHtml(c.source || "知识库来源")}</small>
            </article>`).join("")}</div>` : '<div class="empty-evidence"><div class="empty-book">' + icon("book") + '</div><strong>等待真实检索证据</strong><p>完成连接并发送问题后，这里会展示文献片段、人物信息和图谱证据。</p></div>'}
          <div class="evidence-foot"><span>${message?.meta?.confidence ? "检索置信度：" + escapeHtml(message.meta.confidence) : "证据状态：待检索"}</span><span>${citations.length} 条引用</span></div>
        </section>
        <section class="panel trace-panel">
          <div class="side-heading"><div><span class="panel-icon violet">${icon("runs")}</span><h2>Agent 执行过程</h2></div><span class="trace-count">${trace.length} 步</span></div>
          ${trace.length ? `<ol class="trace-list">${trace.map((step, i) => `
            <li class="${step.status === "ok" ? "done" : "failed"}">
              <span class="trace-marker">${step.status === "ok" ? icon("check") : "!"}</span>
              <div class="trace-content"><div><strong>${escapeHtml(toolName(step.tool))}</strong><time>${Math.round(step.duration_ms || 0)} ms</time></div><p>${escapeHtml(step.result_summary || "工具执行完成")}</p><small>${Number(step.result_count || 0)} 条结果 · ${Number(step.evidence_count || 0)} 条证据</small></div>
            </li>`).join("")}</ol><div class="trace-foot">停止原因：${escapeHtml(message?.meta?.agent_stop || "等待结束")}</div>` : '<div class="empty-trace"><strong>任务轨迹将在这里显示</strong><p>包括检索、图谱查询、工具执行状态、耗时和证据数量。不会展示模型内部思维链。</p></div>'}
        </section>
        <section class="stats-strip panel">
          <div><span>文档</span><strong>${state.stats?.index?.documents ?? "—"}</strong></div>
          <div><span>文本块</span><strong>${state.stats?.index?.chunks ?? "—"}</strong></div>
          <div><span>人物</span><strong>${state.stats?.index?.persons ?? "—"}</strong></div>
          <div><span>关系</span><strong>${state.stats?.index?.relations ?? "—"}</strong></div>
        </section>
      </aside>
    </div>`;
  bindAssistant();
}

function toolName(tool) {
  return ({ text_search: "原文混合检索", person_profile: "人物资料查询", graph_neighbors: "人物关系查询", graph_path: "关系路径分析", find_people: "人物属性筛选" })[tool] || tool || "工具调用";
}

function bindAssistant() {
  $("#new-chat")?.addEventListener("click", () => {
    if (state.busy) return;
    state.messages = []; state.sessionId = ""; state.activeMessageId = null;
    sessionStorage.removeItem("mathknow.v2.session"); renderPage();
  });
  $("#graph-toggle")?.addEventListener("change", event => { state.graphEnabled = event.target.checked; });
  $("#ask-form")?.addEventListener("submit", event => { event.preventDefault(); void ask($("#question").value.trim()); });
  $("#question")?.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault(); void ask($("#question").value.trim());
    }
  });
  $("#stop-generation")?.addEventListener("click", () => state.controller?.abort());
  $("#open-graph")?.addEventListener("click", () => { state.view = "graph"; shell(); });
  document.querySelectorAll(".graph-node").forEach(node => node.addEventListener("click", () => {
    const entity = node.dataset.entity;
    void ask("请基于知识库资料介绍“" + entity + "”，并列出与其直接相关的人物、著作或数学概念及证据。");
  }));
}

async function ask(question) {
  if (!question || state.busy) return;
  if (!state.connected) {
    setNotice("请先在「连接设置」中连接现有 MathKnow API。", true);
    return;
  }
  state.busy = true;
  state.error = "";
  const assistantId = "m-" + Date.now();
  state.messages.push({ id: "u-" + Date.now(), role: "user", text: question });
  state.messages.push({ id: assistantId, role: "assistant", text: "", loading: true, meta: {} });
  state.activeMessageId = assistantId;
  renderPage();
  const controller = new AbortController();
  state.controller = controller;
  try {
    const response = await request("/api/v1/chat/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify({
        question,
        session_id: state.sessionId || null,
        mode: "agent",
        engine: "auto",
        overrides: { use_graph: state.graphEnabled },
      }),
      signal: controller.signal,
    });
    if (!response.body) throw new Error("当前浏览器不支持流式响应。");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let doneReceived = false;
    const handleFrame = frame => {
      let eventName = "message";
      const lines = [];
      frame.split(/\r?\n/).forEach(line => {
        if (line.startsWith("event:")) eventName = line.slice(6).trim();
        if (line.startsWith("data:")) lines.push(line.slice(5).replace(/^ /, ""));
      });
      if (!lines.length) return;
      let data;
      try { data = JSON.parse(lines.join("\n")); } catch { throw new Error("无法解析服务端事件。"); }
      const current = state.messages.find(item => item.id === assistantId);
      if (!current) return;
      if (eventName === "error") throw new Error(data.message || data.detail || "回答中断，请检查后端日志。");
      if (eventName === "retrieval" || eventName === "done") current.meta = { ...current.meta, ...data };
      if (eventName === "token") current.text += data.text || "";
      if (eventName === "done") {
        doneReceived = true;
        current.loading = false;
        if (data.answer) current.text = data.answer;
        if (data.session_id) {
          state.sessionId = data.session_id;
          sessionStorage.setItem("mathknow.v2.session", data.session_id);
        }
        state.runs.unshift({ id: assistantId, question, meta: current.meta, createdAt: new Date().toLocaleString() });
      }
      updateLivePanels();
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) handleFrame(buffer);
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let match;
      while ((match = /\r?\n\r?\n/.exec(buffer))) {
        const frame = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        handleFrame(frame);
      }
    }
    if (!doneReceived) throw new Error("响应连接提前结束，回答可能不完整。");
    try {
      const stats = await request("/api/v1/stats");
      state.stats = await stats.json();
    } catch {}
  } catch (error) {
    const current = state.messages.find(item => item.id === assistantId);
    if (current) { current.loading = false; current.incomplete = controller.signal.aborted ? "已停止生成。" : error.message; }
    setNotice(controller.signal.aborted ? "生成已停止。" : error.message, !controller.signal.aborted);
  } finally {
    state.busy = false;
    state.controller = null;
    renderPage();
  }
}

function updateLivePanels() {
  const log = $("#chat-log");
  const active = currentMessage();
  if (log && active) {
    const messageBodies = log.querySelectorAll(".message.assistant .message-text");
    const target = messageBodies[messageBodies.length - 1];
    if (target) target.textContent = active.text || "正在规划并检索证据…";
  }
  const body = $("#page-body");
  if (body && state.view === "assistant") {
    const scrollTop = body.scrollTop;
    renderAssistant(body);
    body.scrollTop = scrollTop;
    const question = $("#question");
    if (question) question.disabled = state.busy;
  }
}

function renderPeople(body) {
  body.innerHTML = `
    <section class="feature-intro panel"><div class="feature-icon blue">${icon("people")}</div><div><span class="eyebrow">PERSON RESEARCH</span><h2>从人物出发，展开数学史研究</h2><p>输入人物姓名，调用已有 Agent 查询人物资料、相关著作、研究领域和师承关系。检索结果会保留原有引用与工具轨迹。</p></div></section>
    <section class="panel search-panel"><form id="people-form" class="search-form"><input id="person-query" class="text-input" placeholder="例如：华罗庚、苏步青、秦九韶" maxlength="100"/><button class="button button-primary" type="submit">研究人物 ${icon("arrow")}</button></form><div class="quick-prompts"><button data-person="华罗庚">华罗庚 · 数论与解析数论</button><button data-person="苏步青">苏步青 · 微分几何</button><button data-person="秦九韶">秦九韶 · 《数书九章》</button></div></section>
    <section class="panel guidance-panel"><h3>建议研究问题</h3><div class="guidance-grid"><button data-question="请介绍华罗庚的主要学术贡献，并给出传记或文献中的原文证据。">人物生平与学术贡献<span>查看传记、研究领域与代表成果</span></button><button data-question="请查询苏步青的师承关系，区分有向师承关系与一般人物关联，并给出数据证据。">师承关系与学术传承<span>明确关系方向，避免把关联误认为师承</span></button><button data-question="请检索秦九韶的相关著作，并总结其在知识库中的记载。">人物与著作关联<span>查询作品、章节与文献片段</span></button></div></section>`;
  $("#people-form")?.addEventListener("submit", event => {
    event.preventDefault();
    const name = $("#person-query").value.trim();
    if (name) runResearch("请研究人物“" + name + "”：介绍其生平、主要数学贡献、相关著作、研究领域及知识图谱中的人物关系，所有事实尽量附可核查引用。");
  });
  document.querySelectorAll("[data-person]").forEach(button => button.addEventListener("click", () => {
    $("#person-query").value = button.dataset.person;
    $("#person-query").focus();
  }));
  document.querySelectorAll("[data-question]").forEach(button => button.addEventListener("click", () => runResearch(button.dataset.question)));
}
function runResearch(question) {
  state.view = "assistant"; shell(); void ask(question);
}

function renderGraph(body) {
  const graphCitations = currentMessage()?.meta?.citations?.filter(item => (String(item.chunk_id).startsWith("graph:") || String(item.chunk_id).startsWith("react-graph:"))) || [];
  body.innerHTML = `
    <section class="panel graph-explorer">
      <div class="panel-heading"><div><span class="panel-icon violet">${icon("network")}</span><div><h2>关系网络探索</h2><small>图谱工具证据来自现有 NetworkX + 关系表</small></div></div><span class="tag tag-violet">${state.connected ? "API 可用" : "预览模式"}</span></div>
      <form class="path-form" id="path-form"><div><label>研究对象 / 路径问题</label><input class="text-input" id="path-query" placeholder="例如：查询贾宪与秦九韶之间的图谱关系"/></div><button class="button button-primary" type="submit">查询路径 ${icon("arrow")}</button></form>
      <div class="graph-canvas large-graph"><div class="graph-caption"><span class="live-dot"></span>关系示意图 · 非实时数据，真实结果显示在下方证据列表</div>${demoGraph()}</div>
      <div class="graph-evidence"><h3>当前会话中的图谱证据 <span>${graphCitations.length}</span></h3>${graphCitations.length ? graphCitations.map(item => `<article class="graph-evidence-row"><b>${escapeHtml(item.person || "关系数据")}</b><p>${escapeHtml(item.snippet || "")}</p><small>${escapeHtml(item.source || "图谱关系表")}</small></article>`).join("") : '<p class="muted">完成一次启用图谱增强的真实问答后，这里会展示后端返回的图谱证据。不会用演示边冒充数据库查询结果。</p>'}</div>
    </section>`;
  $("#path-form")?.addEventListener("submit", event => {
    event.preventDefault();
    const query = $("#path-query").value.trim();
    if (query) runResearch("请使用知识图谱工具分析以下问题：" + query + "。请区分有向师承与无向连通路径，并列出查询证据。");
  });
  document.querySelectorAll(".graph-node").forEach(node => node.addEventListener("click", () => runResearch("请使用图谱和文献检索工具，研究“" + node.dataset.entity + "”及其相关人物、著作和数学概念。")));
}

function renderReports(body) {
  body.innerHTML = `
    <section class="feature-intro panel"><div class="feature-icon violet">${icon("report")}</div><div><span class="eyebrow">EVIDENCE-BASED REPORT</span><h2>把研究问题整理成报告</h2><p>调用现有多步 Agent 进行检索与证据整合，再按指定结构生成报告草稿。当前版本通过问答接口执行，不会伪称存在独立的报告生成后端。</p></div></section>
    <section class="panel report-form-panel"><form id="report-form"><label>研究主题</label><input class="text-input" id="report-topic" placeholder="例如：中国古代开方术的发展脉络" maxlength="180"/><label>报告要求</label><textarea class="text-input report-instructions" id="report-instructions" rows="5">请围绕研究主题，检索人物传记、相关著作、数学概念与图谱关系，生成结构化研究报告。结构包括：一、研究范围；二、关键人物；三、代表著作与概念；四、发展脉络；五、证据与局限；六、参考来源。严格区分原文事实与关系推断，不足以支持的内容明确标注。</textarea><div class="report-actions"><span>报告会显示在 AI 研究助手中，引用仍以真实检索结果为准。</span><button class="button button-primary" type="submit">开始研究并生成报告 ${icon("arrow")}</button></div></form></section>
    ${state.runs.length ? '<section class="panel recent-report"><h3>最近一次研究任务</h3><p>' + escapeHtml(state.runs[0].question) + '</p><button class="text-link" id="view-latest">查看执行记录 ' + icon("arrow") + '</button></section>' : ""}
  `;
  $("#report-form")?.addEventListener("submit", event => {
    event.preventDefault();
    const topic = $("#report-topic").value.trim();
    const instructions = $("#report-instructions").value.trim();
    if (topic) runResearch("研究主题：" + topic + "\n\n" + instructions);
  });
  $("#view-latest")?.addEventListener("click", () => { state.view = "runs"; shell(); });
}

function renderRuns(body) {
  const runs = state.runs;
  body.innerHTML = `
    <section class="panel runs-overview"><div><span class="eyebrow">AGENT OBSERVABILITY</span><h2>任务执行可观察性</h2><p>记录用户问题、工具名称、调用状态、执行耗时和证据数量。当前记录保存在本次浏览器会话内。</p></div><div class="run-metric"><strong>${runs.length}</strong><span>本次会话任务</span></div></section>
    ${runs.length ? runs.map(run => `
      <section class="panel run-card"><div class="run-card-head"><div><span class="run-status"></span><strong>${escapeHtml(run.question)}</strong></div><time>${escapeHtml(run.createdAt)}</time></div><div class="run-summary"><span>${run.meta?.agent_trace?.length || 0} 次工具调用</span><span>${run.meta?.citations?.length || 0} 条引用</span><span>${escapeHtml(run.meta?.engine || "Agent")}</span><span>停止：${escapeHtml(run.meta?.agent_stop || "完成")}</span></div><ol class="run-steps">${(run.meta?.agent_trace || []).map(step => `<li><span class="step-check">${step.status === "ok" ? "✓" : "!"}</span><div><strong>${escapeHtml(toolName(step.tool))}</strong><p>${escapeHtml(step.result_summary || "")}</p></div><time>${Math.round(step.duration_ms || 0)} ms</time></li>`).join("") || '<li class="muted">服务未返回工具轨迹。</li>'}</ol></section>`).join("") : '<section class="panel empty-runs"><div class="empty-book">' + icon("runs") + '</div><h3>还没有 Agent 执行记录</h3><p>连接 API 并完成一次研究任务后，这里会展示真实的工具调用轨迹。</p><button class="button button-primary" id="go-assistant">开始一次研究</button></section>'}`;
  $("#go-assistant")?.addEventListener("click", () => { state.view = "assistant"; shell(); });
}

function render() { shell(); }
render();
connect(true);
