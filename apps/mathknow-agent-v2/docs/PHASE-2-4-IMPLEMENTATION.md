# MathKnow AI v2 第二阶段至第四阶段实施说明

> 本文对应 `feature/mathknow-agent-v2`。所有新增服务、存储、测试和前端文件均限定在 `apps/mathknow-agent-v2/`；不修改原项目 `main`、原始数据库结构、原始数据或既有 RAG/Agent 实现。

## 1. 功能总览

| 模块 | 实现内容 | 状态与边界 |
|---|---|---|
| Agent 任务持久化 | 独立 SQLite 保存任务、状态、回答、工具调用轨迹、耗时、错误和元数据；支持历史查询 | v2 独立存储，不写原项目数据库 |
| 研究报告中心 | 保存 Markdown 报告，关联任务与引用元数据；支持 Markdown/PDF 导出接口 | 中文 PDF 需配置字体；报告基于实际 Agent 回答与检索引用 |
| 图谱与 Agent 联动 | 图谱子图、真实方向边、路径段、人物实体解析 API；图谱数据来自原有只读 Graph API | 旧 Relation 模型没有原文页码/URL，关系记录 ID 不能冒充文献引用 |
| 评估体系 | Recall@K、引用准确率、任务完成率、平均/P50 响应耗时；保存每次评估详情 | 需要用户提供人工标注的相关文档 ID 和期望引用标注，不能凭空生成基准真值 |

## 2. 部署架构与数据隔离

- 原 MathKnow 主服务仍使用原来的端口（默认 8010），继续处理原有问答、检索与 Agent。
- v2 独立服务默认运行在 8011，提供只读图谱 API 和 v2 任务/报告/评估 API。
- v2 任务数据默认存储在 `apps/mathknow-agent-v2/backend/data/mathknow_v2.sqlite3`。可通过 `MATHKNOW_V2_STORE` 指定独立存储文件。
- v2 图谱服务对原始 SQLite 数据库使用只读 URI；PostgreSQL 查询事务设为 READ ONLY。任务和报告写入的是另一份 v2 SQLite 文件，不是原始知识库。
- 不要将模型 API Key 放进浏览器。前端只使用 MathKnow 应用访问令牌。

## 3. Agent 任务持久化 API

所有下列接口都要求与图谱 API 相同的 Bearer 访问令牌（当主配置启用了 `MATHKB_SERVER__API_TOKEN` 时）。

### 创建任务

`POST /api/v2/tasks`

请求：
```json
{"question":"研究开方术的发展","metadata":{"graph_enabled":true}}
```

响应包含任务 `id`、`status=running`、创建时间等。

### 完成/失败任务

`POST /api/v2/tasks/{task_id}/finish`

请求字段：
- `status`: completed / failed / cancelled
- `answer`: Agent 最终回答
- `metadata`: 引用、模型标识、停止原因、计时等原始可用元数据
- `tool_calls`: 工具名称、状态、输入摘要、输出摘要、结果数、证据数、耗时
- `error`: 失败原因（若有）

### 查询历史

- `GET /api/v2/tasks?limit=30`
- `GET /api/v2/tasks/{task_id}`

工具调用记录按序保存。任务存储只保存显式传入的执行记录，不采集模型隐藏思维链。

## 4. 研究报告中心

### 保存报告

`POST /api/v2/reports`

```json
{
  "title":"开方术的发展脉络",
  "markdown":"# 开方术的发展脉络\n\n报告正文……",
  "task_id":"关联的任务 ID",
  "metadata":{"citations":[]}
}
```

- `GET /api/v2/reports?limit=30`：报告列表。
- `GET /api/v2/reports/{report_id}/export.md`：Markdown 下载。
- `GET /api/v2/reports/{report_id}/export.pdf`：PDF 下载。

PDF 依赖 `reportlab`。若报告包含中文，需安装可用中文 TTF 字体并设置环境变量 `MATHKNOW_V2_PDF_FONT` 指向字体文件；未配置时接口明确返回 503，不输出乱码 PDF。推荐使用系统已安装的 Noto Sans CJK SC、思源黑体等字体文件。

报告正文只整理 Agent 实际回答和检索引用，不自动补造来源。建议人工复核报告中的关键事实、引用与推断。

## 5. 知识图谱与 Agent 联动

图谱接口：
- `GET /api/v2/graph/subgraph?center=苏步青&depth=2&limit=60`
- `GET /api/v2/graph/path?source=甲&target=乙&max_hops=4`
- `GET /api/v2/graph/entities?q=苏步青与华罗庚`

实体解析仅从真实人物节点名称匹配，返回节点 ID、姓名、人物属性和 persons 表记录来源。匹配是候选解析，不代表实体消歧已达到学术级准确率。

方向语义：
- teacher：from_name 为学生、to_name 为老师。
- student：from_name 为老师、to_name 为学生。
- advisor：保留数据库 from → to，不擅自推断角色。
- path：当前定义为无向连通路径；每一段仍携带底层有向关系记录。不得将无向路径顺序写成师承结论。

来源限制：现有 Relation 表只存关系两端和关系类型，没有古籍/论文 ID、页码、段落或 URL。API 返回关系表记录 ID 作为数据溯源线索，并明确 `citation_available=false`；要实现文献级点击证据，后续必须在数据采集阶段为关系记录补充可核查的来源字段，再做迁移和回填。本阶段不修改原始 schema。

## 6. 评估体系

### 数据集格式

`POST /api/v2/evaluations` 接收人工标注样本：

