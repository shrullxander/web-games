// The screenshot scenes behind ?shot=play|start|autumn|end. Each one plays the real
// rules forward from a fresh world for a fixed number of days, steered by a simple
// autopilot — plant the cheapest seeds, water everything, harvest what is ripe,
// deliver any order the harvest fills — so the frame is what real play looks like
// and the same seed always gives the same frame.

import { CROPS, PLOT_COUNT } from './config.js';
import { SCREEN_PLAY, SCREEN_SUMMARY, SCREEN_TITLE } from './render.js';
import { isMature } from './crops.js';

function autopilotDay(world) {
  const s = world.state;
  // Clear weeds and pests first.
  for (let i = 0; i < PLOT_COUNT; i += 1) {
    const plot = s.plots[i];
    if (plot.weed || plot.pest) world.clearAt(i);
  }
  // Harvest what is ripe.
  for (let i = 0; i < PLOT_COUNT; i += 1) {
    const plot = s.plots[i];
    if (plot.crop && isMature(plot.crop)) world.harvestAt(i);
  }
  // Sell the harvest when the purse runs low, so the beds stay planted.
  if (s.coins < 25 && Object.keys(s.harvest).length > 0) world.sellAll();
  // Plant the cheapest seed the purse allows on every bare bed.
  for (let i = 0; i < PLOT_COUNT; i += 1) {
    const plot = s.plots[i];
    if (plot.crop || plot.weed) continue;
    const affordable = CROPS.filter((c) => (s.seeds[c.id] ?? 0) > 0 || s.coins >= c.seedPrice);
    if (affordable.length === 0) break;
    const def = affordable[i % affordable.length];
    if ((s.seeds[def.id] ?? 0) < 1) world.buySeed(def.id);
    s.selectedSeed = def.id;
    world.plantAt(i);
  }
  // Water every growing crop.
  for (let i = 0; i < PLOT_COUNT; i += 1) {
    if (s.plots[i].crop) world.waterAt(i);
  }
  // Deliver any order the harvest already fills.
  for (let i = s.orders.length - 1; i >= 0; i -= 1) {
    const order = s.orders[i];
    if ((s.harvest[order.cropId] ?? 0) >= order.qty) world.deliverOrder(i);
  }
}

function playDays(world, days) {
  for (let d = 0; d < days; d += 1) {
    autopilotDay(world);
    if (world.state.screen !== 'play') break;
    world.endDay();
  }
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * The mouse is parked over a bed with the watering can in hand for play scenes.
 */
export function stageShot(name, world) {
  const s = world.state;
  world.startGame();
  s.tool = 'water';
  s.selectedSeed = CROPS[0].id;
  if (name === 'start') {
    // A few days in, so the title screen shows beds at several growth stages.
    playDays(world, 3);
    s.mouse = { x: 520, y: 300 };
    return { screen: SCREEN_TITLE };
  }
  if (name === 'autumn') {
    playDays(world, 15);
    s.mouse = { x: 730, y: 430 };
    return { screen: SCREEN_PLAY };
  }
  if (name === 'end') {
    playDays(world, 27);
    // Make sure the year actually ends for the summary frame.
    while (s.screen === 'play') world.endDay();
    return { screen: SCREEN_SUMMARY };
  }
  // play: mid-Spring, beds at every stage, can in hand, orders on the board.
  playDays(world, 9);
  s.mouse = { x: 640, y: 260 };
  return { screen: SCREEN_PLAY };
}
