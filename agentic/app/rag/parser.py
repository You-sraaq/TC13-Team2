from __future__ import annotations

from functools import lru_cache
import hashlib
from pathlib import Path
import re
from typing import Any
import unicodedata
from dataclasses import dataclass

from PIL import Image
import pymupdf
import pymupdf4llm


SUPPORTED_DOCUMENT_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".txt",
    ".md",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".bmp",
    ".tif",
    ".tiff",
}

_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


@dataclass(frozen=True)
class ParsedPage:
    page_number: int
    text: str


@dataclass(frozen=True)
class ParsedDocument:
    pages: list[ParsedPage]
    parser_used: str
    content_hash: str


_COMBINING_FIXES = [
    (re.compile(r"\s*\u0301([aeiouyAEIOUY])"), lambda m: unicodedata.normalize("NFC", m.group(1) + "\u0301")),
    (re.compile(r"\s*\u0300([aeiouAEIOU])"), lambda m: unicodedata.normalize("NFC", m.group(1) + "\u0300")),
    (re.compile(r"\s*\u0302([aeiouAEIOU])"), lambda m: unicodedata.normalize("NFC", m.group(1) + "\u0302")),
    (re.compile(r"\s*\u0308([aeiouyAEIOUY])"), lambda m: unicodedata.normalize("NFC", m.group(1) + "\u0308")),
    (re.compile(r"\s*́\s*([aeiouyAEIOUY])"), lambda m: unicodedata.normalize("NFC", m.group(1) + "\u0301")),
    (re.compile(r"`([aeiouAEIOU])"), lambda m: unicodedata.normalize("NFC", m.group(1) + "\u0300")),
    (re.compile(r"ˆ([aeiouAEIOU])"), lambda m: unicodedata.normalize("NFC", m.group(1) + "\u0302")),
]


def normalize_extracted_text(text: str) -> str:
    """Normalize Unicode and repair decomposed French accent artifacts from PDFs/OCR."""
    cleaned = unicodedata.normalize("NFKC", text)
    for pattern, repl in _COMBINING_FIXES:
        cleaned = pattern.sub(repl, cleaned)
    cleaned = unicodedata.normalize("NFC", cleaned)
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def compute_file_hash(file_path: Path) -> str:
    hasher = hashlib.sha256()
    with file_path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            hasher.update(chunk)
    return hasher.hexdigest()


@lru_cache(maxsize=1)
def _get_rapidocr() -> Any | None:
    try:
        from rapidocr_onnxruntime import RapidOCR  # type: ignore

        return RapidOCR()
    except ImportError:
        return None


def _sort_ocr_blocks_reading_order(
    raw_items: list[tuple[Any, str, Any]],
    image_width: int,
) -> list[str]:
    """Order OCR text boxes while keeping 2-column CV sidebars separated from main body."""
    if not raw_items:
        return []

    boxes: list[tuple[float, float, float, float, str]] = []
    for quad, text, _ in raw_items:
        cleaned = (text or "").strip()
        if not cleaned:
            continue
        xs = [float(pt[0]) for pt in quad]
        ys = [float(pt[1]) for pt in quad]
        boxes.append((min(xs), min(ys), max(xs), max(ys), cleaned))

    if not boxes or image_width <= 0:
        return [b[4] for b in boxes]

    # Detect clean vertical gutter separating a narrow left sidebar from main column.
    best_gutter: float | None = None
    best_balance = 0
    for step in range(25, 56, 2):
        g = image_width * (step / 100.0)
        crossing = [
            b for b in boxes
            if b[0] < g < b[2] and (b[2] - b[0]) < 0.70 * image_width
        ]
        if crossing:
            continue
        left_cnt = sum(1 for b in boxes if b[2] <= g)
        right_cnt = sum(1 for b in boxes if b[0] >= g and (b[2] - b[0]) < 0.70 * image_width)
        if left_cnt >= 2 and right_cnt >= 2:
            score = min(left_cnt, right_cnt)
            if score > best_balance:
                best_balance = score
                best_gutter = g

    if best_gutter is not None:
        banners = [b for b in boxes if b[0] < best_gutter < b[2]]
        left_col = sorted([b for b in boxes if b[2] <= best_gutter], key=lambda b: (b[1], b[0]))
        right_col = sorted([b for b in boxes if b[0] >= best_gutter], key=lambda b: (b[1], b[0]))
        banners_sorted = sorted(banners, key=lambda b: (b[1], b[0]))
        ordered = [*banners_sorted, *right_col, *left_col]
        return [b[4] for b in ordered]

    single_col = sorted(boxes, key=lambda b: (round(b[1] / 12.0), b[0]))
    return [b[4] for b in single_col]


def _ocr_pil_image(img: Image.Image) -> str:
    ocr = _get_rapidocr()
    if ocr is None:
        return ""
    import numpy as np

    rgb = img.convert("RGB")
    raw_res, _ = ocr(np.array(rgb))
    if not raw_res:
        return ""
    lines = _sort_ocr_blocks_reading_order(raw_res, rgb.width)
    return normalize_extracted_text("\n".join(lines))


