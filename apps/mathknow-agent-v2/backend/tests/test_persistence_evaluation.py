from pathlib import Path
import sys
import pytest
ROOT=Path(__file__).resolve().parents[4]
sys.path.insert(0,str(ROOT/"apps/mathknow-agent-v2/backend"))
from task_store import TaskStore
from evaluation import evaluate_dataset

def test_task_and_report_persist(tmp_path):
    store=TaskStore(tmp_path/"v2.sqlite3")
    task=store.create_task("研究开方术")
    saved=store.finish_task(task["id"],answer="报告正文",metadata={"citations":[1]},tool_calls=[{"tool":"search","status":"ok","duration_ms":12}])
    assert saved["status"]=="completed"
    assert saved["answer"]=="报告正文"
    assert saved["tool_calls"][0]["tool"]=="search"
    report=store.create_report("开方术研究","# 开方术",task["id"])
    assert store.get_report(report["id"])["markdown"]=="# 开方术"

def test_evaluation_metrics():
    result=evaluate_dataset("smoke",[{
      "relevant_ids":["a","b"],"retrieved_ids":["a","x"],
      "expected_citations":["c1"],"actual_citations":["c1","c2"],
      "completed":True,"latency_ms":100
    }],k=2)
    assert result["metrics"]["recall_at_k"]==0.5
    assert result["metrics"]["citation_accuracy"]==0.5
    assert result["metrics"]["task_completion_rate"]==1


def test_evaluation_uses_true_median_and_rejects_negative_latency():
    result=evaluate_dataset("median",[
      {"latency_ms":100,"completed":True},
      {"latency_ms":300,"completed":False},
    ])
    assert result["metrics"]["p50_latency_ms"]==200
    with pytest.raises(ValueError,match="不能为负数"):
        evaluate_dataset("invalid",[{"latency_ms":-1}])

def test_evaluation_rejects_invalid_sample_shape():
    with pytest.raises(ValueError,match="必须是对象"):
        evaluate_dataset("invalid",[None])
    with pytest.raises(ValueError,match="必须为 1–100"):
        evaluate_dataset("invalid",[{}],k=0)

def test_report_update_and_delete_are_scoped_to_v2_store(tmp_path):
    store=TaskStore(tmp_path/"v2.sqlite3")
    report=store.create_report("旧标题","# 原文")
    updated=store.update_report(report["id"],title="新标题",markdown="# 修订正文",metadata={"reviewed":True})
    assert updated["title"]=="新标题"
    assert updated["markdown"]=="# 修订正文"
    assert updated["metadata"]["reviewed"] is True
    assert store.delete_report(report["id"]) is True
    assert store.get_report(report["id"]) is None
    assert store.delete_report(report["id"]) is False


def test_report_api_crud_and_cors_preflight(tmp_path):
    from fastapi.testclient import TestClient
    from main import create_app
    from mathkb.core.config import Settings
    from sqlalchemy import create_engine
    from mathkb.db.base import Base
    from graph_repository import ReadOnlyGraphRepository

    graph_path=tmp_path/"graph-api.sqlite3"
    writer=create_engine(f"sqlite:///{graph_path}")
    Base.metadata.create_all(writer)
    writer.dispose()
    repository=ReadOnlyGraphRepository(f"sqlite:///{graph_path}")
    settings=Settings(_env_file=None)
    settings.server.api_token="test-token"
    settings.server.cors_origins=["http://127.0.0.1:4173"]
    store=TaskStore(tmp_path/"api-v2.sqlite3")
    client=TestClient(create_app(repository,settings=settings,task_store=store))
    headers={"Authorization":"Bearer test-token"}

    preflight=client.options("/api/v2/reports",headers={
        "Origin":"http://127.0.0.1:4173",
        "Access-Control-Request-Method":"POST",
        "Access-Control-Request-Headers":"authorization,content-type",
    })
    assert preflight.status_code==200
    assert "POST" in preflight.headers.get("access-control-allow-methods","")

    created=client.post("/api/v2/reports",headers=headers,json={
        "title":"原始标题","markdown":"# 初稿"
    })
    assert created.status_code==200
    report_id=created.json()["id"]
    assert client.get(f"/api/v2/reports/{report_id}",headers=headers).json()["markdown"]=="# 初稿"

    updated=client.put(f"/api/v2/reports/{report_id}",headers=headers,json={
        "title":"修改标题","markdown":"# 定稿","metadata":{"checked":True}
    })
    assert updated.status_code==200
    assert updated.json()["title"]=="修改标题"
    assert updated.json()["metadata"]["checked"] is True

    deleted=client.delete(f"/api/v2/reports/{report_id}",headers=headers)
    assert deleted.status_code==200
    assert deleted.json()["deleted"] is True
    assert client.get(f"/api/v2/reports/{report_id}",headers=headers).status_code==404
    assert client.post("/api/v2/reports",json={"title":"x","markdown":"y"}).status_code==401
