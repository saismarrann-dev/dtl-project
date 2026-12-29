import io
import re
import tempfile
import unittest
import zipfile
from pathlib import Path

from fastapi.testclient import TestClient

from app import auth, database, demo, ingestion, retrieval
from app.main import app

DOCUMENT = b"""Title: Wireless Temperature Survey
Abstract: A thermal monitoring trial evaluates warm corridors and misplaced sensors.
Department: Civil
Topic: Environmental Sensing
Year: 2025
Technologies: ESP32, Python
Objectives: Measure temperature drift near busy corridors.
Methodology: Wireless sensors sample air temperature at fixed time intervals.
Limitations: The baseline excluded evening measurements.
Future work: Repeat the audit in the evening and compare against the daytime baseline.
"""


def make_pdf(text):
    page = f"BT /F1 18 Tf 30 150 Td ({text}) Tj ET".encode()
    objects = [
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        f'<< /Length {len(page)} >>\nstream\n'.encode()+page+b'\nendstream',
    ]
    pdf = b'%PDF-1.4\n'
    offsets = [0]
    for i, item in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += f'{i} 0 obj\n'.encode()+item+b'\nendobj\n'
    start = len(pdf)
    pdf += b'xref\n0 6\n0000000000 65535 f \n'
    pdf += b''.join(f'{offset:010d} 00000 n \n'.encode() for offset in offsets[1:])
    return pdf+f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n'.encode()


class EpistemeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        cls.old_db = database.PATH
        database.PATH = Path(cls.directory.name)/"isolated.sqlite"
        retrieval.CACHE.clear()
        cls.client = TestClient(app)
        cls.client.__enter__()
        cls.client.headers["X-Episteme-Request"] = "1"
        auth.create_account(auth.Account(username="test-admin", password="testing-password", role="admin"))
        auth.create_account(auth.Account(username="test-student", password="testing-password", role="student"))
        auth.create_account(auth.Account(username="test-faculty", password="testing-password", role="faculty"))
        auth.create_account(auth.Account(username="another-student", password="testing-password", role="student"))
        assert cls.client.post("/api/auth/login", json={"username":"test-admin", "password":"testing-password", "role":"admin"}).status_code == 200

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)
        retrieval.CACHE.clear()
        database.PATH = cls.old_db
        cls.directory.cleanup()

    def expect(self, result, status=200):
        self.assertEqual(result.status_code, status, result.text)
        return result.json()

    def test_algorithm_lab_trace_matches_production_and_does_not_save_report(self):
        sample = self.client.get("/api/simulation/sample?scanned=false")
        self.assertEqual(sample.status_code, 200)
        source = self.expect(self.client.post("/api/proposals/extract", files={"file": ("proposal.txt", sample.content)}))
        fields = ("title", "problem", "abstract", "objectives", "methodology", "technologies", "outcomes")
        proposal = {key: source["metadata"][key] for key in fields}
        with database.connect() as db:
            before = db.execute("SELECT COUNT(*) FROM reports").fetchone()[0]
        trace = self.expect(self.client.post("/api/simulation/trace", json={**proposal, "dataset": "demo"}))
        self.assertGreater(trace["archive_count"], 0)
        self.assertTrue(trace["postings"])
        self.assertTrue(trace["vector_preview"])
        self.assertTrue(trace["fused"])
        expected = self.expect(self.client.post("/api/search", json={"query": trace["query"], "dataset": "demo", "limit": 12}))
        self.assertEqual([r["project"]["id"] for r in trace["results"]], [r["project"]["id"] for r in expected["results"]])
        for row in trace["fused"]:
            value = sum(1 / (24 + row[key]) for key in ("lexical_rank", "semantic_rank") if row[key])
            self.assertAlmostEqual(row["rrf"], value)
        with database.connect() as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM reports").fetchone()[0], before)
        # The scanned example has no embedded text; OCR is tested when installed.
        import shutil, os
        if shutil.which("tesseract") and os.getenv("EPISTEME_OCR", "auto") != "0":
            import pymupdf
            scanned = self.client.get("/api/simulation/sample?scanned=true")
            self.assertEqual(scanned.status_code, 200)
            with pymupdf.open(stream=scanned.content, filetype="pdf") as doc:
                self.assertFalse(doc[0].get_text().strip())
            extracted = self.expect(self.client.post("/api/proposals/extract?preview=true", files={"file": ("scanned.pdf", scanned.content)}))
            self.assertEqual(extracted["ocr_pages"], [1])
            self.assertTrue(extracted["preview"]["image"].startswith("data:image/png;base64,"))
            self.assertTrue(extracted["preview"]["words"])
            self.assertIn("waste classification", extracted["text"].lower())

    def test_roles_submissions_and_curriculum_filters(self):
        headers = {"X-Episteme-Request":"1"}
        with TestClient(app, headers=headers) as student, TestClient(app, headers=headers) as faculty, TestClient(app, headers=headers) as other:
            self.expect(student.get("/api/projects"), 401)
            credentials = {"username":"test-student", "password":"testing-password", "role":"faculty"}
            self.expect(student.post("/api/auth/login",json=credentials), 401)
            credentials["role"] = "student"
            self.expect(student.post("/api/auth/login",json=credentials,headers={"X-Episteme-Request":"0"}),403)
            self.expect(student.post("/api/auth/login",json=credentials))
            self.expect(faculty.post("/api/auth/login",json={**credentials,"username":"test-faculty","role":"faculty"}))
            self.expect(other.post("/api/auth/login",json={**credentials,"username":"another-student"}))
            self.expect(student.get("/api/admin/health"), 403)
            self.expect(faculty.get("/api/auth/accounts"), 403)
            draft = self.expect(student.post("/api/projects/upload",files={"file":("student.txt",DOCUMENT)}))
            payload = {"metadata":{**draft["metadata"],"title":"Student routing prototype",
                                   "subject":"dsa pbl","semester":3},"draft_id":draft["draft_id"]}
            self.expect(student.post("/api/projects",json=payload),403)
            self.expect(student.post("/api/submissions",json={**payload,"metadata":{**payload["metadata"],"semester":9}}),422)
            self.expect(other.post("/api/submissions",json=payload),404)
            submitted = self.expect(student.post("/api/submissions",json=payload),201)
            identifier = submitted["id"]
            self.assertEqual(self.expect(other.get("/api/submissions")),[])
            self.expect(other.get(f"/api/submissions/{identifier}/evidence"),404)
            endpoint = f"/api/submissions/{identifier}/decision"
            self.expect(student.post(endpoint,json={"decision":"approve"}),403)
            self.assertEqual(self.expect(student.get("/api/projects?dataset=institutional&subject=DSA+PBL&semester=3"))["total"],0)
            approved = self.expect(faculty.post(endpoint,json={"decision":"approve","comment":"Approved after review."}))
            self.expect(faculty.post(endpoint,json={"decision":"approve"}),409)
            project = self.expect(student.get(f"/api/projects/{approved['project_id']}"))
            self.assertEqual((project["subject"],project["semester"]),("DSA",3))
            self.assertEqual(self.expect(student.get("/api/projects?dataset=institutional&subject=DSA+PBL&semester=3"))["total"],1)
            self.assertEqual(self.expect(student.get("/api/analytics/overview?dataset=institutional&subject=DSA+PBL&semester=3"))["count"],1)
            self.assertEqual(self.expect(student.get("/api/projects?dataset=institutional&subject=DSA+PBL&semester=4"))["total"],0)
            result = self.expect(student.post("/api/search",json={"dataset":"institutional","query":"routing","filters":{"subject":"DSA PBL","semester":"3"}}))
            self.assertEqual(result["results"][0]["project"]["id"],project["id"])
            report = self.expect(student.post("/api/similarity/analyze",json={"title":"Private proposal","problem":"Analyze routing performance across a campus"}))
            self.expect(other.get(f"/api/similarity/reports/{report['id']}"),404)
            self.expect(student.post("/api/auth/logout"))
            self.expect(student.get("/api/projects"),401)

    def test_archive_advanced_filters_match_ranked_scope(self):
        scope = {"department": "CSE", "year": "2024", "technologies": "C++"}
        listing = self.expect(self.client.get("/api/projects", params=scope))
        self.assertTrue(listing["items"])
        ranked = self.expect(self.client.post("/api/search", json={"query": "", "filters": scope, "limit": 60}))
        self.assertEqual({p["id"] for p in listing["items"]}, {h["project"]["id"] for h in ranked["results"]})

    def test_facet_coverage_and_combined_counts(self):
        data = self.expect(self.client.get("/api/projects"))
        self.assertGreaterEqual(min(count for facet in data["facets"].values() for count in facet.values()), 12)
        scope = {"department": "Electronics and Communication Engineering", "subject": "adld",
                 "theme": "Circuits & Embedded", "semester": 3}
        narrowed = self.expect(self.client.get("/api/projects", params=scope))
        self.assertGreater(narrowed["total"], 0)
        self.assertEqual(narrowed["total"], narrowed["facets"]["subject"]["ADLD"])
        self.assertTrue(all((p["department"], p["subject"], p["theme"], p["semester"]) ==
                            ("ECE", "ADLD", scope["theme"], 3) for p in narrowed["items"]))
        extraction = ingestion.extract("submission.md", b"# Title: Pulse counter\nDepartment of Electronics and Communication Engineering\nCourse: ADLD\nSemester: III\nProject Topic: Circuits & Embedded\n## Methodology\nSimulate the controller.")
        metadata = extraction["metadata"]
        self.assertEqual((metadata["department"], metadata["subject"], metadata["semester"], metadata["theme"]),
                         ("ECE", "ADLD", 3, "Circuits & Embedded"))
        self.assertEqual(metadata["methodology"], "Simulate the controller.")

    def test_ingestion_review_index_and_document_download(self):
        draft = self.expect(self.client.post("/api/projects/upload",files={"file":("research.md",DOCUMENT)}))
        self.assertEqual(draft["metadata"]["department"],"Civil")
        self.assertEqual(draft["metadata"]["year"],2025)
        self.assertIn("evening",draft["metadata"]["limitations"])
        self.assertTrue(any(c["section"]=="future_scope" for c in draft["chunks"]))
        draft["metadata"]["department"] = "Civil Engineering"
        body = {"metadata":draft["metadata"],"draft_id":draft["draft_id"],"dataset":"institutional"}
        indexed = self.expect(self.client.post("/api/projects",json=body),201)
        self.expect(self.client.post("/api/projects",json=body),404)
        detail = self.expect(self.client.get(f"/api/projects/{indexed['id']}"))
        self.assertEqual(detail["department"],"Civil")
        source = self.client.get(f"/api/documents/{detail['documents'][0]['id']}")
        self.assertEqual(source.content,DOCUMENT)
        results = self.expect(self.client.post("/api/search",json={"dataset":"institutional","query":"temperature drift","mode":"semantic"}))
        self.assertEqual(results["results"][0]["project"]["id"],indexed["id"])
        self.assertEqual(results["results"][0]["evidence"][0]["filename"],"research.md")
        self.assertEqual(self.expect(self.client.get(f"/api/projects/{indexed['id']}/extensions"))[0]["label"],"Documented limitation")

    def test_docx_extraction(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer,"w") as docx:
            docx.writestr("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Title: Archive test</w:t></w:r></w:p><w:p><w:r><w:t>Abstract: An experimental corpus.</w:t></w:r></w:p></w:body></w:document>')
        self.assertEqual(ingestion.extract("fixture.docx",buffer.getvalue())["metadata"]["title"],"Archive test")

    def test_pdf_source_page(self):
        draft = self.expect(self.client.post("/api/projects/upload",files={"file":("field.pdf",make_pdf("Archive thermal calibration"))}))
        self.assertTrue(draft["chunks"][0]["location"].startswith("Page 1"))
        self.assertIn("Archive thermal calibration",draft["text"])

    def test_chunking_retains_headings_and_complete_body(self):
        words = " ".join(f"token{i}" for i in range(510))
        chunks = ingestion.section_chunks([("Page 1","## Methodology\n"+words+"\n## Limitations\nSmall sample")])
        self.assertTrue(all(c["section"]=="methodology" for c in chunks[:-1]))
        self.assertIn("token509",chunks[-2]["text"])
        self.assertEqual(chunks[-1]["section"],"limitations")

    def test_hybrid_retrieval_source_and_filters(self):
        query = "I want to reduce food wastage in hostels by sharing leftover food."
        result = self.expect(self.client.post("/api/search",json={"query":query}))
        top = result["results"][0]
        self.assertIn("Surplus Meal Redistribution",top["project"]["title"])
        self.assertIn("food waste",top["concepts"])
        self.assertTrue(result["synthesis"][0]["location"])
        filtered = self.expect(self.client.post("/api/search",json={"query":"","filters":{"department":"Electronics","year":"2021"}}))
        self.assertTrue(filtered["results"])
        self.assertTrue(all(hit["project"]["department"]=="ECE" and hit["project"]["year"]==2021 for hit in filtered["results"]))
        self.assertEqual(self.expect(self.client.post("/api/search",json={"query":query,"filters":{"year":"1900"}}))["results"],[])

    def test_vector_cache_is_persisted_and_repeatable(self):
        with database.connect() as db:
            items, _, first = retrieval.snapshot(db,"demo")
        retrieval.CACHE.clear()
        with database.connect() as db:
            _, _, reopened = retrieval.snapshot(db,"demo")
            self.assertTrue(db.execute("SELECT matrix FROM vector_cache WHERE dataset='demo'").fetchone()[0])
        self.assertEqual(len(items),sum(1 for _ in demo.records()))
        self.assertTrue((first.matrix==reopened.matrix).all())

    def test_proposal_revision_faculty_review_and_roadmap(self):
        body={"title":"Meal sharing for hostels","abstract":"Collect leftover food and distribute surplus meals to students.",
              "objectives":"Reduce food wastage","methodology":"Use timed donation dispatch with demand forecasts","technologies":["Python"]}
        report=self.expect(self.client.post("/api/similarity/analyze",json=body))
        closest=report["results"][0]
        self.assertIn("Surplus Meal",closest["project"]["title"])
        self.assertTrue(closest["evidence"])
        self.assertIn("Python",closest["shared_technology"])
        revision=self.expect(self.client.post("/api/similarity/analyze",json={**body,"previous":report["id"],"methodology":"Evaluate pickup time and refrigerated storage."}))
        retrieved=self.expect(self.client.get(f"/api/similarity/reports/{revision['id']}"))
        self.assertEqual(retrieved["previous"],report["id"])
        self.expect(self.client.post("/api/faculty/reviews",json={"report_id":revision["id"],"status":"Revision recommended","comment":"Inspect temperature logging."}))
        reviewed=self.expect(self.client.get("/api/faculty/reviews",params={"report_id":revision["id"]}))
        self.assertEqual(reviewed[0]["comment"],"Inspect temperature logging.")
        key=closest["project"]["id"]
        opportunities=self.expect(self.client.get(f"/api/projects/{key}/extensions"))
        self.assertTrue(opportunities[0]["evidence"])
        roadmap={"name":"Validation roadmap","project_id":key,"validation":"Compare two installations."}
        saved=self.expect(self.client.post("/api/extensions",json=roadmap),201)
        self.expect(self.client.patch(f"/api/extensions/{saved['id']}",json={**roadmap,"validation":"Compare three installations."}))
        projects=self.expect(self.client.get("/api/extensions"))
        self.assertEqual(projects[0]["validation"],"Compare three installations.")

    def test_project_typeahead_generated_roadmap_and_pdf(self):
        import pymupdf
        items=self.expect(self.client.get("/api/projects/suggest",params={"q":"waste classification mixed plastics"}))
        self.assertIn("Mixed plastics",items[0]["title"])
        source=self.expect(self.client.get(f"/api/extension-source/{items[0]['id']}"))
        draft=source["extensions"][0]
        self.assertIn("near-infrared",draft["proposal"])
        self.assertIn("Python",draft["requirements"])
        self.assertTrue(draft["evidence"])
        payload={**draft,"project_id":source["id"],"name":"Polymer roadmap"}
        response=self.client.post("/api/extensions/pdf",json=payload)
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.headers["content-type"],"application/pdf")
        with pymupdf.open(stream=response.content,filetype="pdf") as doc:
            rendered=" ".join(page.get_text() for page in doc)
            self.assertIn("Polymer roadmap",rendered)
            self.assertIn("near-infrared",rendered)
            self.assertIn("Validation plan",rendered)
        glass=self.expect(self.client.get("/api/projects/suggest",params={"q":"waste classification glass"}))[0]
        self.assertNotEqual(glass["methodology"],source["methodology"])
        self.assertIn("backlighting",glass["objectives"])
        self.assertEqual(self.expect(self.client.get("/api/projects/suggest",params={"dataset":"institutional","q":"waste classification"})),[])

    def test_archive_comparison_inputs_graph_and_analytics(self):
        graph=self.expect(self.client.get("/api/graph"))
        self.assertEqual(len(graph["nodes"]),sum(1 for _ in demo.records()))
        self.assertTrue(any(e["kind"]=="EXTENDS" and e["verified"] for e in graph["edges"]))
        self.assertTrue(any(e["kind"]=="CROSS_DEPARTMENT_RELATED" and not e["verified"] for e in graph["edges"]))
        nodes={node["id"]:node for node in graph["nodes"]}
        kinds={edge["kind"] for edge in graph["edges"]}
        self.assertTrue({"SHARES_RESEARCH_THEME","SHARES_TECHNOLOGY"} <= kinds)
        for edge in graph["edges"]:
            a,b=nodes[edge["source"]],nodes[edge["target"]]
            if edge["kind"]=="SHARES_RESEARCH_THEME":
                self.assertEqual(a["theme"],b["theme"])
            if edge["kind"]=="SHARES_TECHNOLOGY":
                self.assertTrue({t.casefold() for t in a["technologies"]} & {t.casefold() for t in b["technologies"]})
        ids=[p["id"] for p in graph["nodes"][:2]]
        details=[self.expect(self.client.get(f"/api/projects/{key}")) for key in ids]
        self.assertNotEqual(details[0]["objectives"],details[1]["objectives"])
        metrics=self.expect(self.client.get("/api/analytics/overview",params={"department":"Electronics"}))
        self.assertEqual(list(metrics["departments"]),["ECE"])
        self.assertLess(metrics["count"],len(graph["nodes"]))

    def test_research_aggregate_and_new_observation(self):
        study=self.expect(self.client.get("/api/research/studies"))
        self.assertEqual(study["participants"],149)
        self.assertIn(["Faculty memory","40.9%","sources"],study["findings"])
        self.assertEqual(self.expect(self.client.get("/api/research/entries")),[])
        self.expect(self.client.post("/api/research/observations",json={"participant":"Unit-test pseudonym","reported":"Use peer search","observation":"Checked a directory first","minutes":3}),201)
        self.assertEqual(self.expect(self.client.get("/api/research/entries"))[0]["minutes"],3)

    def test_batch_validation_and_threshold_order(self):
        self.expect(self.client.post("/api/projects/upload",files={"file":("invalid.exe",b"x")}),422)
        self.expect(self.client.post("/api/similarity/analyze",json={"title":"Short"}),422)
        self.expect(self.client.put("/api/settings/thresholds",json={"medium":.75,"high":.55}),422)
        result=self.expect(self.client.post("/api/admin/import",files=[("files",("valid.txt",DOCUMENT)),("files",("invalid.png",b"x"))]))
        self.assertTrue(result["items"][0]["draft"]["draft_id"])
        self.assertTrue(result["items"][1]["error"])

    def test_built_frontend_routes_and_assets(self):
        build_dir=Path(__file__).resolve().parents[2]/"frontend"/"dist"
        if not build_dir.is_dir():
            self.skipTest("Run npm run build to test packaged routes")
        for route in ("/","/discover","/universe","/similarity","/extensions","/observatory","/empathy","/faculty"):
            page=self.client.get(route)
            self.assertEqual(page.status_code,200)
            self.assertIn('id="root"', page.text)
        for resource in re.findall(r'["\'](/assets/[^"\']+)',page.text):
            self.assertEqual(self.client.get(resource).status_code,200)
        self.expect(self.client.get("/api/bad-route"),404)