def parse_document(file_path: str | Path) -> ParsedDocument:
    """Parse PDF (native or scanned OCR), DOCX, image (PNG/JPG/WEBP/TIFF), TXT, or MD."""
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Document not found: {path}")

    ext = path.suffix.lower()
    if ext not in SUPPORTED_DOCUMENT_EXTENSIONS:
        raise ValueError(
            f"Unsupported document extension '{ext}'. Supported: {sorted(SUPPORTED_DOCUMENT_EXTENSIONS)}"
        )

    content_hash = compute_file_hash(path)

    if ext == ".pdf":
        return _parse_pdf_with_hash(path, content_hash)
    if ext in _IMAGE_EXTENSIONS:
        return _parse_image(path, content_hash)
    if ext == ".docx":
        return _parse_docx(path, content_hash)
    return _parse_text(path, content_hash)


def parse_pdf(file_path: str | Path) -> ParsedDocument:
    """Parse PDF with PyMuPDF4LLM first; fall back to RapidOCR or Docling if scanned/empty."""
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"PDF not found: {path}")
    return _parse_pdf_with_hash(path, compute_file_hash(path))


def _parse_pdf_with_hash(path: Path, content_hash: str) -> ParsedDocument:
    raw_pages = pymupdf4llm.to_markdown(str(path), page_chunks=True)

    pages: list[ParsedPage] = []
    for idx, page_obj in enumerate(raw_pages, start=1):
        meta = page_obj.get("metadata") or {}
        page_num = int(meta.get("page", idx))
        text = normalize_extracted_text(page_obj.get("text") or "")
        if text:
            pages.append(ParsedPage(page_number=page_num, text=text))

    total_chars = sum(len(p.text) for p in pages)
    if total_chars >= 40:
        return ParsedDocument(pages=pages, parser_used="pymupdf4llm", content_hash=content_hash)

    ocr_pages = _try_scanned_pdf_ocr(path)
    if ocr_pages:
        return ParsedDocument(pages=ocr_pages, parser_used="pymupdf_rapidocr", content_hash=content_hash)

    docling_pages = _try_docling_fallback(path)
    if docling_pages:
        return ParsedDocument(pages=docling_pages, parser_used="docling", content_hash=content_hash)

    return ParsedDocument(pages=pages, parser_used="pymupdf4llm", content_hash=content_hash)


def _try_scanned_pdf_ocr(path: Path) -> list[ParsedPage] | None:
    if _get_rapidocr() is None:
        return None
    ocr_pages: list[ParsedPage] = []
    with pymupdf.open(str(path)) as doc:
        for idx, page in enumerate(doc, start=1):
            pix = page.get_pixmap(dpi=200)
            img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            text = _ocr_pil_image(img)
            if text:
                ocr_pages.append(ParsedPage(page_number=idx, text=text))
    return ocr_pages or None


def _parse_image(path: Path, content_hash: str) -> ParsedDocument:
    if _get_rapidocr() is None:
        raise ValueError("Image OCR requested but rapidocr-onnxruntime is not installed.")
    with Image.open(path) as img:
        text = _ocr_pil_image(img)
    pages = [ParsedPage(page_number=1, text=text)] if text else []
    return ParsedDocument(pages=pages, parser_used="rapidocr", content_hash=content_hash)


def _parse_docx(path: Path, content_hash: str) -> ParsedDocument:
    from docx import Document as DocxDocument

    doc = DocxDocument(str(path))
    blocks: list[str] = []

    for para in doc.paragraphs:
        t = para.text.strip()
        if t:
            blocks.append(t)

    # Extract tables column-by-column inside each table so 2-column HR CV tables stay unmixed.
    for table in doc.tables:
        col_count = max((len(row.cells) for row in table.rows), default=0)
        for col_idx in range(col_count):
            seen_cells: set[int] = set()
            for row in table.rows:
                if col_idx >= len(row.cells):
                    continue
                cell = row.cells[col_idx]
                if id(cell._tc) in seen_cells:
                    continue
                seen_cells.add(id(cell._tc))
                for p in cell.paragraphs:
                    ct = p.text.strip()
                    if ct:
                        blocks.append(ct)

    full_text = normalize_extracted_text("\n".join(blocks))
    pages = [ParsedPage(page_number=1, text=full_text)] if full_text else []
    return ParsedDocument(pages=pages, parser_used="python_docx", content_hash=content_hash)


def _parse_text(path: Path, content_hash: str) -> ParsedDocument:
    raw = path.read_text(encoding="utf-8", errors="replace")
    text = normalize_extracted_text(raw)
    pages = [ParsedPage(page_number=1, text=text)] if text else []
    return ParsedDocument(pages=pages, parser_used="text", content_hash=content_hash)


def _try_docling_fallback(path: Path) -> list[ParsedPage] | None:
    try:
        from docling.document_converter import DocumentConverter  # type: ignore
    except ImportError:
        return None

    converter = DocumentConverter()
    result = converter.convert(str(path))
    markdown = normalize_extracted_text(result.document.export_to_markdown())
    if not markdown:
        return None
    return [ParsedPage(page_number=1, text=markdown)]
