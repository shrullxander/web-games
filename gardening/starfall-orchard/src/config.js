// Every tuning number, colour and layout rect in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. Starfall Orchard: a night orchard of fruit trees.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const BEST_KEY = 'starfall-orchard-best-coins';

export const GAME_TITLE = 'Starfall Orchard';
export const GAME_TITLE_UPPER = 'STARFALL ORCHARD';
export const GAME_TAGLINE = 'a night orchard of fruit trees';
export const GAME_INTRO = 'Grow fruit trees under falling stars. Water, feed,';
export const GAME_INTRO_2 = 'weed and harvest — trees fruit again after every pick.';
export const WELCOME_LOG = 'Welcome to Starfall Orchard. Plant a tree!';

export const DAYS_PER_SEASON = 7;
export const SEASON_COUNT = 4;
export const YEAR_DAYS = DAYS_PER_SEASON * SEASON_COUNT; // 28
export const START_COINS = 50;
export const SEASON_GOAL_COINS = 900;

export const SKY_ICON = 'moon'; // 'sun' or 'moon' for the header icon

export const THEME = {
  soil: '#4a3428',
  soilDark: '#382620',
  accent: '#c9a8ff',
  accentSoft: '#e8d9ff',
  panel: 'rgba(16, 10, 28, 0.74)',
  can: '#8a7ac2',
  canDark: '#5a4a8a',
};

export const SEASONS = [
  {
    name: 'Spring',
    short: 'SPR',
    skyTop: '#2a2a55', skyBottom: '#9a8ac2', hill: '#4a7a4a', hillFar: '#6a9a6a',
    ground: '#5a8a4a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Blossom falls like stars.',
  },
  {
    name: 'Summer',
    short: 'SUM',
    skyTop: '#1f2a5a', skyBottom: '#c9a8ff', hill: '#6a7a3a', hillFar: '#9a9a5a',
    ground: '#7a8a3a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Warm nights, sweet fruit.',
  },
  {
    name: 'Autumn',
    short: 'AUT',
    skyTop: '#2a1a4a', skyBottom: '#e08a5a', hill: '#6a4a2a', hillFar: '#96683e',
    ground: '#7a5a30', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Harvest moon, ripe plums.',
  },
  {
    name: 'Winter',
    short: 'WIN',
    skyTop: '#0e1226', skyBottom: '#7a8ac2', hill: '#2a3a55', hillFar: '#4a5a7a',
    ground: '#4a5a6a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Bare branches. Stars shine.',
  },
];

// Crops: growDays is the number of watered days to reach maturity. A crop grows one
// extra stage a day in its favourite season, and one extra on a fertilised day.
// shape: flower | fruit | root | pumpkin | herb | tree | mushroom | stalk.
export const CROPS = [
  {
    id: 'starapple', name: 'Star Apple', key: '1', seedPrice: 10, sellPrice: 26,
    growDays: 5, season: 2, seasonName: 'Autumn', shape: 'tree',
    petal: '#ff5a6e', centre: '#ffd166', stem: '#5a3a1a',
    blurb: 'Loves Autumn.',
  },
  {
    id: 'moonplum', name: 'Moon Plum', key: '2', seedPrice: 9, sellPrice: 24,
    growDays: 5, season: 0, seasonName: 'Spring', shape: 'tree',
    petal: '#b08aff', centre: '#e8d9ff', stem: '#4a2a5a',
    blurb: 'Loves Spring.',
  },
  {
    id: 'cometcherry', name: 'Comet Cherry', key: '3', seedPrice: 8, sellPrice: 21,
    growDays: 4, season: 1, seasonName: 'Summer', shape: 'tree',
    petal: '#ff2a4a', centre: '#ffffff', stem: '#3a2a1a',
    blurb: 'Loves Summer.',
  },
  {
    id: 'meteorpeach', name: 'Meteor Peach', key: '4', seedPrice: 11, sellPrice: 28,
    growDays: 6, season: 1, seasonName: 'Summer', shape: 'tree',
    petal: '#ff9a5a', centre: '#ffe066', stem: '#5a3a1a',
    blurb: 'Loves Summer.',
  },
  {
    id: 'galaxyfig', name: 'Galaxy Fig', key: '5', seedPrice: 7, sellPrice: 18,
    growDays: 4, season: 2, seasonName: 'Autumn', shape: 'tree',
    petal: '#7a5ad2', centre: '#c9a8ff', stem: '#3a2a4a',
    blurb: 'Loves Autumn.',
  },
];

export const CROP_BY_ID = Object.fromEntries(CROPS.map((c) => [c.id, c]));
export const STAGE_COUNT = 5; // 0 seed, 1 sprout, 2 growing, 3 budding, 4 mature

// The garden's signature mechanic — see mechanics.js for the rule it runs.
export const MECHANIC = {
  kind: 'orchard',
  name: 'Orchard',
  line: '🌳 Trees fruit again after harvest.',
};

export const RATING_TITLES = [
  'Master of Starfall Orchard',
  'Orchard Keeper',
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
