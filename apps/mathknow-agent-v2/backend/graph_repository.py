"""Read-only projection of the existing relational NetworkX knowledge graph.

No schema changes, writes, seed operations, or index rebuilds happen in this service.
"""
from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from typing import Any

import networkx as nx
from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from mathkb.db.base import normalize_database_url
from mathkb.db.models import Person, PersonField, Relation
from mathkb.rag.kg_store import GraphPerson, GraphStore, REL_LABELS

RELATION_SEMANTICS = {
    "teacher": "from_name 为学生，to_name 为老师（学生 → 老师）",
    "student": "from_name 为老师，to_name 为学生（老师 → 学生）",
    "advisor": "按关系表 from_name → to_name 记录；具体角色解释以源记录为准",
}
RELATION_TYPES = frozenset(REL_LABELS)


@dataclass(frozen=True)
class GraphSnapshot:
    """One consistent, read-only projection of Person/PersonField/Relation rows."""
    store: GraphStore
    multi_graph: nx.MultiDiGraph
    person_ids: dict[str, str]
    relation_records: dict[tuple[str, str, str], list[dict[str, Any]]]
    node_records: dict[str, dict[str, Any]]

    @property
    def node_count(self) -> int:
        return self.multi_graph.number_of_nodes()

    @property
    def edge_count(self) -> int:
        return self.multi_graph.number_of_edges()


def readonly_database_url(database_url: str):
    """Return a SQLAlchemy URL that enforces read-only access where supported."""
    url = make_url(normalize_database_url(database_url))
    backend = url.get_backend_name()
    if backend == "sqlite":
        if not url.database or url.database == ":memory:":
            raise ValueError("只读图谱服务需要已有的 SQLite 文件数据库，不能使用 :memory:")
        query = dict(url.query)
        query["mode"] = "ro"
        query["uri"] = "true"
        return url.set(database="file:" + url.database, query=query)
    if backend == "postgresql":
        return url
    raise ValueError(f"只读图谱服务不支持数据库类型：{backend}")


