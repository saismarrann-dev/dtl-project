import json
import os
from pathlib import Path
import shutil
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from app import demo, ingestion, synthesis, curriculum


class ExpansionTests(unittest.TestCase):
    def test_project_packets(self):
        packet = Path(__file__).resolve().parents[2] / "projects/demo-documents.zip"
        with ZipFile(packet) as archive:
            self.assertEqual(len(archive.namelist()), 398 * 3)
            for _, _, filename, content in demo.records():
                m = ingestion.extract(filename, content)["metadata"]
                self.assertIn(m["department"], curriculum.BRANCHES)
                self.assertIn(m["subject"], curriculum.SUBJECTS)
                self.assertIn(m["semester"], curriculum.SEMESTERS)
                folder = f"{m['theme']}/{filename[:-4]} - {m['title']}/"
                self.assertEqual(archive.read(folder+"report.txt"), content)
                for name, body in demo.companions(m).items():
                    self.assertEqual(archive.read(folder+name).decode(), body)

    @unittest.skipUnless(shutil.which("tesseract"), "Tesseract required")
    def test_mixed_pdf(self):
        import pymupdf
        doc = pymupdf.open()
        page = doc.new_page()
        page.insert_text((40,80), "Abstract: Campus shuttle queue estimation", fontsize=16)
        image = page.get_pixmap(matrix=pymupdf.Matrix(2,2)).tobytes()
        scan = doc.new_page()
        scan.insert_image(scan.rect, stream=image)
        with patch.dict(os.environ, EPISTEME_OCR="1", EPISTEME_OCR_LANGUAGE="eng"):
            data = ingestion.extract("mixed.pdf", doc.tobytes())
        self.assertEqual(data["ocr_pages"], [2])
        self.assertIn("shuttle", data["text"].split("\n\n")[-1].lower())

    @patch.dict(os.environ, EPISTEME_LOCAL_SELECTOR="", EPISTEME_LLM_URL="http://localhost/test", EPISTEME_LLM_MODEL="test")
    @patch("app.synthesis.urlopen")
    def test_selector_contract(self, http):
        rows = [{"project":{"title":"A","id":1}, "evidence":[
            {"text":text,"section":"abstract"} for text in ("one","two")]}]
        def reply(value):
            http.return_value.__enter__.return_value.read.return_value=json.dumps(
                {"choices":[{"message":{"content":value}}]})
            return [r["text"] for r in synthesis.collect("test",rows)]
        self.assertEqual(reply('{"indices":[1,1,300,-1]}'),["two"])
        self.assertEqual(reply("invalid"),["one"])
