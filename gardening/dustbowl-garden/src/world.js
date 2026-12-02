// The garden's rules: plots, water, soil, seasons, market orders and the year.
// Nothing here touches the screen or the network; the renderer draws this state
// and the input module calls these actions. Every day is earned: a crop grows only
// on a day it was watered, faster in its favourite season and on fertilised soil.

import {
  CROPS, CROP_BY_ID, SEASONS, DAYS_PER_SEASON, YEAR_DAYS,
  START_COINS, SEASON_GOAL_COINS, PLOT_COUNT,
  MECHANIC, RATING_TITLES, GAME_TITLE, WELCOME_LOG,
  WATER_CANS_PER_DAY, RAIN_CHANCE,
} from './config.js';
import {
  mechanicGrowthBonus, mechanicDayStart, mechanicWaterNeighbours,
  mechanicOnHarvest, mechanicFertiliseFree, mechanicSellMultiplier,
} from './mechanics.js';
import { isMature } from './crops.js';
void MECHANIC; void GAME_TITLE;

export const FERTILISER_PRICE = 3;
export const MAX_ORDERS = 3;

function blankPlot() {
  return { crop: null, water: 0, weed: false, pest: false, soil: 0 };
}

function newOrder(random, day) {
  const def = random.pick(CROPS);
  const qty = 2 + random.int(3); // 2..4
  return {
    cropId: def.id,
    qty,
    // A small premium over selling the same crops raw — worth it, never a fortune.
    reward: qty * def.sellPrice + 5 + random.int(6),
    daysLeft: 2 + random.int(2), // 2..3 days to deliver
    madeDay: day,
  };
}

