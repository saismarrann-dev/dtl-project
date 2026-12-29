import hashlib
import io
import json
import os
import re
from collections import Counter
from functools import lru_cache
from threading import RLock

import numpy as np

from .database import projects

STOP = set("a an and are as at be by did do does for from had has have how i in into is it its of on or our so than that the their them these this to using was were what when where which who will with would you your want build system project based previous college".split())
CONCEPTS = {
    "food_waste": ["food wastage", "food waste", "surplus meal", "surplus meals", "leftover food", "surplus food"],
    "redistribution": ["share meals", "redistribution", "donation", "food recovery", "donate meals"],
    "waste_sorting": ["waste segregation", "waste classification", "sorting rubbish", "sort trash", "classify refuse", "waste sorting"],
    "irrigation": ["water crops", "watering crops", "irrigation", "watering fields", "water scheduling"],
    "wireless_devices": ["internet of things", "iot", "wireless sensors", "sensor network", "connected devices"],
    "forecasting": ["predictive analytics", "forecast", "forecasting", "predict rainfall", "predicted demand"],
    "ledger": ["blockchain", "distributed ledger", "cryptocurrency", "bitcoin", "on-chain"],
    "transaction_trace": ["transaction tracing", "following fund flows", "track cryptocurrency transfers", "ledger attribution", "graph tracing"],
    "wearable_health": ["wearable health monitoring", "wearable health", "wristband", "wearable vitals", "body-worn sensors"],
    "energy_scheduling": ["energy-efficient process scheduling", "energy aware scheduling", "cpu scheduling", "task scheduling", "process scheduling"],
    "crack_monitoring": ["structural cracks", "concrete cracks", "fissure", "crack detection", "crack monitoring"],
    "air_quality": ["particulate matter", "fine particle pollution", "air pollution", "air quality"],
}
PHRASES = [(re.compile(r"(?<!\w)" + re.escape(alias) + r"(?!\w)"), tag)
           for tag, aliases in CONCEPTS.items() for alias in sorted(aliases, key=len, reverse=True)]
CONFIGURED_MODEL = os.getenv("EPISTEME_MODEL", "").strip()
ENGINE = CONFIGURED_MODEL or "Archive LSA + concept vocabulary"
LOCK = RLock()
CACHE = {}


def terms(value, concepts=True):
    value = value.lower()
    tags = []
    if concepts:
        for pattern, tag in PHRASES:
            if pattern.search(value):
                tags.extend([tag, tag])
    return tags + [word for word in re.findall(r"[^\W_]+", value) if word not in STOP and len(word) > 1]


def normalize(matrix):
    return matrix / np.maximum(np.linalg.norm(matrix, axis=-1, keepdims=True), 1e-10)


def pack(matrix):
    output = io.BytesIO()
    np.save(output, matrix, allow_pickle=False)
    return output.getvalue()


def unpack(blob):
    return np.load(io.BytesIO(blob), allow_pickle=False)


def project_text(project):
    fields = ["title", "abstract", "problem", "objectives", "methodology", "outcomes",
              "limitations", "future_scope", "theme", "technologies"]
    return " ".join(" ".join(project[f]) if isinstance(project.get(f), list) else project.get(f, "") for f in fields)


class VectorIndex:
    def __init__(self, matrix, state):
        self.matrix = matrix
        self.state = state
        self.model = None
        self.faiss = None
        if CONFIGURED_MODEL and len(matrix):
            import faiss
            self.faiss = faiss.IndexFlatIP(matrix.shape[1])
            self.faiss.add(matrix.astype(np.float32))

    def embed(self, query):
        if not len(self.matrix):
            return np.zeros(0)
        if CONFIGURED_MODEL:
            return query_embedding(query)
        words, idf, basis = self.state
        weighted = np.zeros(len(words))
        for term, count in Counter(terms(query)).items():
            if term in words:
                index = words[term]
                weighted[index] = (1 + np.log(count)) * idf[index]
        return normalize(weighted @ basis if basis.size else weighted)

    def scores(self, query, vector=None):
        vector = self.embed(query) if vector is None else vector
        if self.faiss is not None:
            scores, ids = self.faiss.search(vector[np.newaxis, :].astype(np.float32), len(self.matrix))
            result = np.zeros(len(self.matrix))
            result[ids[0]] = scores[0]
            return result
        return self.matrix @ vector


