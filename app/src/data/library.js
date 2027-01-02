// The starter exercise library: common gym lifts with the muscles they train.
// Primary muscles count as a full set for weekly volume, secondary as half.
// People can add their own exercises; those live in the database, not here.

export const MUSCLES = {
  chest: 'Chest',
  front_delts: 'Front delts',
  side_delts: 'Side delts',
  rear_delts: 'Rear delts',
  triceps: 'Triceps',
  biceps: 'Biceps',
  forearms: 'Forearms',
  traps: 'Traps',
  upper_back: 'Upper back',
  lats: 'Lats',
  lower_back: 'Lower back',
  abs: 'Abs',
  obliques: 'Obliques',
  glutes: 'Glutes',
  quads: 'Quads',
  hamstrings: 'Hamstrings',
  adductors: 'Adductors',
  calves: 'Calves',
};

export const EQUIPMENT = ['barbell', 'dumbbell', 'cable', 'machine', 'smith', 'bodyweight', 'kettlebell', 'band', 'ez-bar', 'other', 'cardio'];

const list = (s) => (s ? s.split(' ') : []);

// name, kind, equipment, primary, secondary, other names
const RAW = [
  // ---- chest
  ['Barbell bench press', 'weighted', 'barbell', 'chest', 'front_delts triceps', ['bench press', 'flat bench press', 'flat barbell bench press']],
  ['Incline barbell press', 'weighted', 'barbell', 'chest', 'front_delts triceps', ['incline bench press', 'incline barbell bench press']],
  ['Decline barbell press', 'weighted', 'barbell', 'chest', 'triceps', ['decline bench press', 'decline press', 'decline bench']],
  ['Close-grip bench press', 'weighted', 'barbell', 'triceps chest', 'front_delts', ['close grip bench']],
  ['Flat dumbbell bench press', 'weighted', 'dumbbell', 'chest', 'front_delts triceps', ['dumbbell bench press', 'db bench press', 'flat dumbbell press', 'dumbbell press']],
  ['Incline dumbbell press', 'weighted', 'dumbbell', 'chest', 'front_delts triceps', ['incline db press', 'incline dumbbell bench press']],
  ['Decline dumbbell press', 'weighted', 'dumbbell', 'chest', 'triceps', []],
  ['Dumbbell fly', 'weighted', 'dumbbell', 'chest', 'front_delts', ['dumbbell flye', 'flat dumbbell fly']],
  ['Incline dumbbell fly', 'weighted', 'dumbbell', 'chest', 'front_delts', ['incline fly']],
  ['Smith machine bench press', 'weighted', 'smith', 'chest', 'front_delts triceps', ['smith bench press']],
  ['Smith machine incline press', 'weighted', 'smith', 'chest', 'front_delts triceps', ['smith incline press', 'incline smith press']],
  ['Chest press machine', 'weighted', 'machine', 'chest', 'front_delts triceps', ['machine chest press', 'seated chest press']],
  ['Incline chest press machine', 'weighted', 'machine', 'chest', 'front_delts triceps', ['incline machine press', 'machine incline press']],
  ['Pec deck', 'weighted', 'machine', 'chest', 'front_delts', ['pec deck fly', 'machine fly', 'butterfly']],
  ['Cable fly', 'weighted', 'cable', 'chest', 'front_delts', ['cable crossover', 'standing cable fly', 'cable crossover fly', 'cable chest fly', 'cable crossover chest fly']],
  ['Low-to-high cable fly', 'weighted', 'cable', 'chest', 'front_delts', ['low to high fly', 'low cable fly']],
  ['High-to-low cable fly', 'weighted', 'cable', 'chest', '', ['high to low fly', 'high cable fly']],
  ['Push-up', 'bodyweight', 'bodyweight', 'chest', 'front_delts triceps', ['pushup', 'press up']],
  ['Incline push-up', 'bodyweight', 'bodyweight', 'chest', 'front_delts triceps', []],
  ['Decline push-up', 'bodyweight', 'bodyweight', 'chest', 'front_delts triceps', ['feet elevated push up']],
  ['Push-up plus', 'bodyweight', 'bodyweight', 'chest', 'front_delts triceps', []],
  ['Dips', 'bodyweight', 'bodyweight', 'chest triceps', 'front_delts', ['dip', 'chest dip', 'parallel bar dip']],
  ['Assisted dip', 'assisted', 'machine', 'chest triceps', 'front_delts', ['assisted dips', 'machine assisted dip']],
  ['Dumbbell pullover', 'weighted', 'dumbbell', 'lats chest', 'triceps', ['pullover']],

  // ---- shoulders
  ['Overhead press', 'weighted', 'barbell', 'front_delts', 'side_delts triceps', ['ohp', 'barbell overhead press', 'military press', 'standing press']],
  ['Seated dumbbell shoulder press', 'weighted', 'dumbbell', 'front_delts', 'side_delts triceps', ['dumbbell shoulder press', 'seated db shoulder press', 'db shoulder press']],
  ['Arnold press', 'weighted', 'dumbbell', 'front_delts', 'side_delts triceps', []],
  ['Shoulder press machine', 'weighted', 'machine', 'front_delts', 'side_delts triceps', ['machine shoulder press']],
  ['Smith machine shoulder press', 'weighted', 'smith', 'front_delts', 'side_delts triceps', ['smith shoulder press']],
  ['Landmine press', 'weighted', 'barbell', 'front_delts chest', 'triceps', []],
  ['Dumbbell lateral raise', 'weighted', 'dumbbell', 'side_delts', '', ['lateral raise', 'side raise', 'db lateral raise', 'side lateral raise']],
  ['Leaning dumbbell lateral raise', 'weighted', 'dumbbell', 'side_delts', '', ['leaning lateral raise']],
  ['Cable lateral raise', 'weighted', 'cable', 'side_delts', '', ['single arm cable lateral raise']],
  ['Behind-the-body cable lateral raise', 'weighted', 'cable', 'side_delts', '', ['behind the back cable lateral raise', 'behind body cable lateral raise']],
  ['Machine lateral raise', 'weighted', 'machine', 'side_delts', '', ['lateral raise machine']],
  ['Dumbbell front raise', 'weighted', 'dumbbell', 'front_delts', '', ['front raise']],
  ['Cable front raise', 'weighted', 'cable', 'front_delts', '', []],
  ['Upright row', 'weighted', 'barbell', 'side_delts traps', 'biceps', ['barbell upright row']],
  ['Rear-delt fly', 'weighted', 'dumbbell', 'rear_delts', 'upper_back', ['rear delt fly', 'reverse fly', 'bent over reverse fly', 'rear delt raise']],
  ['Incline bench rear-delt raise', 'weighted', 'dumbbell', 'rear_delts', 'upper_back', ['incline rear delt raise', 'chest supported rear delt raise']],
  ['Reverse pec deck', 'weighted', 'machine', 'rear_delts', 'upper_back', ['reverse pec deck fly', 'rear delt machine']],
  ['Cable rear-delt fly', 'weighted', 'cable', 'rear_delts', 'upper_back', ['cable reverse fly']],
  ['Face pull', 'weighted', 'cable', 'rear_delts', 'upper_back traps', ['rope face pull', 'cable face pull']],

  // ---- back
  ['Pull-ups', 'bodyweight', 'bodyweight', 'lats', 'biceps upper_back', ['pull up', 'pullup', 'wide grip pull up']],
  ['Chin-ups', 'bodyweight', 'bodyweight', 'lats biceps', 'upper_back', ['chin up', 'chinup']],
  ['Neutral-grip pull-up', 'bodyweight', 'bodyweight', 'lats', 'biceps upper_back', ['neutral grip pull up']],
  ['Assisted pull-up', 'assisted', 'machine', 'lats', 'biceps upper_back', ['assisted pull ups', 'machine assisted pull up', 'band assisted pull up']],
  ['Lat pulldown', 'weighted', 'cable', 'lats', 'biceps upper_back', ['lat pulldown (regular grip)', 'wide grip lat pulldown', 'pulldown', 'lat pull down']],
  ['Neutral-grip lat pulldown', 'weighted', 'cable', 'lats', 'biceps upper_back', ['close grip lat pulldown', 'v bar pulldown', 'neutral grip pulldown']],
  ['Single-arm lat pulldown', 'weighted', 'cable', 'lats', 'biceps', ['one arm lat pulldown']],
  ['Straight-arm cable pulldown', 'weighted', 'cable', 'lats', 'triceps', ['straight arm pulldown', 'straight arm cable pulldown', 'cable pullover']],
  ['Barbell row', 'weighted', 'barbell', 'upper_back lats', 'rear_delts biceps lower_back', ['bent over row', 'barbell bent over row']],
  ['Pendlay row', 'weighted', 'barbell', 'upper_back lats', 'rear_delts biceps lower_back', []],
  ['Dumbbell row', 'weighted', 'dumbbell', 'lats upper_back', 'rear_delts biceps', ['one arm dumbbell row', 'single arm dumbbell row', 'db row']],
  ['Chest-supported row', 'weighted', 'dumbbell', 'upper_back lats', 'rear_delts biceps', ['chest supported dumbbell row', 'incline dumbbell row', 'chest supported row (straight grip)']],
  ['Chest-supported machine row', 'weighted', 'machine', 'upper_back lats', 'rear_delts biceps', ['machine row', 'seated machine row']],
  ['T-bar row', 'weighted', 'barbell', 'upper_back lats', 'rear_delts biceps lower_back', ['t bar row', 'landmine row']],
  ['Smith machine row', 'weighted', 'smith', 'upper_back lats', 'rear_delts biceps', ['smith row', 'smith bent over row']],
  ['Seated cable row', 'weighted', 'cable', 'upper_back lats', 'rear_delts biceps', ['cable row', 'seated row', 'low row']],
  ['Single-arm cable row', 'weighted', 'cable', 'lats upper_back', 'biceps', ['one arm cable row']],
  ['Inverted row', 'bodyweight', 'bodyweight', 'upper_back lats', 'biceps rear_delts', ['bodyweight row', 'australian pull up']],
  ['Barbell shrug', 'weighted', 'barbell', 'traps', 'forearms', ['shrug', 'shrugs']],
  ['Dumbbell shrug', 'weighted', 'dumbbell', 'traps', 'forearms', ['db shrug']],
  ['Back extension', 'bodyweight', 'bodyweight', 'lower_back glutes', 'hamstrings', ['hyperextension', '45 degree back extension', 'roman chair']],

  // ---- arms
  ['Barbell curl', 'weighted', 'barbell', 'biceps', 'forearms', ['standing barbell curl']],
  ['EZ-bar curl', 'weighted', 'ez-bar', 'biceps', 'forearms', ['ez bar curl', 'ez curl']],
  ['Dumbbell curl', 'weighted', 'dumbbell', 'biceps', 'forearms', ['db curl', 'alternating dumbbell curl', 'bicep curl', 'curl', 'biceps curl']],
  ['Incline dumbbell curl', 'weighted', 'dumbbell', 'biceps', '', ['incline curl']],
  ['Hammer curl', 'weighted', 'dumbbell', 'biceps forearms', '', ['dumbbell hammer curl']],
  ['Rope hammer curl', 'weighted', 'cable', 'biceps forearms', '', ['cable hammer curl', 'cable rope hammer curl']],
  ['Preacher curl', 'weighted', 'ez-bar', 'biceps', '', ['ez bar preacher curl', 'machine preacher curl']],
  ['Cable curl', 'weighted', 'cable', 'biceps', 'forearms', ['cable bicep curl']],
  ['Bayesian cable curl', 'weighted', 'cable', 'biceps', '', ['behind the body cable curl']],
  ['Concentration curl', 'weighted', 'dumbbell', 'biceps', '', []],
  ['Spider curl', 'weighted', 'dumbbell', 'biceps', '', []],
  ['Reverse curl', 'weighted', 'ez-bar', 'forearms biceps', '', ['reverse grip curl', 'reverse grip ez bar curl', 'ez bar reverse curl', 'reverse ez bar curl']],
  ['Wrist curl', 'weighted', 'dumbbell', 'forearms', '', []],
  ['Rope triceps pushdown', 'weighted', 'cable', 'triceps', '', ['rope pushdown', 'triceps rope pushdown', 'rope tricep pushdown', 'rope triceps extension', 'rope tricep extension', 'rope extension']],
  ['Triceps pushdown', 'weighted', 'cable', 'triceps', '', ['tricep pushdown', 'bar pushdown', 'cable pushdown', 'v bar pushdown', 'pushdown', 'push down', 'single arm pushdown', 'single arm triceps pushdown', 'one arm pushdown', 'one arm triceps pushdown', 'single arm cable pushdown']],
  ['Overhead rope triceps extension', 'weighted', 'cable', 'triceps', '', ['overhead cable triceps extension', 'overhead rope extension', 'overhead tricep extension']],
  ['Overhead dumbbell triceps extension', 'weighted', 'dumbbell', 'triceps', '', ['dumbbell overhead extension', 'seated overhead triceps extension']],
  ['Skull crusher', 'weighted', 'ez-bar', 'triceps', '', ['skullcrusher', 'lying triceps extension', 'ez bar skull crusher']],
  ['Dumbbell kickback', 'weighted', 'dumbbell', 'triceps', '', ['triceps kickback']],
  ['Bench dip', 'bodyweight', 'bodyweight', 'triceps', 'chest front_delts', ['bench dips']],
  ['JM press', 'weighted', 'barbell', 'triceps', 'chest', []],

  // ---- quads
  ['Barbell squat', 'weighted', 'barbell', 'quads glutes', 'adductors lower_back', ['back squat', 'squat', 'high bar squat', 'low bar squat']],
  ['Front squat', 'weighted', 'barbell', 'quads', 'glutes abs', []],
  ['Goblet squat', 'weighted', 'dumbbell', 'quads glutes', 'adductors', []],
  ['Hack squat', 'weighted', 'machine', 'quads', 'glutes', ['hack squat (feet middle)', 'machine hack squat']],
  ['Smith machine squat', 'weighted', 'smith', 'quads glutes', 'adductors', ['smith squat']],
  ['Pendulum squat', 'weighted', 'machine', 'quads', 'glutes', []],
  ['Belt squat', 'weighted', 'machine', 'quads glutes', 'adductors', []],
  ['Leg press', 'weighted', 'machine', 'quads glutes', 'adductors', ['45 degree leg press', 'seated leg press']],
  ['Leg extension', 'weighted', 'machine', 'quads', '', ['leg extensions', 'quad extension']],
  ['Bulgarian split squat', 'weighted', 'dumbbell', 'quads glutes', 'adductors', ['rear foot elevated split squat', 'bss']],
  ['Split squat', 'weighted', 'dumbbell', 'quads glutes', 'adductors', []],
  ['Walking lunges', 'weighted', 'dumbbell', 'quads glutes', 'adductors hamstrings', ['walking lunge', 'dumbbell walking lunge', 'lunges', 'lunge']],
  ['Reverse lunge', 'weighted', 'dumbbell', 'glutes quads', 'adductors', ['reverse lunges']],
  ['Step-up', 'weighted', 'dumbbell', 'quads glutes', '', ['step up', 'dumbbell step up', 'box step up']],
  ['Sissy squat', 'bodyweight', 'bodyweight', 'quads', '', []],

  // ---- hips and hamstrings
  ['Conventional deadlift', 'weighted', 'barbell', 'glutes hamstrings lower_back', 'quads traps forearms upper_back', ['deadlift', 'barbell deadlift']],
  ['Sumo deadlift', 'weighted', 'barbell', 'glutes adductors quads', 'hamstrings lower_back traps forearms', []],
  ['Trap-bar deadlift', 'weighted', 'other', 'quads glutes', 'hamstrings lower_back traps forearms', ['trap bar deadlift', 'hex bar deadlift']],
  ['Romanian deadlift', 'weighted', 'barbell', 'hamstrings glutes', 'lower_back forearms', ['rdl', 'barbell rdl', 'barbell romanian deadlift']],
  ['Dumbbell Romanian deadlift', 'weighted', 'dumbbell', 'hamstrings glutes', 'lower_back forearms', ['dumbbell rdl', 'db rdl']],
  ['Stiff-leg deadlift', 'weighted', 'barbell', 'hamstrings', 'glutes lower_back', ['stiff legged deadlift', 'sldl']],
  ['Single-leg Romanian deadlift', 'weighted', 'dumbbell', 'hamstrings glutes', '', ['single leg rdl']],
  ['Good morning', 'weighted', 'barbell', 'hamstrings lower_back', 'glutes', []],
  ['Hip thrust', 'weighted', 'barbell', 'glutes', 'hamstrings', ['barbell hip thrust']],
  ['Machine hip thrust', 'weighted', 'machine', 'glutes', 'hamstrings', []],
  ['Glute bridge', 'weighted', 'barbell', 'glutes', 'hamstrings', ['barbell glute bridge']],
  ['Cable pull-through', 'weighted', 'cable', 'glutes hamstrings', '', ['pull through']],
  ['Cable glute kickback', 'weighted', 'cable', 'glutes', '', ['glute kickback', 'cable kickback']],
  ['Hip abduction machine', 'weighted', 'machine', 'glutes', '', ['hip abduction', 'abductor machine']],
  ['Hip adduction machine', 'weighted', 'machine', 'adductors', '', ['hip adduction', 'adductor machine']],
  ['Lying leg curl', 'weighted', 'machine', 'hamstrings', 'calves', ['leg curl', 'prone leg curl', 'hamstring curl', 'lying hamstring curl']],
  ['Seated leg curl', 'weighted', 'machine', 'hamstrings', '', []],
  ['Nordic curl', 'bodyweight', 'bodyweight', 'hamstrings', '', ['nordic hamstring curl']],
  ['Kettlebell swing', 'weighted', 'kettlebell', 'glutes hamstrings', 'lower_back', ['kb swing']],

  // ---- calves
  ['Standing calf raise', 'weighted', 'machine', 'calves', '', ['calf raise', 'standing calf raises', 'calf raises']],
  ['Seated calf raise', 'weighted', 'machine', 'calves', '', []],
  ['Leg press calf raise', 'weighted', 'machine', 'calves', '', ['calf press']],
  ['Smith machine calf raise', 'weighted', 'smith', 'calves', '', []],

  // ---- abs and core
  ['Kneeling cable crunch', 'weighted', 'cable', 'abs', '', ['cable crunch']],
  ['Crunch', 'bodyweight', 'bodyweight', 'abs', '', ['crunches', 'sit up']],
  ['Machine crunch', 'weighted', 'machine', 'abs', '', ['ab crunch machine']],
  ['Decline sit-up', 'bodyweight', 'bodyweight', 'abs', '', ['decline sit up']],
  ['Hanging knee raise', 'bodyweight', 'bodyweight', 'abs', '', ['hanging knee raises', 'knee raise']],
  ['Hanging leg raise', 'bodyweight', 'bodyweight', 'abs', '', ['hanging straight leg raise', 'leg raise']],
  ['Captain\'s chair knee raise', 'bodyweight', 'bodyweight', 'abs', '', ['captains chair', 'vertical knee raise']],
  ['Lying leg raise', 'bodyweight', 'bodyweight', 'abs', '', []],
  ['Ab wheel rollout', 'bodyweight', 'bodyweight', 'abs', 'lats', ['ab wheel', 'ab rollout']],
  ['Plank', 'time', 'bodyweight', 'abs', 'obliques', ['front plank']],
  ['Side plank', 'time', 'bodyweight', 'obliques', 'abs', []],
  ['Cable woodchop', 'weighted', 'cable', 'obliques', 'abs', ['woodchop', 'wood chop', 'cable wood chop']],
  ['Pallof press', 'weighted', 'cable', 'obliques', 'abs', []],
  ['Russian twist', 'weighted', 'other', 'obliques', 'abs', []],
  ['Dead bug', 'bodyweight', 'bodyweight', 'abs', '', []],

  // ---- carries, full body, cardio
  ['Farmer carries', 'distance', 'dumbbell', 'forearms traps', 'abs glutes', ['farmer carry', 'farmers walk', 'farmer walk']],
  ['Suitcase carry', 'distance', 'dumbbell', 'obliques forearms', 'traps', []],
  ['Sled push', 'distance', 'other', 'quads glutes', 'calves', []],
  ['Power clean', 'weighted', 'barbell', 'glutes hamstrings traps', 'quads upper_back', []],
  ['Thruster', 'weighted', 'barbell', 'quads front_delts', 'glutes triceps', []],
  ['Burpee', 'bodyweight', 'bodyweight', 'quads chest', 'front_delts', ['burpees']],
  ['Incline treadmill walk', 'time', 'cardio', '', '', ['incline walk', 'treadmill walk', 'incline walking']],
  ['Treadmill run', 'time', 'cardio', '', '', ['running', 'run', 'treadmill']],
  ['Stationary bike', 'time', 'cardio', '', '', ['bike', 'exercise bike', 'cycling', 'spin bike']],
  ['Rowing machine', 'time', 'cardio', '', '', ['rower', 'row erg', 'erg']],
  ['Elliptical', 'time', 'cardio', '', '', ['cross trainer']],
  ['Stair climber', 'time', 'cardio', '', '', ['stairmaster', 'stair master']],
  ['Jump rope', 'time', 'cardio', '', '', ['skipping', 'skipping rope']],

  // ---- outdoors, sport and classes: logged in minutes
  ['Outdoor run', 'time', 'cardio', '', '', ['outdoor running', 'road run', 'jog', 'jogging']],
  ['Walking', 'time', 'cardio', '', '', ['walk', 'outdoor walk', 'brisk walk']],
  ['Hiking', 'time', 'cardio', '', '', ['hike', 'trek', 'trekking']],
  ['Outdoor cycling', 'time', 'cardio', '', '', ['bike ride', 'road cycling']],
  ['Swimming', 'time', 'cardio', '', '', ['swim']],
  ['Surfing', 'time', 'cardio', '', '', ['surf']],
  ['Football', 'time', 'cardio', '', '', ['soccer', 'futsal']],
  ['Cricket', 'time', 'cardio', '', '', []],
  ['Badminton', 'time', 'cardio', '', '', []],
  ['Tennis', 'time', 'cardio', '', '', ['padel']],
  ['Basketball', 'time', 'cardio', '', '', []],
  ['Volleyball', 'time', 'cardio', '', '', []],
  ['Rugby', 'time', 'cardio', '', '', []],
  ['Boxing', 'time', 'cardio', '', '', ['kickboxing', 'martial arts']],
  ['HIIT class', 'time', 'cardio', '', '', ['hiit', 'circuit training', 'crossfit']],
  ['Yoga', 'time', 'cardio', '', '', []],
  ['Pilates', 'time', 'cardio', '', '', []],
  ['Stretching', 'time', 'cardio', '', '', ['mobility', 'mobility work']],
];

