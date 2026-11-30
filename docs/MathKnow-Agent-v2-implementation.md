# MathKnow Agent v2 实施记录（第一、二阶段）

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

## 第二阶段：只读图谱 API 与动态 SVG

### 对现有数据模型的检查

- `Person` 提供人物姓名、籍贯、出生/卒年、成就和机构。
- `PersonField` 以 `person_id` 关联人物研究领域。
- `Relation` 提供 `id/from_name/to_name/rel_type`，没有文献 URL、页码或来源文档字段。
- 现有 `GraphStore` 在 NetworkX `DiGraph` 中保存方向边；本阶段继续复用该类，同时构建 `MultiDiGraph` 查询视图以保留每条数据库关系记录。

### 新增代码

- `apps/mathknow-agent-v2/backend/graph_repository.py`：只读 SQLAlchemy 查询，复用 GraphStore，构建节点、边、关系记录 provenance 和路径分段。
- `apps/mathknow-agent-v2/backend/main.py`：独立 FastAPI 服务，暴露 `GET /api/v2/graph/subgraph` 与 `GET /api/v2/graph/path`。
- `apps/mathknow-agent-v2/backend/run.py`：独立启动入口，默认监听 8011。
- `apps/mathknow-agent-v2/backend/tests/test_graph_api.py`：临时 SQLite 集成测试，覆盖方向、来源、关系筛选、节点上限、无向路径语义、最大跳数、鉴权和只读写入拦截。
- 新版前端增加单独 Graph API 地址配置，并以动态 SVG 显示真实节点、方向箭头、关系筛选和路径结果。

### 只读与证据边界

- SQLite 通过 `file:...?...mode=ro&uri=true` 打开，PostgreSQL 每个读取事务执行 `SET TRANSACTION READ ONLY`。
- Graph API 不调用应用 seed、数据库建表、Alembic、摄取和索引重建。
- 边保留 `from_name → to_name` 方向；teacher/student 语义沿用现有项目约定。
- 最短路径按无向连通查询，响应明确标记 `directed_claim=false`，路径方向不被解释为师承方向。
- 关系 provenance 只指向 `relations` 表记录 ID。由于原模型没有文献字段，API 明确返回 `citation_available=false`，不伪造古籍/论文出处。

### 当前验证边界

前端 JavaScript 通过语法解析检查。只读 SQLite URI 的文件 URI 形式已使用独立临时 SQLite 文件验证可读且写入被拒绝。GitHub 远端分支文件已复核；当前执行环境无法直接克隆 GitHub 仓库，因此没有声称已在真实 MathKnow 数据库上完成端到端运行。请按 `apps/mathknow-agent-v2/backend/README.md` 在本地/部署机运行 pytest 和服务验证。

## 尚未实施的下一阶段

1. 服务端持久化 Agent run 概要（不保存模型隐式思维链）。
2. 增加研究报告的数据结构、保存与 Markdown/PDF 导出。
3. 用真实部署数据库完成端到端验收，并补充图谱节点/路径交互测试。
4. 将 v2 预览部署到隔离 URL；不改现有部署入口。
