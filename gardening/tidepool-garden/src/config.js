// Every tuning number, colour and layout rect in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. Tidepool Garden: a seaside garden.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const BEST_KEY = 'tidepool-garden-best-coins';

export const GAME_TITLE = 'Tidepool Garden';
export const GAME_TITLE_UPPER = 'TIDEPOOL GARDEN';
export const GAME_TAGLINE = 'a seaside garden';
export const GAME_INTRO = 'Grow salt-tolerant crops by the shore. Water, feed,';
export const GAME_INTRO_2 = 'weed and harvest — and let the tide water your beds.';
export const WELCOME_LOG = 'Welcome to Tidepool Garden. Plant something salty!';

export const DAYS_PER_SEASON = 7;
export const SEASON_COUNT = 4;
export const YEAR_DAYS = DAYS_PER_SEASON * SEASON_COUNT; // 28
export const START_COINS = 40;
export const SEASON_GOAL_COINS = 800;

export const SKY_ICON = 'moon'; // 'sun' or 'moon' for the header icon

export const THEME = {
  soil: '#5a4a30',
  soilDark: '#453620',
  accent: '#4ad2c2',
  accentSoft: '#9ae8d8',
  panel: 'rgba(8, 24, 28, 0.74)',
  can: '#4a9e9e',
  canDark: '#2e7a7a',
};

export const SEASONS = [
  {
    name: 'Spring',
    short: 'SPR',
    skyTop: '#2a6a9e', skyBottom: '#a8d8d0', hill: '#4a8a6a', hillFar: '#7ab89a',
    ground: '#5a8a5a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Soft rain, quick sprouts.',
  },
  {
    name: 'Summer',
    short: 'SUM',
    skyTop: '#1e5a8a', skyBottom: '#7ac2d8', hill: '#5a8a7a', hillFar: '#8ab89a',
    ground: '#6a9a6a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Warm waves, thirsty soil.',
  },
  {
    name: 'Autumn',
    short: 'AUT',
    skyTop: '#2a4a7a', skyBottom: '#e8a05a', hill: '#7a6a4a', hillFar: '#b89a6a',
    ground: '#8a7a4a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Low tide, fat melons.',
  },
  {
    name: 'Winter',
    short: 'WIN',
    skyTop: '#1a2a4a', skyBottom: '#8ab8d8', hill: '#4a6a8a', hillFar: '#7a9ab0',
    ground: '#5a7a8a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Cold surf. Beans hold on.',
  },
];

// Crops: growDays is the number of watered days to reach maturity. A crop grows one
// extra stage a day in its favourite season, and one extra on a fertilised day.
// shape: flower | fruit | root | pumpkin | herb | tree | mushroom | stalk.
export const CROPS = [
  {
    id: 'seaweed', name: 'Seaweed', key: '1', seedPrice: 5, sellPrice: 12,
    growDays: 3, season: 0, seasonName: 'Spring', shape: 'stalk',
    petal: '#3a9e6a', centre: '#c8f0d8', stem: '#2e7a4a',
    blurb: 'Loves Spring.',
  },
  {
    id: 'kelp', name: 'Kelp', key: '2', seedPrice: 6, sellPrice: 14,
    growDays: 4, season: 1, seasonName: 'Summer', shape: 'stalk',
    petal: '#2e8a5a', centre: '#a8e8c8', stem: '#1e6a3a',
    blurb: 'Loves Summer.',
  },
  {
    id: 'coralberry', name: 'Coralberry', key: '3', seedPrice: 8, sellPrice: 20,
    growDays: 4, season: 1, seasonName: 'Summer', shape: 'fruit',
    petal: '#ff6a8a', centre: '#ffd166', stem: '#3a7a2e',
    blurb: 'Loves Summer.',
  },
  {
    id: 'tidemelon', name: 'Tide Melon', key: '4', seedPrice: 11, sellPrice: 28,
    growDays: 5, season: 2, seasonName: 'Autumn', shape: 'pumpkin',
    petal: '#4ac2a2', centre: '#ffe066', stem: '#2e6a4a',
    blurb: 'Loves Autumn.',
  },
  {
    id: 'saltbean', name: 'Salt Bean', key: '5', seedPrice: 4, sellPrice: 9,
    growDays: 2, season: 3, seasonName: 'Winter', shape: 'fruit',
    petal: '#e8e0c8', centre: '#ffffff', stem: '#5a7a5e',
    blurb: 'Loves Winter.',
  },
];

export const CROP_BY_ID = Object.fromEntries(CROPS.map((c) => [c.id, c]));
export const STAGE_COUNT = 5; // 0 seed, 1 sprout, 2 growing, 3 budding, 4 mature

// The garden's signature mechanic — see mechanics.js for the rule it runs.
export const MECHANIC = {
  kind: 'tide',
  name: 'Tide',
  line: '🌊 The tide waters beds.',
};

export const RATING_TITLES = [
  'Master of Tidepool Garden',
  'Tide Gardener',
  'Green Thumb',
  'Sprout Tender',
];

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
