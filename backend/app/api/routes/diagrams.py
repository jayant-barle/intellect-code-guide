"""FastAPI diagram endpoints preserving TypeScript server-function contracts."""

from __future__ import annotations

import base64
from typing import Annotated, Literal

from fastapi import APIRouter, Query
from pydantic import Field

from app.ai import IntentResult, generate_diagram_from_prompt
from app.diagrams.exporters import ExportFormat, export_diagram
from app.diagrams.importers import ImportFormat, import_diagram
from app.diagrams.layouts import compute_diagram_layout
from app.diagrams.registry import (
    DiagramTypeMeta,
    list_diagram_types_by_category,
    search_diagram_types,
)
from app.diagrams.renderer import render_diagram
from app.diagrams.tokens import (
    DEFAULT_PROFILES,
    DEFAULT_TYPOGRAPHY,
    DETAIL_BUDGETS,
    SIZE_DIMENSIONS,
    resolve_tokens,
)
from app.diagrams.validator import render_and_validate_with_auto_fix, validate_diagram
from app.models.diagram import (
    BlockRegistry,
    CamelModel,
    DiagramCategory,
    DiagramDocument,
    DiagramTypeId,
    LayoutResult,
)
from app.models.profile import DesignProfile
from app.models.validation import ValidationReport

router = APIRouter(prefix="/api/diagrams", tags=["diagrams"])


class GenerateRequest(CamelModel):
    prompt: str = Field(min_length=2, max_length=4000)
    preferred_type: DiagramTypeId | None = None
    profile: DesignProfile | None = None


class GenerateResponse(CamelModel):
    document: DiagramDocument
    intent: IntentResult
    source: Literal["ai", "local"]
    svg: str
    html: str
    block_registry: BlockRegistry
    report: ValidationReport
    applied_fixes: list[str]


class RenderRequest(CamelModel):
    document: DiagramDocument
    profile: DesignProfile | None = None


class RenderResponse(CamelModel):
    svg: str
    html: str
    block_registry: BlockRegistry
    report: ValidationReport
    applied_fixes: list[str]


class ImportRequest(CamelModel):
    format: ImportFormat
    source: str = Field(min_length=1, max_length=100000)
    title: str | None = None
    profile: DesignProfile | None = None


class ImportApiResponse(CamelModel):
    ok: bool
    preserved_source: str
    warnings: list[str] = Field(default_factory=list)
    errors: list[str] = Field(default_factory=list)
    document: DiagramDocument | None = None
    svg: str | None = None
    html: str | None = None
    block_registry: BlockRegistry | None = None
    report: ValidationReport | None = None
    applied_fixes: list[str] | None = None


class ExportRequest(CamelModel):
    document: DiagramDocument
    profile: DesignProfile | None = None
    format: ExportFormat = "html"


class ExportApiResponse(CamelModel):
    format: ExportFormat
    filename: str
    mime_type: str
    content: str
    is_binary: bool
    block_registry: BlockRegistry


class TypesListResponse(CamelModel):
    types: list[DiagramTypeMeta]
    total: int


class ProfilesListResponse(CamelModel):
    profiles: list[DesignProfile]
    size_dimensions: dict[str, dict[str, int]]
    detail_budgets: dict[str, dict[str, int | bool]]


@router.get(
    "/types",
    response_model=TypesListResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
def list_types(
    category: Annotated[DiagramCategory | None, Query()] = None,
    q: Annotated[str | None, Query()] = None,
) -> TypesListResponse:
    items = search_diagram_types(q) if q else list_diagram_types_by_category(category)
    if q and category is not None:
        items = [t for t in items if t.category == category]
    return TypesListResponse(types=items, total=len(items))


@router.get(
    "/profiles",
    response_model=ProfilesListResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
def list_profiles() -> ProfilesListResponse:
    return ProfilesListResponse(
        profiles=DEFAULT_PROFILES,
        size_dimensions=dict(SIZE_DIMENSIONS),
        detail_budgets=dict(DETAIL_BUDGETS),
    )


@router.post(
    "/generate",
    response_model=GenerateResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
async def generate_diagram_endpoint(req: GenerateRequest) -> GenerateResponse:
    res = await generate_diagram_from_prompt(
        req.prompt,
        preferred_type=req.preferred_type,
        profile=req.profile,
    )
    return GenerateResponse(
        document=res.document,
        intent=res.intent,
        source=res.source,
        svg=res.rendered.svg,
        html=res.rendered.html,
        block_registry=res.rendered.block_registry,
        report=res.report,
        applied_fixes=res.applied_fixes,
    )


@router.post(
    "/layout",
    response_model=LayoutResult,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
def layout_diagram_endpoint(req: RenderRequest) -> LayoutResult:
    prof = req.profile if req.profile is not None else DEFAULT_PROFILES[0]
    tokens = resolve_tokens(prof)
    return compute_diagram_layout(req.document, prof, tokens, DEFAULT_TYPOGRAPHY)


@router.post(
    "/render",
    response_model=RenderResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
def render_diagram_endpoint(req: RenderRequest) -> RenderResponse:
    prof = req.profile if req.profile is not None else DEFAULT_PROFILES[0]
    res = render_and_validate_with_auto_fix(req.document, prof)
    return RenderResponse(
        svg=res.rendered.svg,
        html=res.rendered.html,
        block_registry=res.rendered.block_registry,
        report=res.report,
        applied_fixes=res.applied_fixes,
    )


@router.post(
    "/validate",
    response_model=ValidationReport,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
def validate_diagram_endpoint(req: RenderRequest) -> ValidationReport:
    prof = req.profile if req.profile is not None else DEFAULT_PROFILES[0]
    rendered = render_diagram(req.document, prof)
    return validate_diagram(rendered, req.document, prof)


@router.post(
    "/autofix",
    response_model=RenderResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
def autofix_diagram_endpoint(req: RenderRequest) -> RenderResponse:
    return render_diagram_endpoint(req)


@router.post(
    "/import",
    response_model=ImportApiResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
def import_diagram_endpoint(req: ImportRequest) -> ImportApiResponse:
    imported = import_diagram(req.format, req.source, req.title)
    if not imported.ok or imported.document is None:
        return ImportApiResponse(
            ok=False,
            preserved_source=imported.preserved_source,
            warnings=imported.warnings,
            errors=imported.errors,
        )

    prof = req.profile if req.profile is not None else DEFAULT_PROFILES[0]
    res = render_and_validate_with_auto_fix(imported.document, prof)
    return ImportApiResponse(
        ok=True,
        preserved_source=imported.preserved_source,
        warnings=imported.warnings,
        errors=imported.errors,
        document=imported.document,
        svg=res.rendered.svg,
        html=res.rendered.html,
        block_registry=res.rendered.block_registry,
        report=res.report,
        applied_fixes=res.applied_fixes,
    )


@router.post(
    "/export",
    response_model=ExportApiResponse,
    response_model_by_alias=True,
    response_model_exclude_none=True,
)
def export_diagram_endpoint(req: ExportRequest) -> ExportApiResponse:
    prof = req.profile if req.profile is not None else DEFAULT_PROFILES[0]
    res = export_diagram(req.document, prof, req.format)
    is_binary = isinstance(res.content, bytes)
    encoded = (
        base64.b64encode(res.content).decode("ascii")
        if isinstance(res.content, bytes)
        else res.content
    )
    return ExportApiResponse(
        format=res.format,
        filename=res.filename,
        mime_type=res.mime_type,
        content=encoded,
        is_binary=is_binary,
        block_registry=res.block_registry,
    )
