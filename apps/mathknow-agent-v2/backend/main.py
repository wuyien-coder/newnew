"""Standalone, read-only graph API for MathKnow AI v2."""
from __future__ import annotations
import os

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / "src"
if str(SRC) not in sys.path:
    sys.path.insert(0, str(SRC))

from fastapi import Depends, FastAPI, Header, HTTPException, Query  # noqa: E402
from fastapi.middleware.cors import CORSMiddleware  # noqa: E402
from pydantic import BaseModel  # noqa: E402

from mathkb.core.config import Settings  # noqa: E402
from graph_repository import ReadOnlyGraphRepository  # noqa: E402
from task_store import TaskStore  # noqa: E402
from evaluation import evaluate_dataset  # noqa: E402


class GraphNode(BaseModel):
    id: str
    name: str
    type: str = "person"
    hometown: str = ""
    birth_year: str = ""
    death_year: str = ""
    fields: list[str]
    institutions: list[str]
    achievements: str
    provenance: dict


class GraphEdge(BaseModel):
    id: str
    source: str
    target: str
    from_name: str
    to_name: str
    relation: str
    label: str
    direction: str
    direction_label: str
    semantics: str
    provenance: dict | None = None


class SubgraphResponse(BaseModel):
    center: str
    depth: int
    relation_filter: str | None = None
    nodes: list[GraphNode]
    edges: list[GraphEdge]
    truncated: bool
    total_reachable_nodes: int
    read_only: bool
    graph_source: str