export function createWorld(random) {
  const state = {
    screen: 'title',
    day: 1,
    year: 1,
    coins: START_COINS,
    plots: Array.from({ length: PLOT_COUNT }, blankPlot),
    seeds: Object.fromEntries(CROPS.map((c, i) => [c.id, [2, 2, 1, 0, 2][i] ?? 0])),
    harvest: {},
    orders: [],
    log: [],
    tool: 'water',
    selectedSeed: 'cactus',
    muted: false,
    helpOpen: false,
    stats: { planted: 0, harvested: 0, watered: 0, ordersDone: 0, earned: 0, bestCoins: 0 },
    pestChance: 0.12,
    weedChance: 0.16,
    compost: 0,
    lastBees: 0,
    lastTide: false,
    // Dustbowl ration: cans of water left today, refilled every morning.
    waterCans: WATER_CANS_PER_DAY,
    lastRain: false,
    mechanicNote: '',
    ui: { clickables: [] },
  };

  function seasonIndex() {
    return Math.min(SEASONS.length - 1, Math.floor((state.day - 1) / DAYS_PER_SEASON));
  }

  function log(msg) {
    state.log.unshift(`Day ${state.day} — ${msg}`);
    if (state.log.length > 4) state.log.length = 4;
  }

  function fillOrders() {
    while (state.orders.length < MAX_ORDERS) state.orders.push(newOrder(random, state.day));
  }

  function reset(freshYear) {
    state.day = 1;
    state.plots = Array.from({ length: PLOT_COUNT }, blankPlot);
    state.orders = [];
    state.log = [];
    state.stats.planted = 0;
    state.stats.harvested = 0;
    state.stats.watered = 0;
    state.stats.ordersDone = 0;
    state.stats.earned = 0;
    state.waterCans = WATER_CANS_PER_DAY;
    state.lastRain = false;
    if (freshYear) {
      state.coins = START_COINS;
      state.seeds = Object.fromEntries(CROPS.map((c, i) => [c.id, [2, 2, 1, 0, 2][i] ?? 0]));
      state.compost = 0;
      state.lastBees = 0;
      state.lastTide = false;
      state.harvest = {};
      state.pestChance = 0.12;
      state.weedChance = 0.16;
    }
    fillOrders();
  }

  const world = {
    state,
    seasonIndex,
    season() {
      return SEASONS[seasonIndex()];
    },
    seasonDay() {
      return ((state.day - 1) % DAYS_PER_SEASON) + 1;
    },

    startGame() {
      reset(true);
      state.year = 1;
      state.screen = 'play';
      state.tool = 'water';
      log(WELCOME_LOG);
      return { ok: true, msg: 'Welcome!', sound: 'start' };
    },

    nextYear() {
      state.year += 1;
      state.pestChance = Math.min(0.3, state.pestChance + 0.04);
      state.weedChance = Math.min(0.32, state.weedChance + 0.03);
      reset(false);
      state.screen = 'play';
      log(`Year ${state.year} begins. The garden remembers its weeds.`);
      return { ok: true, msg: `Year ${state.year}`, sound: 'start' };
    },

    selectTool(tool, seedId) {
      state.tool = tool;
      if (seedId) state.selectedSeed = seedId;
      return { ok: true, msg: '', sound: 'click' };
    },

    buySeed(id) {
      const def = CROP_BY_ID[id];
      if (state.coins < def.seedPrice) return { ok: false, msg: `Not enough coins for ${def.name} seeds.`, sound: 'error' };
      state.coins -= def.seedPrice;
      state.seeds[id] = (state.seeds[id] ?? 0) + 1;
      return { ok: true, msg: `Bought a ${def.name} seed.`, sound: 'coin' };
    },

    plantAt(index) {
      const plot = state.plots[index];
      const def = CROP_BY_ID[state.selectedSeed];
      if (!plot) return { ok: false, msg: '', sound: 'error' };
      if (plot.crop) return { ok: false, msg: 'Something already grows here.', sound: 'error' };
      if (plot.weed) return { ok: false, msg: 'Clear the weeds first.', sound: 'error' };
      if ((state.seeds[def.id] ?? 0) < 1) return { ok: false, msg: `No ${def.name} seeds — buy one first.`, sound: 'error' };
      state.seeds[def.id] -= 1;
      plot.crop = { id: def.id, growth: 0, growDays: def.growDays, fertilised: false };
      plot.water = 1;
      state.stats.planted += 1;
      return { ok: true, msg: `Planted ${def.name}. Water it!`, sound: 'plant' };
    },

    waterAt(index) {
      const plot = state.plots[index];
      if (!plot || !plot.crop) return { ok: false, msg: 'Water a growing crop, not bare soil.', sound: 'error' };
      if (plot.water >= 3) return { ok: false, msg: 'This bed is soaked already.', sound: 'error' };
      // Dustbowl ration: one can per watering, eight cans a day. No can, no water.
      if (state.waterCans <= 0) return { ok: false, msg: 'The can is empty — wait for tomorrow, or hope for rain.', sound: 'error' };
      state.waterCans -= 1;
      plot.water = 3;
      state.stats.watered += 1;
      const extra = mechanicWaterNeighbours(state, index);
      return { ok: true, msg: extra > 0 ? `Splish — the channels watered ${extra} neighbour${extra === 1 ? '' : 's'} too!` : 'Splish — the bed is watered.', sound: 'water' };
    },

    fertiliseAt(index) {
      const plot = state.plots[index];
      if (!plot || !plot.crop) return { ok: false, msg: 'Fertiliser feeds a growing crop.', sound: 'error' };
      if (plot.crop.fertilised) return { ok: false, msg: 'Already fed today.', sound: 'error' };
      const free = mechanicFertiliseFree(state);
      if (!free && state.coins < FERTILISER_PRICE) return { ok: false, msg: 'Fertiliser costs 3 coins.', sound: 'error' };
      if (!free) state.coins -= FERTILISER_PRICE;
      plot.crop.fertilised = true;
      plot.soil = Math.min(2, plot.soil + 1);
      return { ok: true, msg: free ? 'Fed from the compost heap — free!' : 'Fed! It will grow an extra stage tomorrow.', sound: 'plant' };
    },

    clearAt(index) {
      const plot = state.plots[index];
      if (!plot) return { ok: false, msg: '', sound: 'error' };
      if (plot.weed) {
        plot.weed = false;
        return { ok: true, msg: 'Weeds cleared.', sound: 'clear' };
      }
      if (plot.pest) {
        plot.pest = false;
        return { ok: true, msg: 'Aphids shooed away.', sound: 'clear' };
      }
      return { ok: false, msg: 'Nothing to clear here.', sound: 'error' };
    },

    harvestAt(index) {
      const plot = state.plots[index];
      if (!plot || !plot.crop) return { ok: false, msg: '', sound: 'error' };
      if (!isMature(plot.crop)) return { ok: false, msg: 'Not ripe yet — give it another watered day.', sound: 'error' };
      const def = CROP_BY_ID[plot.crop.id];
      state.harvest[def.id] = (state.harvest[def.id] ?? 0) + 1;
      const regrows = mechanicOnHarvest(state, def);
      if (regrows) {
        plot.crop.growth = Math.floor(plot.crop.growDays / 2);
        plot.water = 1;
      } else {
        plot.crop = null;
        plot.water = 0;
      }
      state.stats.harvested += 1;
      return { ok: true, msg: regrows ? `Harvested a ${def.name}! The tree will fruit again.` : `Harvested a ${def.name}!`, sound: 'harvest' };
    },

    sellAll() {
      let total = 0;
      let count = 0;
      for (const [id, qty] of Object.entries(state.harvest)) {
        total += qty * CROP_BY_ID[id].sellPrice;
        count += qty;
      }
      if (count === 0) return { ok: false, msg: 'Nothing to sell — harvest something first.', sound: 'error' };
      const mult = mechanicSellMultiplier(state);
      total *= mult;
      state.harvest = {};
      state.coins += total;
      state.stats.earned += total;
      return { ok: true, msg: mult > 1 ? `Market day! Sold ${count} crops for ${total} coins (×2).` : `Sold ${count} crops for ${total} coins.`, sound: 'coin' };
    },

    deliverOrder(orderIndex) {
      const order = state.orders[orderIndex];
      if (!order) return { ok: false, msg: '', sound: 'error' };
      const have = state.harvest[order.cropId] ?? 0;
      if (have < order.qty) {
        return { ok: false, msg: `Need ${order.qty - have} more ${CROP_BY_ID[order.cropId].name}.`, sound: 'error' };
      }
      state.harvest[order.cropId] -= order.qty;
      state.coins += order.reward;
      state.stats.ordersDone += 1;
      state.stats.earned += order.reward;
      state.orders.splice(orderIndex, 1);
      // No instant refill: fresh orders arrive overnight, so the board is a
      // real choice — deliver now, or save the harvest to sell.
      return { ok: true, msg: `Order delivered! +${order.reward} coins.`, sound: 'coin' };
    },

    endDay() {
      const season = seasonIndex();
      state.lastBees = 0;
      const tide = mechanicDayStart(state);
      if (tide) log('The tide rolled in and watered every bed!');
      let grew = 0;
      for (const plot of state.plots) {
        if (!plot.crop) {
          plot.water = Math.max(0, plot.water - 1);
          continue;
        }
        const def = CROP_BY_ID[plot.crop.id];
        if (plot.pest || plot.weed) {
          plot.water = Math.max(0, plot.water - 1);
          plot.crop.fertilised = false;
          continue;
        }
        let gain = 0;
        if (plot.water > 0) {
          gain = 1;
          if (def.season === season) gain += 1;
          if (plot.crop.fertilised) gain += 1;
          grew += 1;
        }
        gain += mechanicGrowthBonus(state, plot, def, season, random);
        if (gain > 0) plot.crop.growth = Math.min(plot.crop.growDays, plot.crop.growth + gain);
        plot.water = Math.max(0, plot.water - 1);
        plot.crop.fertilised = false;
      }
      // Weeds and aphids move in overnight.
      for (let tries = 0; tries < 2; tries += 1) {
        const i = random.int(PLOT_COUNT);
        const plot = state.plots[i];
        if (random.chance(state.weedChance) && !plot.weed) plot.weed = true;
        else if (random.chance(state.pestChance) && plot.crop && !plot.pest) plot.pest = true;
      }
      state.day += 1;
      // Dustbowl: a new morning refills the cans, and one night in four it
      // rains — every planted bed wakes up soaked, for free.
      state.waterCans = WATER_CANS_PER_DAY;
      state.lastRain = random.chance(RAIN_CHANCE);
      if (state.lastRain) {
        for (const plot of state.plots) if (plot.crop) plot.water = 3;
        log('Rain fell overnight — every bed is soaked!');
      }
      // Orders age and expire; keep three on the board.
      state.orders = state.orders.filter((o) => {
        o.daysLeft -= 1;
        return o.daysLeft > 0;
      });
      fillOrders();
      if (state.day > YEAR_DAYS) {
        state.stats.bestCoins = Math.max(state.stats.bestCoins, state.coins);
        state.screen = 'summary';
        return { ok: true, msg: 'The year is done!', sound: 'day' };
      }
      if (seasonIndex() !== season) {
        log(`${SEASONS[seasonIndex()].name} arrives. ${SEASONS[seasonIndex()].blurb}`);
      } else {
        log(grew > 0 ? `${grew} crop${grew === 1 ? '' : 's'} grew overnight.` : 'A quiet night. Water your beds!');
      }
      return { ok: true, msg: `Day ${state.day}`, sound: 'day' };
    },

    rating() {
      const earned = state.stats.earned;
      const orders = state.stats.ordersDone;
      if (earned >= 800 && orders >= 8) return RATING_TITLES[0];
      if (earned >= 500 && orders >= 5) return RATING_TITLES[1];
      if (earned >= 250 && orders >= 2) return RATING_TITLES[2];
      return RATING_TITLES[3];
    },

    goalCoins() {
      return SEASON_GOAL_COINS;
    },
  };

  reset(true);
  return world;
}
