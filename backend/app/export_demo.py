"""Generate self-contained synthetic project folders without touching the live DB."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
from .demo import records, companions
from .ingestion import extract


def export(destination):
    destination.parent.mkdir(exist_ok=True, parents=True)
    with ZipFile(destination, "w") as archive:
        for _, _, filename, report in records():
            metadata = extract(filename, report)["metadata"]
            folder = f"{metadata['theme']}/{filename[:-4]} - {metadata['title']}"
            files = {"report.txt": report, **companions(metadata)}
            for name, content in files.items():
                archive.writestr(ZipInfo(f"{folder}/{name}"), content, compress_type=ZIP_DEFLATED)


if __name__ == "__main__":
    export(Path(__file__).resolve().parents[2] / "projects" / "demo-documents.zip")
