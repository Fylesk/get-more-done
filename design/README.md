# Work Nag ↔ Figma

Figma is the source for visual tokens and design intent. Code remains the source for executable behavior: persistence, timers, urgency, tray behavior, mic/camera detection, and native window handling.

## One-time Figma setup

1. Create a blank Figma Design file.
2. In Figma Desktop, open **Plugins → Development → Import plugin from manifest…**
3. Choose `design/figma-plugin/manifest.json`.
4. Run **Plugins → Development → Work Nag Bridge**.

The plugin creates:

- `Work Nag Tokens`: named color, radius, font, and motion values;
- `Work Nag screens`: editable strip, panel, task, done-banner, and nudge states;
- `spec/*` text nodes: implementation notes for behavior and prototype motion.

Keep `token/*` and `spec/*` node names unchanged. Everything else can be renamed and rearranged.

## Pulling the current Figma version

Create a Figma personal access token with file-content read access. Do not commit it.

```bash
FIGMA_FILE_KEY="<file key or full Figma URL>" \
FIGMA_ACCESS_TOKEN="<personal access token>" \
npm run figma:pull
```

The command:

1. reads the named token and spec nodes via Figma's REST API;
2. validates colors, radii, and safe animation bounds;
3. updates `design/tokens.json`;
4. writes behavior notes to `design/figma-handoff.json`;
5. exports named `Strip /`, `Panel /`, `Task /`, and `Nudge /` frames to `design/figma-snapshots`;
6. generates `src/renderer/src/design-tokens.css`.

After the token and file key are configured in the agent environment, the conversational command can simply be:

> Sync the current Figma design.

The agent should then run `npm run figma:pull`, inspect the token and handoff diff, implement any component/spec changes, test, and publish the self-update.

## What updates automatically

- ink, paper, signal, and surface colors;
- small, medium, and large radii;
- Sans and Mono font-family names;
- shake duration/repetitions;
- done-banner entrance and row-exit durations.

These are intentionally constrained. Invalid values stop the pull rather than breaking the app.

## What still needs implementation

Prototype connections and frame geometry are design intent, not executable Electron behavior. Changes to `spec/*`, component anatomy, window dimensions, or interaction flows are written to `design/figma-handoff.json`, and named frames are exported as PNGs, for an agent to review and implement. The pull command never rewrites urgency, persistence, native windows, or timers from arbitrary Figma prototype data.
