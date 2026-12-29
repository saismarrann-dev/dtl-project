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
    ("Reduce food wastage in hostels by sharing leftover food", "Surplus Meal Redistribution", "Intelligent Waste Classification", {}),
    ("Sorting rubbish with an internet of things prototype", "Intelligent Waste Classification", "", {}),
    ("Forecast when to water crops with wireless devices", "Soil Moisture Forecasting", "Crop Disease Screening", {}),
    ("Follow flows between cryptocurrency addresses", "Ledger Attribution Workbench", "Verifiable Credential Ledger", {}),
    ("Wearable health monitoring for community patients", "Wearable Vitals Monitoring", "Medication Adherence Diary", {}),
    ("Energy-efficient process scheduling on an edge device", "Energy Aware Scheduling", "Adaptive Memory Allocator", {}),
    ("Image-based fissure measurement in reinforced structures", "Structural Crack Monitoring", "Bridge Vibration Sensing", {}),
    ("Track fine particle pollution in streets with ESP32", "Particulate Exposure Map", "Water Quality Probe", {}),
    ("Waste classification with camera sensors in another department", "Intelligent Waste Classification", "", {"department":"Civil"}),
    ("Share surplus meals in an electronics project", "Surplus Meal Redistribution", "", {"department":"Electronics"}),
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
        for query, direct, partial, filters in CASES:
            items_in_scope = [p for p in items if not filters or p["department"] == filters["department"]]
            judgments = {p["id"]:2 if p["title"].startswith(direct+":") else
                         1 if partial and p["title"].startswith(partial+":") else 0 for p in items_in_scope}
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
    rendered = json.dumps(evaluate(),indent=2)
    if args.output:
        args.output.write_text(rendered+"\n",encoding="utf-8")
    else:
        print(rendered)
