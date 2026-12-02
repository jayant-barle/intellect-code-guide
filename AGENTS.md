<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

- Execute submitted Python only in a short-lived browser Web Worker; never spawn Python or execute submitted code in server functions, because production runs on an edge runtime and user code must not run on the server.
- Codebase analysis must consume bounded, normalized file entries from browser uploads or HTTPS repository fetches rather than host filesystem or subprocess access, so it remains portable to the edge runtime.