```json
{
  "name":"mathknow-retrieval-v1",
  "k":5,
  "cases":[
    {
      "id":"case-001",
      "relevant_ids":["chunk-01","chunk-03"],
      "retrieved_ids":["chunk-01","chunk-09","chunk-03"],
      "expected_citations":["source-01"],
      "actual_citations":["source-01","source-02"],
      "completed":true,
      "latency_ms":1840
    }
  ]
}
```

### 指标定义

- Recall@K = 前 K 个检索结果中命中的相关文档数 / 标注相关文档总数。按样本汇总命中数和相关文档总数，采用微平均。
- 引用准确率（本实现定义为引用 Precision）= 实际输出引用中可匹配人工期望引用的数量 / 实际输出引用总数。请勿与 Citation Recall 或“引用覆盖率”混用。
- 任务完成率 = completed=true 的样本数 / 总样本数。
- 平均响应耗时 = 所有样本 latency_ms 的算术平均；同时报告 P50。
- 若某样本缺少对应标注字段，该指标分母不计入该样本；若整个数据集无可计算样本，指标返回 null，而不是伪造 0。

接口：
- `POST /api/v2/evaluations`：执行并保存评估。
- `GET /api/v2/evaluations?limit=30`：历史评估列表。
- `GET /api/v2/evaluations/{evaluation_id}`：单次详情。

当前是评估计算引擎和 API，不包含未经标注的“自动评测真值”。应先构建固定测试集、人工复核相关片段和引用，再对不同模型/提示词/RAG 配置做可复现对比。

## 7. 安装、启动与测试

在仓库根目录：

```bash
# 安装原项目依赖后启动原有 API（按原 README 操作）
# 默认端口 8010

# v2 Graph + task/report/evaluation API
python -m uvicorn main:app --app-dir apps/mathknow-agent-v2/backend --host 127.0.0.1 --port 8011

# v2 静态前端
python -m http.server 4173
```

打开 `http://127.0.0.1:4173/apps/mathknow-agent-v2/`，连接主 API 与 v2 API。v2 服务首次启动会创建独立存储目录和 SQLite 文件。

测试：
```bash
python -m pytest apps/mathknow-agent-v2/backend/tests -q
```

测试使用临时 SQLite 数据库，不会连接或写入用户实际知识库。提交到 GitHub 的测试代码不代表已经在用户机器或真实数据库上执行成功；部署后仍需运行以上命令验收。

## 8. 建议验收清单

1. 连续执行两次 Agent 研究，重启 v2 服务后仍能查询两条任务历史。
2. 每条任务可查看状态、最终回答、工具调用顺序和耗时；失败任务有错误状态。
3. 以“研究主题：……”发起研究后，生成的报告与任务关联，Markdown 可下载。
4. 配置中文字体后 PDF 可正常显示中文；未配置时给出明确提示。
5. 查询图谱实体时返回真实人物节点；箭头方向与关系表方向一致。
6. 评估接口用已知小样本算例核对 Recall@K、引用准确率、完成率和耗时。
7. 确认原始数据库文件时间戳/数据行未因 v2 服务发生写入；确认 main 分支没有被合并或修改。


## 9. 后续前端工作台（第五阶段）

在第二至第四阶段 API 基础上，前端新增：

- **报告中心**：列出已保存报告，支持刷新、Markdown 下载和 PDF 下载；研究主题任务完成后自动保存报告。
- **评估中心**：粘贴人工标注 JSON 样本，填写数据集名称和 K 值，提交评估并展示历史指标。
- **回答实体联动**：Agent 回答完成后，将回答文本发送到人物实体解析 API；匹配到的真实人物以可点击标签呈现，点击后切换到实时图谱并加载该人物子图。
- **任务历史**：使用服务端持久化任务记录展示任务状态、工具调用轨迹、引用数量和耗时。

实体联动是基于人物名称的候选匹配，不是复杂的指代消解或实体链接模型。若回答中存在同名人物、别名或非人物术语，仍需人工确认。图谱点击只打开真实人物节点子图，不会把无向路径自动解释成师承方向。

评估计算补充了样本结构、K 值、完成状态和非负耗时校验；P50 使用标准中位数定义（偶数样本取中间两值平均）。前端语法可通过 Node.js 检查；完整后端测试仍需在安装项目依赖的环境执行。


## 10. 第五阶段报告管理补充

报告管理 API 已补充以下能力，均只操作 v2 独立 SQLite 的 `reports` 表：

- `GET /api/v2/reports/{report_id}`：读取单份报告详情。
- `PUT /api/v2/reports/{report_id}`：更新标题、Markdown 正文和元数据。
- `DELETE /api/v2/reports/{report_id}`：删除指定 v2 报告。
- 不允许通过这些接口修改原知识库、原始任务数据或主项目数据库。

删除属于不可逆操作，前端必须二次确认。报告编辑前应先读取详情，保存时以完整标题和 Markdown 正文提交；报告不存在返回 404，空标题或正文返回 422。

## 11. 本轮质量边界

本轮已增加报告存储层更新/删除方法及对应单元测试。报告 API 路由的端到端测试、前端浏览器交互测试、真实主 API + v2 API 联调和全量 pytest 仍须在具备项目依赖、真实配置和数据库的运行环境执行。GitHub 分支文件提交与静态语法检查不等同于真实环境验收。

评估对比的有效前提是同一数据集版本、同一人工标注、相同 K 值和相同指标定义；模型名称/提示词/检索配置应作为实验元数据记录。趋势图只展示实际保存的评估记录，不将不同口径的实验结果直接作性能排名。
