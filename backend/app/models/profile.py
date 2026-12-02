"""Pydantic v2 design profile and token models ported from src/lib/diagram/types.ts."""

from __future__ import annotations

from typing import Literal

from pydantic import Field

from app.models.diagram import CamelModel, DetailPreset, SizePreset

ProfileSkin = Literal["editorial", "pylens", "terminal", "custom"]
ProfileTheme = Literal["light", "dark"]


class DesignTokens(CamelModel):
    paper: str
    paper2: str
    ink: str
    ink_strong: str
    muted: str
    soft: str
    rule: str
    rule_solid: str
    accent: str
    accent_tint: str
    link: str
    series: tuple[str, str, str, str, str]


class TypographyTokens(CamelModel):
    title_font: str
    body_font: str
    mono_font: str


class DesignProfile(CamelModel):
    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    skin: ProfileSkin = "editorial"
    theme: ProfileTheme = "dark"
    custom_accent: str | None = None
    size_preset: SizePreset = "standard"
    detail_preset: DetailPreset = "balanced"
    dotted_paper: bool = False
    project_name: str | None = None
