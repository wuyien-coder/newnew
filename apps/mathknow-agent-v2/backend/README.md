# MathKnow v2 Graph API

独立、只读的图谱服务。它复用原项目 \`mathkb.rag.kg_store.GraphStore\`，从现有 \`persons\`、\`person_fields\`、\`relations\` 表构建 NetworkX 子图视图；不创建表、不执行 Alembic、不导入种子、不写回数据库。

## 启动

在原项目根目录：

\`\`\`bash
python -m uvicorn main:app --app-dir apps/mathknow-agent-v2/backend --host 127.0.0.1 --port 8011
\`\`\`

或使用 \`python apps/mathknow-agent-v2/backend/run.py\`。

服务默认读取原项目 \`.env\` / 环境变量中的 \`MATHKB_DATABASE_URL\`。请确认它指向原 MathKnow API 正在使用的数据库。SQLite 会通过 \`mode=ro\` 打开；PostgreSQL 每个请求使用 \`SET TRANSACTION READ ONLY\`。目前只支持 SQLite 文件和 PostgreSQL；不支持内存 SQLite。

如原服务启用了 \`MATHKB_SERVER__API_TOKEN\`，v2 Graph API 会要求同一 Bearer token。CORS 使用 \`MATHKB_SERVER__CORS_ORIGINS\`；独立 UI 的静态站点 origin 需要在其中，例如 \`http://127.0.0.1:4173\`。

## API

### \`GET /health\`

返回服务状态、数据库类型、节点数、边数和 \`read_only=true\`。

### \`GET /api/v2/graph/subgraph?center=苏步青&depth=1&limit=60\`

可选 \`relation=teacher|student|advisor\`。返回真实人物节点、方向边、字段、年代、籍贯、记录来源和截断标记。depth 仅允许 1–3，limit 仅允许 1–100。

### \`GET /api/v2/graph/path?source=甲&target=乙&max_hops=4\`

返回最短无向连通路径和每段对应的实际有向关系记录。响应显式标记 \`path_kind=undirected_connection\` 和 \`directed_claim=false\`，不会把路径顺序误称为师承方向。max_hops 仅允许 1–6。

## 关系来源说明

现有 SQLAlchemy \`Relation\` 模型只有 \`id/from_name/to_name/rel_type\` 字段，没有原始文献、页码或 URL 字段。因此 API 返回真实关系表记录 ID 与完整端点/类型，并将 \`citation_available=false\` 明确告知前端；这不是原文献引文。不要把此记录来源描述成古籍或论文来源。

现有契约方向：\`teacher\` 记录学生 → 老师；\`student\` 记录老师 → 学生；\`advisor\` 严格保留数据库 from → to，具体角色含义以原始记录为准。

## 测试

\`\`\`bash
python -m pytest apps/mathknow-agent-v2/backend/tests -q
\`\`\`

测试使用临时 SQLite 文件，验证节点/关系来源、方向、路径警告、hop 上限、Bearer 鉴权和 SQLite 只读约束；不连接真实用户数据库。
