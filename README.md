# Pop Arcade — Web Games

**6 console-class 3D browser games** on the road to 100. Free, no install, no
sign-up, no ads. Every game is a full 3D world with animated menus, music,
particles, a polished HUD, and keyboard + touch controls.

**▶ Play now: https://shrullxander.github.io/web-games/**

## The games

| Game | Genre | About |
| --- | --- | --- |
| ⭐ [Colosseum Clash](ps2/colosseum-clash/) | Fighting | Torch-lit arena brawler. Chain combos, guard, unleash your special. Best-of rounds with health + energy bars. |
| [Neon City Racer](ps2/neon-city-racer/) | Racing | Beat 3 rivals over 2 laps through a neon city, checkpoint gate to checkpoint gate. |
| [Sky Island Adventure](ps2/sky-island-adventure/) | 3D Platformer | Leap between floating islands. Earn 3 stars: finish, collect 70% of crystals, beat par time. |
| [Dragon Valley](ps2/dragon-valley/) | Action Adventure | Four chapters of quests and combat to wake the valley's guardian dragon. |
| [Turbo Soccer Arena](ps2/turbo-soccer-arena/) | Sports | Fast, physical arena soccer under the floodlights. Sprint, tackle, shoot. |
| [Void Swarm Arena](ps2/void-swarm-arena/) | Twin-Stick Shooter | Hold the void arena against endless swarm waves. Dash, bomb, upgrade between waves. |

## How to play

Open the launcher, pick a game, press **▶ PLAY**. Each game shows its own
controls on its menu screen.

- **Keyboard:** move with WASD / arrow keys; action keys are shown in-game.
- **Touch:** on-screen stick and buttons appear automatically on phones.
- Sound starts after your first tap or key press (browser rule).

## The POP standard

This arcade restarted from zero — the old 47 mini-games are retired. From now
on, every new game must clear the quality bar before it earns a slot:

- Real 3D world (Three.js, vendored locally in `ps2/lib/` — no CDN)
- Animated menu, HUD, pause and game-over flow
- Music + sound effects (WebAudio, no audio files)
- Particles, lighting and game feel, not just mechanics
- Full touch controls, playable on a phone
- A different genre/mechanism from the previous games
- Headless QA: 0 console errors before shipping

Progress: **6 / 100 arcade games (6%)**. One new arcade game at a time, each in a
different genre. Trust the process.

## Tech

Plain HTML + JavaScript + Three.js (`ps2/lib/three.min.js`, local copy).
No build step, no dependencies to install, no tracking. Open `index.html`
or serve the folder with any static server.

## License

MIT — see [LICENSE](LICENSE).
