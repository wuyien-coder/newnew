from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

ROOT = Path(__file__).resolve().parents[4]
BACKEND = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(BACKEND))

from mathkb.db.base import Base  # noqa: E402
from mathkb.db.models import Person, PersonField, Relation  # noqa: E402
from graph_repository import ReadOnlyGraphRepository  # noqa: E402
from main import create_app  # noqa: E402


@pytest.fixture()
def graph_database(tmp_path):
    db_path = tmp_path / "graph-test.db"
    url = f"sqlite:///{db_path}"
    writer = create_engine(url)
    Base.metadata.create_all(writer)
    with Session(writer) as session:
        session.add_all([
            Person(id=1, name="甲", hometown="江苏", birth_year="1900",
                   achievements="人物甲", institutions=["甲大学"]),
            Person(id=2, name="乙", hometown="浙江", birth_year="1910",
                   achievements="人物乙", institutions=[]),
            Person(id=3, name="丙", hometown="北京", birth_year="1920",
                   achievements="", institutions=[]),
            Person(id=4, name="丁", hometown="四川", birth_year="1930",
                   achievements="", institutions=[]),
        ])
        session.flush()
        session.add_all([
            PersonField(person_id=1, field="数论"),
            PersonField(person_id=2, field="几何"),
        ])
        session.add_all([
            Relation(id=10, from_name="甲", to_name="乙", rel_type="teacher"),
            Relation(id=11, from_name="丙", to_name="乙", rel_type="student"),
        ])
        session.commit()
    writer.dispose()
    return url, db_path


def test_subgraph_returns_real_nodes_directed_edges_and_record_provenance(graph_database):
    url, _ = graph_database
    repo = ReadOnlyGraphRepository(url)
    result = repo.subgraph(center="乙", depth=1, limit=10)

    assert {node["name"] for node in result["nodes"]} == {"甲", "乙", "丙"}
    edge = next(edge for edge in result["edges"] if edge["id"] == "10")
    assert edge["from_name"] == "甲"
    assert edge["to_name"] == "乙"
    assert edge["direction"] == "from_to"
    assert edge["semantics"].startswith("from_name 为学生")
    assert edge["provenance"]["table"] == "relations"
    assert edge["provenance"]["record_id"] == "10"
    assert edge["provenance"]["citation_available"] is False
    repo.close()


def test_relation_filter_returns_only_selected_relationships(graph_database):
    url, _ = graph_database
    repo = ReadOnlyGraphRepository(url)
    result = repo.subgraph(center="乙", depth=1, limit=10, relation="teacher")

    assert {node["name"] for node in result["nodes"]} == {"甲", "乙"}
    assert all(edge["relation"] == "teacher" for edge in result["edges"])
    repo.close()


def test_subgraph_node_limit_marks_truncated_results(graph_database):
    url, _ = graph_database
    repo = ReadOnlyGraphRepository(url)
    result = repo.subgraph(center="乙", depth=1, limit=2)

    assert len(result["nodes"]) == 2
    assert result["truncated"] is True
    assert result["total_reachable_nodes"] == 3
    repo.close()


def test_path_preserves_edge_direction_but_marks_path_as_undirected(graph_database):
    url, _ = graph_database
    repo = ReadOnlyGraphRepository(url)
    result = repo.path(source="甲", target="丙", max_hops=2)

    assert result["found"] is True
    assert result["path_kind"] == "undirected_connection"
    assert result["directed_claim"] is False
    assert [node["name"] for node in result["nodes"]] == ["甲", "乙", "丙"]
    first_edge = result["segments"][0]["edges"][0]
    assert first_edge["direction_label"] == "甲 → 乙"
    assert first_edge["traversal_direction"] == "same_as_path"
    second_edge = result["segments"][1]["edges"][0]
    assert second_edge["direction_label"] == "丙 → 乙"
    assert second_edge["traversal_direction"] == "opposite_to_path"
    repo.close()


def test_path_enforces_max_hops_and_reports_disconnected(graph_database):
    url, _ = graph_database
    repo = ReadOnlyGraphRepository(url)
    assert repo.path("甲", "丙", max_hops=1)["status"] == "max_hops_exceeded"
    assert repo.path("甲", "丁", max_hops=3)["status"] == "not_connected"
    repo.close()


def test_api_is_read_only_and_can_require_bearer_token(graph_database):
    url, db_path = graph_database
    repo = ReadOnlyGraphRepository(url)
    from mathkb.core.config import Settings
    settings = Settings(_env_file=None, database_url=url)
    settings.server.api_token = "v2-test-token"
    client = TestClient(create_app(repo, settings=settings))

    assert client.get("/api/v2/graph/subgraph", params={"center": "甲"}).status_code == 401
    response = client.get(
        "/api/v2/graph/subgraph",
        params={"center": "甲"},
        headers={"Authorization": "Bearer v2-test-token"},
    )
    assert response.status_code == 200
    assert response.json()["read_only"] is True
    assert client.get("/health").status_code == 200
    unknown = client.get(
        "/api/v2/graph/subgraph",
        params={"center": "不存在"},
        headers={"Authorization": "Bearer v2-test-token"},
    )
    assert unknown.status_code == 404

    # SQLite URI mode=ro prevents writes even if a caller accidentally tries one.
    with pytest.raises(Exception):
        with repo.engine.begin() as connection:
            connection.exec_driver_sql("DELETE FROM relations")
    assert db_path.exists()
    repo.close()
