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
