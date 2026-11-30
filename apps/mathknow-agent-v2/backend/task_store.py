"""Persistent v2 task, report and evaluation store (isolated from the original MathKnow DB).

Uses a dedicated SQLite file. It never alters the project's source database.
"""
from __future__ import annotations
import json, os, sqlite3, time, uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Any

DEFAULT_PATH = Path(os.getenv("MATHKNOW_V2_STORE", Path(__file__).resolve().parent / "data" / "mathknow_v2.sqlite3"))

class TaskStore:
    def __init__(self, path: str | Path = DEFAULT_PATH):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._init()

    @contextmanager
    def _db(self):
        conn = sqlite3.connect(self.path, timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA foreign_keys=ON")
            yield conn
            conn.commit()
        finally:
            conn.close()

    def _init(self):
        with self._db() as db:
            db.executescript("""
            CREATE TABLE IF NOT EXISTS tasks(
              id TEXT PRIMARY KEY, question TEXT NOT NULL, status TEXT NOT NULL,
              created_at REAL NOT NULL, updated_at REAL NOT NULL, started_at REAL,
              finished_at REAL, answer TEXT NOT NULL DEFAULT '', metadata_json TEXT NOT NULL DEFAULT '{}',
              error TEXT NOT NULL DEFAULT '', latency_ms REAL
            );
            CREATE TABLE IF NOT EXISTS tool_calls(
              id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
              ordinal INTEGER NOT NULL, tool TEXT NOT NULL, status TEXT NOT NULL,
              input_json TEXT NOT NULL DEFAULT '{}', output_summary TEXT NOT NULL DEFAULT '',
              result_count INTEGER NOT NULL DEFAULT 0, evidence_count INTEGER NOT NULL DEFAULT 0,
              duration_ms REAL NOT NULL DEFAULT 0, created_at REAL NOT NULL
            );
            CREATE TABLE IF NOT EXISTS reports(
              id TEXT PRIMARY KEY, task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
              title TEXT NOT NULL, markdown TEXT NOT NULL, created_at REAL NOT NULL,
              metadata_json TEXT NOT NULL DEFAULT '{}'
            );
            CREATE TABLE IF NOT EXISTS evaluations(
              id TEXT PRIMARY KEY, name TEXT NOT NULL, metrics_json TEXT NOT NULL,
              details_json TEXT NOT NULL, created_at REAL NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_tasks_created ON tasks(created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_tools_task ON tool_calls(task_id, ordinal);
            CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at DESC);
            """)

    @staticmethod
    def _json(value): return json.dumps(value if value is not None else {}, ensure_ascii=False)

    def create_task(self, question: str, metadata: dict | None = None) -> dict:
        now=time.time(); task_id=uuid.uuid4().hex
        with self._db() as db:
            db.execute("INSERT INTO tasks(id,question,status,created_at,updated_at,started_at,metadata_json) VALUES(?,?,?,?,?,?,?)",
                       (task_id, question, "running", now, now, now, self._json(metadata)))
        return self.get_task(task_id)

    def finish_task(self, task_id: str, *, status="completed", answer="", metadata=None, error="", tool_calls=None):
        now=time.time()
        with self._db() as db:
            cur=db.execute("SELECT started_at FROM tasks WHERE id=?", (task_id,))
            row=cur.fetchone()
            if not row: return None
            latency=max(0,(now-(row["started_at"] or now))*1000)
            db.execute("UPDATE tasks SET status=?,updated_at=?,finished_at=?,answer=?,metadata_json=?,error=?,latency_ms=? WHERE id=?",
                       (status,now,now,answer,self._json(metadata),error,latency,task_id))
            db.execute("DELETE FROM tool_calls WHERE task_id=?", (task_id,))
            for i, step in enumerate(tool_calls or [], 1):
                db.execute("""INSERT INTO tool_calls(task_id,ordinal,tool,status,input_json,output_summary,result_count,evidence_count,duration_ms,created_at)
                  VALUES(?,?,?,?,?,?,?,?,?,?)""",
                  (task_id,i,str(step.get("tool","unknown")),str(step.get("status","unknown")),
                   self._json(step.get("input",{})),str(step.get("result_summary","")),
                   int(step.get("result_count") or 0),int(step.get("evidence_count") or 0),
                   float(step.get("duration_ms") or 0),now))
        return self.get_task(task_id)

    def get_task(self, task_id):
        with self._db() as db:
            row=db.execute("SELECT * FROM tasks WHERE id=?", (task_id,)).fetchone()
            if not row: return None
            item=dict(row); item["metadata"]=json.loads(item.pop("metadata_json"))
            item["tool_calls"]=[dict(x) for x in db.execute("SELECT * FROM tool_calls WHERE task_id=? ORDER BY ordinal",(task_id,))]
            for x in item["tool_calls"]: x["input"]=json.loads(x.pop("input_json"))
            return item

    def list_tasks(self, limit=50):
        with self._db() as db: ids=[r["id"] for r in db.execute("SELECT id FROM tasks ORDER BY created_at DESC LIMIT ?",(limit,))]
        return [self.get_task(i) for i in ids]

    def create_report(self, title, markdown, task_id=None, metadata=None):
        rid=uuid.uuid4().hex
        with self._db() as db:
            db.execute("INSERT INTO reports(id,task_id,title,markdown,created_at,metadata_json) VALUES(?,?,?,?,?,?)",
                       (rid,task_id,title,markdown,time.time(),self._json(metadata)))
        return self.get_report(rid)

    def get_report(self, report_id):
        with self._db() as db:
            row=db.execute("SELECT * FROM reports WHERE id=?",(report_id,)).fetchone()
            if not row: return None
            item=dict(row); item["metadata"]=json.loads(item.pop("metadata_json")); return item

    def update_report(self, report_id, *, title, markdown, metadata=None):
        with self._db() as db:
            cur=db.execute("UPDATE reports SET title=?, markdown=?, metadata_json=? WHERE id=?",
                           (title, markdown, self._json(metadata), report_id))
            if cur.rowcount == 0: return None
        return self.get_report(report_id)

    def delete_report(self, report_id):
        with self._db() as db:
            cur=db.execute("DELETE FROM reports WHERE id=?", (report_id,))
            return cur.rowcount > 0

    def list_reports(self, limit=50):
        with self._db() as db: ids=[r["id"] for r in db.execute("SELECT id FROM reports ORDER BY created_at DESC LIMIT ?",(limit,))]
        return [self.get_report(i) for i in ids]

    def save_evaluation(self, name, metrics, details):
        eid=uuid.uuid4().hex
        with self._db() as db:
            db.execute("INSERT INTO evaluations(id,name,metrics_json,details_json,created_at) VALUES(?,?,?,?,?)",
                       (eid,name,self._json(metrics),self._json(details),time.time()))
        return self.get_evaluation(eid)

    def get_evaluation(self, eid):
        with self._db() as db:
            row=db.execute("SELECT * FROM evaluations WHERE id=?",(eid,)).fetchone()
            if not row:return None
            item=dict(row); item["metrics"]=json.loads(item.pop("metrics_json")); item["details"]=json.loads(item.pop("details_json")); return item

    def list_evaluations(self, limit=50):
        with self._db() as db: ids=[r["id"] for r in db.execute("SELECT id FROM evaluations ORDER BY created_at DESC LIMIT ?",(limit,))]
        return [self.get_evaluation(i) for i in ids]
