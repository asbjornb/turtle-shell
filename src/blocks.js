// Block and item registry. Numeric ids are stored in saves: append, never reorder.
export const AIR = 0, CAVE = 1; // CAVE = air in a cave nobody has opened yet (drawn as darkness)

const list = [];
const def = (id, name, label, tiles, o = {}) => {
  const t = Array.isArray(tiles) ? tiles : [tiles, tiles, tiles]; // [top, side, bottom]
  list[id] = {
    id, name: 'minecraft:' + name, label, tiles: t, opaque: true, solid: true, shape: 'cube',
    drop: null, hard: 1, tags: {}, sound: 'stone', ...o,
  };
};
const mineable = (tool, extra = {}) => ({ tags: { ['minecraft:mineable/' + tool]: true, ...extra } });

def(0, 'air', 'Air', 'black', { opaque: false, solid: false, shape: 'none', replace: true });
def(1, 'air', 'Unexplored cave', 'black', { solid: false, replace: true });
def(2, 'grass_block', 'Grass block', ['grass_top', 'grass_side', 'dirt'], { drop: ['dirt', 1], tint: 1, sound: 'dirt', ...mineable('shovel') });
def(3, 'dirt', 'Dirt', 'dirt', { sound: 'dirt', ...mineable('shovel') });
def(4, 'stone', 'Stone', 'stone', { drop: ['cobblestone', 1], ...mineable('pickaxe') });
def(5, 'cobblestone', 'Cobblestone', 'cobble', mineable('pickaxe'));
def(6, 'sand', 'Sand', 'sand', { gravity: true, sound: 'dirt', ...mineable('shovel') });
def(7, 'gravel', 'Gravel', 'gravel', { gravity: true, sound: 'dirt', ...mineable('shovel') });
def(8, 'sandstone', 'Sandstone', ['sandstone_top', 'sandstone', 'sandstone_top'], mineable('pickaxe'));
def(9, 'oak_log', 'Oak log', ['oak_end', 'oak_side', 'oak_end'], { sound: 'wood', ...mineable('axe', { 'minecraft:logs': true }) });
def(10, 'oak_leaves', 'Oak leaves', 'leaves', { tint: 1, leaves: true, drop: ['oak_sapling', 1, 0.08], sound: 'leaf', ...mineable('hoe', { 'minecraft:leaves': true }) });
def(11, 'birch_log', 'Birch log', ['birch_end', 'birch_side', 'birch_end'], { sound: 'wood', ...mineable('axe', { 'minecraft:logs': true }) });
def(12, 'birch_leaves', 'Birch leaves', 'birch_leaves', { tint: 1, leaves: true, drop: ['birch_sapling', 1, 0.08], sound: 'leaf', ...mineable('hoe', { 'minecraft:leaves': true }) });
def(13, 'oak_planks', 'Oak planks', 'planks', { sound: 'wood', ...mineable('axe') });
const ore = (id, n, label, tile, drop, deep) => def(id, n, label, tile, { drop, ore: true, deep, ...mineable('pickaxe', { 'c:ores': true, 'forge:ores': true }) });
ore(14, 'coal_ore', 'Coal ore', 'coal_ore', ['coal', 1]);
ore(15, 'iron_ore', 'Iron ore', 'iron_ore', ['raw_iron', 1]);
ore(16, 'copper_ore', 'Copper ore', 'copper_ore', ['raw_copper', 3]);
ore(17, 'gold_ore', 'Gold ore', 'gold_ore', ['raw_gold', 1]);
ore(18, 'redstone_ore', 'Redstone ore', 'redstone_ore', ['redstone', 4]);
ore(19, 'lapis_ore', 'Lapis ore', 'lapis_ore', ['lapis_lazuli', 5]);
ore(20, 'diamond_ore', 'Diamond ore', 'diamond_ore', ['diamond', 1]);
def(21, 'bedrock', 'Bedrock', 'bedrock', { unbreakable: true });
def(22, 'water', 'Water', 'water', { opaque: false, solid: false, liquid: true, replace: true, shape: 'liquid' });
def(23, 'lava', 'Lava', 'lava', { solid: false, liquid: true, replace: true, glow: 1 });
def(24, 'chest', 'Chest', ['chest_top', 'chest_side', 'chest_top'], { sound: 'wood', front: 'chest_front', chest: true, ...mineable('axe') });
def(25, 'torch', 'Torch', 'torch', { opaque: false, solid: true, shape: 'cross', light: 9, glow: 0.8, sound: 'wood' });
def(26, 'glass', 'Glass', 'glass', { opaque: false, shape: 'glass', drop: ['glass', 1], sound: 'glass' });
def(27, 'granite', 'Granite', 'granite', mineable('pickaxe'));
def(28, 'diorite', 'Diorite', 'diorite', mineable('pickaxe'));
def(29, 'andesite', 'Andesite', 'andesite', mineable('pickaxe'));
def(30, 'deepslate', 'Deepslate', 'deepslate', { drop: ['cobbled_deepslate', 1], ...mineable('pickaxe') });
def(31, 'cobbled_deepslate', 'Cobbled deepslate', 'cobbled_deepslate', mineable('pickaxe'));
def(32, 'obsidian', 'Obsidian', 'obsidian', mineable('pickaxe'));
def(33, 'short_grass', 'Grass tuft', 'tuft', { opaque: false, solid: false, replace: true, shape: 'cross', tint: 1, drop: ['wheat_seeds', 1, 0.12], sound: 'leaf' });
def(34, 'poppy', 'Poppy', 'poppy', { opaque: false, shape: 'cross', sound: 'leaf' });
def(35, 'dandelion', 'Dandelion', 'dandelion', { opaque: false, shape: 'cross', sound: 'leaf' });
def(36, 'cornflower', 'Cornflower', 'cornflower', { opaque: false, shape: 'cross', sound: 'leaf' });
def(37, 'snow_block', 'Snow', 'snow', { sound: 'dirt', ...mineable('shovel') });
def(38, 'cactus', 'Cactus', ['cactus_top', 'cactus', 'cactus_top'], { sound: 'leaf' });
def(39, 'oak_sapling', 'Oak sapling', 'oak_sapling', { opaque: false, shape: 'cross', sapling: 1, sound: 'leaf' });
def(40, 'birch_sapling', 'Birch sapling', 'birch_sapling', { opaque: false, shape: 'cross', sapling: 2, sound: 'leaf' });
def(41, 'stone_bricks', 'Stone bricks', 'bricks', mineable('pickaxe'));
def(42, 'dead_bush', 'Dead bush', 'dead_bush', { opaque: false, solid: false, replace: true, shape: 'cross', drop: ['stick', 2], sound: 'leaf' });

