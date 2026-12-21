from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db.database import Database
from app.rag.ingest import ingest_document
from app.schemas import IngestDocumentRequest


def main() -> None:
    parser = argparse.ArgumentParser(description="Batch-ingest PDF CVs into Postgres + pgvector.")
    parser.add_argument(
        "--cv-dir",
        type=Path,
        default=Path(__file__).resolve().parents[2] / "cv test",
        help="Directory containing PDF CVs.",
    )
    parser.add_argument("--job-posting-id", default="job-data-analyst-01")
    parser.add_argument("--jd-version-id", default="jd-v1")
    parser.add_argument("--limit", type=int, default=0, help="0 = ingest all PDFs.")
    parser.add_argument("--force", action="store_true", help="Re-index even if hash matches.")
    args = parser.parse_args()

    pdfs = sorted(args.cv_dir.glob("*.pdf"))
    if args.limit > 0:
        pdfs = pdfs[: args.limit]

    if not pdfs:
        print(f"No PDFs found in {args.cv_dir}")
        return

    db = Database()
    db.open()
    db.init_schema()

    indexed = 0
    skipped = 0
    total_chunks = 0

    try:
        for pdf in pdfs:
            stem = pdf.stem
            req = IngestDocumentRequest(
                document_id=f"doc-{stem}",
                doc_type="cv",
                job_posting_id=args.job_posting_id,
                jd_version_id=args.jd_version_id,
                application_id=f"app-{stem}",
                file_path=str(pdf),
            )
            res = ingest_document(db, req, force=args.force)
            if res.skipped:
                skipped += 1
            else:
                indexed += 1
                total_chunks += res.chunks_indexed
            if (indexed + skipped) % 25 == 0:
                print(f"Processed {indexed + skipped}/{len(pdfs)} (indexed={indexed}, skipped={skipped})")
    finally:
        db.close()

    print(f"Done: indexed={indexed}, skipped={skipped}, total_chunks={total_chunks}")


if __name__ == "__main__":
    main()
