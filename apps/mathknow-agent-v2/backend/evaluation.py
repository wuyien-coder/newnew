"""Transparent retrieval / citation / task / latency evaluation helpers."""
from __future__ import annotations
from collections import Counter

def evaluate_dataset(name: str, cases: list[dict], k: int = 5):
    if not cases: raise ValueError("评估数据集不能为空")
    retrieval_hits=0; retrieval_total=0; citation_hits=0; citation_total=0
    completed=0; latencies=[]; details=[]
    for index, case in enumerate(cases):
        relevant=set(map(str,case.get("relevant_ids",[])))
        ranked=list(map(str,case.get("retrieved_ids",[])))
        if relevant:
            retrieval_hits += len(relevant.intersection(ranked[:k]))
            retrieval_total += len(relevant)
        expected=set(map(str,case.get("expected_citations",[])))
        actual=set(map(str,case.get("actual_citations",[])))
        if expected:
            citation_hits += len(expected.intersection(actual))
            citation_total += len(actual)
        done=bool(case.get("completed",False)); completed += int(done)
        latency=float(case.get("latency_ms") or 0); latencies.append(latency)
        details.append({"case":case.get("id",index+1),"recall_at_k":(len(relevant.intersection(ranked[:k]))/len(relevant)) if relevant else None,
                        "citation_precision":(len(expected.intersection(actual))/len(actual)) if actual else (1.0 if not expected else 0.0),
                        "completed":done,"latency_ms":latency})
    n=len(cases)
    metrics={
      "recall_at_k": retrieval_hits/retrieval_total if retrieval_total else None,
      "recall_at_k_denominator": retrieval_total, "k":k,
      "citation_accuracy": citation_hits/citation_total if citation_total else None,
      "citation_accuracy_definition":"正确引用数 / 实际输出引用数（微平均）；需提供 expected_citations 与 actual_citations",
      "task_completion_rate":completed/n,
      "average_latency_ms":sum(latencies)/n,
      "p50_latency_ms":sorted(latencies)[(n-1)//2],
      "sample_count":n
    }
    return {"name":name,"metrics":metrics,"details":details}
