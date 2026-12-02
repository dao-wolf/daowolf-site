# CLAUDE.md

@AGENTS.md

## Claude Code notes

- Under an AI agent, Astro 7 starts `pnpm dev` and `pnpm preview` as background servers that keep running after the command returns. Check with `pnpm astro dev status`. When you're done, stop them with `pnpm astro dev stop` or `pnpm astro preview stop`, or pass `--ignore-lock` to run in the foreground.
