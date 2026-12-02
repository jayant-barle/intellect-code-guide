"""Design profiles, color tokens, and WCAG contrast tests."""

from __future__ import annotations

import pytest

from app.diagrams.tokens import (
    DEFAULT_PROFILES,
    EDITORIAL_DARK_TOKENS,
    EDITORIAL_LIGHT_TOKENS,
    PYLENS_DARK_TOKENS,
    PYLENS_LIGHT_TOKENS,
    TERMINAL_TOKENS,
    contrast_ratio,
    ensure_contrast_accent,
    get_default_profile,
    parse_design_profile,
    resolve_tokens,
    serialize_design_profile,
)


def test_five_default_profiles_and_token_mappings() -> None:
    assert len(DEFAULT_PROFILES) == 5
    assert [p.id for p in DEFAULT_PROFILES] == [
        "pylens-dark",
        "pylens-light",
        "editorial-light",
        "editorial-dark",
        "terminal",
    ]

    assert resolve_tokens(get_default_profile("pylens-dark")) == PYLENS_DARK_TOKENS
    assert resolve_tokens(get_default_profile("pylens-light")) == PYLENS_LIGHT_TOKENS
    assert resolve_tokens(get_default_profile("editorial-light")) == EDITORIAL_LIGHT_TOKENS
    assert resolve_tokens(get_default_profile("editorial-dark")) == EDITORIAL_DARK_TOKENS
    assert resolve_tokens(get_default_profile("terminal")) == TERMINAL_TOKENS

    with pytest.raises(ValueError, match="Unknown default design profile"):
        get_default_profile("missing-profile")


def test_default_profiles_clear_wcag_4_5_contrast() -> None:
    for profile in DEFAULT_PROFILES:
        tokens = resolve_tokens(profile)
        for role in ("ink", "muted", "soft", "accent", "link"):
            fg = getattr(tokens, role)
            ratio = contrast_ratio(fg, tokens.paper)
            assert ratio >= 4.5, (
                f"Profile {profile.id} role {role} ({fg} on {tokens.paper}) "
                f"contrast {ratio:.2f} < 4.5"
            )


def test_custom_accent_contrast_adjustment_and_roundtrip() -> None:
    light_adjusted = ensure_contrast_accent("#ffaa88", "#f5f5f5", False)
    assert contrast_ratio(light_adjusted, "#f5f5f5") >= 4.5

    dark_adjusted = ensure_contrast_accent("#223344", "#17191f", True)
    assert contrast_ratio(dark_adjusted, "#17191f") >= 4.5

    custom_profile = DEFAULT_PROFILES[0].model_copy(update={"custom_accent": "#223344"})
    resolved = resolve_tokens(custom_profile)
    assert resolved.accent == dark_adjusted
    assert resolved.accent_tint.startswith("rgba(")
    assert resolved.accent_tint.endswith(",0.14)")

    raw = serialize_design_profile(DEFAULT_PROFILES[0])
    parsed = parse_design_profile(raw)
    assert parsed == DEFAULT_PROFILES[0]
