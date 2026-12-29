"""Opt-in, synthetic institutional proposals for the LOCAL --demo database only."""
import argparse
import json
import secrets
import sqlite3
from datetime import datetime
from pathlib import Path

from . import auth, database, ingestion

VERSION = "institutional-review-examples-v1"
STUDENTS = ("demo-student", "demo-student-2", "demo-student-3")
DEMO_DB = Path(__file__).resolve().parents[2] / "data" / "demo.sqlite3"

# Student, semester, subject, theme, title, technologies, problem, method,
# planned evaluation, decision, illustrative faculty feedback.
PROPOSALS = [
    (0, 3, "DSA", "Algorithms & Systems", "Campus Shuttle Route Optimizer", "C++, Dijkstra, adjacency list",
     "Students need walking and shuttle routes that adapt to temporary campus path closures.",
     "Represent stops as a weighted adjacency list; compare Dijkstra and BFS on distance and transfer costs.",
     "Measure route cost and runtime on 40 scripted origin-destination queries.",
     "approved", "Suitable algorithmic scope. The weighted graph and BFS baseline make the evaluation reproducible; report disconnected routes as well."),
    (0, 3, "DTL", "Accessibility", "Accessible Laboratory Equipment Finder", "React, SQLite, Figma",
     "New students struggle to locate accessible lab equipment and operating instructions.",
     "Interview volunteers, prototype an accessible searchable equipment directory and test with fictional inventory.",
     "Compare task completion time and keyboard-only navigation against a static directory.",
     "approved", "Approved: the user problem is specific and the usability comparison is measurable. Obtain consent for interviews and anonymize responses."),
    (0, 4, "Main EL", "Sustainability", "Smart Water Tank Leak Detector", "ESP32, flow sensor, Python",
     "Small leaks in hostel water lines may remain unnoticed between manual readings.",
     "Build a bench-scale recirculating water loop with two flow sensors and a rolling differential threshold.",
     "Measure detection delay, false alarms and calibration error for controlled leak rates.",
     "approved", "The controlled test rig and false-alarm metric are appropriate. Calibrate both sensors and document flow uncertainty before testing."),
    (0, 3, "DSA", "Algorithms & Systems", "Campus Shortest Path Finder", "C++, Dijkstra",
     "Students want the shortest path across campus.",
     "Model campus stops as weighted edges and implement Dijkstra for route selection.",
     "Display shortest paths for a few example inputs without a comparison.",
     "rejected", "Substantial duplication of Campus Shuttle Route Optimizer: the graph model and shortest-path method are unchanged. Propose a distinct contribution such as time-dependent congestion or accessibility constraints and a new baseline."),
    (0, 3, "ADLD", "Circuits & Embedded", "Automatic Classroom Attendance Counter", "Verilog, IR sensor, FPGA",
     "Manual counting of classroom occupancy is inconvenient.",
     "Increment a counter whenever a single doorway IR beam is interrupted.",
     "Show the counter increasing when a person crosses the doorway.",
     "rejected", "A single beam cannot distinguish entry from exit or simultaneous crossings. The stated occupancy objective cannot be met by the proposed circuit; redesign with direction sensing and a reset/error protocol."),
    (0, 4, "Main EL", "Environmental Sensing", "Low-Cost Indoor CO2 Trend Monitor", "ESP32, NDIR sensor, MQTT",
     "Crowded rooms lack an easy way to observe ventilation trends.",
     "Log calibrated CO2 sensor readings locally and compare trends during controlled ventilation changes.",
     "Measure repeatability, data loss and response time; do not infer medical or safety outcomes.",
     "pending", ""),
    (1, 4, "Python PBL", "Data Analytics", "Canteen Food Demand Forecaster", "Python, pandas, scikit-learn",
     "Overproduction of canteen meals may cause avoidable food waste.",
     "Compare moving-average, weekday-median and regression forecasts using synthetic daily meal counts.",
     "Use chronological train/test splits and compare MAE and surplus-meal estimates.",
     "approved", "Approved with a strong evaluation plan. Preserve chronological splits and analyze festival or exam-day prediction errors separately."),
    (1, 4, "Main EL", "Assistive Technology", "Offline Gesture-to-Text Communication Aid", "MediaPipe, Python, OpenCV",
     "Some users need a simple way to communicate a limited set of predefined gestures offline.",
     "Capture consented gestures, train a lightweight classifier and display confidence-aware text labels.",
     "Evaluate macro F1 on held-out participants and report confusion between gestures.",
     "approved", "The bounded vocabulary, offline requirement and participant-held-out evaluation are appropriate. Do not claim general sign-language translation."),
    (1, 4, "DTL", "Human-Centered Design", "QueueSense Campus Service Kiosk", "Figma, React, SQLite",
     "Students cannot estimate waiting times at busy administrative counters.",
     "Prototype anonymous token issuance and compare estimated waits with manually timed mock service queues.",
     "Measure wait-time error and usability with consenting participants.",
     "approved", "The prototype addresses a clear student need. Retain anonymous tokens and test estimates under a range of service rates."),
    (1, 4, "Python PBL", "Computer Vision", "Universal Emotion Recognition from Faces", "Python, CNN, OpenCV",
     "The proposal aims to infer students' internal emotional states in classrooms from facial images.",
     "Train an image classifier and interpret its predicted labels as a person's true emotions.",
     "Report accuracy on a downloaded dataset with no participant consent or independent validation plan.",
     "rejected", "Facial expressions alone cannot establish internal emotions, and the proposed classroom use raises consent and validity concerns. Reframe toward voluntary, non-sensitive expression classification with documented dataset permissions and limitations."),
    (1, 4, "DTL", "Data Analytics", "AI Daily Meal Quantity Predictor", "Python, pandas",
     "Canteen managers want a daily estimate of meals to prepare.",
     "Use previous daily meal counts to fit a moving average for the next day.",
     "Report prediction error without temporal holdout or a novel comparison.",
     "rejected", "The proposed work repeats Canteen Food Demand Forecaster with a narrower method and no new evaluation. Investigate a distinct constraint, such as uncertainty-aware purchasing, and compare against that project's baseline."),
    (1, 4, "Main EL", "Sustainability", "Solar Panel Dust Detection Prototype", "Python, photodiode, ESP32",
     "Dust buildup may reduce the output of small solar installations.",
     "Use a paired clean reference cell and controlled dust coverage to estimate relative output changes.",
     "Measure sensitivity across coverage and light conditions on a small test fixture.",
     "pending", ""),
    (2, 5, "Main EL", "Embedded Systems", "Battery Cell Temperature Mapping", "ESP32, DS18B20, Python",
     "Sparse temperature readings can hide thermal gradients across battery enclosures.",
     "Use a low-voltage thermal dummy fixture with distributed temperature sensors; compare sampling layouts.",
     "Measure peak-location error and sampling latency across controlled heat-source positions.",
     "approved", "Approved for a non-energized thermal dummy fixture. The spatial-error metric is useful; no live battery abuse testing is included."),
    (2, 5, "Research Project", "IoT & Edge Computing", "Vibration-Based Machine Condition Monitoring", "ESP32, FFT, Python",
     "Low-cost vibration sensing may support detection of abnormal operating conditions on small bench motors.",
     "Extract frequency-domain peaks and RMS features; compare threshold detection with a lightweight classifier.",
     "Use held-out operating speeds to report precision, recall and false alarms.",
     "approved", "Clear research comparison and leakage-resistant test design. Use guarded bench equipment and state the limits of fault labeling."),
    (2, 5, "Main EL", "Communication Systems", "Offline Mesh Emergency Message Relay", "BLE, ESP32, Python",
     "Local messages may need to traverse several nodes when a network uplink is unavailable.",
     "Build a three-node lab relay with message IDs, bounded hop count and duplicate suppression.",
     "Measure delivery ratio, latency and duplicate rate under scripted node disconnections.",
     "approved", "The controlled relay experiment is feasible and measurable. Treat it as a laboratory prototype, not a guaranteed emergency communication service."),
    (2, 5, "Main EL", "Embedded Systems", "Perpetual Energy Generator Prototype", "DC motor, generator",
     "The project claims a motor-generator loop can produce extra energy indefinitely.",
     "Couple a motor to a generator and use the generated power to drive the same motor without an external supply.",
     "Demonstrate continuous operation with no input energy or loss accounting.",
     "rejected", "The central premise violates energy conservation. Reframe the project as energy recovery and quantify external input, electrical output, losses and measurement uncertainty."),
    (2, 5, "Research Project", "IoT & Edge Computing", "Motor Fault Detection Using RMS", "ESP32, Python",
     "Identify vibration changes from a small bench motor.",
     "Compute RMS acceleration and mark readings above an empirically chosen threshold.",
     "Test on the same motor and speed used to select the threshold.",
     "rejected", "This is a subset of Vibration-Based Machine Condition Monitoring, and testing on calibration conditions risks overfitting. A new study needs an independent validation protocol and a distinct contribution."),
    (2, 5, "Main EL", "Communication Systems", "Adaptive Packet Scheduling for Sensor Nodes", "ESP32, MQTT, Python",
     "Periodic sensor transmissions may congest constrained local networks.",
     "Compare round-robin against priority-queue scheduling on simulated traffic and a small bench network.",
     "Measure packet latency, fairness, packet loss and queue occupancy for mixed sensor loads.",
     "pending", ""),
]


