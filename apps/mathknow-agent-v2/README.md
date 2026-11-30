# MathKnow AI v2 Preview

这是 MathKnow 的独立 v2 前端预览，不替换原应用。所有文件位于 `apps/mathknow-agent-v2/`，现有 `frontend/`、`src/mathkb/`、数据目录、Docker 配置和 `main` 分支均不修改。

## 当前实现

- 深色研究工作台 UI：AI 研究助手、人物研究、知识图谱、研究报告、Agent 运行记录。
- 连接现有 FastAPI：`GET /health`、`GET /api/v1/stats`、`POST /api/v1/chat/stream`。
- 沿用已有 SSE 事件协议：`retrieval`、`token`、`done`、`error`。
- 读取现有响应字段：citations、agent_trace、agent_stop、timings_ms、engine、stats.index。
- 图谱开关复用 `overrides.use_graph`；知识图谱页通过独立只读 Graph API 加载真实节点和关系，点击节点可展开邻域。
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

## 独立只读图谱服务（v2 第二阶段）

新版关系图不再使用静态示意图。启动独立 Graph API 后，页面会动态请求数据库中的人物节点与有向关系：

```bash
python -m uvicorn main:app --app-dir apps/mathknow-agent-v2/backend --host 127.0.0.1 --port 8011
```

或运行 `python apps/mathknow-agent-v2/backend/run.py`。服务读取原项目 `MATHKB_DATABASE_URL`，SQLite 以 `mode=ro` 打开，PostgreSQL 使用只读事务；不建表、不迁移、不写入、不重新 seed。接口为：

- `GET /api/v2/graph/subgraph?center=苏步青&depth=1&limit=60`
- `GET /api/v2/graph/path?source=华罗庚&target=万哲先&max_hops=4`

前端「连接设置」现在分别配置主 API（默认 8010）和图谱 API（默认 8011）。图谱使用真实 SVG 节点、箭头、关系筛选和路径结果。点击节点会以该人物为中心重新加载子图。

关系边的箭头严格展示数据库 `from_name → to_name`。路径查询是无向连通性，不等于有向师承结论。现有 `Relation` 表未保存古籍/论文出处，因此面板只显示 relations 表记录 ID，并明确标注没有原始文献引用；不会伪造页码或来源文献。

API 详情、只读约束与测试见 `backend/README.md`。临时数据库测试命令：

```bash
python -m pytest apps/mathknow-agent-v2/backend/tests -q
```

## 兼容性说明

- 该界面使用现有仓库的 API 契约，不新增后端路由。
- 真实 Agent 的可用工具由现有后端定义；当前仓库的 ReAct 实现使用 JSON Action / Observation 协议，不是供应商原生 function calling。
- 现有知识图谱由 SQL 关系表构建 NetworkX 快照，不应在界面中描述为 Neo4j。
- 现有图谱路径工具查询无向连通性，不代表有向师承；前端避免将一般路径写成师承结论。
- 当前 v2 的运行记录暂存于浏览器本次会话，尚未写入服务端独立任务历史表。
- 独立只读图谱 API 已提供子图与最短无向路径查询；主聊天页仍保留明确标记的静态示意缩略图，完整图谱页使用真实 SVG 查询结果。
- 前端暂未做构建流水线；这是零依赖静态预览，可直接用 Python 静态服务器打开。

## 安全

不要把 DeepSeek 等模型 API Key 粘贴进前端。前端的 token 是 MathKnow 服务访问令牌，与模型服务商 API Key 不同。不要将访问令牌写进 URL 或提交到 Git。


## 第二至第四阶段：任务、报告与评估

已在 v2 独立服务增加任务持久化、报告存储/导出、评估 API 和人物实体解析 API。详细接口字段、指标口径、数据隔离与验收步骤见：

- [第二至第四阶段实施说明](docs/PHASE-2-4-IMPLEMENTATION.md)
- [v2 后端 API 说明](backend/README.md)

v2 服务会创建独立 SQLite 存储文件（默认 `apps/mathknow-agent-v2/backend/data/mathknow_v2.sqlite3`，可通过 `MATHKNOW_V2_STORE` 指定），与原知识库数据库分离。Agent 任务接口记录显式传入的任务状态、最终回答和工具轨迹；研究主题模式可保存报告。PDF 导出需要 `reportlab`，中文报告还需通过 `MATHKNOW_V2_PDF_FONT` 配置中文 TTF 字体。

评估接口使用人工标注样本计算 Recall@K、引用准确率（按实际输出引用计算 Precision）、任务完成率和响应耗时。未提供人工标注时不会虚构评估结果。图谱人物实体解析只提供候选匹配；当前关系表缺少文献级出处，仍会明确显示证据局限。

测试命令：

```bash
python -m pytest apps/mathknow-agent-v2/backend/tests -q
```


### 第五阶段前端工作台更新

- 报告中心：查看已保存报告，刷新列表，导出 Markdown / PDF。
- 评估中心：粘贴人工标注 JSON 样本，运行并保存 Recall@K、引用准确率、完成率和耗时指标。
- 回答实体联动：回答完成后尝试匹配图谱人物，点击人物标签打开实时子图。
- Agent 历史：展示服务端持久化任务和工具调用记录。

实体匹配是候选提示，需人工确认同名/别名；关系来源的文献页码缺失问题仍受原始数据模型限制。评估数据必须来自人工标注集。详细说明见 `docs/PHASE-2-4-IMPLEMENTATION.md` 第 9 节。


## 交付与验收

本分支候选交付、部署步骤、API 冒烟测试、端到端人工验收清单和已知限制统一见：

- [MathKnow AI v2 交付说明与验收清单](docs/DELIVERY-ACCEPTANCE.md)

注意：GitHub 代码检查通过不代表真实环境测试通过。正式验收前必须运行 v2 pytest、主项目测试，并完成主 API + v2 API + 浏览器的联调；关系图谱目前没有原始文献级出处字段，不能将数据库关系记录 ID 当作文献引用。
