// Every tuning number, colour and layout rect in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. Moonpetal Acres: a moonlit garden you tend through four seasons.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const BEST_KEY = 'moonpetal-acres-best-coins';

export const DAYS_PER_SEASON = 7;
export const SEASON_COUNT = 4;
export const YEAR_DAYS = DAYS_PER_SEASON * SEASON_COUNT; // 28
export const START_COINS = 40;
export const SEASON_GOAL_COINS = 800;

export const SEASONS = [
  {
    name: 'Spring',
    short: 'SPR',
    skyTop: '#2b4a7a', skyBottom: '#7fae8e', hill: '#4c7a54', hillFar: '#6a9a6a',
    ground: '#5d8a4a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Soft rain, quick sprouts.',
  },
  {
    name: 'Summer',
    short: 'SUM',
    skyTop: '#1f4d6e', skyBottom: '#e8b25a', hill: '#7a8a3a', hillFar: '#a8a05a',
    ground: '#8a7a35', leaf: '#a8c25a', accent: '#ff9d5c', moon: '#fff8d0',
    blurb: 'Long sun, thirsty soil.',
  },
  {
    name: 'Autumn',
    short: 'AUT',
    skyTop: '#2a2a55', skyBottom: '#c96a3a', hill: '#6e4a2a', hillFar: '#96683e',
    ground: '#7a5a30', leaf: '#d08a3a', accent: '#ffb347', moon: '#ffe9a8',
    blurb: 'Moonpetals glow brightest.',
  },
  {
    name: 'Winter',
    short: 'WIN',
    skyTop: '#141c33', skyBottom: '#5a7a9e', hill: '#3a4a66', hillFar: '#5a6e8e',
    ground: '#6a7a8e', leaf: '#7ac2c2', accent: '#bfe8ff', moon: '#eaf6ff',
    blurb: 'Frostmint thrives in the cold.',
  },
];

// Crops: growDays is the number of watered days to reach maturity. A crop grows one
// extra stage a day in its favourite season, and one extra on a fertilised day.
export const CROPS = [
  {
    id: 'moonpetal', name: 'Moonpetal', key: '1', seedPrice: 6, sellPrice: 14,
    growDays: 4, season: 2, seasonName: 'Autumn',
    petal: '#c9a8ff', centre: '#ffe9a8', stem: '#5a9e4a',
    blurb: 'Glows at night. Loves Autumn.',
  },
  {
    id: 'sunberry', name: 'Sunberry', key: '2', seedPrice: 5, sellPrice: 11,
    growDays: 3, season: 1, seasonName: 'Summer',
    petal: '#ff5a6e', centre: '#ffd166', stem: '#4a8a3a',
    blurb: 'Fast and sweet. Loves Summer.',
  },
  {
    id: 'starcarrot', name: 'Starcarrot', key: '3', seedPrice: 8, sellPrice: 20,
    growDays: 5, season: 0, seasonName: 'Spring',
    petal: '#ff8a2a', centre: '#ffe066', stem: '#3f7a33',
    blurb: 'Slow but pays well. Loves Spring.',
  },
  {
    id: 'glowpumpkin', name: 'Glowpumpkin', key: '4', seedPrice: 12, sellPrice: 30,
    growDays: 6, season: 1, seasonName: 'Summer',
    petal: '#ff7a1a', centre: '#ffd23e', stem: '#3a6e2e',
    blurb: 'The big one. Loves Summer.',
  },
  {
    id: 'frostmint', name: 'Frostmint', key: '5', seedPrice: 4, sellPrice: 9,
    growDays: 2, season: 3, seasonName: 'Winter',
    petal: '#5ad2c2', centre: '#eafcff', stem: '#2e7a6e',
    blurb: 'Quick and cool. Loves Winter.',
  },
];

export const CROP_BY_ID = Object.fromEntries(CROPS.map((c) => [c.id, c]));
export const STAGE_COUNT = 5; // 0 seed, 1 sprout, 2 growing, 3 budding, 4 mature

export const BEDS = 4;
export const PLOTS_PER_BED = 4;
export const PLOT_COUNT = BEDS * PLOTS_PER_BED;

// Layout (logical pixels). Header, left panel, garden, right panel, footer.
export const LAYOUT = {
  headerH: 58,
  leftX: 8, leftW: 192,
  gardenX: 212, gardenY: 70, gardenW: 852, gardenH: 506,
  rightX: 1076, rightW: 196,
  footerY: 598, footerH: 114,
  bedH: 116, bedGap: 14, plotW: 200, plotGap: 16,
};

export const TOOLS = {
  water: { name: 'Watering Can', key: 'W', hint: 'Watering can in hand — click a bed to water it.' },
  fertiliser: { name: 'Fertiliser', key: 'F', hint: 'Fertiliser in hand — click a growing crop to feed it (+1 growth tomorrow).' },
  shovel: { name: 'Shovel', key: 'X', hint: 'Shovel in hand — click weeds or aphids to clear them.' },
};
