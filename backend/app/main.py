import json
import os
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from mimetypes import guess_type
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import analytics, auth, database, demo, ingestion, research, retrieval, synthesis, workflows

from .curriculum import BRANCHES, SEMESTERS, SUBJECTS, normalize_branch, normalize_subject

Dataset = Literal["demo", "institutional"]


@asynccontextmanager
async def lifespan(app):
    database.initialize()
    demo.seed()
    auth.seed_demo_accounts()
    demo.seed_submissions()
    yield


app = FastAPI(title="Episteme", version="2.0", lifespan=lifespan)


app.include_router(auth.router)
api = APIRouter(dependencies=[Depends(auth.current_user)])


@app.middleware("http")
async def protect_api(request: Request, call_next):
    if not request.url.path.startswith("/api/"):
        return await call_next(request)
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("X-Episteme-Request") != "1":
        return JSONResponse({"detail": "Use the Episteme client to submit this request."}, status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


class SearchRequest(BaseModel):
    query: str = Field(default="", max_length=40000)
    dataset: Dataset = "demo"
    filters: dict[str, str | int | None] = Field(default_factory=dict)
    mode: Literal["keyword","semantic","hybrid"] = "hybrid"
    limit: int = Field(default=16, ge=1, le=60)
    enhanced: bool = False


class Publish(BaseModel):
    dataset: Dataset = "institutional"
    metadata: ingestion.Metadata
    draft_id: str | None = None


class Proposal(BaseModel):
    dataset: Dataset = "demo"
    title: str = Field(min_length=1, max_length=250)
    problem: str = Field(default="", max_length=4000)
    abstract: str = Field(default="", max_length=8000)
    objectives: str = Field(default="", max_length=4000)
    methodology: str = Field(default="", max_length=4000)
    outcomes: str = Field(default="", max_length=4000)
    technologies: list[str] = Field(default_factory=list, max_length=50)
    previous: int | None = None


class Roadmap(BaseModel):
    project_id: int
    name: str = Field(min_length=1, max_length=250)
    limitation: str = Field(default="", max_length=8000)
    proposal: str = Field(default="", max_length=8000)
    requirements: str = Field(default="", max_length=8000)
    expected: str = Field(default="", max_length=8000)
    validation: str = Field(default="", max_length=8000)


class ResearchEntry(BaseModel):
    participant: str = Field(min_length=1, max_length=120)
    date: str = Field(default="", max_length=25)
    sources: str = Field(default="", max_length=2000)
    minutes: int | None = Field(default=None, ge=0, le=1440)
    workarounds: str = ""
    hesitation: str = ""
    failures: str = ""
    assistance: str = ""
    reported: str = ""
    observation: str = ""
    pain: str = ""
    need: str = ""
    interpretation: str = ""
    opportunity: str = ""


class Thresholds(BaseModel):
    medium: float = Field(ge=0, le=1)
    high: float = Field(ge=0, le=1)


class Review(BaseModel):
    report_id: int
    status: Literal["Reviewed","Revision recommended","Further evidence requested"]
    comment: str = Field(min_length=1, max_length=4000)


class Relationship(BaseModel):
    source: int
    target: int
    kind: Literal["EXTENDS","FACULTY_CONFIRMED","SHARES_TECHNOLOGY"]
    evidence: str = Field(min_length=1, max_length=4000)


def get_project(db, project_id):
    item = database.unpack(db.execute("SELECT * FROM projects WHERE id=?", (project_id,)).fetchone())
    if item is None:
        raise HTTPException(404, "Project not found.")
    return item


def get_report(db, report_id, user=None):
    row = db.execute("SELECT * FROM reports WHERE id=?", (report_id,)).fetchone()
    if row is None or (user and user["role"] == "student" and row["owner_id"] != user["id"]):
        raise HTTPException(404, "Report not found.")
    return {**json.loads(row["payload"]), "id": row["id"], "created":row["created"]}


def thresholds(db):
    row = db.execute("SELECT value FROM settings WHERE key='thresholds'").fetchone()
    return json.loads(row[0]) if row else {"medium":.35,"high":.65}


def parsed(filename, data, include_preview=False):
    try:
        return ingestion.extract(Path(filename or "document").name, data, include_preview=include_preview)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


ARCHIVE_FACETS = {"department": BRANCHES, "subject": SUBJECTS, "semester": SEMESTERS, "theme": (), "category": ()}


@api.get("/api/projects")
def listing(dataset: Dataset="demo", offset: int=Query(0, ge=0), limit: int=Query(24, ge=1, le=100),
            q: str="", category: str="", department: str="", theme: str="", subject: str="",
            semester: int | None=Query(None, ge=1, le=8), year: str="", technologies: str="", supervisor: str=""):
    scope = {"department": normalize_branch(department), "theme": theme.strip(),
             "subject": normalize_subject(subject), "semester": semester, "category": category,
             "year": year, "technologies": technologies, "supervisor": supervisor}
    words = q.casefold().split()
    with database.connect() as db:
        items = database.projects(db, dataset)
    candidates = []
    for project in items:
        text = " ".join(str(project.get(key, "")) for key in
                        ("title", "department", "theme", "subject", "abstract", "technologies")).casefold()
        if all(word in text for word in words):
            candidates.append(project)
    filtered = [project for project in candidates if retrieval.matches(project, scope)]
    facets = {}
    for key, defaults in ARCHIVE_FACETS.items():
        counts = dict.fromkeys(defaults, 0)
        for project in items:
            if project.get(key):
                counts.setdefault(project[key], 0)
        context = {field: value for field, value in scope.items() if field != key}
        for project in candidates:
            if project.get(key) and retrieval.matches(project, context):
                counts[project[key]] += 1
        facets[key] = counts
    return {"items": filtered[offset:offset + limit], "total": len(filtered), "facets": facets}


@api.get("/api/projects/suggest")
def suggest_projects(dataset: Dataset="demo", q: str=Query("", max_length=250)):
    words = q.casefold().split()
    if not words:
        return []
    with database.connect() as db:
        items = database.projects(db, dataset)
    def rank(p):
        title = p["title"].casefold()
        context = " ".join([title, p["theme"], p["subject"], p["department"], p["abstract"]]).casefold()
        if not all(word in context for word in words):
            return None
        return (q.casefold() not in title, -sum(word in title for word in words), title)
    matches = [(key, p) for p in items if (key := rank(p)) is not None]
    return [p for _, p in sorted(matches, key=lambda item: item[0])[:8]]


@api.get("/api/extension-source/{project_id}")
def extension_source(project_id: int):
    with database.connect() as db:
        p = get_project(db, project_id)
        return {**p, "extensions": workflows.opportunities(db, p)}


@api.get("/api/projects/{project_id}")
def detail(project_id: int):
    with database.connect() as db:
        project = get_project(db, project_id)
        documents = [dict(row) for row in db.execute("SELECT id,filename FROM documents WHERE project_id=?", (project_id,))]
        related = [r for r in retrieval.search(db, project["dataset"], retrieval.project_text(project), limit=7)
                   if r["project"]["id"] != project_id][:5]
        return {**project,"documents":documents,"related":related, "extensions":workflows.opportunities(db, project)}


@api.get("/api/documents/{document_id}")
def document(document_id: int):
    with database.connect() as db:
        row = db.execute("SELECT * FROM documents WHERE id=?", (document_id,)).fetchone()
        if not row or row["original"] is None:
            raise HTTPException(404, "Document not found.")
        safe_name = "".join(c if c.isascii() and (c.isalnum() or c in "._-") else "_" for c in row["filename"])
        return Response(row["original"], media_type="application/octet-stream",
                        headers={"Content-Disposition":f'attachment; filename="{safe_name}"'})


@api.post("/api/projects/upload")
def upload(file: UploadFile=File(...), user=Depends(auth.current_user)):
    data = file.file.read(ingestion.MAX_BYTES + 1)
    draft = parsed(file.filename, data)
    draft_id = uuid.uuid4().hex
    with database.connect() as db:
        db.execute("INSERT INTO drafts(id,payload,original,owner_id) VALUES(?,?,?,?)", (draft_id, json.dumps(draft), data,user["id"]))
    return {**draft, "draft_id":draft_id}


@api.post("/api/proposals/extract")
def proposal_extract(file: UploadFile=File(...), preview: bool=False):
    return {**parsed(file.filename, file.file.read(ingestion.MAX_BYTES + 1), include_preview=preview), "engine": retrieval.ENGINE}


SIMULATION_SAMPLE = """Title: Intelligent waste classification under variable lighting
Abstract: Compare a camera classifier with a colour histogram baseline for waste segregation of mixed plastics.
Problem statement: Changing lighting can make waste classification unreliable.
Objectives: Evaluate macro F1 across bright, dim and shadowed conditions.
Methodology: Apply colour normalization and compare a camera classifier with the original colour histogram baseline.
Technologies: Python, OpenCV
Outcomes: A proposed controlled validation plan, not measured results."""


@api.get("/api/simulation/sample")
def simulation_sample(scanned: bool = True):
    if not scanned:
        return Response(SIMULATION_SAMPLE, media_type="text/plain")
    try:
        import pymupdf
    except ImportError as exc:
        raise HTTPException(503, "PyMuPDF is required to create the scanned sample. Use the text sample instead.") from exc
    # Rasterize a fictional proposal into an image-only PDF, so the normal OCR
    # path must recognize it rather than copying an embedded text layer.
    with pymupdf.open() as source, pymupdf.open() as scanned_doc:
        page = source.new_page(width=595, height=500)
        page.insert_textbox(pymupdf.Rect(35,35,560,470), SIMULATION_SAMPLE, fontsize=15,
                            fontname="helv", lineheight=1.5)
        image = page.get_pixmap(matrix=pymupdf.Matrix(2,2), alpha=False)
        scanned_doc.new_page(width=595, height=500).insert_image(page.rect, pixmap=image)
        return Response(scanned_doc.tobytes(deflate=True), media_type="application/pdf")


@api.post("/api/simulation/trace")
def simulation_trace(proposal: Proposal):
    fields = ("title", "problem", "abstract", "objectives", "methodology", "technologies", "outcomes")
    values = proposal.model_dump()
    query = "\n".join(", ".join(values[key]) if isinstance(values[key], list) else values[key] for key in fields)
    if not query.strip():
        raise HTTPException(422, "No searchable text was extracted.")
    trace = {}
    with database.connect() as db:
        results = retrieval.search(db, proposal.dataset, query, limit=12, trace=trace)
        bands = thresholds(db)
    for result in results:
        score = result["semantic"]
        result["assessment"] = ("Substantial overlap requiring review" if score >= bands["high"] else
                                "Some conceptual overlap" if score >= bands["medium"] else "Low apparent overlap")
    return {**trace, "results": results, "thresholds": bands, "engine": retrieval.ENGINE,
            "dataset": proposal.dataset, "query": query}


def consume_draft(db, draft_id, user):
    if not draft_id:
        return {}
    record = db.execute("SELECT * FROM drafts WHERE id=? AND owner_id=?", (draft_id, user["id"])).fetchone()
    if not record:
        raise HTTPException(404, "Upload draft not found.")
    db.execute("DELETE FROM drafts WHERE id=?", (draft_id,))
    return {"draft_payload": record["payload"], "original": record["original"]}


def index_project(db, metadata, dataset, draft_payload=None, original=None):
    options = {}
    if draft_payload:
        draft = json.loads(draft_payload)
        options = {"chunks": draft["chunks"], "filename": draft["filename"], "original": original}
    item = database.save_project(db, metadata, dataset, **options)
    retrieval.snapshot(db, dataset)
    return get_project(db, item)


@api.post("/api/projects", status_code=201)
def publish(request: Publish, user=Depends(auth.staff)):
    with retrieval.LOCK, database.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        return index_project(db, request.metadata.model_dump(), request.dataset, **consume_draft(db, request.draft_id, user))


class SubmissionDecision(BaseModel):
    decision: Literal["approve", "return", "reject"]
    comment: str = Field(default="", max_length=4000)


@api.post("/api/submissions", status_code=201)
def submit(request: Publish, user=Depends(auth.current_user)):
    if (request.dataset != "institutional" or not request.draft_id or
        request.metadata.subject not in SUBJECTS or request.metadata.department not in BRANCHES or
        not request.metadata.semester or request.metadata.theme == "Unclassified"):
        raise HTTPException(422, "Confirm the branch, subject, semester and project topic, and attach a document for review.")
    with database.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        draft = consume_draft(db, request.draft_id, user)
        identifier = db.execute("""INSERT INTO submissions(account_id,metadata,draft_payload,original)
            VALUES(?,?,?,?)""", (user["id"], request.metadata.model_dump_json(), draft["draft_payload"], draft["original"])).lastrowid
        return {"id": identifier, "status": "pending"}


def submission_row(db, identifier, user):
    row = db.execute("""SELECT s.*, a.username FROM submissions s JOIN accounts a ON s.account_id=a.id
        WHERE s.id=?""", (identifier,)).fetchone()
    if row is None or (user["role"] == "student" and row["account_id"] != user["id"]):
        raise HTTPException(404, "Submission not found.")
    return row


@api.get("/api/submissions")
def submissions(user=Depends(auth.current_user)):
    with database.connect() as db:
        rows = db.execute("""SELECT s.id, s.metadata, s.status, s.comment, s.project_id, s.created, s.demo_sample, a.username
            FROM submissions s JOIN accounts a ON s.account_id=a.id
            WHERE (? != 'student' OR s.account_id=?) ORDER BY s.id DESC""", (user["role"], user["id"]))
        return [{**dict(row), "metadata": json.loads(row["metadata"])} for row in rows]


@api.get("/api/submissions/{identifier}/evidence")
def submission_evidence(identifier: int, user=Depends(auth.current_user)):
    with database.connect() as db:
        row = submission_row(db, identifier, user)
        return {"text": json.loads(row["draft_payload"])["text"] if row["draft_payload"] else ""}


@api.post("/api/submissions/{identifier}/decision")
def decide_submission(identifier: int, decision: SubmissionDecision, user=Depends(auth.staff)):
    comment = decision.comment.strip()
    if decision.decision in ("return", "reject") and not comment:
        raise HTTPException(422, "Add feedback before returning this submission.")
    with retrieval.LOCK, database.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = submission_row(db, identifier, user)
        if row["status"] != "pending":
            raise HTTPException(409, "This submission already has a decision.")
        project = index_project(db, json.loads(row["metadata"]), "demo" if row["demo_sample"] else "institutional", row["draft_payload"],
                                row["original"]) if decision.decision == "approve" else None
        status = "approved" if project else "rejected" if decision.decision == "reject" else "returned"
        db.execute("""UPDATE submissions SET status=?, comment=?, project_id=?, reviewer_id=?, original=NULL
            WHERE id=?""", (status, comment, project["id"] if project else None, user["id"], identifier))
        return {"id": identifier, "status": status, "project_id": project["id"] if project else None}


@api.patch("/api/projects/{project_id}", dependencies=[Depends(auth.staff)])
def patch_project(project_id: int, metadata: ingestion.Metadata):
    with retrieval.LOCK, database.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        project = get_project(db, project_id)
        database.save_project(db, metadata.model_dump(), project["dataset"], project_id=project_id)
        retrieval.snapshot(db, project["dataset"])
        return get_project(db, project_id)


@api.delete("/api/projects/{project_id}", dependencies=[Depends(auth.admin)])
def delete_project(project_id: int):
    """Permanently remove one archived record without erasing submission history."""
    with retrieval.LOCK, database.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        project = get_project(db, project_id)
        database.preserve_record_ids(db)
        # Retain the original approval/feedback and extracted submission evidence.
        db.execute("UPDATE submissions SET project_id=NULL WHERE project_id=?", (project_id,))
        db.execute("DELETE FROM relationships WHERE source=? OR target=?", (project_id, project_id))
        db.execute("DELETE FROM extensions WHERE project_id=?", (project_id,))
        db.execute("DELETE FROM keyword WHERE project_id=?", (project_id,))
        # Foreign keys cascade to source documents and indexed passages.
        db.execute("DELETE FROM projects WHERE id=?", (project_id,))
        db.execute("DELETE FROM vector_cache WHERE dataset=?", (project["dataset"],))
        retrieval.CACHE.pop(project["dataset"], None)
        return {"id": project_id, "deleted": True, "dataset": project["dataset"]}


@api.post("/api/search")
def search(request: SearchRequest):
    with database.connect() as db:
        scope = dict(request.filters)
        if isinstance(scope.get("department"), str):
            scope["department"] = normalize_branch(scope["department"])
        if isinstance(scope.get("subject"), str):
            scope["subject"] = normalize_subject(scope["subject"])
        results = retrieval.search(db, request.dataset, request.query, scope, request.mode, request.limit)
    digest = synthesis.collect(request.query, results, enhanced=request.enhanced)
    return {"results":results,"synthesis":digest,"engine":retrieval.ENGINE, "enhanced_available":bool(os.getenv("EPISTEME_LOCAL_SELECTOR") or (os.getenv("EPISTEME_LLM_URL") and os.getenv("EPISTEME_LLM_MODEL")))}


@api.get("/api/search/filters")
def filters(dataset: Dataset="demo"):
    with database.connect() as db:
        items = database.projects(db, dataset)
        keys = ("department","year","category","theme","technologies","supervisor","subject","semester")
        values = {k:set() for k in keys}
        for p in items:
            for key in keys:
                values[key].update(p[key] if key=="technologies" else [p[key]] if p[key] else [])
        values["department"].update(BRANCHES)
        values["subject"].update(SUBJECTS)
        values["semester"].update(SEMESTERS)
        return {key: sorted(entries) for key, entries in values.items()}


@api.get("/api/search/suggestions")
def suggestions(dataset: Dataset="demo", q: str=""):
    with database.connect() as db:
        return [p["title"] for p in database.projects(db, dataset) if q.casefold() in p["title"].casefold()][:8]


@api.post("/api/similarity/analyze")
def analyze(proposal: Proposal, user=Depends(auth.current_user)):
    if not proposal.title.strip() or len(" ".join([proposal.problem, proposal.abstract, proposal.objectives, proposal.methodology]).strip()) < 15:
        raise HTTPException(422, "Add a title and at least 15 characters describing the idea.")
    with database.connect() as db:
        if proposal.previous and get_report(db, proposal.previous, user)["dataset"] != proposal.dataset:
            raise HTTPException(422, "Revisions must use the same archive.")
        return workflows.analyze(db, proposal.dataset, proposal.model_dump(), thresholds(db), user["id"])


@api.get("/api/similarity/history")
def history(dataset: Dataset="demo", user=Depends(auth.current_user)):
    with database.connect() as db:
        return [{"id":r["id"],"title":r["proposal"]["title"],"created":r["created"],"previous":r["previous"],
                 "matches":len(r["results"])} for r in database.payloads(db,"reports") if r["dataset"]==dataset and (user["role"]!="student" or r["owner_id"]==user["id"])]


@api.get("/api/similarity/reports/{report_id}")
def report(report_id: int, user=Depends(auth.current_user)):
    with database.connect() as db:
        return get_report(db, report_id, user)


@api.get("/api/graph")
def graph(dataset: Dataset="demo"):
    with database.connect() as db:
        return analytics.graph(db, dataset)


@api.get("/api/graph/timeline")
def timeline(dataset: Dataset="demo"):
    return filters(dataset)["year"]


@api.get("/api/graph/neighborhood/{project_id}")
def neighborhood(project_id: int):
    with database.connect() as db:
        p = get_project(db, project_id)
        data = analytics.graph(db,p["dataset"])
        edges = [e for e in data["edges"] if project_id in (e["source"],e["target"])]
        ids = {project_id} | {e[k] for e in edges for k in ("source","target")}
        return {"nodes":[n for n in data["nodes"] if n["id"] in ids], "edges":edges}


@api.get("/api/analytics/overview")
def overview(dataset: Dataset="demo", department: str="", year: int | None=None, theme: str="", subject: str="", semester: int | None=Query(None, ge=1, le=8)):
    data = graph(dataset)
    data["nodes"] = [p for p in data["nodes"] if retrieval.matches(p, {"department":normalize_branch(department), "year":year, "theme":theme, "subject":normalize_subject(subject), "semester":semester})]
    ids = {p["id"] for p in data["nodes"]}
    data["edges"] = [e for e in data["edges"] if {e["source"],e["target"]} <= ids]
    summary = analytics.metrics(data["nodes"],data["edges"])
    return {**summary,"count":len(data["nodes"]),
            "cross_count":sum(sum(items.values()) for items in summary["connections"].values()),
            "recent":sorted(data["nodes"],key=lambda p:(p["created"],p["id"]),reverse=True)[:5]}


@api.get("/api/analytics/{group}")
def analytics_group(group: Literal["departments","themes","relationships"], dataset: Dataset="demo"):
    return overview(dataset)["connections" if group=="relationships" else group]


@api.get("/api/projects/{project_id}/extensions")
def suggestions_for_extensions(project_id: int):
    with database.connect() as db:
        return workflows.opportunities(db, get_project(db, project_id))


@api.get("/api/extensions")
def roadmaps(dataset: Dataset="demo", user=Depends(auth.current_user)):
    with database.connect() as db:
        ids = {p["id"] for p in database.projects(db,dataset)}
        return [item for item in database.payloads(db,"extensions") if item["project_id"] in ids and (item["owner_id"] == user["id"] or (item["owner_id"] is None and user["role"] in ("faculty","admin")))]


@api.post("/api/extensions/pdf")
def roadmap_pdf(roadmap: Roadmap):
    from html import escape
    from io import BytesIO
    import pymupdf
    with database.connect() as db:
        project = get_project(db, roadmap.project_id)
    def safe(value):
        return escape(str(value)).replace("\n", "<br>")
    fields = [("Identified limitation", roadmap.limitation), ("Proposed improvement", roadmap.proposal),
              ("Technical requirements", roadmap.requirements), ("Expected contribution", roadmap.expected),
              ("Validation plan", roadmap.validation)]
    html = "<p class='brand'>EPISTEME / EXTENSION STUDIO</p><h1>" + safe(roadmap.name) + "</h1>"
    html += "<p><b>Source project:</b> " + safe(project["title"]) + "<br>" + safe(project["department"]) + " · " + safe(project["subject"]) + " · " + safe(project["dataset"]) + " archive</p>"
    html += "<p>Research plan for review, not a claim of completed or validated research.</p>"
    for title, body in fields:
        html += "<h2>" + title + "</h2><p>" + safe(body or "Not specified") + "</p>"
    css = "body{font-family:sans-serif;font-size:11pt;color:#243c33;} h1{font-size:24pt;color:#183e32;} h2{font-size:14pt;color:#245742;} p{line-height:1.35;} .brand{font-size:10pt;color:#507a61;}"
    stream = BytesIO()
    writer = pymupdf.DocumentWriter(stream)
    story = pymupdf.Story(html=html, user_css=css)
    page = pymupdf.paper_rect("a4")
    rect = page + (48, 48, -48, -48)
    more = True
    while more:
        device = writer.begin_page(page)
        more, _ = story.place(rect)
        story.draw(device)
        writer.end_page()
    writer.close()
    return Response(stream.getvalue(), media_type="application/pdf",
                    headers={"Content-Disposition": "attachment; filename=extension-roadmap.pdf"})


@api.post("/api/extensions", status_code=201)
def save_roadmap(roadmap: Roadmap, user=Depends(auth.current_user)):
    with database.connect() as db:
        get_project(db, roadmap.project_id)
        key = db.execute("INSERT INTO extensions(project_id,payload,owner_id) VALUES(?,?,?)",
                         (roadmap.project_id, roadmap.model_dump_json(), user["id"])).lastrowid
        return {**roadmap.model_dump(),"id":key}


@api.patch("/api/extensions/{roadmap_id}")
def update_roadmap(roadmap_id: int, roadmap: Roadmap, user=Depends(auth.current_user)):
    with database.connect() as db:
        updated = db.execute("UPDATE extensions SET payload=? WHERE id=? AND project_id=? AND (owner_id=? OR (owner_id IS NULL AND ? IN ('faculty','admin')))",
                             (roadmap.model_dump_json(),roadmap_id,roadmap.project_id,user["id"],user["role"]))
        if not updated.rowcount:
            raise HTTPException(404,"Roadmap not found.")
        return {**roadmap.model_dump(),"id":roadmap_id}


@api.get("/api/research/studies")
def study():
    return research.STUDY


@api.get("/api/research/insights")
def insights():
    return research.INSIGHTS


@api.get("/api/research/entries", dependencies=[Depends(auth.staff)])
def research_entries():
    with database.connect() as db:
        return database.payloads(db,"research_entries")


@api.post("/api/research/{kind}", status_code=201, dependencies=[Depends(auth.staff)])
def research_entry(kind: Literal["interviews","observations"], entry: ResearchEntry):
    with database.connect() as db:
        key = db.execute("INSERT INTO research_entries(kind,payload) VALUES(?,?)",(kind,entry.model_dump_json())).lastrowid
        return {**entry.model_dump(),"kind":kind,"id":key}


@api.get("/api/faculty/reviews")
def reviews(report_id: int, user=Depends(auth.current_user)):
    with database.connect() as db:
        get_report(db,report_id,user)
        return database.payloads(db,"reviews","report_id",report_id)


@api.post("/api/faculty/reviews", dependencies=[Depends(auth.staff)])
def save_review(review: Review):
    with database.connect() as db:
        get_report(db,review.report_id)
        key = db.execute("INSERT INTO reviews(report_id,payload) VALUES(?,?)",(review.report_id,review.model_dump_json())).lastrowid
        return {**review.model_dump(),"id":key}


@api.post("/api/faculty/relationships", dependencies=[Depends(auth.staff)])
def relationship(request: Relationship):
    with database.connect() as db:
        a,b = get_project(db,request.source),get_project(db,request.target)
        if a["dataset"]!=b["dataset"] or a["id"]==b["id"]:
            raise HTTPException(422,"Choose two distinct projects in the same archive.")
        db.execute("INSERT OR REPLACE INTO relationships VALUES(?,?,?,?,1)",
                   (a["id"],b["id"],request.kind,request.evidence))
        return request.model_dump()


@api.post("/api/admin/import")
def bulk_import(files: list[UploadFile]=File(...), dataset: Dataset="institutional", user=Depends(auth.admin)):
    if len(files) > 60:
        raise HTTPException(422,"Upload up to 60 documents per batch.")
    return {"items":[import_one(file,dataset,user) for file in files]}


def import_one(file,dataset,user):
    try:
        draft = upload(file,user)
        return {"filename":file.filename,"draft":draft,"dataset":dataset}
    except HTTPException as exc:
        return {"filename":file.filename,"error":exc.detail}


@api.post("/api/admin/reindex", dependencies=[Depends(auth.admin)])
def reindex(dataset: Dataset="demo"):
    with retrieval.LOCK, database.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        with retrieval.LOCK:
            retrieval.CACHE.pop(dataset,None)
            db.execute("DELETE FROM vector_cache WHERE dataset=?", (dataset,))
            items, _, _ = retrieval.snapshot(db,dataset)
        return {"indexed":len(items),"engine":retrieval.ENGINE}


@api.get("/api/admin/health", dependencies=[Depends(auth.admin)])
def health(dataset: Dataset="demo"):
    with database.connect() as db:
        items = database.projects(db,dataset)
        by_title = {}
        for item in items:
            by_title.setdefault(item["title"].casefold(),[]).append(item["id"])
        return {"status":"ready","engine":retrieval.ENGINE,"count":len(items),
                "duplicates":[ids for ids in by_title.values() if len(ids)>1], "thresholds":thresholds(db)}


@api.put("/api/settings/thresholds", dependencies=[Depends(auth.admin)])
def save_thresholds(values: Thresholds):
    if values.medium >= values.high:
        raise HTTPException(422,"The high threshold must exceed the medium threshold.")
    with database.connect() as db:
        db.execute("INSERT OR REPLACE INTO settings VALUES('thresholds',?)", (values.model_dump_json(),))
        return values.model_dump()


app.include_router(api)

dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if (dist / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{page:path}", include_in_schema=False)
    def frontend(page: str):
        if page == "api" or page.startswith("api/"):
            raise HTTPException(404, "API route not found.")
        if page and "/" not in page and (dist / page).is_file():
            return FileResponse(dist / page, media_type=guess_type(page)[0])
        return FileResponse(dist / "index.html")
