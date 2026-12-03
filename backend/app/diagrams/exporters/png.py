"""Genuine in-memory SVG-to-PNG rasterization using resvg."""

from __future__ import annotations

import math

import resvg_py

from app.diagrams.validator import sanitize_svg_safety

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def render_svg_to_png_bytes(
    svg: str,
    *,
    width: int | None = None,
    height: int | None = None,
    scale: float = 1.0,
    background: str | None = None,
) -> bytes:
    """Sanitize an SVG document and rasterize it to genuine PNG bytes in memory."""
    if not isinstance(svg, str) or not svg.strip():
        raise ValueError("SVG input must be a non-empty string.")
    if not math.isfinite(scale) or scale <= 0:
        raise ValueError(f"PNG scale must be a positive finite number, got {scale!r}.")
    if width is not None and width <= 0:
        raise ValueError(f"PNG width must be positive, got {width!r}.")
    if height is not None and height <= 0:
        raise ValueError(f"PNG height must be positive, got {height!r}.")

    clean_svg = sanitize_svg_safety(svg).sanitized.strip()
    if "<svg" not in clean_svg.lower():
        raise ValueError("SVG input must contain an <svg> root element.")

    kwargs: dict[str, object] = {
        "svg_string": clean_svg,
        "background": background,
    }
    if width is not None:
        kwargs["width"] = max(1, round(width * scale))
    if height is not None:
        kwargs["height"] = max(1, round(height * scale))
    if width is None and height is None and scale != 1.0:
        kwargs["zoom"] = float(scale)

    try:
        png_bytes = resvg_py.svg_to_bytes(**kwargs)  # type: ignore[arg-type]
    except Exception as exc:
        raise ValueError(f"Failed to rasterize SVG to PNG: {exc}") from exc

    if not isinstance(png_bytes, bytes) or not png_bytes.startswith(PNG_SIGNATURE):
        raise ValueError("SVG rasterizer returned invalid PNG bytes.")
    return png_bytes
