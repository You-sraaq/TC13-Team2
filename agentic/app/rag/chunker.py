from __future__ import annotations

import re
from dataclasses import dataclass

from app.rag.parser import ParsedPage
from app.schemas import SectionType


@dataclass(frozen=True)
class DocumentChunk:
    chunk_id: str
    section_type: SectionType
    page_number: int
    chunk_index: int
    content: str


_SECTION_PATTERNS: list[tuple[SectionType, re.Pattern[str]]] = [
    (
        "work_experience",
        re.compile(
            r"^(?:exp[eé]riences?\s*professionnelles?|exp[eé]riences?|work\s+experience|professional\s+experience|employment\s+history|career\s+history|parcours\s+professionnel)$",
            re.IGNORECASE,
        ),
    ),
    (
        "project",
        re.compile(
            r"^(?:projets?(?:\s+acad[eé]miques?|\s+personnels?|\s+cl[eé]s?)?|projects?|personal\s+projects?|key\s+projects?|hackathons?|hackatons?)$",
            re.IGNORECASE,
        ),
    ),
    (
        "certification_or_course",
        re.compile(
            r"^(?:certifications?|certificats?|cours|formations?\s+compl[eé]mentaires?|workshops?|ateliers?|courses?\s*&?\s*certifications?|licenses?\s*&?\s*certifications?)$",
            re.IGNORECASE,
        ),
    ),
    (
        "education",
        re.compile(
            r"^(?:formation|formations|[eé]ducation|education|academic\s+background|dipl[oô]mes?|parcours\s+acad[eé]mique)$",
            re.IGNORECASE,
        ),
    ),
    (
        "skills_list",
        re.compile(
            r"^(?:comp[eé]tences?(?:\s+techniques?)?|skills?|technical\s+skills?|technologies|langues?|languages?|outils?|logiciels?|software|stack(?:\s+technique)?)$",
            re.IGNORECASE,
        ),
    ),
    (
        "summary",
        re.compile(
            r"^(?:profil|r[eé]sum[eé]|[àa]\s*propos|summary|profile|about\s*me|objective|objectif)$",
            re.IGNORECASE,
        ),
    ),
    (
        "other",
        re.compile(
            r"^(?:organisations?|associations?|b[eé]n[eé]volat|volunteering|interests?|centres?\s+d['’]int[eé]r[eê]t|qualit[eé]s?|atouts?|contact(?:\s+details)?|coordonn[eé]es|r[eé]f[eé]rences?)$",
            re.IGNORECASE,
        ),
    ),
]


def _detect_section_header(line: str) -> SectionType | None:
    stripped = line.strip()
    if not stripped or len(stripped) > 80:
        return None
    if "|" in stripped:
        cells = [c.strip() for c in stripped.split("|") if c.strip()]
        if len(cells) != 1:
            return None
        stripped = cells[0]
    cleaned = re.sub(r"^[#*\s_]+|[#*\s_:]+$", "", stripped)
    if not cleaned:
        return None
    for section_type, pattern in _SECTION_PATTERNS:
        if pattern.match(cleaned):
            return section_type
    return None


def _split_block(text: str, max_chars: int = 900, overlap: int = 120) -> list[str]:
    text = text.strip()
    if not text:
        return []
    if len(text) <= max_chars:
        return [text]

    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(start + max_chars, len(text))
        if end < len(text):
            split_at = text.rfind("\n", start + max_chars // 2, end)
            if split_at == -1:
                split_at = text.rfind(" ", start + max_chars // 2, end)
            if split_at != -1:
                end = split_at
        piece = text[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(text):
            break
        start = max(end - overlap, start + 1)
    return chunks


def chunk_pages(
    *,
    document_id: str,
    pages: list[ParsedPage],
    default_section: SectionType = "other",
    max_chars: int = 900,
    overlap: int = 120,
) -> list[DocumentChunk]:
    """Split parsed PDF pages into section-aware chunks."""
    chunks: list[DocumentChunk] = []
    current_section: SectionType = default_section
    global_idx = 0

    for page in pages:
        buffer: list[str] = []

        def flush_buffer(section: SectionType, page_num: int) -> None:
            nonlocal global_idx
            block = "\n".join(buffer).strip()
            buffer.clear()
            if not block:
                return
            for piece in _split_block(block, max_chars=max_chars, overlap=overlap):
                chunks.append(
                    DocumentChunk(
                        chunk_id=f"{document_id}::p{page_num}::c{global_idx}",
                        section_type=section,
                        page_number=page_num,
                        chunk_index=global_idx,
                        content=piece,
                    )
                )
                global_idx += 1

        for line in page.text.splitlines():
            detected = _detect_section_header(line)
            if detected is not None:
                flush_buffer(current_section, page.page_number)
                current_section = detected
                buffer.append(line)
            else:
                buffer.append(line)

        flush_buffer(current_section, page.page_number)

    return chunks
