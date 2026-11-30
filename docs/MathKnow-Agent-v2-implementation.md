# MathKnow Agent v2 实施记录（第一阶段）

## 仓库检查结论

原仓库已实现相当完整的领域 RAG 与 ReAct 能力：
- 前端：React 19 + TypeScript + Vite，现有聊天支持 SSE、引用、工具轨迹、会话与知识库管理。
- 后端：FastAPI；问答路由为 `POST /api/v1/chat/stream`。
- Agent：`src/mathkb/agent/react.py` 实现 ReAct；通过 LangGraph runner 选择执行器。
- 工具：`text_search`、`person_profile`、`graph_neighbors`、`graph_path`、`find_people`。
- 检索：BGE + BM25、结果融合、可选重排；存储可配置 PostgreSQL/pgvector。
- 图谱：关系表与 NetworkX 快照，不是 Neo4j。
- 当前接口返回 citations、agent_trace、agent_stop 等可供界面展示的字段。

因此，本次没有复制新 RAG、重建 Agent 或更改原 API。

## 本次提交

新增 `apps/mathknow-agent-v2/`：
- `index.html`：独立入口。
- `styles.css`：深色蓝紫研究工作台设计系统，含响应式布局。
- `app.js`：零依赖前端、API 连接设置、SSE 客户端、证据面板、工具轨迹、人物研究、图谱探索入口、研究报告提示词与运行记录。
- `README.md`：本地预览、API 对接、安全与能力边界。

新增本文件记录本次实现。

## API 契约复用

- `GET /health`：检查服务状态。
- `GET /api/v1/stats`：读取模型与索引统计（需要现有访问鉴权）。
- `POST /api/v1/chat/stream`：请求体保持原格式：`question`、`session_id`、`mode=agent`、`engine=auto`、`overrides.use_graph`。
- SSE 沿用已有 `retrieval`、`token`、`done`、`error` 事件。
- 浏览器读取真实 `citations` 与 `agent_trace`，不生成虚构文献来源。

## 尚未实施的下一阶段

1. 从现有文档/人物 API 增补一个只读图谱子图接口，明确节点、边方向和来源。
2. 服务端持久化 Agent run 概要（不保存模型隐式思维链）。
3. 增加研究报告导出与报告数据结构。
4. 用真实语料测试并做前端构建、API 集成与可访问性测试。
5. 将 v2 预览部署到隔离 URL；不改现有部署入口。