export const BLOCKS = list;
export const OPAQUE = Uint8Array.from(list, (b) => (b.opaque ? 1 : 0));
export const byName = new Map(list.slice(2).map((b) => [b.name, b]));
export const B = Object.fromEntries(list.slice(2).map((b) => [b.name.slice(10), b.id]));

// Items. Every placeable block is an item too.
export const ITEMS = new Map();
for (const b of list.slice(2)) if (!b.liquid && b.id !== B.bedrock) ITEMS.set(b.name, { name: b.name, label: b.label, max: 64, block: b.id });
const item = (n, label, o = {}) => ITEMS.set('minecraft:' + n, { name: 'minecraft:' + n, label, max: 64, icon: n, ...o });
item('coal', 'Coal', { fuel: 80 });
item('raw_iron', 'Raw iron');
item('raw_copper', 'Raw copper');
item('raw_gold', 'Raw gold');
item('redstone', 'Redstone dust');
item('lapis_lazuli', 'Lapis lazuli');
item('diamond', 'Diamond');
item('stick', 'Stick', { fuel: 5 });
item('wheat_seeds', 'Wheat seeds');
for (const n of ['oak_log', 'birch_log', 'oak_planks', 'chest']) ITEMS.get('minecraft:' + n).fuel = 15;
for (const n of ['oak_sapling', 'birch_sapling']) ITEMS.get('minecraft:' + n).fuel = 5;

export function dropsOf(b, rnd = Math.random) {
  if (!b.drop) return [b.name, 1];
  const [n, c, chance] = b.drop;
  if (chance !== undefined && rnd() > chance) return null;
  return ['minecraft:' + n, c];
}
export const FACING = ['south', 'west', 'north', 'east'];
export const DX = [0, -1, 0, 1], DZ = [1, 0, -1, 0];
