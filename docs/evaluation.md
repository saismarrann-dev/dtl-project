# Retrieval evaluation

Fourteen hand-written queries cover 11 domains and 398 synthetic records. Five cases restrict the eligible branch or subject. The evaluator checks exact title families before the em dash, rejects missing judgments and uses a disposable database. Direct family matches earn 2, related families earn 1 and other results earn 0. Only nDCG awards partial credit. Each row is a macro average at rank five.

| Retrieval mode | Precision@5 | Recall@5 | MRR@5 | nDCG@5 |
|---|---:|---:|---:|---:|
| Keyword | 0.7857 | 0.6667 | 0.8095 | 0.7849 |
| Archive LSA | 0.8143 | 0.7024 | 0.8321 | 0.8137 |
| Hybrid with LSA | 0.7857 | 0.6667 | 0.8095 | 0.7880 |
| MiniLM with FAISS | 0.9143 | 0.7798 | 0.9167 | 0.9219 |
| Hybrid with MiniLM | 0.8571 | 0.7262 | 0.9167 | 0.8714 |

[Offline results](retrieval-results.json) · [MiniLM results](minilm-results.json)

Run from backend with demo seeding enabled and EPISTEME_MODEL unset for the first command. Install requirements-semantic.txt before the second.

```sh
python -m app.evaluate --output ../docs/retrieval-results.json
EPISTEME_MODEL=sentence-transformers/all-MiniLM-L6-v2 python -m app.evaluate --output ../docs/minilm-results.json
```

Variants share templates and several queries use the curated vocabulary. These numbers describe this demo only. Some project families have fewer than five members. Faculty judgments on real submissions are needed before using scores for academic decisions.