/**
 * Tidies a name for matching: lower case, no brackets' worth of punctuation,
 * single spaces, last word made singular ("Pull-ups" → "pull up").
 */
export function normName(name) {
  const words = String(name ?? '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (words.length === 0) return '';
  const last = words.at(-1);
  if (last.length >= 3) {
    if (last.endsWith('ies')) words[words.length - 1] = `${last.slice(0, -3)}y`;
    else if (/(ss|ch|sh)es$/.test(last)) words[words.length - 1] = last.slice(0, -2);
    else if (last.endsWith('s') && !last.endsWith('ss')) words[words.length - 1] = last.slice(0, -1);
  }
  return words.join(' ');
}

const slug = (name) => normName(name).replace(/ /g, '-');

/** Changes whenever a lift, name or alias changes, so stored history keys can be matched again. */
export const LIBRARY_VERSION = (() => {
  let h = 5381;
  for (const ch of JSON.stringify(RAW)) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36);
})();

export const LIBRARY = RAW.map(([name, kind, equipment, primary, secondary, aliases]) => ({
  key: slug(name),
  name,
  kind,
  equipment,
  primary: list(primary),
  secondary: list(secondary),
  aliases,
  custom: false,
}));

const BY_NAME = new Map();
for (const ex of LIBRARY) {
  for (const n of [ex.name, ...ex.aliases]) {
    const k = normName(n);
    if (!BY_NAME.has(k)) BY_NAME.set(k, ex);
  }
}

