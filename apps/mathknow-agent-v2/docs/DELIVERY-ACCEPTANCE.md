# MathKnow AI v2 交付说明与验收清单

## 交付定位

本目录是 MathKnow AI v2 的独立预览/候选交付版本。它复用原项目主 API 与知识库，只读查询原人物关系数据库；任务、报告和评估数据写入独立 v2 SQLite 文件。不得把 v2 的独立存储与原始知识库混为一谈。

## 目录边界

- 前端：`apps/mathknow-agent-v2/`
- v2 后端：`apps/mathknow-agent-v2/backend/`
- v2 持久化：默认 `apps/mathknow-agent-v2/backend/data/mathknow_v2.sqlite3`
- 数据库位置可用 `MATHKNOW_V2_STORE` 指定。
- 不修改原项目的前端、src、原始数据库 schema、迁移和 seed 数据。
- 不把模型供应商 API Key 放入浏览器或 Git。

## 环境要求

- Python 3.10+
- 已按原项目要求安装依赖
- 原 MathKnow API 可正常启动
- 原数据库 URL 已在原项目环境变量中配置
- 浏览器可访问主 API 与 v2 Graph API；跨域时配置 CORS origin

## 启动步骤

在仓库根目录执行：

```powershell
# 1. 安装项目开发依赖（包含 pytest、reportlab）
python -m pip install -e ".[dev]"

# 2. 启动原项目主 API（按仓库原 README 的启动方式）
# 默认地址应为 http://127.0.0.1:8010

# 3. 启动 v2 只读图谱 / 任务 / 报告 / 评估 API
python -m uvicorn main:app --app-dir apps/mathknow-agent-v2/backend --host 127.0.0.1 --port 8011

# 4. 新开终端，在仓库根目录启动静态站点
python -m http.server 4173
```

浏览器打开 `http://127.0.0.1:4173/apps/mathknow-agent-v2/`，在连接设置中配置主 API 地址 `http://127.0.0.1:8010`、图谱 API 地址 `http://127.0.0.1:8011` 和访问令牌（若后端启用了 token）。

若主 API 与 v2 API 使用访问令牌，前端配置必须与服务端一致。v2 API 的 CORS 允许 GET、POST、PUT、DELETE、OPTIONS；主 API 的 CORS 仍由原项目配置负责。

## 测试步骤

```powershell
# v2 后端测试
python -m pytest apps/mathknow-agent-v2/backend/tests -q

# 主项目测试（如仓库已有 tests 目录）
python -m pytest tests -q
```

v2 测试使用临时 SQLite 数据库，不需要真实人物数据，也不应写入生产数据库。若主项目测试有额外服务依赖，应按原项目测试说明准备。

## API 冒烟验收

```powershell
# 健康检查
Invoke-RestMethod http://127.0.0.1:8011/health

# 图谱子图（需有对应人物）
Invoke-RestMethod "http://127.0.0.1:8011/api/v2/graph/subgraph?center=苏步青&depth=1&limit=30"

# 任务、报告、评估接口需在配置 token 时附加 Authorization: Bearer <token>
```

## 必须人工完成的端到端验收

- [ ] 主 API health/stats 正常，聊天 SSE 能收到 token 与 done 事件。
- [ ] v2 health 正常，图谱子图返回真实节点和关系。
- [ ] 点击人物节点后能刷新子图；边方向与数据库 from/to 一致。
- [ ] 路径结果明确标注无向连通路径，不误称师承方向。
- [ ] 研究任务完成后，任务记录能在服务端持久化并可重新读取。
- [ ] 报告创建、详情、更新、删除、Markdown 导出均正常。
- [ ] PDF 导出在安装 reportlab 后正常；中文 PDF 配置了有效 TTF 字体。
- [ ] 使用人工标注样本运行评估，历史详情与指标可复核。
- [ ] 失败任务重试行为不会重复篡改原任务记录。
- [ ] 检查浏览器控制台、网络请求、CORS、token、异常提示。
- [ ] 确认原始数据库在运行前后没有发生写入或 schema 变化。

## 本轮补齐的前端功能

- 报告中心：读取报告详情，在线预览/编辑 Markdown，保存修改，删除报告，并保留 Markdown/PDF 导出。
- 评估中心：查看单次评估详情和逐样本指标；按“数据集名称 + 模型/配置标识”归组比较；展示最近 12 次评估的 Recall@K 趋势。对比只对实际保存的评估记录成立，不会自动生成模型成绩。
- 图谱关系：关系行可点击选择，显示方向、关系语义、数据库记录 ID 与出处缺失说明。由于原 Relation 模型无文献出处字段，不能展示伪造的原文引用。
- 任务中心：可读取任务详情、查看回答/错误/工具调用；失败任务可重新发起同一研究问题。重试会创建新的研究执行，不覆盖原失败记录。

## 已知边界与诚实声明

1. 原 `Relation` 数据模型没有文献名、页码、段落或 URL。现阶段只能展示关系表记录 ID、端点和关系类型；文献级出处必须在原始数据和数据模型补齐后才能实现。
2. 评估指标依赖人工标注；没有人工标注的数据不得作为真实评估成绩。
3. 报告 PDF 中文字体需自行配置 `MATHKNOW_V2_PDF_FONT`。
4. 当前 GitHub 代码提交/静态语法检查不等同于真实环境 pytest 或浏览器 E2E 通过。
5. 本次交付记录中已增加报告详情/编辑/删除 API、前端报告管理、评估详情/模型对比/趋势、图谱关系证据卡片、任务详情/重试，以及报告 API CRUD/CORS 集成测试；这些后端测试尚未在本执行环境实际运行。前端 JavaScript 已通过语法解析检查，但不代表浏览器交互 E2E 通过。

## 发布判定

本分支可作为独立候选交付包供本地部署与验收。只有完成上述测试清单、真实数据库只读检查和浏览器 E2E 后，才能标记为“验收通过”。不自动合并到 main。
