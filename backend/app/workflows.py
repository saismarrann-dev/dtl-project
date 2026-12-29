import json

from .retrieval import search, terms


def analyze(db, dataset, proposal, thresholds, owner_id=None):
    fields = ("title","problem","abstract","objectives","methodology","technologies","outcomes")
    query = "\n".join(", ".join(proposal[key]) if isinstance(proposal[key], list) else proposal[key] for key in fields)
    results = search(db, dataset, query, limit=24)
    for result in results:
        archived = result["project"]
        score = result["semantic"]
        result["assessment"] = ("Substantial overlap requiring review" if score >= thresholds["high"]
                                else "Some conceptual overlap" if score >= thresholds["medium"]
                                else "Low apparent overlap")
        result["shared_technology"] = [t for t in archived["technologies"] if t.casefold() in {p.casefold() for p in proposal["technologies"]}]
        result["objectives_shared"] = sorted(set(terms(proposal["objectives"])) & set(terms(archived["objectives"])))
        result["methods_shared"] = sorted(set(terms(proposal["methodology"])) & set(terms(archived["methodology"])))
        result["proposal_only"] = sorted(set(terms(proposal["methodology"]+" "+proposal["objectives"]+" "+" ".join(proposal["technologies"])))
                                       - set(terms(archived["methodology"]+" "+archived["objectives"]+" "+" ".join(archived["technologies"]))))[:12]
        result["archive_only"] = sorted(set(terms(archived["methodology"]+" "+archived["objectives"])) - set(terms(proposal["methodology"]+" "+proposal["objectives"])))[:12]
    report = {"archive_count":db.execute("SELECT COUNT(*) FROM projects WHERE dataset=?", (dataset,)).fetchone()[0],
              "dataset":dataset, "proposal":proposal, "results":results, "thresholds":thresholds,
              "previous":proposal.get("previous")}
    report["id"] = db.execute("INSERT INTO reports(payload,owner_id) VALUES(?,?)", (json.dumps(report), owner_id)).lastrowid
    return report


def opportunities(db, project):
    excerpts = {row["section"]:dict(row) for row in db.execute(
        """SELECT chunks.section, chunks.text, chunks.location, documents.filename FROM chunks
        JOIN documents ON documents.id=chunks.document_id
        WHERE chunks.project_id=? AND chunks.section IN ('limitations','future_scope') ORDER BY chunks.id DESC""",
        (project["id"],)
    )}
    limitation = project["limitations"]
    future = project["future_scope"]
    if not limitation and not future and not (project["methodology"] or project["abstract"]):
        return []
    supported = excerpts.get("limitations")
    documented = supported and limitation and limitation.lower() in supported["text"].lower()
    baseline = project["methodology"] or project["abstract"]
    tech = ", ".join(project["technologies"]) or "the source project’s documented tools"
    return [{"category":"Research validation" if future else "Methodological improvement",
             "label":"Documented limitation" if documented else "Inferred opportunity",
             "contribution":project["outcomes"] or project["abstract"],
             "limitation":limitation or "No explicit limitation is recorded. Verify a reproducible baseline before treating any gap as established.",
             "proposal":future or "Reproduce the documented approach, then design a controlled follow-up to test an explicitly agreed gap.",
             "requirements":f"Reuse or reproduce the source tools: {tech}. Secure the required data or test fixtures. Baseline protocol: {baseline[:1800]} Confirm access and resources with the supervisor.",
             "expected":f"A reproducible comparison for {project['title']}, documenting whether the proposed intervention addresses the stated gap. Deliver the baseline and revised artifacts, raw observations, and a discussion of negative as well as positive findings.",
             "validation":f"1. Reproduce the source procedure and record its evaluation measures. 2. Implement only the proposed change; keep other conditions matched. 3. Repeat on independent samples or conditions. 4. Compare results and failure cases with the baseline; do not claim improvements before measurement. Source outcome context: {(project['outcomes'] or 'No recorded outcomes; establish baseline measurements first.')[:1000]}",
             "evidence":list(excerpts.values())}]
