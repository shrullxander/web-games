# Web Games

A collection of **47 free browser games** — 25 arcade, 7 gardening, 12 puzzle and
3 racing games. No install, no sign-up, no ads, no tracking. Every game is plain
HTML + JavaScript with zero dependencies and zero network requests, so they work
offline too.

## Play

- **Online (GitHub Pages):** open the Pages link for this repo and click Play on any game.
- **Locally:** serve this folder with any static server and open `index.html`:

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

Opening `index.html` directly from disk (`file://`) may not work for the games,
because browsers block ES modules loaded from `file://` — use a local server
(any of the commands above, or `npx serve`).

## Arcade

| Game | Genre | Controls |
| --- | --- | --- |
| Aurora Angler | Fishing | ← → move · Space cast |
| Fort Ember | Tower defense | 1 / 2 / 3 build · Space start wave |
| Pulse Drummer | Rhythm | D F J K |
| Crystal Delve | Digging | Arrow keys / WASD |
| Neon Courier | Driving | Arrow keys / WASD |
| Orb Alchemy | Bubble shooter | Mouse aim · Click / Space fire |
| Crypt Dash | Dungeon crawler | WASD / arrows · Space / click swing |
| Pixel Serpent | Snake | Arrows / WASD steer · P pause |
| Starfall Shooter | Space shooter | Arrows / WASD move · Space fire |
| Neon Bricks | Breakout | ← → / mouse move |
| Cosmic Pinball | Pinball | Z / M or ← → flippers · Space launch |
| Skyline Runner | Endless runner | Space / ↑ jump · ↓ slide |
| Pixel Peaks | Platformer | ← → move · Space jump |
| San Andreas Streets | Open city | WASD / arrows · E enter car · Shift run |
| Asteroids | Vector shooter | ← → rotate · ↑ thrust · Space fire · Shift hyperspace |
| Emberwing | One-button flyer | Space / click / tap flap · P pause · R restart |
| Stormkite | One-button flyer | Space / click / tap tug · P pause · R restart · M mute |
| Whack-a-Mole | Reaction | Click / tap a hole · 1–9 whack · P pause · R restart · M mute |
| Pong vs AI | Neon rally | Mouse / touch drag · ↑ ↓ or W S move · 1–3 difficulty · P pause · R restart · M mute |
| Penalty Shootout | Aim + timing | Mouse / touch aim · hold + release shoot · click to dive · P pause · R restart · M mute |
| Darts | Aim + timing | Mouse / touch / arrows aim · hold + release throw · P pause · R restart · M mute |
| Blackjack | Casino cards | Click chips to bet · H hit · S stand · D double · T split · U surrender · I hint · P pause · M mute |
| Pulsewave DJ | Rhythm | D F J K hit · hold long notes · tap lanes · P pause · M mute |
| Crystal Bastion | Tower defense | Click build · 1–4 towers · Space wave · U upgrade · X sell · F speed · P pause · M mute |
| Skybound Relic | Action platformer | ← → run · Space jump / wall-jump · Shift dash · P pause · M mute |

## Gardening

| Game | Theme | Controls |
| --- | --- | --- |
| Moonpetal Acres | Moonlit garden | Mouse · H help |
| Frostvale Greenhouse | Frosty greenhouse | Mouse · H help |
| Tidepool Garden | Coastal tidepool | Mouse · H help |
| Emberroot Farm | Volcanic farm | Mouse · H help |
| Dustbowl Garden | Dry dustbowl | Mouse · H help |
| Mushroom Hollow | Mushroom forest | Mouse · H help |
| Starfall Orchard | Orchard under falling stars | Mouse · H help |

In the gardening games you plant, water and harvest crops through four seasons;
days end on a key or a button, never on a timer — play at your own pace.

## Puzzle

| Game | Genre | Controls |
| --- | --- | --- |
| Memory Match | Memory | Mouse / touch · R restart |
| Number Merge | 2048 | Arrows / WASD · swipe |
| Minefield | Minesweeper | Click reveal · Right-click flag |
| Lumina Blocks | Falling blocks | ← → move · ↑ rotate · Space hard drop · C hold |
| Sokoban | Push-box puzzle | Arrows / WASD push · U undo · R restart · P pause |
| Sliding Puzzle | 15-puzzle | Click tile · Arrows / WASD move blank · swipe · U undo · R shuffle · P pause |
| Word Search | Hidden words | Drag letters · Click start then end · H hint · P pause · R restart |
| Solitaire | Klondike | Drag / click cards · Double-click to foundation · Draw 1 or 3 · U undo · H hint · A auto · P pause |
| Sudoku | Number puzzle | Click cell + number pad · 1–9 keys · N notes · H hint · U undo · P pause |
| Nonogram | Picross logic | Drag to paint · Right-click ✕ mark · Arrows + Space/X · H hint · U undo · P pause |
| Minesweeper Deluxe | Mine-sweeping logic | Click reveal · Right-click / long-press flag · Click number to chord · F flag mode · H hint · P pause |
| 2048 Deluxe | Tile-merging numbers | Arrows / WASD / swipe slide · U undo · T theme · P pause · R restart · M mute |

## Racing

| Game | Genre | Controls |
| --- | --- | --- |
| Sunset Racer | Circuit racer | ↑ accelerate · ← → steer |
| Drag Strip Racer | Drag racing | Hold Space gas · ↑/W shift · N nitro · P pause · R restart · M mute |
| Apex Drift Circuit | Drift circuit racer | W A S D / arrows drive · Space handbrake drift · Shift nitro · R reset · P pause · M mute |

## Structure

```
index.html            Launcher page (all games, with thumbnails)
arcade/<game>/        One folder per arcade game (index.html + src/)
gardening/<game>/     One folder per gardening game (index.html + src/)
puzzle/<game>/        One folder per puzzle game (index.html + src/)
racing/<game>/        One folder per racing game (index.html + src/)
thumbs/               One thumbnail per game (.jpg for the first 14, .svg for newer games)
```

Each game is self-contained in its own folder: open `arcade/crypt-dash/`,
for example, and it just works. Best scores are stored in the player's own
browser (`localStorage`) and never leave the device.

## Deploy to GitHub Pages

1. Push this folder to a public repository.
2. In the repo: **Settings → Pages → Build and deployment → Source: Deploy from a branch**,
   branch `main`, folder `/ (root)`.
3. Your games are live at `https://<username>.github.io/<repo>/`.

## License

MIT — see [LICENSE](LICENSE). Free to play, share and remix.
