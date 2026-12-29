import json

from .retrieval import search, terms


def analyze(db, dataset, proposal, thresholds, owner_id=None):
    fields = ("title","problem","abstract","objectives","methodology","technologies","outcomes")
    query = "\n".join(", ".join(proposal[key]) if isinstance(proposal[key], list) else proposal[key] for key in fields)
    results = search(db, dataset, query, limit=8)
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
    if not limitation and not future:
        return []
    supported = excerpts.get("limitations")
    documented = supported and limitation and limitation.lower() in supported["text"].lower()
    return [{"category":"Research validation" if future else "Methodological improvement",
             "label":"Documented limitation" if documented else "Inferred opportunity",
             "contribution":project["outcomes"] or project["abstract"],
             "limitation":limitation or "The archive identifies future work without an explicit limitation.",
             "proposal":future or "Design a controlled follow-up to quantify the stated limitation.",
             "requirements":"Confirm dataset access, define a baseline, and document the collection protocol.",
             "expected":"Estimate how the proposed change affects the documented limitation.",
             "validation":"Repeat the existing protocol where possible, log deviations, and compare results with the baseline.",
             "evidence":list(excerpts.values())}]
