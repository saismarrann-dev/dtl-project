"""Offline evaluation on explicitly defined synthetic topic and cross-department cases."""
import argparse
import json
import math
from pathlib import Path

from .database import connect, initialize, projects
from .demo import seed
from .retrieval import ENGINE, search

# Each case names topic families whose source documents were inspected in the demo generator.
# A direct family is grade 2. A neighboring topic is grade 1. Unlisted families are grade 0.
CASES = [
    ("Redistribute leftover food from hostel kitchens", "Surplus Meal Redistribution", "", {}),
    ("Camera based waste segregation", "Intelligent Waste Classification", "Multiclass visual sorting", {}),
    ("Forecast irrigation needs from rainfall and moisture", "Soil Moisture Forecasting", "", {}),
    ("How long will students wait to board the bus?", "Campus Shuttle Queue Estimator", "Job queue comparison", {}),
    ("Wearable health monitoring with pulse readings", "Wearable Vitals Monitoring", "", {}),
    ("Energy efficient CPU scheduling for edge devices", "Energy Aware Scheduling", "Resource-aware scheduling", {}),
    ("Measure fissure width in concrete using images", "Structural Crack Monitoring", "Crack width visual audit", {"department":"Civil"}),
    ("Track fine particle pollution using ESP32", "Particulate Exposure Map", "", {"department":"ECE"}),
    ("Send messages without internet over Bluetooth", "Offline message relay", "", {"department":"ETE"}),
    ("Recycled plastic filament diameter variation", "Recycled filament consistency", "", {"subject":"Material Science"}),
    ("Book shared equipment without reservation conflicts", "Lab equipment booking", "", {"subject":"DTL"}),
    ("Pads that grip like gecko feet", "Gecko adhesion study", "", {}),
    ("Revoke permissions in a consent dashboard", "Consent withdrawal workflow", "Readable data consent forms", {}),
    ("Storage capacity for rooftop runoff", "Rainwater storage sizing", "", {}),
]

def score(ids, judgments, k):
    grades = [judgments.get(i, 0) for i in ids[:k]]
    relevant = sum(g >= 2 for g in grades)
    ideal = sorted(judgments.values(), reverse=True)[:k]
    dcg = lambda values: sum((2**g-1)/math.log2(rank+2) for rank, g in enumerate(values))
    return {
        "precision":relevant/k,
        "recall":relevant/max(1,sum(g >= 2 for g in judgments.values())),
        "mrr":next((1/(rank+1) for rank,g in enumerate(grades) if g >= 2),0),
        "ndcg":dcg(grades)/max(.000001,dcg(ideal)),
    }


def evaluate(k=5):
    initialize()
    seed()
    result = {"model":ENGINE,"dataset":"Synthetic demonstration","k":k,"cases":[]}
    with connect() as db:
        items = projects(db,"demo")
        result["records"] = len(items)
        for query, direct, partial, filters in CASES:
            items_in_scope = [p for p in items if all(p[k] == v for k,v in filters.items())]
            judgments = {p["id"]:2 if p["title"].partition(" — ")[0] == direct else
                         1 if partial and p["title"].partition(" — ")[0] == partial else 0 for p in items_in_scope}
            if 2 not in judgments.values() or (partial and 1 not in judgments.values()):
                raise ValueError(f"Missing benchmark family for {query}")
            row = {"query":query,"direct_topic":direct,"partial_topic":partial,"filters":filters,"modes":{}}
            for mode in ("keyword","semantic","hybrid"):
                hits = search(db,"demo",query,filters,mode,k)
                ids = [hit["project"]["id"] for hit in hits]
                row["modes"][mode] = {**score(ids,judgments,k),"ranked_project_ids":ids}
            result["cases"].append(row)
    result["macro_average"] = {
        mode:{metric:round(sum(row["modes"][mode][metric] for row in result["cases"])/len(result["cases"]),4)
              for metric in ("precision","recall","mrr","ndcg")} for mode in ("keyword","semantic","hybrid")
    }
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output",type=Path)
    args = parser.parse_args()
    import tempfile
    from . import database
    with tempfile.TemporaryDirectory() as directory:
        database.PATH = Path(directory) / "benchmark.sqlite"
        rendered = json.dumps(evaluate(),indent=2)
    if args.output:
        args.output.write_text(rendered+"\n",encoding="utf-8")
    else:
        print(rendered)