class ReadOnlyGraphRepository:
    """Build graph snapshots from existing relational tables using read-only transactions."""

    def __init__(self, database_url: str):
        url = readonly_database_url(database_url)
        kwargs: dict[str, Any] = {"pool_pre_ping": True, "future": True}
        if url.get_backend_name() == "sqlite":
            kwargs["connect_args"] = {"check_same_thread": False}
        self.engine = create_engine(url, **kwargs)
        self.dialect = self.engine.dialect.name

    def close(self) -> None:
        self.engine.dispose()

    def _read_rows(self):
        with self.engine.connect() as connection:
            with connection.begin():
                if self.dialect == "postgresql":
                    connection.execute(text("SET TRANSACTION READ ONLY"))
                with Session(bind=connection, autoflush=False, expire_on_commit=False) as session:
                    persons = session.scalars(select(Person).order_by(Person.id)).all()
                    fields = session.scalars(select(PersonField).order_by(PersonField.id)).all()
                    relations = session.scalars(select(Relation).order_by(Relation.id)).all()
                    person_rows = [
                        {
                            "id": p.id, "name": p.name, "hometown": p.hometown or "",
                            "birth_year": p.birth_year or "", "death_year": p.death_year or "",
                            "achievements": p.achievements or "", "institutions": list(p.institutions or []),
                        }
                        for p in persons
                    ]
                    field_rows = [{"person_id": f.person_id, "field": f.field} for f in fields]
                    relation_rows = [
                        {"id": r.id, "from_name": r.from_name, "to_name": r.to_name, "rel_type": r.rel_type}
                        for r in relations
                    ]
        return person_rows, field_rows, relation_rows

    def snapshot(self) -> GraphSnapshot:
        person_rows, field_rows, relation_rows = self._read_rows()
        fields_by_id: dict[int, list[str]] = {}
        for item in field_rows:
            fields_by_id.setdefault(item["person_id"], []).append(item["field"])

        graph_persons = [
            GraphPerson(
                name=p["name"], hometown=p["hometown"], birth_year=p["birth_year"],
                death_year=p["death_year"], achievements=p["achievements"],
                institutions=p["institutions"], fields=fields_by_id.get(p["id"], []),
            )
            for p in person_rows
        ]
        names = {p.name for p in graph_persons}
        valid_relations = [
            r for r in relation_rows
            if r["from_name"] in names and r["to_name"] in names and r["rel_type"] in RELATION_TYPES
        ]

        # Reuse the existing project's GraphStore for profile and relation conventions.
        store = GraphStore(
            graph_persons,
            [(r["from_name"], r["to_name"], r["rel_type"]) for r in valid_relations],
        )
        # Keep every relation row in the view, including parallel relation types.
        graph = nx.MultiDiGraph()
        person_ids = {p["name"]: str(p["id"]) for p in person_rows}
        node_records: dict[str, dict[str, Any]] = {}
        for p in person_rows:
            pid = person_ids[p["name"]]
            node = {
                "id": pid, "name": p["name"], "type": "person",
                "hometown": p["hometown"], "birth_year": p["birth_year"],
                "death_year": p["death_year"], "fields": fields_by_id.get(p["id"], []),
                "institutions": p["institutions"], "achievements": p["achievements"][:240],
                "provenance": {
                    "kind": "database_record", "table": "persons", "record_id": pid,
                    "fields_table": "person_fields",
                },
            }
            node_records[p["name"]] = node
            graph.add_node(p["name"], **node)

        relation_records: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
        for r in valid_relations:
            key = (r["from_name"], r["to_name"], r["rel_type"])
            provenance = {
                "kind": "database_record", "table": "relations", "record_id": str(r["id"]),
                "record": {
                    "from_name": r["from_name"], "to_name": r["to_name"], "rel_type": r["rel_type"],
                },
                "citation_available": False,
                "limitation": (
                    "当前 Relation 数据模型只保存关系两端与类型，未保存原始文献、页码或 URL；"
                    "此处来源是关系数据库记录，不等同于文献出处。"
                ),
            }
            relation_records.setdefault(key, []).append(provenance)
            graph.add_edge(
                r["from_name"], r["to_name"], key=str(r["id"]),
                relation_id=str(r["id"]), rel_type=r["rel_type"],
            )

        return GraphSnapshot(store, graph, person_ids, relation_records, node_records)

    @staticmethod
    def _node(snapshot: GraphSnapshot, name: str) -> dict[str, Any]:
        return dict(snapshot.node_records[name])

    @staticmethod
    def _edge(snapshot: GraphSnapshot, from_name: str, to_name: str, rel_type: str, record_id: str):
        provenance = next(
            (
                row for row in snapshot.relation_records.get((from_name, to_name, rel_type), [])
                if row["record_id"] == str(record_id)
            ),
            None,
        )
        return {
            "id": str(record_id), "source": snapshot.person_ids[from_name],
            "target": snapshot.person_ids[to_name], "from_name": from_name, "to_name": to_name,
            "relation": rel_type, "label": REL_LABELS.get(rel_type, rel_type),
            "direction": "from_to", "direction_label": f"{from_name} → {to_name}",
            "semantics": RELATION_SEMANTICS.get(rel_type, "按数据库 from_name → to_name 记录"),
            "provenance": provenance,
        }

    def subgraph(self, center: str, depth: int = 1, limit: int = 60, relation: str | None = None):
        snapshot = self.snapshot()
        if center not in snapshot.node_records:
            raise KeyError(center)

        undirected = nx.Graph()
        undirected.add_nodes_from(snapshot.multi_graph.nodes)
        for source, target, _, data in snapshot.multi_graph.edges(keys=True, data=True):
            if not relation or data["rel_type"] == relation:
                undirected.add_edge(source, target)

        distances = {center: 0}
        queue = deque([center])
        while queue:
            current = queue.popleft()
            if distances[current] >= depth:
                continue
            for neighbor in sorted(undirected.neighbors(current)):
                if neighbor not in distances:
                    distances[neighbor] = distances[current] + 1
                    queue.append(neighbor)

        ordered = sorted(distances, key=lambda name: (distances[name], name))
        selected_names = ordered[:limit]
        selected = set(selected_names)
        nodes = [self._node(snapshot, name) for name in selected_names]
        edges = []
        for source, target, key, data in snapshot.multi_graph.edges(keys=True, data=True):
            if source in selected and target in selected and (
                not relation or data["rel_type"] == relation
            ):
                edges.append(self._edge(snapshot, source, target, data["rel_type"], key))
        edges.sort(key=lambda item: (item["from_name"], item["to_name"], item["relation"], item["id"]))
        return {
            "center": center, "depth": depth, "relation_filter": relation,
            "nodes": nodes, "edges": edges, "truncated": len(ordered) > len(selected_names),
            "total_reachable_nodes": len(ordered), "read_only": True,
            "graph_source": "persons + person_fields + relations relational tables / GraphStore + NetworkX",
        }

    def path(self, source: str, target: str, max_hops: int = 4):
        snapshot = self.snapshot()
        for name in (source, target):
            if name not in snapshot.node_records:
                raise KeyError(name)

        undirected = snapshot.multi_graph.to_undirected()
        try:
            path_names = nx.shortest_path(undirected, source=source, target=target)
        except nx.NetworkXNoPath:
            return {
                "found": False, "status": "not_connected", "source": source, "target": target,
                "max_hops": max_hops, "path_kind": "undirected_connection",
                "directed_claim": False, "nodes": [], "segments": [],
            }

        hops = len(path_names) - 1
        if hops > max_hops:
            return {
                "found": False, "status": "max_hops_exceeded", "source": source, "target": target,
                "max_hops": max_hops, "shortest_hops": hops,
                "path_kind": "undirected_connection", "directed_claim": False,
                "nodes": [], "segments": [],
            }

        segments = []
        for left, right in zip(path_names, path_names[1:]):
            relation_edges = []
            for from_name, to_name in ((left, right), (right, left)):
                for key, data in snapshot.multi_graph.get_edge_data(from_name, to_name, default={}).items():
                    edge = self._edge(snapshot, from_name, to_name, data["rel_type"], key)
                    edge["traversal_direction"] = (
                        "same_as_path" if from_name == left else "opposite_to_path"
                    )
                    relation_edges.append(edge)
            relation_edges.sort(key=lambda item: (item["relation"], item["from_name"], item["id"]))
            segments.append({
                "traversal_from": left, "traversal_to": right,
                "traversal_is_undirected": True, "edges": relation_edges,
            })

        return {
            "found": True, "status": "ok", "source": source, "target": target,
            "max_hops": max_hops, "shortest_hops": hops,
            "path_kind": "undirected_connection", "directed_claim": False,
            "warning": (
                "该路径只表示关系图中的无向连通；每条实际关系仍保留数据库 from_name → to_name 方向，"
                "不应将路径顺序解释为师承方向。"
            ),
            "nodes": [self._node(snapshot, name) for name in path_names],
            "segments": segments,
        }

    def health(self):
        snapshot = self.snapshot()
        return {
            "status": "ok", "read_only": True, "database": self.dialect,
            "nodes": snapshot.node_count, "edges": snapshot.edge_count,
        }
