"""Bounded file format checks for trusted officers. No PDF execution or extraction."""
import re
from pathlib import Path

from django.core.exceptions import ValidationError


TYPES = {"txt": "text/plain", "pdf": "application/pdf"}
LIMITS = {"txt": 1_000_000, "pdf": 4_000_000}


def check_pdf(raw):
    # Check the last cross-reference pointer without expanding streams or
    # following arbitrary object references. Accept classic and stream indexes.
    if not re.match(rb"%PDF-(?:1\.[0-7]|2\.0)[ \t]*[\r\n]", raw):
        raise ValidationError("Missing or unsupported PDF header. Export a PDF 1.0–1.7 or 2.0 file.")
    tail = re.search(rb"startxref\s+([0-9]{1,10})\s+%%EOF\s*\Z", raw[-1024:])
    if not tail:
        raise ValidationError("The PDF ending is missing or incomplete. Export the document again.")
    offset = int(tail[1])
    if offset >= len(raw) or not re.search(rb"\b\d+\s+\d+\s+obj\b", raw[:offset]) or b"endobj" not in raw[:offset]:
        raise ValidationError("The PDF has an invalid index or missing objects. Export the document again.")
    index = raw[offset:]
    if re.match(rb"xref\s+\d+\s+\d+\s+\d{10}\s+\d{5}\s+[nf]\b", index):
        trailer = index.rpartition(b"trailer")[2]
        if trailer.lstrip().startswith(b"<<") and re.search(rb"/Size\s+\d+\b", trailer):
            return
    elif re.match(rb"\d+\s+\d+\s+obj\s*<<", index):
        header, stream, _ = index.partition(b"stream")
        if stream and re.search(rb"/Type\s*/XRef\b", header) and b"endstream" in index:
            return
    raise ValidationError("The PDF index is unreadable. Export a fresh PDF or provide the official link.")


def validate_attachment(file):
    kind = Path(file.name).suffix.lower().lstrip(".")
    if kind not in TYPES:
        raise ValidationError("Choose a PDF (.pdf) or UTF-8 text (.txt) file.")
    if file.content_type != TYPES[kind]:
        raise ValidationError("The reported file type does not match the extension. Export the file again.")
    limit = LIMITS[kind]
    if file.size > limit:
        raise ValidationError(f"Choose a {kind.upper()} up to {limit // 1_000_000} MB or use the official link.")
    raw = file.read(limit + 1)
    if len(raw) != file.size:
        raise ValidationError("The upload was incomplete. Select the file again.")
    if kind == "pdf":
        check_pdf(raw)
    else:
        if raw.lstrip().startswith(b"%PDF-"):
            raise ValidationError("Upload PDF files with a .pdf extension.")
        try:
            text = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ValidationError("Save the text file as UTF-8.") from None
        if not text.strip() or any(not c.isprintable() and c not in "\n\r\t" for c in text):
            raise ValidationError("Remove binary data, control characters or empty content.")
    return kind, raw
