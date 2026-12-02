// Every tuning number, colour and layout rect in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. Mushroom Hollow: a shady spore garden.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const BEST_KEY = 'mushroom-hollow-best-coins';

export const GAME_TITLE = 'Mushroom Hollow';
export const GAME_TITLE_UPPER = 'MUSHROOM HOLLOW';
export const GAME_TAGLINE = 'a shady spore garden';
export const GAME_INTRO = 'Grow mushrooms in the cool dark. No watering needed —';
export const GAME_INTRO_2 = 'spores fruit on their own. Weed, harvest, and mind the dark.';
export const WELCOME_LOG = 'Welcome to Mushroom Hollow. Plant a spore!';

export const DAYS_PER_SEASON = 7;
export const SEASON_COUNT = 4;
export const YEAR_DAYS = DAYS_PER_SEASON * SEASON_COUNT; // 28
export const START_COINS = 40;
export const SEASON_GOAL_COINS = 800;

export const SKY_ICON = 'moon'; // 'sun' or 'moon' for the header icon

export const THEME = {
  soil: '#3a2a20',
  soilDark: '#2a1e16',
  accent: '#b08aff',
  accentSoft: '#d9c2ff',
  panel: 'rgba(14, 10, 22, 0.76)',
  can: '#7a6a9e',
  canDark: '#4a3a6a',
};

export const SEASONS = [
  {
    name: 'Spring',
    short: 'SPR',
    skyTop: '#1a2a3a', skyBottom: '#5a8a7a', hill: '#3a5a3a', hillFar: '#5a7a4a',
    ground: '#4a6a3a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Damp earth, first caps.',
  },
  {
    name: 'Summer',
    short: 'SUM',
    skyTop: '#2a3a4a', skyBottom: '#7a9a6a', hill: '#4a6a3a', hillFar: '#6a8a4a',
    ground: '#5a7a3a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Warm shade, quick spores.',
  },
  {
    name: 'Autumn',
    short: 'AUT',
    skyTop: '#2a1a2a', skyBottom: '#c98a4a', hill: '#5a3a2a', hillFar: '#7a523a',
    ground: '#6a4a2a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Mushroom season. Best caps.',
  },
  {
    name: 'Winter',
    short: 'WIN',
    skyTop: '#0e1420', skyBottom: '#6a8aa8', hill: '#2a3a4a', hillFar: '#4a5a6a',
    ground: '#3a4a5a', leaf: '#79c25f', accent: '#ffd9e8', moon: '#fff3c4',
    blurb: 'Cold dark. Glowshrooms shine.',
  },
];

// Crops: growDays is the number of watered days to reach maturity. A crop grows one
// extra stage a day in its favourite season, and one extra on a fertilised day.
// shape: flower | fruit | root | pumpkin | herb | tree | mushroom | stalk.
export const CROPS = [
  {
    id: 'mooncap', name: 'Mooncap', key: '1', seedPrice: 6, sellPrice: 16,
    growDays: 3, season: 2, seasonName: 'Autumn', shape: 'mushroom',
    petal: '#e8d9ff', centre: '#ffffff', stem: '#5a4a7a',
    noWater: true,
    blurb: 'Loves Autumn.',
  },
  {
    id: 'glowshroom', name: 'Glowshroom', key: '2', seedPrice: 8, sellPrice: 20,
    growDays: 4, season: 3, seasonName: 'Winter', shape: 'mushroom',
    petal: '#5ad2ff', centre: '#eafcff', stem: '#2e6a7a',
    noWater: true,
    blurb: 'Loves Winter.',
  },
  {
    id: 'inkcap', name: 'Inkcap', key: '3', seedPrice: 5, sellPrice: 12,
    growDays: 2, season: 0, seasonName: 'Spring', shape: 'mushroom',
    petal: '#3a3a4a', centre: '#c8c8d8', stem: '#2a2a3a',
    noWater: true,
    blurb: 'Loves Spring.',
  },
  {
    id: 'fairyring', name: 'Fairy Ring', key: '4', seedPrice: 9, sellPrice: 22,
    growDays: 4, season: 1, seasonName: 'Summer', shape: 'mushroom',
    petal: '#ff8ac2', centre: '#ffe9f2', stem: '#6a3a5a',
    noWater: true,
    blurb: 'Loves Summer.',
  },
  {
    id: 'sporeberry', name: 'Sporeberry', key: '5', seedPrice: 7, sellPrice: 17,
    growDays: 3, season: 2, seasonName: 'Autumn', shape: 'fruit',
    petal: '#b08aff', centre: '#e8d9ff', stem: '#4a3a6a',
    noWater: true,
    blurb: 'Loves Autumn.',
  },
];

export const CROP_BY_ID = Object.fromEntries(CROPS.map((c) => [c.id, c]));
export const STAGE_COUNT = 5; // 0 seed, 1 sprout, 2 growing, 3 budding, 4 mature

// The garden's signature mechanic — see mechanics.js for the rule it runs.
export const MECHANIC = {
  kind: 'shade',
  name: 'Shade',
  line: '🍄 Mushrooms grow unwatered.',
};

export const RATING_TITLES = [
  'Master of Mushroom Hollow',
  'Spore Keeper',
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
