"""Minimal PDF 1.4 vector/text document builder ported from src/lib/diagram/exporter.ts."""

from __future__ import annotations

import re

from app.diagrams.primitives import fmt_num
from app.models.diagram import DiagramDocument

_NON_ASCII_RE = re.compile(r"[^\x20-\x7E]")
_PDF_ESCAPE_RE = re.compile(r"[()\\]")


def _safe_text(s: str) -> str:
    ascii_only = _NON_ASCII_RE.sub(" ", s)
    return _PDF_ESCAPE_RE.sub(lambda m: f"\\{m.group(0)}", ascii_only)


def build_vector_pdf_bytes(
    doc: DiagramDocument,
    width: float,
    height: float,
) -> bytes:
    """Builds a minimal PDF 1.4 document with diagram metadata, title, and block summary."""
    meta_line = f"Type: {doc.type} | Canvas: {fmt_num(width)}x{fmt_num(height)}"
    lines: list[str] = [
        f"BT /F1 16 Tf 48 740 Td ({_safe_text(doc.title)}) Tj ET",
        f"BT /F1 10 Tf 48 720 Td ({_safe_text(meta_line)}) Tj ET",
    ]

    y = 690
    for n in doc.nodes[:18]:
        sub = f" - {n.sublabel}" if n.sublabel else ""
        lines.append(f"BT /F1 10 Tf 48 {y} Td ({_safe_text(f'[{n.kind}] {n.label}{sub}')}) Tj ET")
        y -= 16

    if doc.series:
        for s in doc.series[:4]:
            summary = ", ".join(f"{v.label}:{fmt_num(v.value)}" for v in s.values[:6])
            lines.append(
                f"BT /F1 9 Tf 48 {y} Td ({_safe_text(f'Series {s.name}: {summary}')}) Tj ET"
            )
            y -= 14

    if doc.packet_fields:
        pkt = " | ".join(f"{f.name}({f.bits}b)" for f in doc.packet_fields[:8])
        lines.append(f"BT /F1 9 Tf 48 {y} Td ({_safe_text(f'Fields: {pkt}')}) Tj ET")
        y -= 14

    y -= 8
    for e in doc.edges[:16]:
        lbl = f" ({e.label})" if e.label else ""
        lines.append(f"BT /F1 9 Tf 48 {y} Td ({_safe_text(f'{e.from_node} -> {e.to}{lbl}')}) Tj ET")
        y -= 14

    stream = "\n".join(lines)
    objects = [
        "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
        "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
        (
            "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            "/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj"
        ),
        f"4 0 obj << /Length {len(stream)} >> stream\n{stream}\nendstream endobj",
        "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    ]

    pdf = "%PDF-1.4\n"
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(pdf))
        pdf += obj + "\n"
    xref_start = len(pdf)
    pdf += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"
    for i in range(1, len(objects) + 1):
        pdf += f"{offsets[i]:010d} 00000 n \n"
    pdf += f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref_start}\n%%EOF"
    return pdf.encode("utf-8")
