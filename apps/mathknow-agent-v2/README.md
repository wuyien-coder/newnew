# MathKnow AI v2 Preview

这是 MathKnow 的独立 v2 前端预览，不替换原应用。所有文件位于 `apps/mathknow-agent-v2/`，现有 `frontend/`、`src/mathkb/`、数据目录、Docker 配置和 `main` 分支均不修改。

## 当前实现

- 深色研究工作台 UI：AI 研究助手、人物研究、知识图谱、研究报告、Agent 运行记录。
- 连接现有 FastAPI：`GET /health`、`GET /api/v1/stats`、`POST /api/v1/chat/stream`。
- 沿用已有 SSE 事件协议：`retrieval`、`token`、`done`、`error`。
- 读取现有响应字段：citations、agent_trace、agent_stop、timings_ms、engine、stats.index。
- 图谱开关复用 `overrides.use_graph`；点击图谱演示节点会发起基于现有 Agent 的问题。
- 不引入第二套 RAG、Agent、数据库或知识数据。报告模式目前通过已有 Agent 问答流程生成结构化报告草稿。
- 明确区分演示关系和真实图谱证据；未连接时不会把示意图当作实时查询结果。
- 浏览器只保存应用访问令牌于当前 sessionStorage；模型 API Key 仍由后端环境变量管理。

## 本地预览

1. 按仓库根目录 README 启动原有 API 服务（默认 `http://127.0.0.1:8010`）。
2. 在仓库根目录启动一个静态文件服务：

   ```bash
   python -m http.server 4173
   ```

3. 浏览器访问 `http://127.0.0.1:4173/apps/mathknow-agent-v2/`。
4. 点击「连接设置」，填写 API Base URL 与应用访问令牌。若后端未启用 `MATHKB_SERVER__API_TOKEN`，令牌可留空。
5. 若后端限制 CORS，请将 `http://127.0.0.1:4173` 加入 `MATHKB_SERVER__CORS_ORIGINS`。

也可将静态文件部署到独立预览环境，但 API 必须可从该页面访问，并正确配置 CORS 与 HTTPS。

## 兼容性说明

- 该界面使用现有仓库的 API 契约，不新增后端路由。
- 真实 Agent 的可用工具由现有后端定义；当前仓库的 ReAct 实现使用 JSON Action / Observation 协议，不是供应商原生 function calling。
- 现有知识图谱由 SQL 关系表构建 NetworkX 快照，不应在界面中描述为 Neo4j。
- 现有图谱路径工具查询无向连通性，不代表有向师承；前端避免将一般路径写成师承结论。
- 当前 v2 的运行记录暂存于浏览器本次会话，尚未写入服务端独立任务历史表。
- 真实人物图谱可视化的完整节点/边 API 尚未存在；本预览使用清楚标记的示意图，真实返回的 graph citations 显示在证据列表中。
- 前端暂未做构建流水线；这是零依赖静态预览，可直接用 Python 静态服务器打开。

## 安全

不要把 DeepSeek 等模型 API Key 粘贴进前端。前端的 token 是 MathKnow 服务访问令牌，与模型服务商 API Key 不同。不要将访问令牌写进 URL 或提交到 Git。
