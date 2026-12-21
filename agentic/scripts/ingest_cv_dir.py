from __future__ import annotations

import argparse
import json
import random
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
    parser.add_argument("--random", action="store_true", help="Sample --limit PDFs randomly.")
    parser.add_argument("--seed", type=int, default=42, help="Random seed when --random is set.")
    parser.add_argument(
        "--manifest-out",
        type=Path,
        default=None,
        help="Optional JSON path to save the exact list of ingested CVs.",
    )
    parser.add_argument("--force", action="store_true", help="Re-index even if hash matches.")
    args = parser.parse_args()

    pdfs = sorted(args.cv_dir.glob("*.pdf"))
    if args.limit > 0:
        if args.random:
            rng = random.Random(args.seed)
            pdfs = sorted(rng.sample(pdfs, k=min(args.limit, len(pdfs))))
        else:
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
    manifest: list[dict[str, str | int]] = []

    try:
        for pdf in pdfs:
            stem = pdf.stem
            doc_id = f"doc-{stem}"
            app_id = f"app-{stem}"
            req = IngestDocumentRequest(
                document_id=doc_id,
                doc_type="cv",
                job_posting_id=args.job_posting_id,
                jd_version_id=args.jd_version_id,
                application_id=app_id,
                file_path=str(pdf),
            )
            res = ingest_document(db, req, force=args.force)
            if res.skipped:
                skipped += 1
            else:
                indexed += 1
                total_chunks += res.chunks_indexed
            manifest.append(
                {
                    "file": pdf.name,
                    "document_id": doc_id,
                    "application_id": app_id,
                    "job_posting_id": args.job_posting_id,
                    "jd_version_id": args.jd_version_id,
                }
            )
            if (indexed + skipped) % 10 == 0:
                print(f"Processed {indexed + skipped}/{len(pdfs)} (indexed={indexed}, skipped={skipped})")
    finally:
        db.close()

    if args.manifest_out is not None:
        args.manifest_out.parent.mkdir(parents=True, exist_ok=True)
        args.manifest_out.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        print(f"Saved manifest ({len(manifest)} CVs) to {args.manifest_out}")

    print(f"Done: indexed={indexed}, skipped={skipped}, total_chunks={total_chunks}")


if __name__ == "__main__":
    main()