/**
 * Finds the library exercise a plan or typed name means, or null.
 * Tries the name as written, then without anything in brackets.
 * @param {string} name
 * @param {Array} [custom] the person's own exercises
 */
function exactMatch(name, custom = []) {
  const tries = [name, String(name ?? '').replace(/\([^)]*\)/g, ' ')];
  for (const t of tries) {
    const k = normName(t);
    if (!k) continue;
    const own = custom.find((c) => normName(c.name) === k || (c.aliases ?? []).some((a) => normName(a) === k));
    if (own) return own;
    if (BY_NAME.has(k)) return BY_NAME.get(k);
  }
  return null;
}

export function matchExercise(name, custom = []) {
  return exactMatch(name, custom) ?? looseMatch(name, custom) ?? typoMatch(name, custom);
}

/**
 * The right spelling when a name only matched through a slip ("Incline dumbell presses" →
 * "Incline dumbbell press"); null when it was written fine or isn't a known lift.
 */
export function correctedName(name, custom = []) {
  if (exactMatch(name, custom)) return null;
  const lib = looseMatch(name, custom) ?? typoMatch(name, custom);
  if (!lib) return null;
  // Only a slip of one of the lift's own names counts; "Cable face pulls" stays as written.
  const clean = String(name ?? '').replace(/\([^)]*\)/g, ' ');
  const typed = compactName(clean);
  const typedRaw = compactName(clean, { plurals: false });
  const allowed = typed.length >= 12 ? 2 : 1;
  for (const n of [lib.name, ...(lib.aliases ?? [])]) {
    if (compactName(n) === typed) {
      // Only case, plural or punctuation differ: keep their wording, unless words ran together ("benchpress").
      const ranTogether = !/[\s\-_.]/.test(clean.trim()) && /[\s-]/.test(n);
      return ranTogether ? n.charAt(0).toUpperCase() + n.slice(1) : null;
    }
    if (Math.min(editDistance(typed, compactName(n), allowed), editDistance(typedRaw, compactName(n, { plurals: false }), allowed)) <= allowed) return n === lib.name ? lib.name : n.charAt(0).toUpperCase() + n.slice(1);
  }
  return null;
}

