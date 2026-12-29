import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import auth, database, ingestion, retrieval
from app.main import app


class ProjectDeletionTest(unittest.TestCase):
    def test_admin_only_deletion_preserves_review_and_removes_index(self):
        old_path = database.PATH
        with tempfile.TemporaryDirectory() as directory, patch.dict("os.environ", {"EPISTEME_NO_DEMO":"1", "EPISTEME_DEMO_LOGINS":"0"}):
            database.PATH = Path(directory) / "test.sqlite3"
            retrieval.CACHE.clear()
            try:
                database.initialize()
                for role in ("admin", "faculty", "student"):
                    auth.create_account(auth.Account(username=f"test-{role}", password="test-password-2026", role=role))
                raw = b"Title: Unique aerostat flux prototype\nDepartment: CSE\nSubject: DSA\nSemester: 3\nTopic: Robotics\nAbstract: Aerostat telemetry flux.\n"
                draft = ingestion.extract("aerostat.txt", raw)
                with TestClient(app, headers={"X-Episteme-Request":"1"}) as client:
                    def login(role):
                        self.assertEqual(client.post("/api/auth/login", json={"username":f"test-{role}","password":"test-password-2026","role":role}).status_code, 200)

                    login("student")
                    upload=client.post("/api/projects/upload", files={"file":("aerostat.txt",raw)}).json()
                    submission=client.post("/api/submissions",json={"dataset":"institutional","metadata":draft["metadata"],"draft_id":upload["draft_id"]})
                    self.assertEqual(submission.status_code,201,submission.text)
                    sid=submission.json()["id"]
                    login("faculty")
                    approved=client.post(f"/api/submissions/{sid}/decision",json={"decision":"approve","comment":"Clear scope"})
                    self.assertEqual(approved.status_code,200,approved.text)
                    target=approved.json()["project_id"]
                    self.assertEqual(client.delete(f"/api/projects/{target}").status_code,403)
                    login("student")
                    self.assertEqual(client.delete(f"/api/projects/{target}").status_code,403)
                    login("admin")
                    with database.connect() as db:
                        other=database.save_project(db, {**draft["metadata"],"title":"Unrelated record"}, "demo", draft["chunks"],"other.txt", raw)
                        doc=db.execute("SELECT id FROM documents WHERE project_id=?", (target,)).fetchone()[0]
                        db.execute("INSERT INTO relationships VALUES(?,?,?,?,1)",(target,other,"EXTENDS","Test"))
                        db.execute("INSERT INTO extensions(project_id,payload) VALUES(?,?)", (target,"{}"))
                    query={"dataset":"institutional","query":"aerostat flux","mode":"hybrid"}
                    self.assertIn(target,[r["project"]["id"] for r in client.post("/api/search",json=query).json()["results"]])
                    self.assertEqual(client.delete(f"/api/projects/{target}").status_code,200)
                    self.assertEqual(client.delete(f"/api/projects/{target}").status_code,404)
                    self.assertEqual(client.get(f"/api/projects/{target}").status_code,404)
                    self.assertEqual(client.get(f"/api/documents/{doc}").status_code,404)
                    self.assertEqual(client.get(f"/api/projects/{other}").status_code,200)
                    self.assertEqual(client.get("/api/projects?dataset=institutional").json()["total"],0)
                    self.assertEqual(client.post("/api/search",json=query).json()["results"],[])
                    self.assertEqual(client.get("/api/graph?dataset=institutional").json()["nodes"],[])
                    sub=next(r for r in client.get("/api/submissions").json() if r["id"]==sid)
                    self.assertEqual((sub["status"],sub["comment"],sub["project_id"]),("approved","Clear scope",None))
                    self.assertIn("aerostat",client.get(f"/api/submissions/{sid}/evidence").json()["text"])
                    with database.connect() as db:
                        for table, field in (("chunks","project_id"),("documents","project_id"),("extensions","project_id"),("keyword","project_id"),("relationships","source")):
                            self.assertEqual(db.execute(f"SELECT COUNT(*) FROM {table} WHERE {field}=?", (target,)).fetchone()[0],0)
                        highest_doc=db.execute("SELECT MAX(id) FROM documents").fetchone()[0]
                    self.assertEqual(client.delete(f"/api/projects/{other}").status_code,200)
                    with database.connect() as db:
                        new=database.save_project(db,draft["metadata"],"institutional",draft["chunks"],"new.txt",raw)
                        self.assertGreater(new,other)
                        self.assertGreater(db.execute("SELECT id FROM documents WHERE project_id=?",(new,)).fetchone()[0],highest_doc)
            finally:
                retrieval.CACHE.clear()
                database.PATH=old_path
