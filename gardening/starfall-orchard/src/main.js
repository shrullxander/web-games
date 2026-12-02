// Boot and the one loop: the world is event-driven — days end on a key or a
// button, never on a timer — so the loop only repaints. The game moves between
// three screens: title, play and the year-end summary, with help as an overlay.
//
// ?seed=N fixes the garden's random events. ?shot=start|play|autumn|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { BEST_KEY } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createRenderer, SCREEN_SUMMARY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const audio = createAudio();
const renderer = createRenderer(canvas);
createInput(canvas, world, audio);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best then lasts this visit only.
  }
}

world.state.stats.bestCoins = readBest();

function announce() {
  const s = world.state;
  const screen = s.screen === SCREEN_TITLE ? 'Title screen' : s.screen === SCREEN_SUMMARY ? 'Year summary' : 'Playing';
  status.textContent = `${screen}. ${world.season().name}, day ${s.day} of 28, year ${s.year}. ${s.coins} coins.`;
}

if (shot) {
  const staged = stageShot(shot, world);
  world.state.screen = staged.screen;
  if (staged.screen === SCREEN_SUMMARY) saveBest(world.state.stats.bestCoins);
  renderer.draw(world, 3.2);
  renderer.draw(world, 3.2);
  announce();
  window.__shotReady = true;
} else {
  // The world is event-driven — days end on a key or a button — so the loop
  // only repaints: growth, water and pests change on actions, never on a timer.
  let lastScreen = world.state.screen;
  function frame(now) {
    renderer.draw(world, now / 1000);
    if (world.state.screen !== lastScreen) {
      lastScreen = world.state.screen;
      if (lastScreen === SCREEN_SUMMARY) saveBest(world.state.stats.bestCoins);
      announce();
    }
    requestAnimationFrame(frame);
  }
  // Keep the status line fresh while playing (coins and day change on actions).
  setInterval(announce, 1000);
  requestAnimationFrame(frame);
}

window.__game = { world, seed };
