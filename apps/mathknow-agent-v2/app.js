function renderRuns(body) {
  const runs=state.persistedTasks.length?state.persistedTasks:state.runs, selected=state.taskDetail;
  body.innerHTML=`
    <section class="panel runs-overview"><div><span class="eyebrow">AGENT OBSERVABILITY</span><h2>任务执行可观察性</h2><p>${state.taskStoreConnected?'任务与工具调用已持久化到 v2 独立 SQLite 存储。':'当前显示会话记录；连接 v2 API 后启用跨会话持久化。'}</p></div><div class="run-metric"><strong>${runs.length}</strong><span>任务记录</span></div></section>
    ${selected?`<section class="panel run-card"><div class="panel-heading"><h3>任务详情</h3><button class="text-link" id="close-task-detail">关闭</button></div><p><b>${escapeHtml(selected.question)}</b></p><p>状态：${escapeHtml(selected.status)} · 耗时：${Math.round(selected.latency_ms||0)} ms</p>${selected.error?`<p class="inline-error">${escapeHtml(selected.error)}</p>`:""}<pre class="task-answer">${escapeHtml(selected.answer||"暂无最终回答")}</pre><button class="button button-primary" id="retry-task">重新执行此任务</button></section>`:""}
    ${runs.length?runs.map(run=>`<section class="panel run-card"><div class="run-card-head"><div><span class="run-status"></span><strong>${escapeHtml(run.question)}</strong></div><time>${escapeHtml(run.createdAt||new Date((run.created_at||0)*1000).toLocaleString())}</time></div><div class="run-summary"><span>${run.tool_calls?.length||run.meta?.agent_trace?.length||0} 次工具调用</span><span>${run.metadata?.citations?.length||run.meta?.citations?.length||0} 条引用</span><span>${escapeHtml(run.metadata?.engine||run.meta?.engine||"Agent")}</span><span>状态：${escapeHtml(run.status||"完成")}</span></div><div class="report-actions"><button class="text-link" data-task-detail="${escapeHtml(run.id||"")}">查看详情</button>${run.status==="failed"?`<button class="text-link" data-task-retry="${escapeHtml(run.id||"")}">重试任务</button>`:""}</div><ol class="run-steps">${(run.tool_calls||run.meta?.agent_trace||[]).map(step=>`<li><span class="step-check">${step.status==="ok"?"✓":"!"}</span><div><strong>${escapeHtml(toolName(step.tool))}</strong><p>${escapeHtml(step.result_summary||"")}</p></div><time>${Math.round(step.duration_ms||0)} ms</time></li>`).join("")||'<li class="muted">服务未返回工具轨迹。</li>'}</ol></section>`).join(""):'<section class="panel empty-runs"><div class="empty-book">'+icon("runs")+'</div><h3>还没有 Agent 执行记录</h3><p>连接 API 并完成一次研究任务后，这里会展示真实的工具调用轨迹。</p><button class="button button-primary" id="go-assistant">开始一次研究</button></section>'}`;
  $("#go-assistant")?.addEventListener("click",()=>{state.view="assistant";shell();});
  $("#close-task-detail")?.addEventListener("click",()=>{state.taskDetail=null;renderRuns($("#page-body"));});
  $("#retry-task")?.addEventListener("click",()=>{const q=state.taskDetail?.question;if(q)runResearch(q);});
  document.querySelectorAll("[data-task-detail]").forEach(button=>button.addEventListener("click",async()=>{if(!button.dataset.taskDetail)return;try{state.taskDetail=await v2Request("/api/v2/tasks/"+button.dataset.taskDetail);renderRuns($("#page-body"));}catch(error){setNotice(error.message,true);}}));
  document.querySelectorAll("[data-task-retry]").forEach(button=>button.addEventListener("click",async()=>{try{const task=await v2Request("/api/v2/tasks/"+button.dataset.taskRetry);runResearch(task.question);}catch(error){setNotice(error.message,true);}}));
}const API_DEFAULT = "http://127.0.0.1:8010";
const state = {
  view: "assistant",
  apiBase: sessionStorage.getItem("mathknow.v2.apiBase") || API_DEFAULT,
  graphApiBase: sessionStorage.getItem("mathknow.v2.graphApiBase") || "http://127.0.0.1:8011",
  graphApiConnected: false,
  taskStoreConnected: false,
  activeTaskId: null,
  persistedTasks: [],
  savedReports: [],
  evaluations: [],
  answerEntities: [],
  graphData: null,
  graphPath: null,
  selectedGraphEdgeId: null,
  reportDetail: null,
  evaluationDetail: null,
  taskDetail: null,
  graphCenter: "苏步青",
  graphDepth: 1,
  graphRelation: "",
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
 
async function v2Request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (state.token.trim()) headers.Authorization = "Bearer " + state.token.trim();
  const response = await fetch(state.graphApiBase.replace(/\/$/, "") + path, { ...options, headers });
  if (!response.ok) {
    let message = "v2 API 请求失败（" + response.status + "）";
    try { const data = await response.json(); message = data.detail || message; } catch {}
    throw new Error(message);
  }
  const type = response.headers.get("content-type") || "";
  return type.includes("application/json") ? response.json() : response;
}