def create_app(repository: ReadOnlyGraphRepository | None = None, *, settings: Settings | None = None, task_store: TaskStore | None = None):
    config = settings or Settings()
    graph_repository = repository or ReadOnlyGraphRepository(config.database_url)
    token = config.server.api_token
    origins = config.server.cors_origins or ["http://127.0.0.1:4173"]

    app = FastAPI(
        title="MathKnow AI v2 · Read-only Graph API",
        description="只读查询既有 NetworkX/关系表知识图谱，不执行写入、迁移或种子导入。",
        version="2.0.0",
    )
    app.state.graph_repository = graph_repository
    app.state.task_store = task_store or TaskStore()
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    def require_token(authorization: str = Header(default="")):
        if token and authorization != f"Bearer {token}":
            raise HTTPException(status_code=401, detail="缺少或错误的 Bearer 访问令牌")

    def get_repository():
        return app.state.graph_repository

    @app.get("/health")
    def health(repo: ReadOnlyGraphRepository = Depends(get_repository)):
        try:
            return repo.health()
        except Exception:
            raise HTTPException(status_code=503, detail="图谱数据库不可读，请检查 MATHKB_DATABASE_URL") from None

    @app.get(
        "/api/v2/graph/subgraph",
        response_model=SubgraphResponse,
        dependencies=[Depends(require_token)],
    )
    def get_subgraph(
        center: str = Query(min_length=1, max_length=128),
        depth: int = Query(default=1, ge=1, le=3),
        limit: int = Query(default=60, ge=1, le=100),
        relation: str | None = Query(default=None, pattern=r"^(teacher|student|advisor)$"),
        repo: ReadOnlyGraphRepository = Depends(get_repository),
    ):
        try:
            return repo.subgraph(center=center, depth=depth, limit=limit, relation=relation)
        except KeyError:
            raise HTTPException(status_code=404, detail=f"图谱中不存在人物：{center}") from None
        except Exception:
            raise HTTPException(status_code=503, detail="读取图谱失败，请检查只读数据库连接") from None

    @app.get("/api/v2/graph/path", dependencies=[Depends(require_token)])
    def get_path(
        source: str = Query(min_length=1, max_length=128),
        target: str = Query(min_length=1, max_length=128),
        max_hops: int = Query(default=4, ge=1, le=6),
        repo: ReadOnlyGraphRepository = Depends(get_repository),
    ):
        try:
            return repo.path(source=source, target=target, max_hops=max_hops)
        except KeyError as exc:
            raise HTTPException(status_code=404, detail=f"图谱中不存在人物：{exc.args[0]}") from None
        except Exception:
            raise HTTPException(status_code=503, detail="读取关系路径失败，请检查只读数据库连接") from None


    @app.get("/api/v2/tasks", dependencies=[Depends(require_token)])
    def list_tasks(limit: int = Query(default=30, ge=1, le=100)):
        return {"items": app.state.task_store.list_tasks(limit)}

    @app.post("/api/v2/tasks", dependencies=[Depends(require_token)])
    def create_task(payload: dict):
        question = str(payload.get("question", "")).strip()
        if not question or len(question) > 5000:
            raise HTTPException(status_code=422, detail="question 必须为 1–5000 个字符")
        return app.state.task_store.create_task(question, payload.get("metadata") or {})

    @app.get("/api/v2/tasks/{task_id}", dependencies=[Depends(require_token)])
    def get_task(task_id: str):
        item = app.state.task_store.get_task(task_id)
        if not item: raise HTTPException(status_code=404, detail="任务不存在")
        return item

    @app.post("/api/v2/tasks/{task_id}/finish", dependencies=[Depends(require_token)])
    def finish_task(task_id: str, payload: dict):
        item = app.state.task_store.finish_task(task_id, status=payload.get("status", "completed"),
            answer=payload.get("answer", ""), metadata=payload.get("metadata") or {},
            error=payload.get("error", ""), tool_calls=payload.get("tool_calls") or [])
        if not item: raise HTTPException(status_code=404, detail="任务不存在")
        return item

    @app.get("/api/v2/reports", dependencies=[Depends(require_token)])
    def list_reports(limit: int = Query(default=30, ge=1, le=100)):
        return {"items": app.state.task_store.list_reports(limit)}

    @app.post("/api/v2/reports", dependencies=[Depends(require_token)])
    def create_report(payload: dict):
        title, markdown = str(payload.get("title", "")).strip(), str(payload.get("markdown", "")).strip()
        if not title or not markdown: raise HTTPException(status_code=422, detail="title 和 markdown 不能为空")
        task_id = payload.get("task_id")
        if task_id and not app.state.task_store.get_task(task_id): raise HTTPException(status_code=404, detail="关联任务不存在")
        return app.state.task_store.create_report(title, markdown, task_id, payload.get("metadata") or {})

    @app.get("/api/v2/reports/{report_id}", dependencies=[Depends(require_token)])
    def get_report(report_id: str):
        item = app.state.task_store.get_report(report_id)
        if not item: raise HTTPException(status_code=404, detail="报告不存在")
        return item

    @app.put("/api/v2/reports/{report_id}", dependencies=[Depends(require_token)])
    def update_report(report_id: str, payload: dict):
        title, markdown = str(payload.get("title", "")).strip(), str(payload.get("markdown", "")).strip()
        if not title or not markdown: raise HTTPException(status_code=422, detail="title 和 markdown 不能为空")
        item = app.state.task_store.update_report(report_id, title=title, markdown=markdown, metadata=payload.get("metadata") or {})
        if not item: raise HTTPException(status_code=404, detail="报告不存在")
        return item

    @app.delete("/api/v2/reports/{report_id}", dependencies=[Depends(require_token)])
    def delete_report(report_id: str):
        if not app.state.task_store.delete_report(report_id): raise HTTPException(status_code=404, detail="报告不存在")
        return {"deleted": True, "id": report_id}

    @app.get("/api/v2/reports/{report_id}/export.md", dependencies=[Depends(require_token)])
    def export_report_markdown(report_id: str):
        from fastapi.responses import Response
        report = app.state.task_store.get_report(report_id)
        if not report: raise HTTPException(status_code=404, detail="报告不存在")
        return Response(report["markdown"], media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="mathknow-report-{report_id[:8]}.md"'})

    @app.get("/api/v2/reports/{report_id}/export.pdf", dependencies=[Depends(require_token)])
    def export_report_pdf(report_id: str):
        from io import BytesIO
        from fastapi.responses import Response
        report = app.state.task_store.get_report(report_id)
        if not report: raise HTTPException(status_code=404, detail="报告不存在")
        try:
            from reportlab.lib.pagesizes import A4
            from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
            from reportlab.lib.styles import getSampleStyleSheet
            from reportlab.pdfbase import pdfmetrics
            from reportlab.pdfbase.ttfonts import TTFont
        except ImportError:
            raise HTTPException(status_code=503, detail="PDF 导出需要安装 reportlab") from None
        buffer = BytesIO(); doc = SimpleDocTemplate(buffer, pagesize=A4); styles = getSampleStyleSheet()
        font_path = os.getenv("MATHKNOW_V2_PDF_FONT")
        if font_path:
            pdfmetrics.registerFont(TTFont("MathKnowCJK", font_path)); styles["Normal"].fontName = "MathKnowCJK"; styles["Title"].fontName = "MathKnowCJK"
        elif any(ord(ch) > 127 for ch in report["markdown"]):
            raise HTTPException(status_code=503, detail="中文 PDF 需要配置 MATHKNOW_V2_PDF_FONT 指向支持中文的 TTF 字体")
        import re
        story = [Paragraph(report["title"], styles["Title"]), Spacer(1, 12)]
        for line in report["markdown"].splitlines():
            clean = re.sub(r"[#*_\x60]", "", line).strip()
            if clean: story.append(Paragraph(clean.replace("&","&amp;").replace("<","&lt;").replace(">","&gt;"), styles["Normal"]))
            story.append(Spacer(1, 5))
        doc.build(story)
        return Response(buffer.getvalue(), media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="mathknow-report-{report_id[:8]}.pdf"'})

    @app.post("/api/v2/evaluations", dependencies=[Depends(require_token)])
    def run_evaluation(payload: dict):
        try:
            result = evaluate_dataset(str(payload.get("name") or "evaluation"), payload.get("cases") or [], int(payload.get("k") or 5))
        except (ValueError, TypeError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        return app.state.task_store.save_evaluation(result["name"], result["metrics"], result["details"])

    @app.get("/api/v2/evaluations", dependencies=[Depends(require_token)])
    def list_evaluations(limit: int = Query(default=30, ge=1, le=100)):
        return {"items": app.state.task_store.list_evaluations(limit)}

    @app.get("/api/v2/evaluations/{evaluation_id}", dependencies=[Depends(require_token)])
    def get_evaluation(evaluation_id: str):
        item = app.state.task_store.get_evaluation(evaluation_id)
        if not item: raise HTTPException(status_code=404, detail="评估记录不存在")
        return item

    @app.get("/api/v2/graph/entities", dependencies=[Depends(require_token)])
    def resolve_graph_entities(q: str = Query(min_length=1, max_length=500), limit: int = Query(default=20, ge=1, le=50),
                               repo: ReadOnlyGraphRepository = Depends(get_repository)):
        import re
        snapshot = repo.snapshot()
        terms = list(dict.fromkeys(re.findall(r"[\u4e00-\u9fffA-Za-z0-9·]{2,30}", q)))
        matches = [node for name, node in snapshot.node_records.items() if any(term in name or name in term for term in terms)]
        matches.sort(key=lambda item: (item["name"] not in q, len(item["name"]), item["name"]))
        return {"items": matches[:limit], "total": len(matches), "source": "persons table"}

    @app.on_event("shutdown")
    def close_repository():
        if repository is None:
            graph_repository.close()

    return app


app = create_app()
