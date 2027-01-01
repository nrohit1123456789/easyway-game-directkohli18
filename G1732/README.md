# G1732 — Alpine Rheostat Tramway

Single-screen 2D HTML5 Canvas logic game. Modulate coil resistance (`10–100 Ω`) across four cable-sheave rheostat mechanisms to control conveyor speeds and prevent gondola collisions while 10-second meltwater surges submerge lower control levers and crosswind gusts sway the cables.

## Controls
- **Pointer**: Click or drag any non-submerged rheostat lever on the right panel.
- **Keyboard**: `1–4` to select a line, `↑`/`→` (`+6 Ω`, slower) or `↓`/`←` (`-6 Ω`, faster).
- **Reset**: `R` key or **Retry (R)** / **Play Again (R)** button.

## Level 1 Playthrough & Verification

| Check | Inputs | Observed Result |
| :--- | :--- | :--- |
| **1. Fresh Load & First Hint** | Open `index.html`, click **Start Tramway** (`#start-btn`). | Overlay hides, `GOAL` shows `STARTER 0/2`, `WATER SURGE` shows `CALM`, and the hint `▲ Drag lever or press 1 + ↑/↓` appears below Line A's rheostat. |
| **2. First Valid Action** | Press `1`, then `ArrowUp` (or drag Line A knob right). | Line A resistance increases `45 Ω → 51 Ω`, `firstInteractionDone` becomes `true`, and the hint is removed. |
| **3. Incorrect Action (Collision)** | Leave crossing lines unmodulated so two gondolas overlap (`dx < 22 && dy < 18`). | `endGame(..., false)` fires immediately, HUD freezes, and overlay shows **Tramway Halted!** with reason *"Two tramway gondolas collided over the mountain gorge!"* and **Retry (R)**. |
| **4. Restart (`R` / Retry)** | Press `R` or click **Retry (R)**. | `resetGame()` restores all 4 lines to `45, 50, 55, 60 Ω`, clears `completed`/`submerged`/`gondolas`, resets `waterLevel = 500`, `surgeTimer = 10.0`, `stage = "starter"`, and restarts cleanly. |
| **5. Complete Winning Sequence** | Adjust Line A/B/C/D rheostats to stagger crossings through `STARTER 2/2`, then survive 3 meltwater surges (`LVL 1: 3/3 SURGES`) while adjusting upper levers as lower levers submerge. | `endGame(..., true)` fires, `#goal-val` freezes at `LVL 1: COMPLETE`, and overlay displays **Level 1 Complete!** with **Play Again (R)**. |
