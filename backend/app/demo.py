import os
from pathlib import Path

from .database import connect, save_project
from .ingestion import extract
from .demo_variants import PLANS

VERSION = "curriculum-archive-v5"


def records():
    catalog = Path(__file__).with_name("demo_catalog.txt")
    for index, line in enumerate(catalog.read_text().splitlines(), 1):
        branch, subject, topic, semester_values, title, tools, method, metric, settings = line.split("|")
        semesters = tuple(map(int, semester_values.split(",")))
        for variant, setting in enumerate(settings.split("; ")):
            semester = semesters[(index + variant) % len(semesters)]
            year = 2021 + (index + variant * 2) % 6
            category = subject if subject in ("Capstone", "Thesis", "Research Project") else "Experiential Learning"
            project_title = f"{title} — {setting[0].upper()}{setting[1:]}"
            plans = PLANS["Waste" if title == "Intelligent Waste Classification" else topic]
            focus, experiment, followup = plans[variant % len(plans)]
            text = f"""Title: {project_title}
Branch: {branch}
Subject: {subject}
Semester: {semester}
Topic: {topic}
Category: {category}
Academic year: {year}
Authors: Demo team {index:02d}.{variant + 1}
Technologies: {tools}
Abstract: This fictional {subject} study of {title.lower()} focuses on {setting}. Its research question is how to {focus}. It uses {tools}; the evaluation tracks {metric}.
Problem statement: In the context of {setting}, investigate how to {focus} without assuming that the reference approach works equally well under all conditions.
Objectives: Establish a reference for {setting}; {focus}; quantify {metric} and record failure cases.
Methodology: Reference approach: {method}. Specific experimental design: {experiment}. Compare {metric} against the reference under matched conditions.
Outcomes: The synthetic packet specifies a reproducible experimental design for {setting} and a reporting template for {metric}; it does not claim measured results.
Limitations: The proposed evaluation is restricted to {experiment}; it does not validate the follow-up intervention or establish real-world effectiveness.
Future scope: For {setting}, {followup}. Compare this intervention with the existing reference using {metric}, preserving the original test conditions and adding an independent validation set.
"""
            yield index, variant, f"demo-{index:02d}-{variant + 1:02d}.txt", text.encode()


def companions(m):
    header = f"{m['title']}\nSynthetic project · {m['department']} · Semester {m['semester']} · {m['subject']} · {m['theme']}\n"
    return {
        "abstract.txt": header + "\nAbstract: " + m["abstract"],
        "paper.md": "# " + header + "\n" + "\n\n".join(
            f"## {k.replace('_',' ').title()}\n{m[k]}" for k in
            ("abstract","problem","objectives","methodology","outcomes","limitations","future_scope")
        ) + "\n\n## Technologies\n" + ", ".join(m["technologies"]),
    }


def seed():
    if os.getenv("EPISTEME_NO_DEMO") == "1":
        return
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM settings WHERE key=?", (VERSION,)).fetchone():
            return
        existing = {(row[0],row[1]):row[2] for row in db.execute("""
            SELECT d.filename, p.title, p.id FROM documents d JOIN projects p ON p.id=d.project_id
            WHERE p.dataset='demo' AND d.filename LIKE 'demo-%.txt' AND p.title LIKE '% — %'
            AND json_extract(p.metadata,'$.authors[0]') LIKE 'Demo team %'""")}
        previous = None
        for index, variant, filename, original in records():
            record = extract(filename, original)
            reusable = existing.get((filename,record["metadata"]["title"]))
            if reusable is not None:
                db.execute("DELETE FROM documents WHERE project_id=?", (reusable,))
                db.execute("DELETE FROM chunks WHERE project_id=?", (reusable,))
            identifier = save_project(db, record["metadata"], "demo", record["chunks"], filename, original, reusable)
            for name, content in companions(record["metadata"]).items():
                db.execute("INSERT INTO documents(project_id,filename,original) VALUES(?,?,?)",
                           (identifier, filename[:-4]+"-"+name, content.encode()))
            if variant:
                db.execute("INSERT OR IGNORE INTO relationships VALUES(?,?,?,?,1)",
                           (identifier, previous, "EXTENDS",
                            "Synthetic follow-up with distinct evaluation conditions."))
            previous = identifier
        db.execute("UPDATE relationships SET evidence=? WHERE evidence=? AND kind='EXTENDS'",
                   ("Synthetic follow-up with distinct evaluation conditions.",
                    "Synthetic replication using the same evaluation protocol in a second setting."))
        db.execute("DELETE FROM vector_cache WHERE dataset='demo'")
        db.execute("INSERT INTO settings VALUES(?, '1')", (VERSION,))


if __name__ == "__main__":
    from .database import initialize
    initialize()
    seed()


def seed_submissions():
    """Populate the demo review queue once; never create fictional institutional records."""
    if os.getenv("EPISTEME_DEMO_LOGINS") != "1" or os.getenv("EPISTEME_NO_DEMO") == "1":
        return
    import json
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM settings WHERE key='demo-submissions-v1'").fetchone():
            return
        student = db.execute("SELECT id FROM accounts WHERE username='demo-student' AND role='student'").fetchone()
        faculty = db.execute("SELECT id FROM accounts WHERE username='demo-faculty' AND role='faculty'").fetchone()
        if not student or not faculty:
            return
        samples = db.execute("""SELECT p.id,p.metadata,d.filename,d.original
            FROM projects p JOIN documents d ON p.id=d.project_id
            WHERE p.dataset='demo' AND d.filename LIKE 'demo-%.txt'
            AND d.filename NOT LIKE '%-abstract.txt' ORDER BY p.id""").fetchall()
        if len(samples) < 12:
            return
        # Take examples from distinct parts of the catalog.
        for i,status in enumerate(["pending","approved","returned","rejected"]*3):
            row = samples[i*max(1,len(samples)//12)]
            raw = row["original"]
            if status != "approved":
                first,rest = raw.split(b"\n",1)
                raw = first + b" (submission trial)\n" + rest
            draft = extract(row["filename"],raw)
            feedback = {"pending":"","approved":"Clear baseline and reproducible method. Approved for the demo archive.",
                        "returned":"Please add comparison conditions and a validation table.",
                        "rejected":"The proposed scope overlaps a prior study. Submit a substantially revised idea."}[status]
            db.execute("""INSERT INTO submissions(account_id,metadata,draft_payload,original,status,comment,
                project_id,reviewer_id,demo_sample) VALUES(?,?,?,?,?,?,?,?,1)""",
                (student[0],json.dumps(draft["metadata"]),json.dumps(draft),raw if status=="pending" else None,
                status,feedback,row["id"] if status=="approved" else None,faculty[0] if status!="pending" else None))
        db.execute("INSERT INTO settings VALUES('demo-submissions-v1','1')")
