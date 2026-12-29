from collections import Counter, defaultdict

import numpy as np
from .retrieval import snapshot


def graph(db, dataset):
    items, _, index = snapshot(db, dataset)
    if not items:
        return {"nodes": [], "edges": []}
    vectors = index.matrix
    similarity = vectors @ vectors.T
    ids = {p["id"] for p in items}
    edges = {}
    clusters = list(range(len(items)))

    def root(i):
        while clusters[i] != i:
            i = clusters[i]
        return i

    def add(a, b, kind, detail, score=None, verified=False):
        key = (min(a,b), max(a,b), kind)
        edges[key] = {"source":a, "target":b, "kind":kind, "evidence":detail, "score":score, "verified":bool(verified)}

    for i, project in enumerate(items):
        p = project["id"]
        ranked = sorted(range(len(items)), key=lambda j: (-similarity[i,j], j))
        cross_branch = next((j for j in ranked if items[j]["department"] != project["department"]), None)
        neighbors = ranked[:8]
        if cross_branch is not None and cross_branch not in neighbors:
            neighbors.append(cross_branch)
        for j in neighbors:
            other = items[j]
            same_branch = project["department"] == other["department"]
            same_topic = project["theme"] == other["theme"] != "Unclassified"
            threshold = .35 if not same_branch and same_topic else .42
            if j == i or similarity[i,j] < threshold:
                continue
            score = round(float(similarity[i,j]), 4)
            if score > .68:
                clusters[root(j)] = root(i)
            kind = "SEMANTICALLY_SIMILAR" if same_branch else "CROSS_DEPARTMENT_RELATED"
            if (min(p, other["id"]), max(p, other["id"]), kind) not in edges:
                add(p, other["id"], kind, "Computed from project document vectors.", score)
        # Metadata links are independent of vector thresholds. Keep a bounded
        # nearest-neighbor sample per node to avoid a dense all-pairs graph.
        same_theme = [j for j in ranked if j != i and project["theme"] != "Unclassified"
                      and project["theme"] == items[j]["theme"]]
        for j in same_theme[:4]:
            add(p, items[j]["id"], "SHARES_RESEARCH_THEME", f"Both projects are tagged {project['theme']}.")
        tech = {t.strip().casefold():t for t in project["technologies"] if t.strip()}
        linked = 0
        for j in ranked:
            if j == i:
                continue
            common = sorted(set(tech) & {t.strip().casefold() for t in items[j]["technologies"]})
            if common:
                add(p, items[j]["id"], "SHARES_TECHNOLOGY", "Shared technologies: " + ", ".join(tech[t] for t in common))
                linked += 1
                if linked == 4:
                    break
    for row in db.execute("SELECT * FROM relationships"):
        if {row["source"], row["target"]} <= ids:
            add(row["source"], row["target"], row["kind"], row["evidence"], verified=row["verified"])
    centered = vectors - vectors.mean(axis=0)
    if centered.size:
        left, singular, _ = np.linalg.svd(centered, full_matrices=False)
        coordinates = left[:, :3] * singular[:3]
    else:
        coordinates = np.empty((len(items), 0))
    coordinates = np.pad(coordinates, ((0,0),(0,3-coordinates.shape[1])))
    for column in range(3):
        strongest = np.argmax(np.abs(coordinates[:, column]))
        coordinates[:, column] *= 1 if coordinates[strongest, column] >= 0 else -1
    coordinates = coordinates / max(float(np.abs(coordinates).max()), .000001)
    degree = Counter(endpoint for edge in edges.values() for endpoint in (edge["source"], edge["target"]))
    nodes = []
    for i, point in enumerate(coordinates):
        project = items[i]
        nodes.append({**{k:project[k] for k in ("id","title","department","year","theme","category","technologies","created","subject","semester")},
                      "coordinates":point.round(5).tolist(),"degree":degree[project["id"]],"cluster":root(i)+1})
    return {"nodes":nodes, "edges":list(edges.values())}


def grouped(items, key):
    return dict(Counter(str(p[key] or "Unspecified") for p in items))


def metrics(items, edges):
    years = grouped(items, "year")
    known = {k:v for k,v in years.items() if k.isdigit()}
    technology_years = defaultdict(Counter)
    theme_years = defaultdict(Counter)
    department_technologies = defaultdict(Counter)
    for project in items:
        year = str(project["year"] or "Unspecified")
        theme_years[year][project["theme"]] += 1
        for technology in project["technologies"]:
            technology_years[year][technology] += 1
            department_technologies[project["department"]][technology] += 1
    connections = defaultdict(Counter)
    scores = Counter()
    by_id = {p["id"]:p for p in items}
    lineage = []
    for edge in edges:
        a, b = by_id[edge["source"]], by_id[edge["target"]]
        if edge["kind"] == "CROSS_DEPARTMENT_RELATED":
            first, second = sorted((a["department"], b["department"]))
            connections[first][second] += 1
        if edge["score"] is not None:
            lower = min(9, int(edge["score"] * 10))
            scores[f"{lower/10:.1f}–{(lower+1)/10:.1f}"] += 1
        if edge["kind"] == "EXTENDS" and edge["verified"]:
            lineage.append({"from": b["title"], "to": a["title"], "year": a["year"]})
    growth = {}
    total = 0
    for year, count in sorted(known.items()):
        total += count
        growth[year] = total
    return {"departments":grouped(items,"department"),"years":years,"themes":grouped(items,"theme"),
            "technology_years":technology_years,"theme_years":theme_years,"department_technologies":department_technologies,
            "connections":connections,"scores":dict(sorted(scores.items())),"lineage":lineage,"growth":growth,
            "activity":dict(Counter(p["created"][:10] for p in items)), "clusters":grouped(items,"cluster")}
