from __future__ import annotations

import hashlib
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path

import pymupdf4llm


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
    """Normalize Unicode and repair decomposed French accent artifacts from PDFs."""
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


def parse_pdf(file_path: str | Path) -> ParsedDocument:
    """Parse PDF with PyMuPDF4LLM first; fall back to Docling if scanned/empty."""
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"PDF not found: {path}")

    content_hash = compute_file_hash(path)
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

    docling_pages = _try_docling_fallback(path)
    if docling_pages:
        return ParsedDocument(pages=docling_pages, parser_used="docling", content_hash=content_hash)

    return ParsedDocument(pages=pages, parser_used="pymupdf4llm", content_hash=content_hash)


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
