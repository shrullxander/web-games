# Web Games

A collection of **14 free browser games** — 7 arcade games and 7 gardening games.
No install, no sign-up, no ads, no tracking. Every game is plain HTML + JavaScript
with zero dependencies and zero network requests, so they work offline too.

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

## Structure

```
index.html            Launcher page (all games, with screenshots)
arcade/<game>/        One folder per arcade game (index.html + src/ + thumb.jpg)
gardening/<game>/     One folder per gardening game (index.html + src/ + thumb.jpg)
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
