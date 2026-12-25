# Karvaan Milestone Badges — Sound Design Package & QA Checklist

## 1. Spatial 10-Stem Mixer Architecture (Offline-First Web Audio API)
All reveal stems are procedurally synthesized in real time at the AudioContext native sample rate (typically 48kHz), routed through a master `GainNode` (`0.88`) and `DynamicsCompressorNode` peak limiter (`threshold: -3dB`, `ratio: 12:1`, `attack: 3ms`) targeting **≤ -1 dBTP peak** and comfortable **~ -16 LUFS integrated** playback without clipping.

| # | Stem | Role |
|---|------|------|
| 1 | `sub_bass` | Felt sub-bass swell across Stages 1–2 |
| 2 | `riser` | Filtered noise + harmonic tension rising into the freeze frame |
| 3 | `silence` | 200ms near-total silence ducking micro-pause right before burst |
| 4 | `impact` | Punch transient + low-pass sub-drop aligned with burst haptics |
| 5 | `metal_foley` | Bronze scrape/ring · Platinum steel ping · 24k gold coin shimmer |
| 6 | `spin_whoosh` | Stereo-panned Doppler noise sweep tracking live card `rotY` & velocity + air-cut edge tick |
| 7 | `shockwave` | Expanding low-mid thumps (1 / 2 / 3 by tier) |
| 8 | `chime` | C-major bronze bell · Dmaj9 glass harmonica · Cmaj9 orchestral brass/choir chord |
| 9 | `sparkle` | Stereo-spread decaying harmonic shimmer tail (2–3s) |
| 10 | `ambient_bed` | Soft tonal pad held during Reward and faded cleanly on Continue |

**Source Credits**: 100% original procedural synthesis created for Karvaan — zero third-party samples or external downloads required.

## 2. Tier Cue Sheets & Haptics

### TIER I — WANDERER (~5.0s · 50 Stamps · Brushed Bronze)
- `0.00s` Sub-bass swell in · *Haptics: accelerating light heartbeat ticks*
- `1.00s` Warm string & brush riser
- `1.80s` **200ms near-silence freeze frame**
- `2.00s` Bronze mallet impact + scrape · *Haptics: medium bronze thud + ring tap*
- `2.05s` Doppler spin whoosh (1 full Y turn, 720ms ease-out + overshoot + 250ms 0.3× slow-mo)
- `2.08s` Shockwave 1
- `2.22s` Clean C-major bronze bell chime
- `2.45s` Copper shimmer tail
- `3.00s` Wooden counter ticks (`0 → 50`) + ink-press title stamp
- `3.10s` Warm tonal ambient pad bed (fades on Continue)

### TIER II — RANGER (~7.0s · 100 Stamps · Platinum & Sapphire)
- `0.00s` Sub-bass swell in · *Haptics: accelerating crystal ticks*
- `1.00s` Glass harmonica tension riser
- `1.80s` **200ms near-silence freeze frame**
- `2.00s` Sapphire crystal shatter + platinum ping · *Haptics: double sapphire snap + fine rattle*
- `2.05s` Stereo whoosh segment 1 (1 turn + 15° X tilt + 250ms 0.3× slow-mo)
- `2.25s` Shockwave 1 · `2.70s` Shockwave 2
- `2.40s` Wide stereo Dmaj9 sapphire glass chord
- `2.95s` Sapphire crystal sparkle tail
- `3.90s` Crystalline counter ticks (`0 → 100`) + wide ambient pad bed

### TIER III — LEGEND (~10.0s · 200 Stamps · Obsidian, 24k Gold & Aurora)
- `0.00s` Sub-bass in · *Haptics: layered heartbeat crescendo*
- `1.00s` Orchestral riser start (`1.80s` peak)
- `2.00s` **200ms near-silence freeze frame**
- `2.20s` Gold-lightning crack, thunder rumble & orchestral hit · *Haptics: supernova thud + ripple*
- `2.40s` Doppler spin whoosh begins (2 Y turns + 250ms 0.3× slow-mo + 360° X barrel roll)
- `3.00s` Shockwave 1 · `3.60s` Shockwave 2 · `4.20s` Shockwave 3
- `4.60s` Choir-like pad & brass fanfare bloom
- `5.50s` Constellation gold shimmer cascade
- `6.20s` Counter ticks (`0 → 200`) + Bonus Legendary Gold Seal pop
- `9.00s` Halo bloom resolves · `9.50s` Cathedral pad fades

## 3. QA Checklist & Scope Confirmation
- [x] Existing stamp designs, stamp shapes, stamp ink animation, passport pages, check-in flow, and steps-completed progress UI untouched.
- [x] All deprecated badge names removed from code, copy, types, CSS, Firestore rules, blueprint, and notifications.
- [x] Config-driven `WANDERER (50)`, `RANGER (100)`, `LEGEND (200)` with progressive Passport shelf scale (`1.0×`, `1.05×`, `1.1×`).
- [x] Three.js PBR beveled 3D card mesh (`RoomEnvironment`, `CanvasTexture`, orbiting particles, dolly zoom) with automatic CSS 3D fallback for low-end / software WebGL.
- [x] Reduced motion switches cleanly to fade-in reveal with zero spinning or camera drift; photosensitivity-safe single soft flash (≤ 120ms).
- [x] Sound On/Off, Haptics On/Off, Sound Captions On/Off, Distance Units (`km`/`mi`), and Skip Repeat Animations toggles exposed on the Badges shelf.
- [x] Double-threshold unlocks queue lowest tier first; offline unlocks persist locally and flush on reconnect.
- [x] Card Back hides missing stats (zero fabricated numbers) and renders MapLibre route snapshot with graceful offline vector fallback.
- [x] Share modal generates 9:16 and 1:1 PNG exports with QR link.