async function graphRequest(path) {
  const headers = {};
  if (state.token.trim()) headers.Authorization = "Bearer " + state.token.trim();
  const response = await fetch(state.graphApiBase.replace(/\/$/, "") + path, { headers });
  if (!response.ok) {
    let message = "图谱请求失败（" + response.status + "）";
    try {
      const data = await response.json();
      if (typeof data.detail === "string") message = data.detail;
    } catch {}
    throw new Error(message);
  }
  return response.json();
}


async function connect(silent = false) {
  state.apiBase = ($("#api-base")?.value || state.apiBase || API_DEFAULT).trim().replace(/\/$/, "");
  state.graphApiBase = ($("#graph-api-base")?.value || state.graphApiBase || "http://127.0.0.1:8011").trim().replace(/\/$/, "");
  state.token = $("#api-token")?.value ?? state.token;
  sessionStorage.setItem("mathknow.v2.apiBase", state.apiBase);
  sessionStorage.setItem("mathknow.v2.graphApiBase", state.graphApiBase);
  sessionStorage.setItem("mathknow.v2.token", state.token);
  try {
    const healthResponse = await fetch(state.apiBase + "/health");
    if (!healthResponse.ok) throw new Error("MathKnow 主 API 不可用（" + healthResponse.status + "）");
    state.health = await healthResponse.json();
    const statsResponse = await request("/api/v1/stats");
    state.stats = await statsResponse.json();
    state.connected = true;
    try {
      const graphHealth = await fetch(state.graphApiBase + "/health");
      if (!graphHealth.ok) throw new Error("Graph API 不可用");
      state.graphHealth = await graphHealth.json();
      state.graphApiConnected = state.graphHealth.read_only === true;
      if (state.graphApiConnected) {
        try {
          const tasks = await v2Request("/api/v2/tasks?limit=50");
          state.persistedTasks = tasks.items || [];
          const reports = await v2Request("/api/v2/reports?limit=50");
          state.savedReports = reports.items || [];
          const evaluations = await v2Request("/api/v2/evaluations?limit=50");
          state.evaluations = evaluations.items || [];
          state.taskStoreConnected = true;
        } catch { state.taskStoreConnected = false; }
      }
    } catch {
      state.graphApiConnected = false;
      state.graphHealth = null;
    }
    render();
    if (!silent) {
      setNotice(
        "主 API 已连接" + (state.graphApiConnected ? "，只读图谱 API 也已连接。" : "；图谱服务尚未连接，请启动 v2 Graph API。"),
        false
      );
    }
  } catch (error) {
    state.connected = false;
    state.graphApiConnected = false;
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
    ["evaluations", "评估中心", "report"],
  ];
  const active = labels.find(item => item[0] === state.view) || labels[0];
  const titles = {
    assistant: ["AI RESEARCH ASSISTANT", "AI 研究助手", "把问题交给研究智能体，查看检索证据与执行过程。"],
    people: ["PEOPLE EXPLORER", "人物研究", "围绕人物、著作、领域与师承关系开展可追溯研究。"],
    graph: ["KNOWLEDGE GRAPH", "知识图谱", "通过人物、著作和数学概念发现关联路径。"],
    reports: ["RESEARCH REPORTS", "研究报告", "将多轮检索与图谱证据组织成结构化研究报告。"],
    runs: ["AGENT OBSERVABILITY", "Agent 运行记录", "查看每次任务的工具调用、耗时、状态与证据数量。"],
    evaluations: ["EVALUATION CENTER", "评估中心", "导入人工标注测试样本，运行检索、引用、完成率和耗时评估。"],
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
          <label>主 API Base URL</label><input id="api-base" class="text-input" value="${escapeHtml(state.apiBase)}" placeholder="http://127.0.0.1:8010"/>
          <label>只读图谱 API Base URL</label><input id="graph-api-base" class="text-input" value="${escapeHtml(state.graphApiBase)}" placeholder="http://127.0.0.1:8011"/>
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
    $("#graph-api-base").value = state.graphApiBase;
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
  else if (state.view === "evaluations") renderEvaluations(body);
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
                  ${item.role === "assistant" && item.id === state.activeMessageId && state.answerEntities.length ? '<div class="answer-entity-links"><span>识别到的图谱人物：</span>' + state.answerEntities.map(entity => '<button type="button" class="entity-chip" data-entity-name="' + escapeHtml(entity.name) + '">' + escapeHtml(entity.name) + '</button>').join("") + '</div>' : ""}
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
  document.querySelectorAll("[data-entity-name]").forEach(button => button.addEventListener("click", () => {
    state.graphCenter = button.dataset.entityName; state.view = "graph"; shell();
    void loadSubgraph(state.graphCenter, 2, 60, "");
  }));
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
  state.activeTaskId = null;
  if (state.taskStoreConnected) {
    try {
      const task = await v2Request("/api/v2/tasks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, metadata: { graph_enabled: state.graphEnabled, session_id: state.sessionId || null } }) });
      state.activeTaskId = task.id;
    } catch (error) { setNotice("任务记录暂不可用：" + error.message, true); }
  }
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
    const handleFrame = async frame => {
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
        state.activeMessageId = assistantId;
        void resolveAnswerEntities(current.text);
        if (state.activeTaskId) {
          try {
            const saved = await v2Request("/api/v2/tasks/" + state.activeTaskId + "/finish", {
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: "completed", answer: current.text, metadata: current.meta, tool_calls: current.meta.agent_trace || [] })
            });
            state.persistedTasks = [saved, ...state.persistedTasks.filter(item => item.id !== saved.id)];
            if (question.startsWith("研究主题：")) {
              const title = question.slice(5).split(/[\\n。！？]/)[0].slice(0, 100) || "MathKnow 研究报告";
              const citationText = (current.meta.citations || []).map((item, index) => "- [" + (index + 1) + "] " + (item.person || "知识库资料") + "：" + (item.snippet || "") + (item.source ? "（" + item.source + "）" : "")).join("\\n");
              const markdown = "# " + title + "\\n\\n" + current.text + "\\n\\n## 引用与来源\\n\\n" + (citationText || "本次回答未返回可列出的引用。") + "\\n\\n## 执行信息\\n\\n- 任务 ID：" + saved.id;
              const report = await v2Request("/api/v2/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title, markdown, task_id: saved.id, metadata: { citations: current.meta.citations || [] } }) });
              state.savedReports = [report, ...state.savedReports.filter(item => item.id !== report.id)];
            }
          } catch (error) { setNotice("回答完成，但持久化保存失败：" + error.message, true); }
        }
      }
      updateLivePanels();
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        if (buffer.trim()) await handleFrame(buffer);
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      let match;
      while ((match = /\r?\n\r?\n/.exec(buffer))) {
        const frame = buffer.slice(0, match.index);
        buffer = buffer.slice(match.index + match[0].length);
        await handleFrame(frame);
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
    if (state.activeTaskId) {
      try { await v2Request("/api/v2/tasks/" + state.activeTaskId + "/finish", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: controller.signal.aborted ? "cancelled" : "failed", answer: current?.text || "", error: error.message, metadata: current?.meta || {}, tool_calls: current?.meta?.agent_trace || [] }) }); } catch {}
    }
    setNotice(controller.signal.aborted ? "生成已停止。" : error.message, !controller.signal.aborted);
  } finally {
    state.busy = false;
    state.controller = null;
    state.activeTaskId = null;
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

function graphSvgMarkup(data, pathData = null) {
  if (!data?.nodes?.length) return '<div class="graph-empty">没有可展示的人物节点。</div>';
  const nodes = data.nodes;
  const edges = data.edges || [];
  const width = 1000, height = 620, cx = 500, cy = 310;
  const positions = new Map();
  const center = nodes.find(node => node.name === data.center) || nodes[0];
  positions.set(center.id, { x: cx, y: cy });
  const others = nodes.filter(node => node.id !== center.id);
  const perRing = 16;
  others.forEach((node, index) => {
    const ring = Math.floor(index / perRing);
    const slot = index % perRing;
    const ringCount = Math.min(perRing, others.length - ring * perRing);
    const angle = (Math.PI * 2 * slot / ringCount) - Math.PI / 2 + (ring % 2) * 0.12;
    const radius = 132 + ring * 72;
    positions.set(node.id, { x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  });
  const pathNames = new Set((pathData?.found ? pathData.nodes : []).map(node => node.name));
  const pathPairs = new Set();
  if (pathData?.found) {
    pathData.segments.forEach(segment => pathPairs.add([segment.traversal_from, segment.traversal_to].sort().join("|")));
  }
  const nodeById = new Map(nodes.map(node => [node.id, node]));
  const renderedEdges = edges.map((edge, index) => {
    const a = positions.get(edge.source), b = positions.get(edge.target);
    if (!a || !b) return "";
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / length, ny = dx / length;
    const parallel = (index % 3) - 1;
    const midX = (a.x + b.x) / 2 + nx * parallel * 17;
    const midY = (a.y + b.y) / 2 + ny * parallel * 17;
    const isPath = pathPairs.has([edge.from_name, edge.to_name].sort().join("|"));
    const color = edge.relation === "teacher" ? "#83a8ff" : edge.relation === "student" ? "#57d4b3" : "#c0a2ff";
    const d = a.x === b.x && a.y === b.y
      ? `M ${a.x} ${a.y-25} C ${a.x+70} ${a.y-90}, ${a.x+90} ${a.y+55}, ${a.x+15} ${a.y+25}`
      : `M ${a.x} ${a.y} Q ${midX} ${midY} ${b.x} ${b.y}`;
    return `<g class="kg-edge ${isPath ? "is-path" : ""}">
      <path d="${d}" fill="none" stroke="${color}" stroke-opacity="${isPath ? ".98" : ".65"}" stroke-width="${isPath ? "3.2" : "1.7"}" marker-end="url(#kg-arrow)"/>
      <text x="${midX}" y="${midY-6}" text-anchor="middle" class="edge-label">${escapeHtml(edge.label)}</text>
      <title>${escapeHtml(edge.direction_label)} · 关系记录 #${escapeHtml(edge.id)}</title>
    </g>`;
  }).join("");
  const renderedNodes = nodes.map(node => {
    const p = positions.get(node.id);
    const selected = node.id === center.id;
    const onPath = pathNames.has(node.name);
    const subtitle = [node.birth_year, node.hometown].filter(Boolean).join(" · ");
    return `<g class="kg-node ${selected ? "is-center" : ""} ${onPath ? "is-path" : ""}" data-node-name="${escapeHtml(node.name)}" tabindex="0" role="button" aria-label="以${escapeHtml(node.name)}为中心展开关系">
      <circle cx="${p.x}" cy="${p.y}" r="${selected ? 31 : 25}" class="node-halo"/>
      <circle cx="${p.x}" cy="${p.y}" r="${selected ? 25 : 20}" class="node-core"/>
      <text x="${p.x}" y="${p.y+4}" text-anchor="middle" class="node-name">${escapeHtml(node.name.length > 8 ? node.name.slice(0,8) + "…" : node.name)}</text>
      <text x="${p.x}" y="${p.y+39}" text-anchor="middle" class="node-subtitle">${escapeHtml(subtitle.slice(0,22))}</text>
      <title>${escapeHtml(node.name)} · ${escapeHtml((node.fields || []).join("、"))}</title>
    </g>`;
  }).join("");
  return `<svg class="live-graph-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="来自数据库的动态人物关系图">
    <defs>
      <marker id="kg-arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L0,6 L7,3 z" fill="#8eafff"/></marker>
      <radialGradient id="kg-bg"><stop offset="0" stop-color="#284b95" stop-opacity=".28"/><stop offset="1" stop-color="#09172e" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="100%" height="100%" fill="url(#kg-bg)"/>
    <g class="kg-edges">${renderedEdges}</g>
    <g class="kg-nodes">${renderedNodes}</g>
  </svg>`;
}

function graphEvidenceMarkup(data) {
  const edges = data?.edges || [];
  if (!edges.length) return '<p class="muted">该人物在所选层级内没有匹配关系记录。可尝试增加层级或切换关系类型。</p>';
  return edges.slice(0, 80).map(edge => `
    <article class="graph-evidence-row ${String(state.selectedGraphEdgeId) === String(edge.id) ? "is-selected" : ""}" data-edge-id="${escapeHtml(edge.id)}" tabindex="0" role="button" aria-label="查看关系证据">
      <div class="graph-evidence-head"><b>${escapeHtml(edge.from_name)} → ${escapeHtml(edge.to_name)}</b><span class="tag tag-blue">${escapeHtml(edge.label)}</span></div>
      <p>${escapeHtml(edge.semantics)}</p>
      <small>relations 表记录 #${escapeHtml(edge.id)} · ${edge.provenance?.citation_available ? "文献来源已关联" : "未保存原始文献出处"}</small>
    </article>`).join("");
}

async function loadSubgraph(center, depth, limit, relation) {
  if (!state.graphApiConnected) {
    setNotice("只读图谱 API 尚未连接。请启动 v2 Graph API（默认 8011 端口）。", true);
    return;
  }
  state.graphCenter = center;
  state.graphDepth = Number(depth) || 1;
  state.graphRelation = relation || "";
  const query = new URLSearchParams({ center, depth: String(state.graphDepth), limit: String(limit || 60) });
  if (state.graphRelation) query.set("relation", state.graphRelation);
  try {
    state.graphData = await graphRequest("/api/v2/graph/subgraph?" + query.toString());
    state.graphPath = null;
    renderGraph($("#page-body"));
  } catch (error) {
    setNotice(error.message, true);
  }
}

async function loadGraphPath(source, target, maxHops) {
  if (!state.graphApiConnected) {
    setNotice("只读图谱 API 尚未连接。请启动 v2 Graph API（默认 8011 端口）。", true);
    return;
  }
  const query = new URLSearchParams({ source, target, max_hops: String(maxHops || 4) });
  try {
    state.graphPath = await graphRequest("/api/v2/graph/path?" + query.toString());
    if (state.graphPath.found) {
      state.graphCenter = source;
      const subgraph = new URLSearchParams({ center: source, depth: "3", limit: "100" });
      state.graphData = await graphRequest("/api/v2/graph/subgraph?" + subgraph.toString());
    }
    renderGraph($("#page-body"));
  } catch (error) {
    setNotice(error.message, true);
  }
}

function bindLiveGraph() {
  $("#subgraph-form")?.addEventListener("submit", event => {
    event.preventDefault();
    const center = $("#graph-center").value.trim();
    if (center) void loadSubgraph(center, $("#graph-depth").value, 60, $("#graph-relation").value);
  });
  $("#path-form")?.addEventListener("submit", event => {
    event.preventDefault();
    const source = $("#path-source").value.trim();
    const target = $("#path-target").value.trim();
    if (source && target) void loadGraphPath(source, target, $("#path-max-hops").value);
  });
  document.querySelectorAll(".graph-evidence-row").forEach(row => {
    const select = () => { state.selectedGraphEdgeId = row.dataset.edgeId; renderGraph($("#page-body")); };
    row.addEventListener("click", select);
    row.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(); } });
  });
  document.querySelectorAll(".kg-node").forEach(node => {
    const activate = () => void loadSubgraph(node.dataset.nodeName, state.graphDepth, 60, state.graphRelation);
    node.addEventListener("click", activate);
    node.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); }
    });
  });
}

