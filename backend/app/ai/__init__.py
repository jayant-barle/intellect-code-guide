"""AI diagram intent detection, local fallback, and gateway integration."""

from app.ai.gateway import GenerateResult, generate_diagram_from_prompt
from app.ai.intent import IntentResult, detect_diagram_intent
from app.ai.local_generator import generate_diagram_locally, infer_node_kind

__all__ = [
    "GenerateResult",
    "IntentResult",
    "detect_diagram_intent",
    "generate_diagram_from_prompt",
    "generate_diagram_locally",
    "infer_node_kind",
]
