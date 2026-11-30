"""Standalone, read-only graph API for MathKnow AI v2."""
from __future__ import annotations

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


def create_app(repository: ReadOnlyGraphRepository | None = None, *, settings: Settings | None = None):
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
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=["GET", "OPTIONS"],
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

    @app.on_event("shutdown")
    def close_repository():
        if repository is None:
            graph_repository.close()

    return app


app = create_app()
