# POP! ARCADE

A browser game portal. Fighting, racing, platforming, adventure, soccer,
twin-stick shooting, stealth, café management, gravity rescue, deep-sea treasure diving, a wind-blown basketball duel, a deckbuilding dungeon descent, a crystal-garden tower defense, an idol rhythm stage and a pixel knight's endless sprint — every game is a complete little world with
animated menus, original music and sound, particles, a polished HUD, and
controls for keyboard, mouse, gamepad and touch.

**▶ Play: https://shrullxander.github.io/web-games/**

## Games

| Game | Genre | About |
| --- | --- | --- |
| [Colosseum Clash](ps2/colosseum-clash/) | Fighting | Torch-lit arena brawler. Story mode, combos, per-character skills and cinematic ultis. |
| [Neon City Racer](ps2/neon-city-racer/) | Racing | Beat 3 rivals over 2 laps through a neon city, checkpoint gate to checkpoint gate. |
| [Sky Island Adventure](ps2/sky-island-adventure/) | Platformer | Leap between floating islands. Earn 3 stars: finish, collect 70% of crystals, beat par time. |
| [Dragon Valley](ps2/dragon-valley/) | Adventure | Four chapters of quests and combat to wake the valley's guardian dragon. |
| [Turbo Soccer Arena](ps2/turbo-soccer-arena/) | Sports | Fast, physical arena soccer under the floodlights. Sprint, tackle, shoot. |
| [Void Swarm Arena](ps2/void-swarm-arena/) | Shooter | Hold the void arena against endless swarm waves. Dash, bomb, upgrade between waves. |
| [Shadow Heist](ps2/shadow-heist/) | Stealth | Slip through a moonlit museum, dodge flashlight cones and lasers, lift the Emerald of Avaris. |
| [Cosmic Café Tycoon](ps2/cosmic-cafe-tycoon/) | Simulation | Run an orbital café: mix cosmic drinks, serve alien customers, upgrade between days. |
| [Orbit Rescue](ps2/orbit-rescue/) | Physics | Slingshot a rescue pod around planet gravity, pick up stranded astronauts, grab stars and dock at the station. |
| [Deep Sea Diver](ps2/deep-sea-diver/) | Exploration | Dive a reef, a sunken wreck and the abyss trench for treasure on limited oxygen. Refill at bubble vents, dodge sharks, surface through the boat ring. |
| [Hoop Shot Arena](ps2/hoop-shot-arena/) | Sports | Turn-by-turn basketball duel: set angle and power, read the wind, swish for 3, catch fire on a streak. Moving hoop in later rounds, plus a 60-second shootout. |
| [Dungeon Deck](ps2/dungeon-deck/) | Card Battler | Deckbuilding card battler: draw 5, spend 3 Energy, read enemy intents, choose 1 of 3 reward cards after every battle, collect relics and potions, and descend 8 floors to the Dread Warden. |
| [Crystal Bloom Defense](ps2/crystal-bloom-defense/) | Tower Defense | Five anime guardians hold a crystal-garden path against 15 waves of slimes, bats, armored knights and Dread Golem bosses. Place, upgrade to Lv3, chain lightning, then endless mode. |
| [Starlight Stage Rhythm](ps2/starlight-stage-rhythm/) | Rhythm | Three original songs send star notes down four lanes under the spotlights. Tap on the beat, hold the long notes, build combo, pop Fever mode and chase the S grade while Mika dances and the crowd waves lightsticks. |
| [Pixel Pulse Runner](ps2/pixel-pulse-runner/) | Runner | 1D pixel-art endless runner: Sir Pip sprints the Dawn Meadows, Ember Dunes and Void Castle — double-jump, slide, stomp and slash through three stages to the Gate Golem boss. |

## How to play

Open the portal, pick a genre or search by name, open a game to see its
controls, then press **▶ PLAY**.

- **Keyboard:** move with WASD / arrow keys; action keys are shown in-game.
- **Touch:** on-screen stick and buttons appear automatically on phones.
- Sound starts after your first tap or key press (browser rule).

## The POP standard

Every game on the portal has to clear the same quality bar before it earns
its place:

- A real game world with its own identity, genre and mechanism
- Animated menu, HUD, pause and game-over flow
- Music + sound effects (WebAudio, no audio files)
- Particles, lighting and game feel, not just mechanics
- Full touch controls, playable on a phone
- Headless QA: 0 console errors before shipping

New games join the portal as they are finished.

## Tech

Plain HTML + JavaScript, with Three.js (`ps2/lib/three.min.js`, local copy)
for the 3D games and hand-drawn Canvas 2D for Cosmic Café Tycoon, Orbit Rescue, Hoop Shot Arena, Crystal Bloom Defense, Starlight Stage Rhythm and Pixel Pulse Runner, and hand-drawn SVG characters for Dungeon Deck.
No build step, no dependencies to install, no tracking. Open `index.html`
or serve the folder with any static server.

## License

MIT — see [LICENSE](LICENSE).