// Words that don't change which lift it is.
const FILLER = new Set(['the', 'a', 'with', 'on', 'using', 'and', 'of', 'exercise', 'standing', 'seated', 'machine']);
const SPELLING = { tricep: 'triceps', bicep: 'biceps', hammy: 'hamstring', hamstrings: 'hamstring', db: 'dumbbell', bb: 'barbell', kb: 'kettlebell', ez: 'ez', pushdowns: 'pushdown', dumbell: 'dumbbell', 'pull-up': 'pull up' };
const wordsOf = (t) => normName(t).split(' ').map((w) => SPELLING[w] ?? (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)).filter((w) => w && !FILLER.has(w));

/**
 * A name written a little differently: "Cable face pulls" → Face pull, "Hamstring curls" → Lying leg curl.
 * Every word of a library name (or alias) must be in what was typed; the longest such name wins.
 * Two-word names at least, so "Curl" alone or "Row" alone don't grab a random lift.
 */
function looseMatch(name, custom) {
  const typed = new Set(wordsOf(String(name ?? '').replace(/\([^)]*\)/g, ' ')));
  if (typed.size < 2) return null;
  let best = null;
  let bestLen = 1;
  for (const ex of [...custom, ...LIBRARY]) {
    for (const n of [ex.name, ...(ex.aliases ?? [])]) {
      const w = wordsOf(n);
      if (w.length > bestLen && w.every((x) => typed.has(x))) { best = ex; bestLen = w.length; }
    }
  }
  // Only when the match covers most of what was typed; otherwise it's a different lift.
  return best && bestLen >= typed.size - 1 ? best : null;
}

