'use strict';
// Vanilla registrations from Forge 1.12.x OreDictionary.initVanillaEntries.
const rows = `logWood B LOG 32767
logWood B LOG2 32767
plankWood B PLANKS 32767
slabWood B WOODEN_SLAB 32767
stairWood B OAK_STAIRS 0
stairWood B SPRUCE_STAIRS 0
stairWood B BIRCH_STAIRS 0
stairWood B JUNGLE_STAIRS 0
stairWood B ACACIA_STAIRS 0
stairWood B DARK_OAK_STAIRS 0
fenceWood B OAK_FENCE 0
fenceWood B SPRUCE_FENCE 0
fenceWood B BIRCH_FENCE 0
fenceWood B JUNGLE_FENCE 0
fenceWood B DARK_OAK_FENCE 0
fenceWood B ACACIA_FENCE 0
fenceGateWood B OAK_FENCE_GATE 0
fenceGateWood B SPRUCE_FENCE_GATE 0
fenceGateWood B BIRCH_FENCE_GATE 0
fenceGateWood B JUNGLE_FENCE_GATE 0
fenceGateWood B DARK_OAK_FENCE_GATE 0
fenceGateWood B ACACIA_FENCE_GATE 0
doorWood I ACACIA_DOOR 0
doorWood I BIRCH_DOOR 0
doorWood I DARK_OAK_DOOR 0
doorWood I OAK_DOOR 0
doorWood I JUNGLE_DOOR 0
doorWood I SPRUCE_DOOR 0
stickWood I STICK 0
treeSapling B SAPLING 32767
treeLeaves B LEAVES 32767
treeLeaves B LEAVES2 32767
vine B VINE 0
oreGold B GOLD_ORE 0
oreIron B IRON_ORE 0
oreLapis B LAPIS_ORE 0
oreDiamond B DIAMOND_ORE 0
oreRedstone B REDSTONE_ORE 0
oreEmerald B EMERALD_ORE 0
oreQuartz B QUARTZ_ORE 0
oreCoal B COAL_ORE 0
ingotIron I IRON_INGOT 0
ingotGold I GOLD_INGOT 0
ingotBrick I BRICK 0
ingotBrickNether I NETHERBRICK 0
nuggetGold I GOLD_NUGGET 0
nuggetIron I IRON_NUGGET 0
gemDiamond I DIAMOND 0
gemEmerald I EMERALD 0
gemQuartz I QUARTZ 0
gemPrismarine I PRISMARINE_SHARD 0
dustPrismarine I PRISMARINE_CRYSTALS 0
dustRedstone I REDSTONE 0
dustGlowstone I GLOWSTONE_DUST 0
gemLapis I DYE 4
blockGold B GOLD_BLOCK 0
blockIron B IRON_BLOCK 0
blockLapis B LAPIS_BLOCK 0
blockDiamond B DIAMOND_BLOCK 0
blockRedstone B REDSTONE_BLOCK 0
blockEmerald B EMERALD_BLOCK 0
blockQuartz B QUARTZ_BLOCK 0
blockCoal B COAL_BLOCK 0
cropWheat I WHEAT 0
cropPotato I POTATO 0
cropCarrot I CARROT 0
cropNetherWart I NETHER_WART 0
sugarcane I REEDS 0
blockCactus B CACTUS 0
dye I DYE 32767
paper I PAPER 0
slimeball I SLIME_BALL 0
enderpearl I ENDER_PEARL 0
bone I BONE 0
gunpowder I GUNPOWDER 0
string I STRING 0
netherStar I NETHER_STAR 0
leather I LEATHER 0
feather I FEATHER 0
egg I EGG 0
record I RECORD_13 0
record I RECORD_CAT 0
record I RECORD_BLOCKS 0
record I RECORD_CHIRP 0
record I RECORD_FAR 0
record I RECORD_MALL 0
record I RECORD_MELLOHI 0
record I RECORD_STAL 0
record I RECORD_STRAD 0
record I RECORD_WARD 0
record I RECORD_11 0
record I RECORD_WAIT 0
dirt B DIRT 0
grass B GRASS 0
stone B STONE 0
cobblestone B COBBLESTONE 0
gravel B GRAVEL 0
sand B SAND 32767
sandstone B SANDSTONE 32767
sandstone B RED_SANDSTONE 32767
netherrack B NETHERRACK 0
obsidian B OBSIDIAN 0
glowstone B GLOWSTONE 0
endstone B END_STONE 0
torch B TORCH 0
workbench B CRAFTING_TABLE 0
blockSlime B SLIME_BLOCK 0
blockPrismarine B PRISMARINE 0
blockPrismarineBrick B PRISMARINE 1
blockPrismarineDark B PRISMARINE 2
stoneGranite B STONE 1
stoneGranitePolished B STONE 2
stoneDiorite B STONE 3
stoneDioritePolished B STONE 4
stoneAndesite B STONE 5
stoneAndesitePolished B STONE 6
blockGlassColorless B GLASS 0
blockGlass B GLASS 0
blockGlass B STAINED_GLASS 32767
paneGlassColorless B GLASS_PANE 0
paneGlass B GLASS_PANE 0
paneGlass B STAINED_GLASS_PANE 32767
wool B WOOL 32767
chest B CHEST 0
chest B ENDER_CHEST 0
chest B TRAPPED_CHEST 0
chestWood B CHEST 0
chestEnder B ENDER_CHEST 0
chestTrapped B TRAPPED_CHEST 0`.split('\n').map(line => {
  const [name, kind, field, damage] = line.split(' ');
  return [name, kind, field, Number(damage)];
});

const dyes = 'Black Red Green Brown Blue Purple Cyan LightGray Gray Pink Lime Yellow LightBlue Magenta Orange White'.split(' ');
for (const [meta, color] of dyes.entries()) {
  rows.push(['dye' + color, 'I', 'DYE', meta]);
  for (const [name, field] of [['wool', 'WOOL'], ['blockGlass', 'STAINED_GLASS'], ['paneGlass', 'STAINED_GLASS_PANE']]) {
    rows.push([name + color, 'B', field, 15 - meta]);
  }
}
module.exports = rows;