_MODEL = None


def transformer():
    global _MODEL
    if _MODEL is None:
        from sentence_transformers import SentenceTransformer
        import torch
        torch.set_num_threads(max(1, min(4, os.cpu_count() or 1)))
        _MODEL = SentenceTransformer(CONFIGURED_MODEL)
    return _MODEL


@lru_cache(maxsize=256)
def query_embedding(query):
    with LOCK:
        return transformer().encode([query], normalize_embeddings=True)[0]

def fit(texts):
    if not texts:
        return np.zeros((0, 0)), None
    if CONFIGURED_MODEL:
        return transformer().encode(texts, normalize_embeddings=True), None
    counts = [Counter(terms(text)) for text in texts]
    frequency = Counter(word for row in counts for word in row)
    vocabulary = {word: i for i, (word, _) in enumerate(frequency.most_common(8500))}
    matrix = np.zeros((len(texts), len(vocabulary)))
    for i, row in enumerate(counts):
        for word, count in row.items():
            if word in vocabulary:
                matrix[i, vocabulary[word]] = count
    idf = np.log((1 + len(texts)) / (1 + (matrix > 0).sum(axis=0))) + 1
    matrix = normalize(np.log1p(matrix) * idf)
    # A one-record LSA projection collapses any shared word into a perfect match.
    if len(texts) < 8:
        return matrix, (vocabulary, idf, np.empty((0,0)))
    eig, left = np.linalg.eigh(matrix @ matrix.T)
    chosen = np.flatnonzero(eig > 1e-9)[-min(112, len(texts)):]
    basis = matrix.T @ (left[:, chosen] / np.sqrt(eig[chosen]))
    return normalize(matrix @ basis), (vocabulary, idf, basis)


def read_archive(db, dataset):
    items = projects(db, dataset)
    chunks = {}
    if items:
        for row in db.execute("""SELECT chunks.*, documents.filename FROM chunks
             JOIN projects ON projects.id=chunks.project_id LEFT JOIN documents ON documents.id=chunks.document_id
             WHERE projects.dataset=? ORDER BY chunks.id""", (dataset,)):
            chunks.setdefault(row["project_id"], []).append(dict(row))
    return items, chunks

def snapshot(db, dataset):
    items, chunks = read_archive(db, dataset)
    material = [project_text(p) + " " + " ".join(c["text"] for c in chunks.get(p["id"], []))[:21000] for p in items]
    key_payload = [ENGINE, "lsa-v2", [p["id"] for p in items], material]
    fingerprint = hashlib.sha256(json.dumps(key_payload).encode()).hexdigest()
    with LOCK:
        current = CACHE.get(dataset)
        if current and current[0] == fingerprint:
            return items, chunks, current[1]
        previous = db.execute("SELECT * FROM vector_cache WHERE dataset=? AND fingerprint=?", (dataset, fingerprint)).fetchone()
        if previous:
            matrix = unpack(previous["matrix"])
            state = None
            if previous["state"]:
                with np.load(io.BytesIO(previous["state"]), allow_pickle=False) as data:
                    state = (json.loads(str(data["vocabulary"])), data["idf"], data["basis"])
        else:
            matrix, state = fit(material)
            blob = None
            if state:
                stream = io.BytesIO()
                np.savez_compressed(stream, vocabulary=json.dumps(state[0]), idf=state[1], basis=state[2])
                blob = stream.getvalue()
            db.execute("INSERT OR REPLACE INTO vector_cache VALUES(?,?,?,?)", (dataset, fingerprint, pack(matrix), blob))
        index = VectorIndex(matrix, state)
        CACHE[dataset] = (fingerprint, index)
        return items, chunks, index


def matches(project, filters):
    return all(str(value).lower() in [str(item).lower() for item in (
        project.get(key, []) if key == "technologies" else [project.get(key)]
    )] for key, value in filters.items() if value not in ("", None))


