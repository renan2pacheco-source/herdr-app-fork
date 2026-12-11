# Browser pane responsive viewport

## Intent

Keep the rendered browser image at the right size when the Herdr side panel is
resized, and when a CLI-opened tab becomes active. The person should see the
page reflow to the visible pane rather than a desktop-sized page letterboxed and
shrunk inside it.

## Goals

- In desktop viewport mode, keep the active browser tab's logical and physical
  viewport dimensions synchronized with the browser pane after pane resizes and
  active-tab changes.
- A tab opened through `herdr-browser open --show` should adopt the visible
  pane's dimensions without a manual `herdr-browser viewport` command.
- Preserve explicit mobile/custom viewport choices.
- Avoid stale or racing resize responses overwriting the latest dimensions.

## Non-goals

- Change browser navigation, page interaction, or the browser toolbar.
- Force custom/mobile viewport presets to match the pane.
- Claim that screenshot capture proves compositor scanout.

## Constraints and approach

The `herdr-browser` mod already receives actual content size through
`on_size_change` and already sends `tab.viewport` updates in desktop mode.
Keep that path and use it for externally activated tabs as well. Coalesce or
reject stale asynchronous updates so a burst of panel resizes converges on the
latest pane size. Preserve existing CLI/RPC names and payloads.

## Verification

Unit tests cover whether a viewport sync is required after a tab switch and
whether a custom viewport is preserved. A practical test in the running Herdr
window opens a tab with `--show`, verifies the browser pane dimensions, then
expands and retracts the right panel and confirms the active tab and displayed
image follow both sizes.
