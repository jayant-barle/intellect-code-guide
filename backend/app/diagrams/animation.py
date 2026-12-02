"""Static-first CSS/JS animation builder ported from src/lib/diagram/animation.ts."""

from __future__ import annotations

from app.models.diagram import AnimationConfig
from app.models.profile import DesignTokens


def build_animation_styles(config: AnimationConfig, tokens: DesignTokens) -> str:
    if config.mode == "none":
        return ""

    loop_css = (
        "@keyframes dd-flow-pulse { 0%, 100% { opacity: 0.72; } 50% { opacity: 1; } }\n"
        '[data-motion-mode="loop"] .dd-edge path { '
        "animation: dd-flow-pulse 3.2s ease-in-out infinite; }"
        if config.mode == "loop"
        else ""
    )

    return f"""
:root {{
  --motion-fast: 160ms;
  --motion-step: {config.step_duration_ms}ms;
  --motion-hold: {config.hold_duration_ms}ms;
  --motion-ease: cubic-bezier(.2,.8,.2,1);
}}
.motion-ready [data-motion-item="true"] {{
  opacity: 0.14;
  transform: translateY(6px);
  transition: opacity var(--motion-step) var(--motion-ease),
              transform var(--motion-step) var(--motion-ease);
}}
.motion-ready [data-motion-item="true"].is-visible,
.motion-ready[data-frame="end"] [data-motion-item="true"],
.motion-ready[data-frame="static"] [data-motion-item="true"] {{
  opacity: 1;
  transform: none;
}}
.dd-motion-controls {{
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  font-family: ui-monospace, SFMono-Regular, monospace;
  font-size: 12px;
}}
.dd-motion-controls button {{
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid {tokens.rule_solid};
  background: {tokens.paper2};
  color: {tokens.ink};
  cursor: pointer;
}}
.dd-motion-controls button:hover {{
  border-color: {tokens.accent};
  color: {tokens.accent};
}}
{loop_css}
@media (prefers-reduced-motion: reduce) {{
  *, *::before, *::after {{
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
  }}
  [data-motion-item="true"] {{ opacity: 1 !important; transform: none !important; }}
  .dd-motion-controls {{ display: none !important; }}
}}
@media print {{
  .dd-motion-controls {{ display: none !important; }}
}}
"""


def build_animation_controls_html(config: AnimationConfig) -> str:
    if config.mode not in ("step", "reveal"):
        return ""
    return (
        '<div class="dd-motion-controls" data-motion-controls="true">\n'
        '  <button type="button" data-action="prev">Prev</button>\n'
        '  <button type="button" data-action="play">Play</button>\n'
        '  <button type="button" data-action="pause">Pause</button>\n'
        '  <button type="button" data-action="next">Next</button>\n'
        '  <button type="button" data-action="replay">Replay</button>\n'
        '  <span class="dd-motion-status" aria-live="polite">Static complete</span>\n'
        "</div>"
    )


def build_animation_script(config: AnimationConfig) -> str:
    if config.mode not in ("step", "reveal"):
        return ""
    template = """<script>
(function(){
  var roots = document.querySelectorAll('[data-motion-root]');
  roots.forEach(function(root){
    var items = Array.prototype.slice.call(root.querySelectorAll('[data-motion-item="true"]'));
    if (!items.length) return;
    var steps = items.map(function(el){ return Number(el.getAttribute('data-step') || '1'); });
    var maxStep = Math.max.apply(null, steps);
    var cur = maxStep;
    var timer = null;
    var status = root.querySelector('.dd-motion-status');
    function apply(step) {
      cur = Math.max(0, Math.min(maxStep, step));
      items.forEach(function(el){
        var s = Number(el.getAttribute('data-step') || '1');
        if (s <= cur) el.classList.add('is-visible');
        else el.classList.remove('is-visible');
      });
      root.setAttribute('data-frame', cur >= maxStep ? 'end' : 'step-' + cur);
      if (status) status.textContent = cur >= maxStep ?
        'Complete (' + maxStep + '/' + maxStep + ')' : 'Step ' + cur + ' of ' + maxStep;
    }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function play() {
      stop();
      if (cur >= maxStep) apply(0);
      timer = setInterval(function(){
        if (cur >= maxStep) { stop(); return; }
        apply(cur + 1);
      }, __HOLD_MS__);
    }
    root.classList.add('motion-ready');
    var controls = root.querySelector('[data-motion-controls]');
    if (controls) {
      controls.addEventListener('click', function(ev){
        var btn = ev.target && ev.target.closest ? ev.target.closest('button[data-action]') : null;
        if (!btn) return;
        var act = btn.getAttribute('data-action');
        if (act === 'prev') { stop(); apply(cur - 1); }
        else if (act === 'next') { stop(); apply(cur + 1); }
        else if (act === 'pause') { stop(); }
        else if (act === 'play') { play(); }
        else if (act === 'replay') { apply(0); play(); }
      });
    }
    if ('__MODE__' === 'reveal' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      apply(0);
      play();
    } else {
      apply(maxStep);
    }
  });
})();
</script>"""
    return (
        template.replace(
            "      if (status) status.textContent = cur >= maxStep ?\n        ",
            "      if (status) status.textContent = cur >= maxStep ? ",
        )
        .replace(
            "    if ('__MODE__' === 'reveal' &&\n        ",
            "    if ('__MODE__' === 'reveal' && ",
        )
        .replace("__HOLD_MS__", str(config.hold_duration_ms))
        .replace("__MODE__", config.mode)
    )
