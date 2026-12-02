// The signature mechanic of this garden, driven by config MECHANIC.kind.
// Every kind is a real rule, not a label: bees hurry growth, tides water beds,
// compost feeds crops for free, a greenhouse keeps winter crops growing, market
// days double sell prices, orchard trees regrow after harvest, mushrooms grow
// without water, irrigation channels water neighbouring beds too, and drought
// rations the water to eight cans a day with rain as the only top-up.
// `golden` runs bees + market day + compost together.

import { MECHANIC } from './config.js';

const KIND = MECHANIC.kind;
// 'golden' bundles bees + market day + compost only — not tide, shade, heater,
// orchard or irrigation, which belong to their own gardens.
const GOLDEN_KINDS = new Set(['bees', 'market', 'compost']);
const HAS = (k) => KIND === k || (KIND === 'golden' && GOLDEN_KINDS.has(k));

/** Extra growth for one plot's crop overnight, beyond water/season/fertiliser. */
export function mechanicGrowthBonus(state, plot, def, seasonIndex, random) {
  let gain = 0;
  if (HAS('bees') && plot.water > 0 && random.chance(0.25)) {
    gain += 1;
    state.lastBees = (state.lastBees ?? 0) + 1;
  }
  if (HAS('shade') && def.noWater && plot.water === 0) {
    gain += 1; // mushrooms fruit in the dark, water or not
  }
  if (HAS('heater') && seasonIndex === 3) {
    gain += 1; // the greenhouse heater keeps winter beds warm
  }
  if (HAS('drought') && def.noWater && plot.water === 0) {
    gain += 1; // desert crops (cactus, agave, sagebrush) grow on dust alone
  }
  return gain;
}

/** Start-of-day effects, before growth: the tide waters every bed. */
export function mechanicDayStart(state) {
  if (HAS('tide') && state.day % 3 === 0) {
    for (const plot of state.plots) if (plot.crop) plot.water = 3;
    state.lastTide = true;
    return true;
  }
  state.lastTide = false;
  return false;
}

/** Watering one bed also waters its neighbours when irrigation channels run. */
export function mechanicWaterNeighbours(state, index) {
  if (!HAS('irrigation')) return 0;
  let n = 0;
  for (const j of [index - 1, index + 1, index - 4, index + 4]) {
    const plot = state.plots[j];
    if (plot && plot.crop && plot.water < 3) {
      plot.water = 3;
      n += 1;
    }
  }
  return n;
}

/** Harvest side effects. Returns true when the plant stays (orchard regrowth). */
export function mechanicOnHarvest(state, def) {
  if (HAS('compost')) state.compost = (state.compost ?? 0) + 1;
  if (HAS('orchard') && def.shape === 'tree') return true;
  return false;
}

/** Fertiliser is free while the compost heap has anything in it. */
export function mechanicFertiliseFree(state) {
  if (HAS('compost') && (state.compost ?? 0) > 0) {
    state.compost -= 1;
    return true;
  }
  return false;
}

/** Sell-price multiplier: market day doubles everything. */
export function mechanicSellMultiplier(state) {
  if (HAS('market') && state.day % 7 === 0) return 2;
  return 1;
}

/** Is today a market day? Shown in the panel so the player can plan for it. */
export function mechanicIsMarketDay(state) {
  return HAS('market') && state.day % 7 === 0;
}

/** One short line for the right panel, naming what the mechanic did today. */
export function mechanicNote(state) {
  if (HAS('tide') && state.lastTide) return '🌊 The tide watered every bed today!';
  if (HAS('market') && mechanicIsMarketDay(state)) return '🛍️ Market day — sell prices ×2 today!';
  if ((state.lastBees ?? 0) > 0) return `🐝 Bees hurried ${state.lastBees} crop${state.lastBees === 1 ? '' : 's'} along!`;
  if (HAS('compost') && (state.compost ?? 0) > 0) return `🌱 Compost heap: ${state.compost} — free fertiliser!`;
  if (HAS('irrigation')) return '💧 Channels water neighbouring beds too.';
  if (HAS('orchard')) return '🌳 Trees regrow after harvest.';
  if (HAS('shade')) return '🍄 Mushrooms grow even unwatered.';
  if (HAS('heater')) return '🔥 The greenhouse heater warms winter beds.';
  if (HAS('drought') && state.lastRain) return '🌧️ Rain fell overnight — every bed is soaked!';
  if (HAS('drought')) return `💧 Water cans: ${state.waterCans ?? 0} left today. Desert crops grow on dust alone.`;
  return '';
}