function renderGraph(body) {
  if (!body) return;
  const graphConnected = state.graphApiConnected;
  const data = state.graphData;
  const pathData = state.graphPath;
  body.innerHTML = `
    <section class="panel graph-explorer">
      <div class="panel-heading">
        <div><span class="panel-icon violet">${icon("network")}</span><div><h2>真实知识关系网络</h2><small>只读查询 persons / person_fields / relations · NetworkX MultiDiGraph</small></div></div>
        <span class="tag ${graphConnected ? "tag-teal" : "tag-violet"}">${graphConnected ? "只读 API 已连接" : "Graph API 未连接"}</span>
      </div>
      <form class="graph-query-form" id="subgraph-form">
        <div class="graph-control"><label for="graph-center">中心人物</label><input class="text-input" id="graph-center" maxlength="128" value="${escapeHtml(state.graphCenter)}" placeholder="例如：苏步青"/></div>
        <div class="graph-control"><label for="graph-depth">关系层级</label><select class="text-input" id="graph-depth"><option value="1" ${state.graphDepth===1?"selected":""}>1 层</option><option value="2" ${state.graphDepth===2?"selected":""}>2 层</option><option value="3" ${state.graphDepth===3?"selected":""}>3 层</option></select></div>
        <div class="graph-control"><label for="graph-relation">关系类型</label><select class="text-input" id="graph-relation"><option value="" ${!state.graphRelation?"selected":""}>全部关系</option><option value="teacher" ${state.graphRelation==="teacher"?"selected":""}>师从（学生 → 老师）</option><option value="student" ${state.graphRelation==="student"?"selected":""}>培养学生（老师 → 学生）</option><option value="advisor" ${state.graphRelation==="advisor"?"selected":""}>导师</option></select></div>
        <button class="button button-primary graph-query-button" type="submit">查询子图 ${icon("arrow")}</button>
      </form>
      <div class="graph-live-status">
        <span class="live-dot"></span>
        ${graphConnected ? "数据来自当前 MathKnow 数据库只读连接。" : "启动独立 Graph API 后加载真实图谱；当前不使用静态关系示意替代真实数据。"}
        ${data ? `<b>${data.nodes.length} 个节点 · ${data.edges.length} 条关系</b>` : ""}
        ${data?.truncated ? '<span class="truncate-warning">节点数量达到上限，结果已截断</span>' : ""}
      </div>
      <div class="graph-canvas live-graph-canvas">
        ${data ? graphSvgMarkup(data,pathData) : '<div class="graph-empty"><div class="empty-book">' + icon("network") + '</div><strong>' + (graphConnected ? "输入人物名称，加载真实关系子图" : "等待只读图谱服务") + '</strong><p>例如查询苏步青、华罗庚或其他图谱人物。点击节点可以继续展开。</p></div>'}
      </div>
      <div class="graph-legend live-graph-legend"><span><i class="legend-teacher"></i>师从关系</span><span><i class="legend-student"></i>培养学生关系</span><span><i class="legend-advisor"></i>导师关系</span><span>箭头始终表示数据库 from → to</span></div>
      <form class="path-form" id="path-form">
        <div class="graph-control"><label for="path-source">路径起点</label><input class="text-input" id="path-source" maxlength="128" placeholder="例如：华罗庚"/></div>
        <div class="graph-control"><label for="path-target">路径终点</label><input class="text-input" id="path-target" maxlength="128" placeholder="例如：万哲先"/></div>
        <div class="graph-control compact"><label for="path-max-hops">最大跳数</label><select class="text-input" id="path-max-hops"><option value="2">2</option><option value="3">3</option><option value="4" selected>4</option><option value="5">5</option><option value="6">6</option></select></div>
        <button class="button button-quiet" type="submit">查询关系路径</button>
      </form>
      ${pathData ? `<div class="path-result ${pathData.found ? "is-found" : "is-empty"}">
        <div class="path-result-head"><strong>${pathData.found ? "找到关系路径" : pathData.status === "max_hops_exceeded" ? "路径超过最大跳数" : "未找到连通路径"}</strong><span>${pathData.found ? pathData.shortest_hops + " 跳" : ""}</span></div>
        <p>${pathData.found ? pathData.nodes.map(node => escapeHtml(node.name)).join(" <span>→</span> ") : escapeHtml(pathData.status === "max_hops_exceeded" ? "最短路径为 " + pathData.shortest_hops + " 跳，请调整最大跳数。" : "这两个节点在当前关系图谱中没有连通路径。")}</p>
        <small>${escapeHtml(pathData.warning || "路径查询结果只反映关系图中的连通性。")}</small>
        ${pathData.segments?.length ? pathData.segments.map((segment,index) => `<div class="path-segment"><b>第 ${index+1} 段：${escapeHtml(segment.traversal_from)} — ${escapeHtml(segment.traversal_to)}</b>${segment.edges.map(edge => `<span>${escapeHtml(edge.direction_label)}（${escapeHtml(edge.label)}，记录 #${escapeHtml(edge.id)}）</span>`).join("") || "<span>无直接有向关系记录</span>"}</div>`).join("") : ""}
      </div>` : ""}
      <section class="graph-evidence">
        <h3>关系记录与来源 <span>${data?.edges?.length || 0}</span></h3>
        <p class="graph-source-note">关系来源显示数据库表名和记录 ID。当前 Relation 模型不保存原始文献及页码，因此这些记录不能替代文献引用。</p>
        ${graphEvidenceMarkup(data)}
        ${state.selectedGraphEdgeId && data?.edges?.some(edge => String(edge.id) === String(state.selectedGraphEdgeId)) ? (() => { const edge=data.edges.find(item=>String(item.id)===String(state.selectedGraphEdgeId)); return `<article class="panel graph-selected-evidence"><div class="panel-heading"><h3>选中关系证据卡片</h3><button class="text-link" id="clear-selected-edge">关闭</button></div><b>${escapeHtml(edge.from_name)} → ${escapeHtml(edge.to_name)}</b><p>关系类型：${escapeHtml(edge.label)}（${escapeHtml(edge.relation)}）</p><p>${escapeHtml(edge.semantics)}</p><p>数据表：relations · 记录 ID：#${escapeHtml(edge.id)}</p><p class="graph-source-note">${edge.provenance?.citation_available ? "存在关联出处字段，请进一步核验。" : "原始文献出处、页码和 URL 未存储在当前数据模型中；本卡片不是文献引文。"}</p></article>`; })() : ""}
      </section>
    </section>`;
  $("#clear-selected-edge")?.addEventListener("click",()=>{state.selectedGraphEdgeId=null;renderGraph($("#page-body"));});
  bindLiveGraph();
  if (data) {
    const source = $("#path-source");
    const target = $("#path-target");
    if (source && !source.value) source.value = data.center;
    if (target && !target.value && data.nodes.length > 1) target.value = data.nodes[1].name;
  }
  if (!data && graphConnected && !state._graphInitialLoaded) {
    state._graphInitialLoaded = true;
    void loadSubgraph(state.graphCenter, state.graphDepth, 60, state.graphRelation);
  }
}
function renderReports(body) {
  const selected = state.reportDetail;
  body.innerHTML = `
    <section class="feature-intro panel"><div class="feature-icon violet">${icon("report")}</div><div><span class="eyebrow">EVIDENCE-BASED REPORT</span><h2>研究报告中心</h2><p>从 Agent 研究任务整理报告，并保存到独立 v2 存储。报告正文应由真实回答与引用构成，生成后请核查来源。</p></div></section>
    <section class="panel report-form-panel"><form id="report-form"><label>研究主题</label><input class="text-input" id="report-topic" placeholder="例如：中国古代开方术的发展脉络" maxlength="180"/><label>报告要求</label><textarea class="text-input report-instructions" id="report-instructions" rows="4">请围绕研究主题，检索人物传记、相关著作、数学概念与图谱关系，生成结构化研究报告。结构包括：研究范围、关键人物、代表著作与概念、发展脉络、证据与局限、参考来源。严格区分原文事实与关系推断。</textarea><div class="report-actions"><span>完成后自动保存至 v2 报告中心。</span><button class="button button-primary" type="submit">开始研究并生成报告 ${icon("arrow")}</button></div></form></section>
    ${selected ? `<section class="panel saved-report-list"><div class="panel-heading"><h3>报告详情 · 在线预览与编辑</h3><button class="text-link" id="close-report-detail">关闭</button></div><label>标题</label><input class="text-input" id="edit-report-title" maxlength="180" value="${escapeHtml(selected.title)}"/><label>Markdown 正文</label><textarea class="text-input eval-json" id="edit-report-markdown" rows="16">${escapeHtml(selected.markdown)}</textarea><div class="report-actions"><span>修改仅保存到 v2 报告库。</span><button class="button button-primary" id="save-report-edit">保存修改</button></div></section>` : ""}
    <section class="panel saved-report-list"><div class="panel-heading"><h3>已保存报告</h3><button class="text-link" id="refresh-reports">刷新</button></div>
      ${state.savedReports.length ? state.savedReports.map(report => `<article class="saved-report-row"><div><b>${escapeHtml(report.title)}</b><small>${new Date(report.created_at * 1000).toLocaleString()}</small></div><button class="text-link" data-report-open="${report.id}">预览 / 编辑</button><button class="text-link" data-report-md="${report.id}">Markdown</button><button class="text-link" data-report-pdf="${report.id}">PDF</button><button class="text-link" data-report-delete="${report.id}">删除</button></article>`).join("") : '<p class="muted">暂无报告。连接 v2 API 后，可从上方发起研究并自动保存。</p>'}
    </section>`;
  $("#report-form")?.addEventListener("submit", event => { event.preventDefault(); const topic=$("#report-topic").value.trim(), instructions=$("#report-instructions").value.trim(); if(topic){state.view="assistant";shell();runResearch("研究主题："+topic+"\\n\\n"+instructions);} });
  $("#refresh-reports")?.addEventListener("click", async () => { try { const result=await v2Request("/api/v2/reports?limit=100"); state.savedReports=result.items||[]; renderReports($("#page-body")); } catch(error){setNotice(error.message,true);} });
  document.querySelectorAll("[data-report-open]").forEach(button=>button.addEventListener("click",async()=>{try{state.reportDetail=await v2Request("/api/v2/reports/"+button.dataset.reportOpen);renderReports($("#page-body"));}catch(error){setNotice(error.message,true);}}));
  $("#close-report-detail")?.addEventListener("click",()=>{state.reportDetail=null;renderReports($("#page-body"));});
  $("#save-report-edit")?.addEventListener("click",async()=>{try{const id=state.reportDetail.id;state.reportDetail=await v2Request("/api/v2/reports/"+id,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:$("#edit-report-title").value.trim(),markdown:$("#edit-report-markdown").value})});const result=await v2Request("/api/v2/reports?limit=100");state.savedReports=result.items||[];renderReports($("#page-body"));setNotice("报告修改已保存。");}catch(error){setNotice(error.message,true);}});
  document.querySelectorAll("[data-report-delete]").forEach(button=>button.addEventListener("click",async()=>{if(!confirm("确定删除这份 v2 报告？此操作不可撤销。"))return;try{await v2Request("/api/v2/reports/"+button.dataset.reportDelete,{method:"DELETE"});state.savedReports=state.savedReports.filter(x=>String(x.id)!==button.dataset.reportDelete);if(state.reportDetail?.id===button.dataset.reportDelete)state.reportDetail=null;renderReports($("#page-body"));setNotice("报告已删除。");}catch(error){setNotice(error.message,true);}}));
  document.querySelectorAll("[data-report-md]").forEach(button=>button.addEventListener("click",()=>exportSavedReport(button.dataset.reportMd,"md")));
  document.querySelectorAll("[data-report-pdf]").forEach(button=>button.addEventListener("click",()=>exportSavedReport(button.dataset.reportPdf,"pdf")));
}function renderEvaluations(body) {
  const latest=state.evaluations[0], detail=state.evaluationDetail;
  const groups=new Map();
  state.evaluations.forEach(item=>{const parts=String(item.name||"").split(" · ");const dataset=parts[0];if(!groups.has(dataset))groups.set(dataset,[]);groups.get(dataset).push({item,model:parts[1]||"未标注模型"});});
  const comparisons=[...groups.entries()].filter(([,items])=>items.length>1);
  const trend=[...state.evaluations].slice(0,12).reverse();
  body.innerHTML=`
    <section class="feature-intro panel"><div class="feature-icon violet">${icon("report")}</div><div><span class="eyebrow">RETRIEVAL & QUALITY EVALUATION</span><h2>评估中心</h2><p>使用人工标注样本评估检索、引用、任务完成率和耗时。模型比较要求同一数据集分别运行并填写不同模型标识。</p></div></section>
    <section class="panel eval-form-panel"><form id="evaluation-form"><label>数据集名称</label><input class="text-input" id="eval-name" value="mathknow-manual-v1" maxlength="100"/><label>模型 / 配置标识</label><input class="text-input" id="eval-model" value="${escapeHtml(state.stats?.llm_model||"未标注模型")}" maxlength="100"/><label>Recall@K 的 K</label><input class="text-input" id="eval-k" type="number" min="1" max="100" value="5"/><label>测试样本 JSON 数组</label><textarea class="text-input eval-json" id="eval-cases" rows="13" spellcheck="false" placeholder='[{"id":"case-001","relevant_ids":["chunk-a"],"retrieved_ids":["chunk-a","chunk-b"],"expected_citations":["source-a"],"actual_citations":["source-a"],"completed":true,"latency_ms":1200}]'></textarea><p class="muted">每个样本需包含 relevant_ids、retrieved_ids、expected_citations、actual_citations、completed、latency_ms。</p><button class="button button-primary" type="submit">运行并保存评估</button></form></section>
    ${comparisons.length?`<section class="panel saved-report-list"><h3>同数据集模型对比</h3>${comparisons.map(([dataset,items])=>`<h4>${escapeHtml(dataset)}</h4><div class="eval-compare-grid">${items.map(({item,model})=>`<div class="eval-compare-item"><b>${escapeHtml(model)}</b><span>Recall ${item.metrics?.recall_at_k==null?"—":(item.metrics.recall_at_k*100).toFixed(1)+"%"}</span><span>引用 ${item.metrics?.citation_accuracy==null?"—":(item.metrics.citation_accuracy*100).toFixed(1)+"%"}</span><span>完成率 ${(item.metrics?.task_completion_rate*100||0).toFixed(1)}%</span><span>P50 ${Math.round(item.metrics?.p50_latency_ms||0)} ms</span></div>`).join("")}</div>`).join("")}</section>`:""}
    <section class="panel saved-report-list"><div class="panel-heading"><h3>指标趋势（最近 12 次评估）</h3><button class="text-link" id="refresh-evaluations">刷新</button></div>${trend.length?`<div class="eval-trend">${trend.map(item=>`<div class="eval-trend-row"><span title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span><div><i style="width:${Math.max(0,Math.min(100,(item.metrics?.recall_at_k||0)*100))}%"></i></div><b>${item.metrics?.recall_at_k==null?"—":(item.metrics.recall_at_k*100).toFixed(1)+"%"}</b></div>`).join("")}</div><small class="muted">趋势按评估创建时间排列；横轴为评估记录，数值为 Recall@K。</small>`:'<p class="muted">暂无趋势数据。</p>'}</section>
    ${detail?`<section class="panel saved-report-list"><div class="panel-heading"><h3>评估详情：${escapeHtml(detail.name)}</h3><button class="text-link" id="close-eval-detail">关闭</button></div><pre class="task-answer">${escapeHtml(JSON.stringify({metrics:detail.metrics,details:detail.details},null,2))}</pre></section>`:""}
    <section class="panel saved-report-list"><div class="panel-heading"><h3>历史评估</h3><span>${state.evaluations.length} 条</span></div>${state.evaluations.length?state.evaluations.map(item=>`<article class="saved-report-row eval-row"><div><b>${escapeHtml(item.name)}</b><small>${new Date(item.created_at*1000).toLocaleString()}</small></div><span>Recall@K ${item.metrics?.recall_at_k==null?"—":(item.metrics.recall_at_k*100).toFixed(1)+"%"}</span><span>引用 ${item.metrics?.citation_accuracy==null?"—":(item.metrics.citation_accuracy*100).toFixed(1)+"%"}</span><span>完成 ${(item.metrics?.task_completion_rate*100||0).toFixed(1)}%</span><button class="text-link" data-eval-detail="${item.id}">指标详情</button></article>`).join(""):'<p class="muted">暂无评估记录。</p>'}</section>`;
  $("#evaluation-form")?.addEventListener("submit",async event=>{event.preventDefault();try{const cases=JSON.parse($("#eval-cases").value);if(!Array.isArray(cases))throw new Error("测试样本必须是 JSON 数组");const dataset=$("#eval-name").value.trim(),model=$("#eval-model").value.trim();if(!dataset||!model)throw new Error("数据集名称和模型标识不能为空");const result=await v2Request("/api/v2/evaluations",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:dataset+" · "+model,k:Number($("#eval-k").value),cases})});state.evaluations.unshift(result);renderEvaluations($("#page-body"));setNotice("评估完成并已保存。");}catch(error){setNotice("评估失败："+error.message,true);}});
  $("#refresh-evaluations")?.addEventListener("click",async()=>{try{const result=await v2Request("/api/v2/evaluations?limit=100");state.evaluations=result.items||[];renderEvaluations($("#page-body"));}catch(error){setNotice(error.message,true);}});
  $("#close-eval-detail")?.addEventListener("click",()=>{state.evaluationDetail=null;renderEvaluations($("#page-body"));});
  document.querySelectorAll("[data-eval-detail]").forEach(button=>button.addEventListener("click",async()=>{try{state.evaluationDetail=await v2Request("/api/v2/evaluations/"+button.dataset.evalDetail);renderEvaluations($("#page-body"));}catch(error){setNotice(error.message,true);}}));
}
