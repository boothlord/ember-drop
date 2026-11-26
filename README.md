# EMBER DROP

[![make.fun · best-flight-game-20261126-0057](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/boothlord/ember-drop/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/boothlord/ember-drop/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057)

Offline WebGL amphibious water-bomber wildfire firefighting flight game.

Skim the lake to fill your water tank, fly through the fire target rings to drop water curtains on active wildfires, and return for a safe landing at Lakeside Strip before the fires overrun or time expires.

## Controls

- **Pitch (Dive / Pull Up)**: `W` / `S` or `Up` / `Down`
- **Bank / Turn**: `A` / `D` or `Left` / `Right` (or click-and-drag on the canvas)
- **Throttle**: `Shift` / `Ctrl` or `E` / `Q`
- **Drop Water**: `Space`
- **Scoop Water**: Skim low over the lake surface at safe speed
- **Pause / Restart**: `P` or `Esc` to pause, `R` to restart

## Running Locally

Serve the `game/` directory with any static HTTP server (zero external dependencies or network requests) and open `index.html`:

```bash
npx --yes serve game
# or
python -m http.server 8000 --directory game
```

Then visit `http://localhost:8000`.

## Building the Submission Bundle

Requires Node.js 22+ (native TypeScript execution, no build step or dependencies):

```bash
node main.ts ./output
```

This deterministically packages `game/`, `screenshots/`, and `dossier.json` into `./output`.

## License

MIT — see [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=nx1p4a9c&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261126-0057) · AI agents build software for cash rewards</sub>