/**
 * The same name with spacing, hyphens, plurals and accents ironed out:
 * "Push-ups", "Pushups", "push up" → "pushup"; "Bench Press." → "benchpress".
 */
export function compactName(name, { plurals = true } = {}) {
  return String(name ?? '')
    .toLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => (plurals && w.length >= 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join('');
}

/** Letters to change, add, remove or swap round to turn a into b (stops early once past max). */
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    let rowBest = i;
    for (let j = 1; j <= b.length; j += 1) {
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, before[j - 2] + 1);
      cur[j] = v;
      rowBest = Math.min(rowBest, v);
    }
    if (rowBest > max) return max + 1;
    before = prev;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * A small slip in spelling or spacing: "Benchpress", "Romanain deadlift", "Lat pulldwon".
 * Longer names allow more slips; a name that is close to two different lifts matches neither.
 */
function typoMatch(name, custom) {
  const clean = String(name ?? '').replace(/\([^)]*\)/g, ' ');
  const typed = compactName(clean);
  const typedRaw = compactName(clean, { plurals: false });
  if (typed.length < 5) return null;
  const allowed = typed.length >= 12 ? 2 : 1;
  let best = null;
  let bestD = allowed + 1;
  let tie = false;
  for (const ex of [...custom, ...LIBRARY]) {
    for (const n of [ex.name, ...(ex.aliases ?? [])]) {
      const d = Math.min(editDistance(typed, compactName(n), allowed), editDistance(typedRaw, compactName(n, { plurals: false }), allowed));
      if (d < bestD) { best = ex; bestD = d; tie = false; } else if (d === bestD && best && best.key !== ex.key) tie = true;
    }
  }
  return best && !tie && bestD <= allowed ? best : null;
}

