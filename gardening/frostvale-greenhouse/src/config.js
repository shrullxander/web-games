// Every tuning number, colour and layout rect in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. Frostvale Greenhouse: a winter glasshouse garden.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const BEST_KEY = 'frostvale-greenhouse-best-coins';

export const GAME_TITLE = 'Frostvale Greenhouse';
export const GAME_TITLE_UPPER = 'FROSTVALE GREENHOUSE';
export const GAME_TAGLINE = 'a winter glasshouse garden';
export const GAME_INTRO = 'Grow frost-hardy crops behind warm glass. Water, feed,';
export const GAME_INTRO_2 = 'weed and harvest — the heater keeps winter beds growing.';
export const WELCOME_LOG = 'Welcome to Frostvale Greenhouse. Plant something hardy!';

export const DAYS_PER_SEASON = 7;
export const SEASON_COUNT = 4;
export const YEAR_DAYS = DAYS_PER_SEASON * SEASON_COUNT; // 28
export const START_COINS = 45;
export const SEASON_GOAL_COINS = 850;

export const SKY_ICON = 'moon'; // 'sun' or 'moon' for the header icon

export const THEME = {
  soil: '#4a3a2e',
  soilDark: '#382a20',
  accent: '#7ad2ff',
  accentSoft: '#bfe8ff',
  panel: 'rgba(10, 20, 28, 0.74)',
  can: '#5a9ec2',
  canDark: '#3a7a9e',
};

export const SEASONS = [
  {
    name: 'Spring',
    short: 'SPR',
    skyTop: '#3a5a8a', skyBottom: '#a8c8d8', hill: '#5a8a6a', hillFar: '#8ab89a',
    ground: '#6a9a6a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Thaw. Peas push through.',
  },
  {
    name: 'Summer',
    short: 'SUM',
    skyTop: '#2a6a9a', skyBottom: '#c8e8f0', hill: '#6a9a4a', hillFar: '#9ac27a',
    ground: '#7aa85a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Brief sun, quick growth.',
  },
  {
    name: 'Autumn',
    short: 'AUT',
    skyTop: '#3a4a7a', skyBottom: '#d8a05a', hill: '#7a6a4a', hillFar: '#a88a5a',
    ground: '#8a7a4a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Golden light, last bulbs.',
  },
  {
    name: 'Winter',
    short: 'WIN',
    skyTop: '#141c33', skyBottom: '#7a9ec2', hill: '#3a4a66', hillFar: '#5a6e8e',
    ground: '#6a7a8e', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Deep frost. The heater hums.',
  },
];

// Crops: growDays is the number of watered days to reach maturity. A crop grows one
// extra stage a day in its favourite season, and one extra on a fertilised day.
// shape: flower | fruit | root | pumpkin | herb | tree | mushroom | stalk.
export const CROPS = [
  {
    id: 'frostmint', name: 'Frostmint', key: '1', seedPrice: 4, sellPrice: 9,
    growDays: 2, season: 3, seasonName: 'Winter', shape: 'herb',
    petal: '#5ad2c2', centre: '#eafcff', stem: '#2e7a6e',
    blurb: 'Loves Winter.',
  },
  {
    id: 'iceberry', name: 'Iceberry', key: '2', seedPrice: 7, sellPrice: 18,
    growDays: 4, season: 3, seasonName: 'Winter', shape: 'fruit',
    petal: '#7ac2ff', centre: '#eaf6ff', stem: '#3a6a8a',
    blurb: 'Loves Winter.',
  },
  {
    id: 'winterkale', name: 'Winter Kale', key: '3', seedPrice: 6, sellPrice: 15,
    growDays: 3, season: 3, seasonName: 'Winter', shape: 'herb',
    petal: '#4a9e6a', centre: '#c8f0d8', stem: '#2e6a4a',
    blurb: 'Loves Winter.',
  },
  {
    id: 'snowpea', name: 'Snowpea', key: '4', seedPrice: 5, sellPrice: 12,
    growDays: 3, season: 0, seasonName: 'Spring', shape: 'fruit',
    petal: '#a8d8a8', centre: '#eafcff', stem: '#3f7a33',
    blurb: 'Loves Spring.',
  },
  {
    id: 'glowbulb', name: 'Glowbulb', key: '5', seedPrice: 10, sellPrice: 26,
    growDays: 5, season: 2, seasonName: 'Autumn', shape: 'flower',
    petal: '#ffe98a', centre: '#fff3c4', stem: '#3a6e2e',
    blurb: 'Loves Autumn.',
  },
];

export const CROP_BY_ID = Object.fromEntries(CROPS.map((c) => [c.id, c]));
export const STAGE_COUNT = 5; // 0 seed, 1 sprout, 2 growing, 3 budding, 4 mature

// The garden's signature mechanic — see mechanics.js for the rule it runs.
export const MECHANIC = {
  kind: 'heater',
  name: 'Heater',
  line: '🔥 Heater warms winter beds.',
};

export const RATING_TITLES = [
  'Master of Frostvale',
  'Frost Gardener',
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
