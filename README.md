# Game of the Amazons

Play online: https://peterkuo.github.io/amazons/

More tools: https://peterkuo.github.io/webApps/

A calm, minimal offline Game of the Amazons web app built for phones, tablets, and desktops.

## Features

- **Standard & Variant Boards**: Default **10×10 (4v4)**, plus **8×8 (4v4)**, **6×6 (2v2)**, and optional **Pie Rule** (swap on move 2).
- **6 Calibrated AI Levels**: Pure JavaScript engine featuring bidirectional Queen/King-move territory evaluation, separated-endgame move-count solver, two-stage candidate pruning, PVS Alpha-Beta, and Zobrist transposition table.
- **Full Chess-Family Experience**: Study Mode (classics, Pie Rule & trapping puzzles), Endgame Setup with shareable links & QR, Save/Load position codes & move records (`.txt` export & paste import), scrollable interactive move log, `opponentLevel`-adjusted evaluation, and zero-server WebRTC P2P play with 4-digit room codes & up to 8 spectators.
- **Offline & Portable**: Works offline via Service Worker or as a single portable `offline.html` (`Ctrl+S` / `⌘S`). Online multiplayer requires internet access (PeerJS Cloud signaling).
- **18 Languages**: Automatic primary-language detection with English fallback.

## Add to Home Screen

- **iPhone / iPad (Safari)**: Tap Share → **Add to Home Screen** → Add.
- **Android (Chrome)**: Open the ⋮ menu and choose **Install** or **Add to Home screen**.

## Privacy & Page Views

Game state and preferences stay in your browser's `localStorage`. On the official site (`https://peterkuo.github.io/amazons/`), [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page views under the fixed path `/amazons/` with no URL parameters, fragments, room codes, or game data. Local previews, offline launches, and downloaded HTML files do not report views.

## Local Development

```powershell
node tools/icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs tests/amazons.test.mjs
node tests/mutation.mjs
node tools/calibrate-levels.mjs
node tools/preview.mjs
```

I write under the pen name TaiOne, which sounds like Taiwan. I hope these little tools bring Taiwan a little closer to your heart.

[MIT License](LICENSE)
