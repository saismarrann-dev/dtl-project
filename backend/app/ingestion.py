import io
import base64
import os
import re
import subprocess
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree

from pydantic import BaseModel, Field, field_validator

SECTIONS = {
    "abstract": ("abstract", "summary"),
    "problem": ("problem", "problem statement"),
    "objectives": ("objectives", "aim", "goals"),
    "methodology": ("methodology", "approach", "methods"),
    "outcomes": ("outcomes", "results", "findings"),
    "limitations": ("limitations", "constraints"),
    "future_scope": ("future scope", "future work", "next steps"),
    "technologies": ("technologies", "technology stack", "tech stack", "tools"),
    "department": ("department", "branch", "programme", "program", "discipline"),
    "year": ("year", "academic year"),
    "subject": ("subject", "course", "course title", "course name"),
    "semester": ("semester", "sem", "current semester"),
    "authors": ("authors", "author"),
    "supervisor": ("supervisor", "guide"),
    "theme": ("theme", "research theme", "topic", "project topic", "research topic", "domain"),
    "category": ("category", "project category"),
    "title": ("title", "project title"),
}
ALIASES = {alias: key for key, aliases in SECTIONS.items() for alias in aliases}
MAX_BYTES = 12 * 1024 * 1024


from .curriculum import normalize_branch, normalize_subject, semester_number


class Metadata(BaseModel):
    title: str = Field(min_length=1, max_length=250)
    abstract: str = Field(default="", max_length=8000)
    department: str = Field(default="Unclassified", max_length=100)
    year: int | None = Field(default=None, ge=1900, le=2200)
    category: str = Field(default="Experiential Learning", max_length=100)
    subject: str = Field(default="", max_length=80)
    semester: int | None = Field(default=None, ge=1, le=8)
    theme: str = Field(default="Unclassified", max_length=100)
    authors: list[str] = Field(default_factory=list, max_length=50)
    supervisor: str = Field(default="", max_length=160)
    technologies: list[str] = Field(default_factory=list, max_length=50)
    problem: str = Field(default="", max_length=8000)
    objectives: str = Field(default="", max_length=8000)
    methodology: str = Field(default="", max_length=8000)
    outcomes: str = Field(default="", max_length=8000)
    limitations: str = Field(default="", max_length=8000)
    future_scope: str = Field(default="", max_length=8000)

    @field_validator("subject")
    @classmethod
    def canonical_subject(cls, value):
        return normalize_subject(value)

    @field_validator("department")
    @classmethod
    def canonical_branch(cls, value):
        return normalize_branch(value)

    @field_validator("title", "department", "category", "theme")
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError("A value is required.")
        return value.strip()


def pdf_pages(data, ocr_pages, preview=None):
    try:
        import pymupdf
    except ImportError:
        if sys.platform != "darwin":
            raise ValueError("Install PyMuPDF to extract PDF text.")
        with tempfile.TemporaryDirectory() as directory:
            filename = Path(directory) / "source.pdf"
            filename.write_bytes(data)
            script = Path(__file__).with_name("pdf_extract.swift")
            cache = Path(tempfile.gettempdir()) / "episteme-swift-modules"
            cache.mkdir(exist_ok=True)
            result = subprocess.run(["swift", "-module-cache-path", str(cache), str(script), str(filename)], capture_output=True,
                                    timeout=60, text=True, check=True)
            return result.stdout.split("\f")
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        if doc.needs_pass:
            raise ValueError("This PDF is encrypted.")
        pages = []
        for page in doc:
            textpage = page.get_textpage()
            text = page.get_text(textpage=textpage)
            if not text.strip() and os.getenv("EPISTEME_OCR", "auto") != "0" and (os.getenv("EPISTEME_OCR") == "1" or shutil.which("tesseract")):
                try:
                    textpage = page.get_textpage_ocr(
                        language=os.getenv("EPISTEME_OCR_LANGUAGE", "eng"), dpi=180, full=True)
                    text = page.get_text(textpage=textpage)
                    ocr_pages.append(page.number + 1)
                except RuntimeError as exc:
                    raise ValueError("OCR unavailable. Check Tesseract and its language files.") from exc
            if preview is not None and page.number == 0 and page.rect.width > 0 and page.rect.height > 0:
                scale = min(1.5, 820 / max(page.rect.width, page.rect.height))
                pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
                preview["image"] = "data:image/png;base64," + base64.b64encode(pix.tobytes("png")).decode("ascii")
                preview["words"] = [{"x":x0/page.rect.width*100, "y":y0/page.rect.height*100,
                                     "w":(x1-x0)/page.rect.width*100, "h":(y1-y0)/page.rect.height*100, "text":word}
                                    for x0,y0,x1,y1,word,*_ in page.get_text("words", textpage=textpage)[:180]]
            pages.append(text)
        return pages


