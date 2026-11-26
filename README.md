# EMBER DROP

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
