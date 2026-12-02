// Every tuning number, colour and layout rect in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. Emberroot Farm: an autumn harvest farm.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const BEST_KEY = 'emberroot-farm-best-coins';

export const GAME_TITLE = 'Emberroot Farm';
export const GAME_TITLE_UPPER = 'EMBERROOT FARM';
export const GAME_TAGLINE = 'an autumn harvest farm';
export const GAME_INTRO = 'Grow ember-warm crops for the harvest fair. Water, feed,';
export const GAME_INTRO_2 = 'weed and harvest — and turn scraps into rich compost.';
export const WELCOME_LOG = 'Welcome to Emberroot Farm. Plant something warm!';

export const DAYS_PER_SEASON = 7;
export const SEASON_COUNT = 4;
export const YEAR_DAYS = DAYS_PER_SEASON * SEASON_COUNT; // 28
export const START_COINS = 40;
export const SEASON_GOAL_COINS = 850;

export const SKY_ICON = 'sun'; // 'sun' or 'moon' for the header icon

export const THEME = {
  soil: '#5a3a20',
  soilDark: '#452a16',
  accent: '#ff7a2a',
  accentSoft: '#ffb347',
  panel: 'rgba(24, 14, 6, 0.74)',
  can: '#c25a2a',
  canDark: '#8a3a1a',
};

export const SEASONS = [
  {
    name: 'Spring',
    short: 'SPR',
    skyTop: '#5a7a3a', skyBottom: '#c8d89a', hill: '#6a8a3a', hillFar: '#9ab85a',
    ground: '#7a9a4a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Soft rain, quick sprouts.',
  },
  {
    name: 'Summer',
    short: 'SUM',
    skyTop: '#8a5a1a', skyBottom: '#f0c25a', hill: '#8a7a2a', hillFar: '#b89a3a',
    ground: '#9a8a30', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Long sun, thirsty soil.',
  },
  {
    name: 'Autumn',
    short: 'AUT',
    skyTop: '#5a2a1a', skyBottom: '#e07830', hill: '#7a4a20', hillFar: '#a86830',
    ground: '#8a5a28', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Ember light, fat pumpkins.',
  },
  {
    name: 'Winter',
    short: 'WIN',
    skyTop: '#2a2a3a', skyBottom: '#8a9ab0', hill: '#4a4a5a', hillFar: '#6a7a8a',
    ground: '#5a6a7a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Frost. Sage keeps warm.',
  },
];

// Crops: growDays is the number of watered days to reach maturity. A crop grows one
// extra stage a day in its favourite season, and one extra on a fertilised day.
// shape: flower | fruit | root | pumpkin | herb | tree | mushroom | stalk.
export const CROPS = [
  {
    id: 'emberpumpkin', name: 'Ember Pumpkin', key: '1', seedPrice: 12, sellPrice: 32,
    growDays: 6, season: 2, seasonName: 'Autumn', shape: 'pumpkin',
    petal: '#ff5a1a', centre: '#ffd23e', stem: '#3a6e2e',
    blurb: 'Loves Autumn.',
  },
  {
    id: 'cinnamonapple', name: 'Cinnamon Apple', key: '2', seedPrice: 9, sellPrice: 24,
    growDays: 5, season: 2, seasonName: 'Autumn', shape: 'tree',
    petal: '#d84a2a', centre: '#ffd166', stem: '#5a3a1a',
    blurb: 'Loves Autumn.',
  },
  {
    id: 'roastcorn', name: 'Roast Corn', key: '3', seedPrice: 7, sellPrice: 17,
    growDays: 4, season: 1, seasonName: 'Summer', shape: 'stalk',
    petal: '#ffd23e', centre: '#fff3c4', stem: '#3f7a2e',
    blurb: 'Loves Summer.',
  },
  {
    id: 'sage', name: 'Sage', key: '4', seedPrice: 4, sellPrice: 10,
    growDays: 2, season: 0, seasonName: 'Spring', shape: 'herb',
    petal: '#7ab89a', centre: '#eafcff', stem: '#2e7a5e',
    blurb: 'Loves Spring.',
  },
  {
    id: 'firepepper', name: 'Fire Pepper', key: '5', seedPrice: 8, sellPrice: 21,
    growDays: 4, season: 1, seasonName: 'Summer', shape: 'fruit',
    petal: '#ff2a1a', centre: '#ff8a6a', stem: '#3a7a2e',
    blurb: 'Loves Summer.',
  },
];

export const CROP_BY_ID = Object.fromEntries(CROPS.map((c) => [c.id, c]));
export const STAGE_COUNT = 5; // 0 seed, 1 sprout, 2 growing, 3 budding, 4 mature

// The garden's signature mechanic — see mechanics.js for the rule it runs.
export const MECHANIC = {
  kind: 'compost',
  name: 'Compost',
  line: '🌱 Harvests feed the compost.',
};

export const RATING_TITLES = [
  'Master of Emberroot Farm',
  'Harvest Keeper',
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