def extract(filename, data, include_preview=False):
    preview = {} if include_preview else None
    ocr_pages = []
    suffix = Path(filename).suffix.lower()
    if len(data) > MAX_BYTES:
        raise ValueError("The maximum document size is 12 MiB.")
    if suffix == ".pdf":
        try:
            sources = [(f"Page {i + 1}", page) for i, page in enumerate(pdf_pages(data, ocr_pages, preview))]
        except (RuntimeError, subprocess.SubprocessError, OSError) as exc:
            raise ValueError("PDF text could not be extracted. Check the file or install PyMuPDF.") from exc
    elif suffix == ".docx":
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                part = archive.getinfo("word/document.xml")
                if part.file_size > 25 * 1024 * 1024:
                    raise ValueError("The document body is too large.")
                xml = ElementTree.fromstring(archive.read(part))
            namespace = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
            paragraphs = ["".join(t.text or "" for t in p.findall(".//w:t", namespace))
                          for p in xml.findall(".//w:p", namespace)]
            sources = [("Document", "\n".join(paragraphs))]
        except (KeyError, ElementTree.ParseError, zipfile.BadZipFile) as exc:
            raise ValueError("Invalid DOCX document.") from exc
    elif suffix in (".txt", ".md", ".markdown"):
        try:
            sources = [("Document", data.decode("utf-8-sig"))]
        except UnicodeDecodeError as exc:
            raise ValueError("Save plain text as UTF-8 and try again.") from exc
    else:
        raise ValueError("Choose a PDF, DOCX, TXT or Markdown document.")
    text = "\n\n".join(body for _, body in sources).strip()
    if not text:
        raise ValueError("No readable text was found. Run OCR on scanned PDFs before uploading.")
    if len(text) > 1_000_000:
        raise ValueError("The extracted text exceeds one million characters.")
    chunks = section_chunks(sources)
    fields = {}
    for chunk in chunks:
        if chunk["section"] != "body":
            fields.setdefault(chunk["section"], []).append(chunk["text"])
    values = {key: "\n".join(items)[:8000] for key, items in fields.items()}
    year = re.search(r"\b(19\d\d|20\d\d|21\d\d)\b", values.get("year", ""))
    for field in ("authors", "technologies"):
        values[field] = [item.strip()[:160] for item in re.split(r"[,;\n]", values.get(field, "")) if item.strip()][:50]
    for field, maximum in {"title":250, "subject":80, "department":100, "category":100, "theme":100, "supervisor":160}.items():
        if field in values:
            values[field] = values[field].splitlines()[0].strip()[:maximum]
    values["title"] = values.get("title") or text.splitlines()[0].strip("# ")[:250] or Path(filename).stem
    values["year"] = int(year[0]) if year else None
    values["semester"] = semester_number(values.get("semester", ""))
    values.setdefault("abstract", text[:400])
    if not values.get("theme"):
        topics = {
            "ADLD": "Circuits & Embedded", "DSA": "Algorithms & Systems",
            "DTL": "Human-Centered Design", "Material Science": "Materials & Manufacturing",
            "Bio-Inspired": "Bio-Inspired Engineering", "Environmental": "Sustainability",
        }
        value = topics.get(normalize_subject(values.get("subject", "")))
        if value:
            values["theme"] = value
    return {"metadata": Metadata(**values).model_dump(), "chunks": chunks, "text": text, "filename": filename,
            "ocr_pages":ocr_pages, "source_count":len(sources),
            "empty_pages":[i for i,(_,body) in enumerate(sources,1) if not body.strip()],
            **({"preview":preview} if preview else {})}


def section_chunks(sources):
    result = []
    section = "body"
    for location, body in sources:
        start = 1
        lines = []
        def flush():
            words = "\n".join(lines).strip().split()
            for pos in range(0, len(words), 170):
                result.append({"location": f"{location}, line {start}" + (f", part {pos // 170 + 1}" if pos else ""),
                               "section": section, "text": " ".join(words[pos:pos + 190])})
        for line_number, raw in enumerate(body.splitlines(), 1):
            clean = raw.strip().lstrip("# ").strip()
            head, _, rest = clean.partition(":")
            heading = re.sub(r"^\d+(?:\.\d+)*[.)]?\s+", "", head.strip()).strip("*_ ").casefold()
            candidate = ALIASES.get(heading)
            if not candidate and re.match(r"^department of ", clean, re.I):
                candidate, rest = "department", clean[14:]
            if candidate:
                flush()
                section, start, lines = candidate, line_number, [rest.strip("*_ ")] if rest else []
            else:
                lines.append(raw)
        flush()
    return result
