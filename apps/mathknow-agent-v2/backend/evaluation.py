"""Transparent retrieval / citation / task / latency evaluation helpers."""
from __future__ import annotations
from statistics import median


def evaluate_dataset(name: str, cases: list[dict], k: int = 5):
    if not isinstance(name, str) or not name.strip():
        raise ValueError("评估名称不能为空")
    if not isinstance(cases, list) or not cases:
        raise ValueError("评估数据集不能为空")
    if not isinstance(k, int) or isinstance(k, bool) or not 1 <= k <= 100:
        raise ValueError("k 必须为 1–100 的整数")

    retrieval_hits = retrieval_total = citation_hits = citation_total = 0
    completed = 0
    latencies = []
    details = []

    for index, case in enumerate(cases):
        if not isinstance(case, dict):
            raise ValueError(f"第 {index + 1} 个样本必须是对象")
        for field in ("relevant_ids", "retrieved_ids", "expected_citations", "actual_citations"):
            value = case.get(field, [])
            if not isinstance(value, list):
                raise ValueError(f"第 {index + 1} 个样本的 {field} 必须是数组")

        relevant = set(map(str, case.get("relevant_ids", [])))
        ranked = list(map(str, case.get("retrieved_ids", [])))
        expected = set(map(str, case.get("expected_citations", [])))
        actual = set(map(str, case.get("actual_citations", [])))
        hits = len(relevant.intersection(ranked[:k]))
        if relevant:
            retrieval_hits += hits
            retrieval_total += len(relevant)
        citation_match = len(expected.intersection(actual))
        if expected or actual:
            citation_hits += citation_match
            citation_total += len(actual)

        done = case.get("completed", False)
        if not isinstance(done, bool):
            raise ValueError(f"第 {index + 1} 个样本的 completed 必须为布尔值")
        try:
            latency = float(case.get("latency_ms", 0))
        except (TypeError, ValueError):
            raise ValueError(f"第 {index + 1} 个样本的 latency_ms 必须是非负数字") from None
        if latency < 0:
            raise ValueError(f"第 {index + 1} 个样本的 latency_ms 不能为负数")
        completed += int(done)
        latencies.append(latency)
        details.append({
            "case": case.get("id", index + 1),
            "recall_at_k": hits / len(relevant) if relevant else None,
            "citation_precision": citation_match / len(actual) if actual else (1.0 if not expected else 0.0),
            "completed": done,
            "latency_ms": latency,
        })

    count = len(cases)
    return {
        "name": name.strip(),
        "metrics": {
            "recall_at_k": retrieval_hits / retrieval_total if retrieval_total else None,
            "recall_at_k_denominator": retrieval_total,
            "k": k,
            "citation_accuracy": citation_hits / citation_total if citation_total else None,
            "citation_accuracy_definition": "正确引用数 / 实际输出引用数（微平均）；需提供 expected_citations 与 actual_citations",
            "task_completion_rate": completed / count,
            "average_latency_ms": sum(latencies) / count,
            "p50_latency_ms": median(latencies),
            "sample_count": count,
        },
        "details": details,
    }
