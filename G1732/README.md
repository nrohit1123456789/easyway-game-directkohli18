# G1732 — Alpine Rheostat Tramway

Single-screen 2D HTML5 Canvas logic game. Modulate coil resistance (`10–100 Ω`) across four cable-sheave rheostat mechanisms to control conveyor speeds and prevent gondola collisions while 10-second meltwater surges submerge lower control levers and crosswind gusts sway the cables.

## Controls
- **Pointer**: Click or drag any non-submerged rheostat lever on the right panel.
- **Keyboard**: `1–4` to select a line, `↑`/`→` (`+6 Ω`, slower) or `↓`/`←` (`-6 Ω`, faster).
- **Audio**: `M` key or **🔊 Sound / 🔇 Muted** button.
- **Reset**: `R` key or **Retry (R)** / **Play Again (R)** button.

## Sequential Verification (Level 1 → Level 2)

| Check | Inputs / Condition | Recorded Result |
| :--- | :--- | :--- |
| **L1 Guided Starter Stage** | Click **Start Tramway** (`#start-btn`). | `stage = "starter"`, `GOAL` shows `STARTER 0/2`, `WATER SURGE` shows `CALM`, hint `▲ Drag lever or press 1 + ↑/↓` appears. |
| **Keyboard & Pointer Input** | Press `1` + `ArrowUp` (`+6 Ω`); drag Line B knob via pointer (`getBoundingClientRect()`). | Both call `selectRheostat()` + `setRheostatResistance()`, updating `Ω` readout, rotating sheave spokes, and clearing the first-interaction hint. |
| **Boundary Cases** | Drag/press past `10 Ω` or `100 Ω`; attempt to adjust a submerged lever; near-miss crossing (`dx >= 22` or `dy >= 18`). | Resistance clamps to `[10, 100]`; submerged lever flashes red (`invalidFlashTimer = 0.45`) and ignores input; near-miss does not trigger collision. |
| **L1 → L2 Transition** | Complete `STARTER 2/2` and 3 surges (`LVL 1: 3/3 SURGES`), then click **Next: Level 2**. | **Level 1 Complete!** appears with `#next-btn`; clicking **Next: Level 2** loads `LEVEL_CONFIGS[2]` (`surgeGoal: 4`, `windMax: 1.35`, `spawnMin: 2.6`). |
| **Failure & Single Result** | Allow two gondolas to overlap (`dx < 22 && dy < 18`). | `endGame(..., false)` fires once (`if (gameOver) return;`), HUD freezes, and **Tramway Halted!** shows *"Two tramway gondolas collided over the mountain gorge!"*. |
| **Three Restarts** | 1) **Retry (R)** on L1 loss; 2) **Retry (R)** on L2 loss; 3) **Play Again (R)** after L2 win. | 1) Resets L1 (`stage = "starter"`). 2) Resets L2 (`stage = "active"`). 3) Restores `currentLevel = 1` (`stage = "starter"`). `if (!rafId)` prevents duplicate `requestAnimationFrame` loops. |

## Unrun Checks & Open Issues
- **Automated Live Browser / DevTools Console Run**: Not run in this environment because the `chrome_devtools` MCP server and `node` CLI are not available. Open `index.html` via a local static server to verify DevTools Console in your browser.

## Static Release Notes
- **Clean Relative Paths**: `index.html` loads `style.css` and `game.js` via relative paths with zero external dependencies and no debug overlays.
- **Winning Steps**:
  - **Level 1**: Adjust any rheostat (`1–4` + `↑`/`↓` or drag) to clear the starter hint and complete `STARTER 2/2`, then survive 3 meltwater surges (`LVL 1: 3/3 SURGES`) without a gondola collision. Click **Next: Level 2**.
  - **Level 2**: Pre-adjust lower Lines C & D during the initial `3.0s` recovery window before they submerge, then use the `2.0s` crosswind warnings and `3.0s` recovery windows to modulate upper Lines A & B through 4 surges (`LVL 2: 4/4 SURGES`) for **All Stages Complete!**.
- **AI Assistance & Team Changes**: Built iteratively with AI assistance across `G1732/index.html`, `G1732/style.css`, `G1732/game.js`, and `G1732/README.md` (960×540 responsive canvas, unified pointer/keyboard rheostat controls, sub-stepped AABB sprite-bounds collision, 3-phase crosswind cycle, Web Audio cues with mute toggle, and 2-stage progression).