def seed_examples():
    """Add exactly one batch. Caller must explicitly select a local demo database."""
    with database.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM settings WHERE key=?", (VERSION,)).fetchone():
            return False
        accounts = {}
        for name, role in [(s, "student") for s in STUDENTS] + [("demo-faculty", "faculty")]:
            row = db.execute("SELECT id,role FROM accounts WHERE username=?", (name,)).fetchone()
            if row:
                if row["role"] != role:
                    raise ValueError(f"Account {name} exists with a different role; no fixtures were added.")
                accounts[name] = row["id"]
            else:
                salt = secrets.token_bytes(16)
                password = "Episteme-student-2026" if role == "student" else "Episteme-faculty-2026"
                accounts[name] = db.execute("INSERT INTO accounts(username,role,salt,password_hash) VALUES(?,?,?,?)",
                    (name, role, salt, auth.password_hash(password, salt))).lastrowid
        for i, row in enumerate(PROPOSALS, 1):
            student, sem, subject, theme, title, tech, problem, method, evaluation, status, feedback = row
            branch = ("CSE", "CI", "ECE")[student]
            category = "Research Project" if subject == "Research Project" else "Experiential Learning"
            raw = f"""Title: {title} [Demo]
Branch: {branch}
Semester: {sem}
Subject: {subject}
Category: {category}
Topic: {theme}
Academic year: 2026
Authors: Demo Student {student + 1}
Technologies: {tech}
Abstract: Synthetic demonstration proposal. {problem} Proposed approach: {method}
Problem statement: {problem}
Objectives: {evaluation}
Methodology: {method}
Outcomes: Planned evaluation only. {evaluation} No experimental results are claimed.
Limitations: Proposal-stage work; feasibility and reproducibility have not yet been established.
Future scope: Review the pilot evaluation and revise the method in response to documented limitations.
""".encode()
            filename = f"institutional-demo-proposal-{i:02d}.txt"
            draft = ingestion.extract(filename, raw)
            metadata = draft["metadata"]
            project_id = None
            if status == "approved":
                project_id = database.save_project(db, metadata, "institutional", draft["chunks"], filename, raw)
            db.execute("""INSERT INTO submissions(account_id,metadata,draft_payload,original,status,comment,
                project_id,reviewer_id,demo_sample) VALUES(?,?,?,?,?,?,?,?,0)""",
                (accounts[STUDENTS[student]], json.dumps(metadata), json.dumps(draft),
                 raw if status == "pending" else None, status,
                 f"Illustrative faculty feedback: {feedback}" if feedback else "",
                 project_id, accounts["demo-faculty"] if status != "pending" else None))
        db.execute("DELETE FROM vector_cache WHERE dataset='institutional'")
        db.execute("INSERT INTO settings VALUES(?, '1')", (VERSION,))
        return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--confirm-demo", action="store_true", help="Explicitly add labeled fictional institutional records to the local demo database.")
    args = parser.parse_args()
    if not args.confirm_demo:
        parser.error("Pass --confirm-demo to insert synthetic institutional proposals.")
    if not DEMO_DB.is_file():
        parser.error("Start the website with --demo once to create data/demo.sqlite3, then stop it.")
    database.PATH = DEMO_DB
    # Never replace or delete the active archive. Take a consistent SQLite backup first.
    backup = DEMO_DB.with_name(f"demo.sqlite3.before-examples-{datetime.now():%Y%m%d-%H%M%S-%f}")
    with sqlite3.connect(DEMO_DB) as source, sqlite3.connect(backup) as destination:
        source.backup(destination)
    database.initialize()
    added = seed_examples()
    print(f"Database backup: {backup}")
    print("Added 18 labeled proposals: 9 approved, 6 rejected, 3 pending." if added
          else "Example proposals were already installed; no duplicates added.")


if __name__ == "__main__":
    main()
