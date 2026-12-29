import os
from pathlib import Path

from .database import connect, save_project
from .ingestion import extract

VERSION = "curriculum-archive-v3"


def records():
    catalog = Path(__file__).with_name("demo_catalog.txt")
    for index, line in enumerate(catalog.read_text().splitlines(), 1):
        branch, subject, topic, semester_values, title, tools, method, metric, settings = line.split("|")
        semesters = tuple(map(int, semester_values.split(",")))
        for variant, setting in enumerate(settings.split("; ")):
            semester = semesters[(index + variant) % len(semesters)]
            year = 2021 + (index + variant * 2) % 6
            category = subject if subject in ("Capstone", "Thesis") else "Experiential Learning"
            project_title = f"{title} — {setting[0].upper()}{setting[1:]}"
            text = f"""Title: {project_title}
Branch: {branch}
Subject: {subject}
Semester: {semester}
Topic: {topic}
Category: {category}
Academic year: {year}
Authors: Demo team {index:02d}.{variant + 1}
Technologies: {tools}
Abstract: This synthetic {subject} project uses {method} in a demonstration focused on {setting}. The evaluation tracks {metric}.
Problem statement: Assess whether {title.lower()} can be evaluated consistently for {setting} using a reproducible reference case.
Objectives: Build a benchmark for {setting}, identify repeatable comparison conditions, and measure {metric}.
Methodology: Apply {method}. Keep a baseline run for {setting}, record the test conditions, and compare {metric} against the baseline.
Outcomes: The fictional project packet contains a baseline protocol for {setting} and a comparison sheet for {metric}.
Limitations: The protocol represents one demonstration setting and does not establish field performance for {setting}.
Future scope: Repeat the comparison in a second setting and report how changes in test conditions affect {metric}.
"""
            yield index, variant, f"demo-{index:02d}-{variant + 1:02d}.txt", text.encode()


def seed():
    if os.getenv("EPISTEME_NO_DEMO") == "1":
        return
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM settings WHERE key=?", (VERSION,)).fetchone():
            return
        existing = iter(row[0] for row in db.execute("SELECT id FROM projects WHERE dataset='demo' ORDER BY id"))
        db.execute("""DELETE FROM relationships
            WHERE evidence = 'Explicit relationship in the synthetic demonstration scenario.'
              AND source IN (SELECT id FROM projects WHERE dataset='demo')""")
        previous = None
        for index, variant, filename, original in records():
            record = extract(filename, original)
            reusable = next(existing, None)
            if reusable is not None:
                db.execute("DELETE FROM documents WHERE project_id=?", (reusable,))
                db.execute("DELETE FROM chunks WHERE project_id=?", (reusable,))
            identifier = save_project(db, record["metadata"], "demo", record["chunks"], filename, original, reusable)
            if variant:
                db.execute("INSERT OR IGNORE INTO relationships VALUES(?,?,?,?,1)",
                           (identifier, previous, "EXTENDS",
                            "Synthetic replication using the same evaluation protocol in a second setting."))
            previous = identifier
        db.execute("DELETE FROM vector_cache WHERE dataset='demo'")
        db.execute("INSERT INTO settings VALUES(?, '1')", (VERSION,))


if __name__ == "__main__":
    from .database import initialize
    initialize()
    seed()