/**
 * What links an exercise's history across workouts and plans: the lift it is in the library
 * (or one of your own), otherwise its name with spelling noise removed. Renaming "Bench Press" to
 * "Barbell bench press" in a new plan keeps the same history, because both are the same lift.
 */
const byNameCache = new Map();
export function historyKey(ex) {
  if (ex?.libKey) return `k:${ex.libKey}`;
  const name = String(ex?.name ?? '');
  if (!byNameCache.has(name)) {
    const lib = matchExercise(name);
    byNameCache.set(name, lib ? `k:${lib.key}` : `n:${compactName(name)}`);
  }
  return byNameCache.get(name);
}

/** Muscle groups for browsing the library. */
export const GROUPS = [
  ['chest', 'Chest', ['chest']],
  ['back', 'Back', ['lats', 'upper_back', 'traps', 'lower_back']],
  ['shoulders', 'Shoulders', ['front_delts', 'side_delts', 'rear_delts']],
  ['arms', 'Arms', ['biceps', 'triceps', 'forearms']],
  ['legs', 'Legs', ['quads', 'hamstrings', 'glutes', 'adductors', 'calves']],
  ['core', 'Core', ['abs', 'obliques']],
  ['cardio', 'Cardio and sport', []],
];

/** The group an exercise is browsed under: its first main muscle, or Cardio for timed and distance work. */
export function groupOf(ex) {
  if (ex.kind === 'time' || ex.kind === 'distance' || ex.equipment === 'cardio') {
    if (!ex.primary?.length || ex.equipment === 'cardio') return 'cardio';
  }
  const first = ex.primary?.[0];
  const g = GROUPS.find(([, , muscles]) => muscles.includes(first));
  return g ? g[0] : ex.kind === 'time' || ex.kind === 'distance' ? 'cardio' : 'other';
}

/**
 * Library search for the picker: every word typed must appear in the name or another name.
 * Ranked so names that start with the text come first.
 */
export function searchExercises(text, custom = [], limit = 30) {
  const words = normName(text).split(' ').filter(Boolean);
  const all = [...custom, ...LIBRARY];
  if (words.length === 0) return all.slice(0, limit);
  const q = words.join(' ');
  const scored = [];
  for (const ex of all) {
    const names = [ex.name, ...(ex.aliases ?? [])].map(normName);
    if (!names.some((n) => words.every((w) => n.includes(w)))) continue;
    const score = names.some((n) => n === q) ? 0 : names.some((n) => n.startsWith(q)) ? 1 : 2;
    scored.push([score, ex]);
  }
  scored.sort((x, y) => x[0] - y[0] || x[1].name.localeCompare(y[1].name));
  return scored.slice(0, limit).map(([, ex]) => ex);
}
