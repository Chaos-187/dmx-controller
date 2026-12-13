# Regression log

Notes on user-visible bugs that regressed after a prior working state, plus how they were fixed and how to verify them. Use this when writing release notes (`npm run release:prepare`) so show-breaking fixes are not buried in commit history.

---

## Touch group / master dimmers did not dim LED washes

**Status:** Fixed (pending release after v1.4.7)  
**Reported:** 2025-12-13  
**Affects:** Touch UI (Lights group page), master dimmer on touch, sequences, latched touch/MIDI colour, static scenes with effects

### Symptoms

- LED pars, bars, and similar **washes** stayed at full brightness when adjusting the **group dimmer** or **master dimmer** in the touch Lights menu.
- Moving heads with a true hardware **dimmer × RGB** multiply were not the primary report; those fixtures should still dim via the dimmer channel only.

### Root cause (regression)

Playback and live-output code assumed **every fixture with a dimmer channel** uses hardware multiplication (dimmer scales RGB internally). That is correct for many moving-head washes, but **not** for typical LED pars/bars: the dimmer often does **not** gate RGB, so submasters must scale **red/green/blue/white** in software.

Additional gaps:

1. **Group submasters** were applied on the dimmer channel only during sequence playback; **group dimmer was not applied to RGB** on RGB-only fixtures during sequences.
2. **`POST /api/touch/master-dimmer`** updated `touchOverrides.masterDimmer` and broadcast WebSocket state but did **not** refresh DMX (unlike group dimmer, which pushed dimmer channels when idle).
3. While a **sequence was playing**, changing group/master dimmers did not force an immediate sequence tick, so output could lag until the next playhead update.

### Fix

| Area | Change |
|------|--------|
| `rgbNeedsSoftwareTouchDim(fixMap)` | Detect fixtures that need software RGB dimming: category `par`, `led_bar`, `multi_cell`, `pixel_tape`, or RGB without a global dimmer. |
| `applyTouchDimmerChain()` | Single path for touch **group** + **master** submasters: hardware-multiply fixtures dim on `dimmer` only; software-RGB fixtures dim colour channels and leave dimmer at full. |
| Sequence playback | `processSequenceAtTime()` uses `applyTouchDimmerChain()` for all dimmable channels (deck/crossfader scaling unchanged). |
| Master dimmer API | `refreshTouchSubmastersOnDmx()` — nudge sequence when playing; otherwise refresh group dimmer channels, scenes, and latched colour. |
| Group dimmer (idle) | `refreshTouchSubmastersIdleOutput()` after dimmer channel updates; nudge sequence when playing. |
| MIDI / touch colour | `sendColorToDmx()` always runs the dimmer chain on colour channels (not only RGB-only fixtures). |

**Primary code:** `server.js` (`applyTouchDimmerChain`, `rgbNeedsSoftwareTouchDim`, touch routes, `processSequenceAtTime`); `midi-controller.js` (`sendColorToDmx`).

**Behaviour reference:** [api.md — Touch submasters](./api.md#touch-submasters-master-and-group-dimmers), [sequencer-system.md — Touch submasters](./sequencer-system.md#touch-submasters-master-and-group-dimmers).

### Verification

1. Restart the hub after deploying.
2. **Idle + latched colour:** Set a wash group to a solid colour from touch; lower **group dimmer** then **master dimmer** — brightness should follow.
3. **Sequence playing:** Play a sequence with wash colour/effects; adjust group and master dimmers — output should update immediately and scale correctly.
4. **Moving head wash (hardware multiply):** Dim via dimmer channel only; RGB DMX should not be double-scaled (no “double dip”).
5. **Active scene with effects:** With a scene running effect entries on pars, dimmers should affect scene output without resetting effect phase (uses stored `sceneEffectStartTime`).

### Follow-up: moving head washes still not dimming (2025-12-13)

**Extra cause:** `ensureShutterOpenInUpdates()` in `effects-engine.js` pins the **dimmer channel to full** whenever a cue drives RGB/color but does not explicitly output dimmer — which overwrote touch **group** submasters every sequence frame.

**Extra fix:**

- Pass `applyTouchDimmerChain` into `ensureShutterOpenInUpdates` / `ensureManualProgramChannelsForRgbOutput` when filling default dimmer.
- Treat fixture category **`moving_head_wash`** like LED pars for software RGB submastering when the type has master RGB channels.

### Follow-up: LED washes typed as `moving_head` (2025-12-13)

**Symptom:** Deck **volume** fader dims washes; touch **group/master** does not.

**Cause:** Types such as “LED Moving Head Wash 14ch” were stored as category **`moving_head`**, so submasters only scaled the **dimmer** channel. These fixtures behave like pars (RGB sets brightness); the deck fader scales RGB, which is why volume worked.

**Fix:** `rgbNeedsSoftwareTouchDim()` treats **`moving_head`** with master RGB like LED washes (spots `moving_head_spot` and wheel-only movers unchanged). Optional type-name fallback (`wash` / `led` in the type name).

### Custom fixture types

If a wash is typed as `custom` (or another category) but behaves like a par (dimmer does not multiply RGB), set category to **par**, **led_bar**, or **moving_head_wash**, or extend `rgbNeedsSoftwareTouchDim()` in `server.js`.