# Retrieval evaluation

The provided benchmark runs 10 hand-designed synthetic query cases over the demo corpus and compares keyword, semantic and hybrid retrieval at K=5. Cases include paraphrases and filters targeting a different department. Direct topic-family matches receive relevance grade 2, adjacent topic families receive grade 1, and other records receive grade 0. Precision, recall, and reciprocal rank use direct matches. nDCG uses both direct and partial relevance.

| Retrieval mode | Precision@5 | Recall@5 | MRR@5 | nDCG@5 |
|---|---:|---:|---:|---:|
| Keyword | 0.6800 | 0.3625 | 0.7333 | 0.7375 |
| Archive LSA and concept vocabulary | 0.9400 | 0.4437 | 1.0000 | 0.9830 |
| Hybrid | 0.8000 | 0.4000 | 0.9500 | 0.8730 |

The semantic route led on these demonstrations. Several benchmark concepts are covered by the built-in vocabulary and many graded records are variations on the same synthetic topic. The results measure the demonstration corpus and require a faculty-judged institutional benchmark before they can inform academic thresholds. See [per-query results](retrieval-results.json) and the reproduction steps in the [README](../README.md).
