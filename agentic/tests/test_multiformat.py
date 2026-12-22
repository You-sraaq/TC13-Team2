from __future__ import annotations

import sys
import tempfile
from pathlib import Path

from docx import Document as DocxDocument
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import main as app_main
from app.rag.chunker import chunk_pages
from app.rag.parser import _sort_ocr_blocks_reading_order, parse_document


def test_docx_two_column_table_and_paragraphs() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "cv_hr.docx"
        doc = DocxDocument()
        doc.add_paragraph("Yasmine Mansouri")
        table = doc.add_table(rows=1, cols=2)
        # Left column sidebar
        left = table.cell(0, 0)
        left.text = "Skills\nPython\nSQL\nPower BI"
        # Right column experience
        right = table.cell(0, 1)
        right.text = "Work Experience\nData Analyst chez Doxa (2023-2025)\nPipelines Python et SQL."
        doc.save(path)

        parsed = parse_document(path)
        assert parsed.parser_used == "python_docx"
        assert len(parsed.pages) == 1
        chunks = chunk_pages(document_id="docx-1", pages=parsed.pages)
        sec_map = {c.section_type: c.content for c in chunks}
        assert "skills_list" in sec_map
        assert "work_experience" in sec_map
        assert "Data Analyst chez Doxa" in sec_map["work_experience"]


def test_txt_and_md_parsing() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        txt_path = Path(tmp) / "cv.txt"
        txt_path.write_text(
            "Expériences\nDéveloppeur Python (2022-2025)\n\nLogiciels\nPython, SQL",
            encoding="utf-8",
        )
        parsed = parse_document(txt_path)
        assert parsed.parser_used == "text"
        chunks = chunk_pages(document_id="txt-1", pages=parsed.pages)
        sections = [c.section_type for c in chunks]
        assert "work_experience" in sections
        assert "skills_list" in sections

        md_path = Path(tmp) / "jd.md"
        md_path.write_text("# Mission\nData Analytics engineer", encoding="utf-8")
        assert parse_document(md_path).parser_used == "text"


def test_ocr_two_column_reading_order_unit() -> None:
    # Simulate 2-column OCR boxes at overlapping Y heights (width=400)
    raw = [
        ([[10, 100], [90, 100], [90, 120], [10, 120]], "Skills", 0.99),
        ([[150, 100], [310, 100], [310, 120], [150, 120]], "Work Experience", 0.99),
        ([[10, 130], [90, 130], [90, 150], [10, 150]], "AJAX - Expert", 0.99),
        ([[150, 130], [350, 130], [350, 150], [150, 150]], "Developed PHP and JS apps", 0.99),
    ]
    ordered = _sort_ocr_blocks_reading_order(raw, image_width=400)
    assert ordered == [
        "Work Experience",
        "Developed PHP and JS apps",
        "Skills",
        "AJAX - Expert",
    ]


def test_image_and_scanned_pdf_ocr_fallback() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        img_path = Path(tmp) / "cv_scan.png"
        img = Image.new("RGB", (900, 500), "white")
        draw = ImageDraw.Draw(img)
        draw.text((40, 40), "Work Experience", fill="black")
        draw.text((40, 90), "Python Data Engineer at Acme Corp", fill="black")
        draw.text((40, 160), "Skills", fill="black")
        draw.text((40, 210), "Python SQL Docker", fill="black")
        img.save(img_path)

        parsed_img = parse_document(img_path)
        assert parsed_img.parser_used == "rapidocr"
        assert "Python" in parsed_img.pages[0].text

        # Embed that image into a PDF with ZERO native text layer -> triggers pymupdf_rapidocr
        scanned_pdf = Path(tmp) / "scanned_cv.pdf"
        pdf_doc = pymupdf.open()
        page = pdf_doc.new_page(width=900, height=500)
        page.insert_image(pymupdf.Rect(0, 0, 900, 500), filename=str(img_path))
        pdf_doc.save(scanned_pdf)
        pdf_doc.close()

        parsed_pdf = parse_document(scanned_pdf)
        assert parsed_pdf.parser_used in {"pymupdf4llm", "pymupdf_rapidocr"}
        assert "Python" in parsed_pdf.pages[0].text


def test_ingest_endpoint_rejects_unsupported_and_missing_files() -> None:
    client = TestClient(app_main.app)

    missing = client.post(
        "/ingest/document",
        json={
            "document_id": "doc-missing",
            "doc_type": "cv",
            "job_posting_id": "job-1",
            "jd_version_id": "jd-v1",
            "file_path": "/does/not/exist.pdf",
        },
    )
    assert missing.status_code == 404

    with tempfile.TemporaryDirectory() as tmp:
        bad_path = Path(tmp) / "archive.zip"
        bad_path.write_bytes(b"PK\x03\x04dummy")
        bad = client.post(
            "/ingest/document",
            json={
                "document_id": "doc-bad-ext",
                "doc_type": "cv",
                "job_posting_id": "job-1",
                "jd_version_id": "jd-v1",
                "file_path": str(bad_path),
            },
        )
        assert bad.status_code == 400


if __name__ == "__main__":
    test_docx_two_column_table_and_paragraphs()
    test_txt_and_md_parsing()
    test_ocr_two_column_reading_order_unit()
    test_image_and_scanned_pdf_ocr_fallback()
    test_ingest_endpoint_rejects_unsupported_and_missing_files()
    print("All multi-format RAG tests passed.")
