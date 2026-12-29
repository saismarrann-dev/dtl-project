import json
import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

from .curriculum import normalize_branch, normalize_subject

PATH = Path(os.getenv("EPISTEME_DB", Path(__file__).resolve().parents[2] / "data" / "episteme.sqlite3"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE, role TEXT NOT NULL,
    salt BLOB NOT NULL, password_hash BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS sign_in_limits (
    source TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS submissions (
    id INTEGER PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
    metadata TEXT NOT NULL, draft_payload TEXT, original BLOB,
    status TEXT NOT NULL DEFAULT 'pending', comment TEXT NOT NULL DEFAULT '',
    project_id INTEGER REFERENCES projects(id), reviewer_id INTEGER REFERENCES accounts(id),
    created TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY, dataset TEXT NOT NULL, created TEXT DEFAULT CURRENT_TIMESTAMP,
    title TEXT NOT NULL, metadata TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS documents (
    id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    filename TEXT NOT NULL, original BLOB
);
CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
    location TEXT NOT NULL, section TEXT NOT NULL, text TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS keyword USING fts5(project_id UNINDEXED, title, content);
CREATE TABLE IF NOT EXISTS drafts (id TEXT PRIMARY KEY, payload TEXT, original BLOB);
CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY, payload TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS extensions (id INTEGER PRIMARY KEY, project_id INTEGER REFERENCES projects(id), payload TEXT);
CREATE TABLE IF NOT EXISTS relationships (
    source INTEGER REFERENCES projects(id), target INTEGER REFERENCES projects(id),
    kind TEXT NOT NULL, evidence TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(source,target,kind)
);
CREATE TABLE IF NOT EXISTS research_entries (id INTEGER PRIMARY KEY, kind TEXT, payload TEXT);
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, report_id INTEGER REFERENCES reports(id), payload TEXT);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS vector_cache (
    dataset TEXT PRIMARY KEY, fingerprint TEXT, matrix BLOB, state BLOB
);
"""


@contextmanager
def connect():
    PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def initialize():
    with connect() as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript(SCHEMA)
        db.execute("BEGIN IMMEDIATE")
        if "demo_sample" not in {row["name"] for row in db.execute("PRAGMA table_info(submissions)")}:
            db.execute("ALTER TABLE submissions ADD COLUMN demo_sample INTEGER NOT NULL DEFAULT 0")
        for table in ("drafts", "reports", "extensions"):
            if "owner_id" not in {row["name"] for row in db.execute(f"PRAGMA table_info({table})")}:
                db.execute(f"ALTER TABLE {table} ADD COLUMN owner_id INTEGER REFERENCES accounts(id)")


def unpack(row):
    if row is None:
        return None
    fields = dict(row)
    metadata = json.loads(fields.pop("metadata"))
    metadata["department"] = normalize_branch(metadata.get("department", "Unclassified"))
    metadata["subject"] = normalize_subject(metadata.get("subject", ""))
    return {"semester": None, **metadata, **fields}


def projects(db, dataset):
    return [unpack(row) for row in db.execute(
        "SELECT * FROM projects WHERE dataset=? ORDER BY id", (dataset,)
    )]


def next_record_id(db, table):
    # Retain a high-water mark after deletion so old links cannot point to a new record.
    if table not in ("projects", "documents"):
        raise ValueError("Unsupported ID sequence.")
    key = f"{table}-id-high-water"
    row = db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    maximum = db.execute(f"SELECT COALESCE(MAX(id),0) FROM {table}").fetchone()[0]
    identifier = max(maximum, int(row[0]) if row else 0) + 1
    db.execute("INSERT OR REPLACE INTO settings VALUES(?,?)", (key, str(identifier)))
    return identifier


def save_document(db, project_id, filename, original):
    identifier = next_record_id(db, "documents")
    db.execute("INSERT INTO documents(id,project_id,filename,original) VALUES(?,?,?,?)",
               (identifier, project_id, filename, original))
    return identifier


def preserve_record_ids(db):
    # Existing databases predate the sequence; capture current maxima before deleting.
    for table in ("projects", "documents"):
        key = f"{table}-id-high-water"
        maximum = db.execute(f"SELECT COALESCE(MAX(id),0) FROM {table}").fetchone()[0]
        row = db.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
        db.execute("INSERT OR REPLACE INTO settings VALUES(?,?)",
                   (key, str(max(maximum, int(row[0]) if row else 0))))


def save_project(db, metadata, dataset, chunks=None, filename=None, original=None, project_id=None):
    metadata = dict(metadata)
    if project_id is None:
        project_id = next_record_id(db, "projects")
        db.execute("INSERT INTO projects(id,dataset,title,metadata) VALUES(?,?,?,?)",
                   (project_id, dataset, metadata["title"], json.dumps(metadata)))
    else:
        db.execute("UPDATE projects SET title=?, metadata=? WHERE id=?",
                   (metadata["title"], json.dumps(metadata), project_id))
    if chunks is not None:
        document = save_document(db, project_id, filename, original)
        db.executemany("INSERT INTO chunks(project_id,document_id,location,section,text) VALUES(?,?,?,?,?)",
                       [(project_id, document, c["location"], c["section"], c["text"]) for c in chunks])
    db.execute("DELETE FROM keyword WHERE project_id=?", (project_id,))
    body = " ".join(row[0] for row in db.execute("SELECT text FROM chunks WHERE project_id=?", (project_id,)))
    searchable = " ".join(" ".join(v) if isinstance(v, list) else str(v) for v in metadata.values())
    db.execute("INSERT INTO keyword VALUES(?,?,?)", (project_id, metadata["title"], searchable + " " + body))
    return project_id


def payloads(db, table, field=None, value=None):
    # Table and column names are supplied by internal callers.
    query = f"SELECT * FROM {table}"
    rows = db.execute(query + f" WHERE {field}=? ORDER BY id DESC", (value,)) if field else db.execute(query + " ORDER BY id DESC")
    return [{**json.loads(row["payload"]), **{k: row[k] for k in row.keys() if k != "payload"}} for row in rows]
