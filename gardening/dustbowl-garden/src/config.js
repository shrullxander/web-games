// Every tuning number, colour and layout rect in one place. The playfield is a fixed
// 1280x720 logical area; the renderer scales it to the window, so no rule below depends
// on the screen size. Dustbowl Garden: a dry-season garden where water is gold —
// eight cans a day for sixteen beds, desert crops that drink almost nothing, and
// the odd rainstorm that soaks everything for free. Choosing what to water IS the game.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const BEST_KEY = 'dustbowl-garden-best-coins';

export const GAME_TITLE = 'Dustbowl Garden';
export const GAME_TITLE_UPPER = 'DUSTBOWL GARDEN';
export const GAME_TAGLINE = 'a dry-season garden where water is gold';
export const GAME_INTRO = 'Grow desert crops on eight cans of water a day. Water, feed,';
export const GAME_INTRO_2 = 'weed and harvest — choose which beds drink, and pray for rain.';
export const WELCOME_LOG = 'Welcome to Dustbowl Garden. Eight cans. Sixteen beds. Choose well!';

// The ration: cans of water refilled every morning. Rain (see RAIN_CHANCE) is the
// only other water there is — a rainy night soaks every planted bed for free.
export const WATER_CANS_PER_DAY = 8;
export const RAIN_CHANCE = 0.25;

export const DAYS_PER_SEASON = 7;
export const SEASON_COUNT = 4;
export const YEAR_DAYS = DAYS_PER_SEASON * SEASON_COUNT; // 28
export const START_COINS = 45;
export const SEASON_GOAL_COINS = 850;

export const THEME = {
  soil: '#7a5230',
  soilDark: '#5e3d22',
  accent: '#ff9d2a',
  accentSoft: '#ffd166',
  panel: 'rgba(28, 18, 8, 0.74)',
  can: '#3a9ec2',
  canDark: '#2a7a98',
};

export const SKY_ICON = 'sun'; // 'sun' or 'moon' for the header icon

export const SEASONS = [
  {
    name: 'Spring',
    short: 'SPR',
    skyTop: '#c28a3a', skyBottom: '#e8c88a', hill: '#a87a3a', hillFar: '#c89a5a',
    ground: '#b08a4a', leaf: '#8aa84a', accent: '#ffd166', moon: '#fff3c4',
    blurb: 'Dry wind, stubborn sprouts.',
  },
  {
    name: 'Summer',
    short: 'SUM',
    skyTop: '#d8722a', skyBottom: '#f0c25a', hill: '#9a6a2a', hillFar: '#c08a3e',
    ground: '#a87a30', leaf: '#c29a3a', accent: '#ff9d5c', moon: '#fff8d0',
    blurb: 'Blazing sun. Water is gold.',
  },
  {
    name: 'Autumn',
    short: 'AUT',
    skyTop: '#8a5a2a', skyBottom: '#d89a4a', hill: '#7a5a28', hillFar: '#a87a3e',
    ground: '#96703a', leaf: '#b08a2a', accent: '#ffb347', moon: '#ffe9a8',
    blurb: 'Cooler nights, cracked earth.',
  },
  {
    name: 'Winter',
    short: 'WIN',
    skyTop: '#6a5a4a', skyBottom: '#c8b89a', hill: '#7a6a4a', hillFar: '#9a8a6a',
    ground: '#8a7a58', leaf: '#7a9a5a', accent: '#bfe8ff', moon: '#eaf6ff',
    blurb: 'Cold dust. Cacti do not mind.',
  },
];

// Crops: growDays is the number of watered days to reach maturity. A crop grows one
// extra stage a day in its favourite season, and one extra on a fertilised day.
// noWater crops (cactus, agave, sagebrush) also grow one stage on a dry day —
// they are the safe plant when the cans run out. The melon is the opposite:
// thirsty, slow, and worth a fortune. shape: flower | fruit | root | pumpkin |
// herb | tree | mushroom | stalk.
export const CROPS = [
  {
    id: 'cactus', name: 'Cactus', key: '1', seedPrice: 5, sellPrice: 14,
    growDays: 4, season: 1, seasonName: 'Summer', shape: 'stalk', noWater: true,
    petal: '#4a9e4a', centre: '#ff8a6a', stem: '#2e6a2e',
    blurb: 'Needs almost no water. Loves Summer.',
  },
  {
    id: 'agave', name: 'Agave', key: '2', seedPrice: 6, sellPrice: 16,
    growDays: 4, season: 0, seasonName: 'Spring', shape: 'herb', noWater: true,
    petal: '#7ac2a2', centre: '#eafcff', stem: '#2e7a5e',
    blurb: 'Thick leaves hold their drink. Loves Spring.',
  },
  {
    id: 'pricklypear', name: 'Prickly Pear', key: '3', seedPrice: 7, sellPrice: 19,
    growDays: 4, season: 1, seasonName: 'Summer', shape: 'fruit',
    petal: '#ff6a8a', centre: '#ffd166', stem: '#3a7a2e',
    blurb: 'Sweet and spiky. Loves Summer.',
  },
  {
    id: 'desertmelon', name: 'Desert Melon', key: '4', seedPrice: 13, sellPrice: 36,
    growDays: 6, season: 2, seasonName: 'Autumn', shape: 'pumpkin',
    petal: '#4ac2a2', centre: '#ffe066', stem: '#2e6a4a',
    blurb: 'Thirsty, slow, worth a fortune. Loves Autumn.',
  },
  {
    id: 'sagebrush', name: 'Sagebrush', key: '5', seedPrice: 4, sellPrice: 10,
    growDays: 3, season: 3, seasonName: 'Winter', shape: 'herb', noWater: true,
    petal: '#9ab89a', centre: '#eafcff', stem: '#5a7a5e',
    blurb: 'Grows on dust alone. Loves Winter.',
  },
];

export const CROP_BY_ID = Object.fromEntries(CROPS.map((c) => [c.id, c]));
export const STAGE_COUNT = 5; // 0 seed, 1 sprout, 2 growing, 3 budding, 4 mature

// The garden's signature mechanic. Drought: eight cans of water a day for sixteen
// beds, plus a 1-in-4 chance of overnight rain that soaks every bed for free.
// Cacti, agave and sagebrush grow even unwatered. The note shows in the panel.
export const MECHANIC = {
  kind: 'drought',
  name: 'Drought',
  line: '💧 8 cans a day — choose which beds drink.',
  note: (n) => (n > 0 ? `💧 ${n} can${n === 1 ? '' : 's'} left today.` : ''),
};

export const RATING_TITLES = [
  'Master of Dustbowl Garden',
  'Water Keeper',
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
  water: { name: 'Watering Can', key: 'W', hint: 'Watering can in hand — click a bed to water it. 8 cans a day!' },
  fertiliser: { name: 'Fertiliser', key: 'F', hint: 'Fertiliser in hand — click a growing crop to feed it (+1 growth tomorrow).' },
  shovel: { name: 'Shovel', key: 'X', hint: 'Shovel in hand — click weeds or aphids to clear them.' },
};