def evidence(query, project, chunks):
    wanted = set(terms(query))
    source = chunks or [{"section":"abstract", "location":"Metadata · Abstract", "text":project["abstract"], "filename":None}]
    scored = sorted(source, key=lambda c: (len(wanted & set(terms(c["text"]))),
                    c["section"] in {"abstract", "methodology", "objectives", "future_scope", "limitations"}), reverse=True)
    return [{**c, "text":c["text"][:540]} for c in scored if c["text"]][:3]


def search(db, dataset, query, filters=None, mode="hybrid", limit=16, trace=None):
    if mode == "keyword" or not query.strip():
        items, chunks = read_archive(db, dataset)
        index = None
    else:
        items, chunks, index = snapshot(db, dataset)
    allowed = {p["id"] for p in items if matches(p, filters or {})}
    if not query.strip():
        return [{"project":p, "evidence":[], "score":None, "semantic":None, "concepts":[]} for p in items if p["id"] in allowed][:limit]
    tokens = list(dict.fromkeys(terms(query, concepts=False)))[:55]
    lexical = []
    lexical_scores = {}
    if tokens:
        match = " OR ".join(f'"{token}"' for token in tokens)
        for row in db.execute(
            "SELECT project_id, bm25(keyword,0,4,1) FROM keyword WHERE keyword MATCH ? ORDER BY bm25(keyword,0,4,1),project_id", (match,)
        ):
            if int(row[0]) in allowed:
                lexical.append(int(row[0]))
                lexical_scores[int(row[0])] = float(row[1])
    vector = index.embed(query) if trace is not None and index is not None and items else None
    values = index.scores(query, vector) if items and index is not None else np.zeros(len(items))
    by_score = {p["id"]: float(values[i]) for i, p in enumerate(items) if p["id"] in allowed}
    semantic = sorted((i for i in by_score if by_score[i] > .055), key=lambda i: (-by_score[i], i))
    rank = {}
    for route in ([lexical] if mode == "keyword" else [semantic] if mode == "semantic" else [lexical, semantic]):
        for position, project_id in enumerate(route, 1):
            rank[project_id] = rank.get(project_id, 0) + 1 / (24 + position)
    mapping = {p["id"]: p for p in items}
    result = []
    for project_id in sorted(rank, key=lambda i: (-rank[i], -by_score[i], i))[:limit]:
        project = mapping[project_id]
        shared = set(terms(query)) & set(terms(project_text(project)))
        result.append({"project":project, "score":round(rank[project_id], 5),
                       "semantic":round(by_score[project_id], 4) if index is not None else None,
                       "concepts":[word.replace("_", " ") for word in sorted(shared, key=lambda word: ("_" not in word, word))[:10]],
                       "evidence":evidence(query, project, chunks.get(project_id))})
    if trace is not None:
        lr = {id: pos for pos, id in enumerate(lexical, 1)}
        sr = {id: pos for pos, id in enumerate(semantic, 1)}
        def summary(id):
            return {"id": id, "title": mapping[id]["title"], "lexical_rank": lr.get(id),
                    "semantic_rank": sr.get(id), "bm25": lexical_scores.get(id),
                    "cosine": by_score[id], "rrf": rank.get(id, 0)}
        posting_samples = []
        for token in tokens[:6]:
            ids = [int(row[0]) for row in db.execute("SELECT project_id FROM keyword WHERE keyword MATCH ? ORDER BY project_id", (f'"{token}"',)) if int(row[0]) in allowed]
            posting_samples.append({"term": token, "count": len(ids), "ids": ids[:10]})
        trace.update({"archive_count":len(allowed), "tokens":tokens, "term_counts":dict(Counter(terms(query)).most_common(20)),
                      "postings":posting_samples, "lexical_count":len(lexical), "semantic_count":len(semantic),
                      "lexical": [summary(id) for id in lexical[:8]], "semantic": [summary(id) for id in semantic[:8]],
                      "fused": [summary(r["project"]["id"]) for r in result], "rrf_k":24, "semantic_cutoff":.055,
                      "vector_preview":vector[:24].tolist() if vector is not None else [],
                      "matrix_shape":list(index.matrix.shape) if index is not None else [0,0],
                      "vector_engine":"transformer + FAISS IndexFlatIP" if index is not None and index.faiss is not None else "TF-IDF + LSA / NumPy",
                      "vocabulary_size":len(index.state[0]) if index is not None and index.state is not None else None})
    return result
