/*
    Sprites: the one registry every sprite is drawn from (design 7.3)
    - PLACEHOLDER art: simple text grids in the design palette, sized as in design 7.3
    - The final art will come from CC0 packs: replace a SPR_DEFS entry (or fill SPR from loadSprite / loadAtlas in
      buildSprites) and keep the frame names, nothing outside this file needs to change
    - SPR[name] = {tile, w, h, count, frames:{name:index}, size, offset}: tile is the first frame's TileInfo,
      w and h are pixels, size is world units (16 px = 1 u), offset is a pixel nudge from the draw position
    - Draw with drawSprite(name, frame, pos, options), bake into a canvas (the ground) with sprBlit
*/

'use strict';

const SPR = {};

// grid helpers, a frame is an array of row strings, '.' is transparent
function sprFlipV(rows) { return [...rows].reverse(); }
function sprShift(rows, dy) // move a frame down by dy rows (up when negative), keeping its size
{
    const empty = '.'.repeat(rows[0].length);
    const out = rows.map((r, y)=> rows[y - dy] ?? empty);
    return out;
}
function sprMirror(rows) { return rows.map((r)=> [...r].reverse().join('')); }

// ---------------------------------------------------------------------------------------------------------------
// hare (16x16)

const SPR_HARE_RUN_TOP = [
    '.....kk.........',
    '....kbbk........',
    '.....kbbk.......',
    '......kbbk......',
    '.......kbbkkk...',
    '.......kbbbbbk..',
    '..kkkkkbbbbkbbk.',
    '.kcbbbbbbbbbbbbk',
    '.kcbbbbbbbbbbkk.',
    '..kbbbbbbbbbbk..',
    '..kbbbbbbbbbk...',
    '...kttbbbbttk...',
];
const SPR_HARE_LEGS = [
    [   '..kbk.....kbbk..',
        '.kbk.......kbk..',
        'kbk.........kbk.',
        'kk...........kk.'],
    [   '....kbk..kbk....',
        '....kbbkkbbk....',
        '.....kk..kk.....',
        '................'],
    [   '...kbk....kbk...',
        '..kbk......kbk..',
        '..kk........kk..',
        '................'],
];
const SPR_HARE_SIT = [
    '.........kk.kk..',
    '........kbk.kbk.',
    '........kbk.kbk.',
    '........kbk.kbk.',
    '.........kbkbk..',
    '........kbbbbbk.',
    '.......kbbbbkbbk',
    '.......kbbbbbbbk',
    '......kbbbbbbkk.',
    '....kkbbbbbbbk..',
    '...kbbbbbbbbbk..',
    '..kcbbbbbbbbbk..',
    '..kcbbbbbbbbbk..',
    '...kbbbbbbbbbk..',
    '....kttkkkkttk..',
    '.....kk....kk...',
];
const SPR_HARE_BACK = [
    '....kk....kk....',
    '...kbbk..kbbk...',
    '...kbbk..kbbk...',
    '....kbk..kbk....',
    '....kbbkkbbk....',
    '...kbbbbbbbbk...',
    '...kbbbbbbbbk...',
    '..kbbbbbbbbbbk..',
    '..kbbbbbbbbbbk..',
    '..kbbbbbbbbbbk..',
    '..kbbbbccbbbbk..',
    '...kbbbccbbbk...',
    '...kbbbbbbbbk...',
];
const SPR_HARE_FACE = [
    '...kk......kk...',
    '..kbbk....kbbk..',
    '..kbqk....kqbk..',
    '..kbqk....kqbk..',
    '...kbbk..kbbk...',
    '....kbbbbbbk....',
    '...kbbbbbbbbk...',
    '...kbkbbbbkbk...',
    '...kbbbkkbbbk...',
    '..kbbbbccbbbbk..',
    '..kbbbccccbbbk..',
    '..kbbbbccbbbbk..',
    '...kbbbbbbbbk...',
];
const SPR_FOUR_LEGS = [
    [   '....kbk..kbk....',
        '...kbk....kbk...',
        '...kk......kk...'],
    [   '....kbbkkbbk....',
        '.....kk..kk.....',
        '................'],
];

// ---------------------------------------------------------------------------------------------------------------
// leveret (10x10)

const SPR_LEVERET_SIDE = [
    '......kk..',
    '.....kqk..',
    '.....kqkk.',
    '....kttttk',
    '..kktttktk',
    '.kctttttk.',
    '.ktttttttk',
    '..kttttk..',
    '..kk..kk..',
    '..........',
];
const SPR_LEVERET_FRONT = [
    '..k....k..',
    '.kqk..kqk.',
    '.kqk..kqk.',
    '..kttttk..',
    '.kttttttk.',
    '.ktkttktk.',
    '.kttkkttk.',
    '.kttccttk.',
    '..kttttk..',
    '..kk..kk..',
];
const SPR_LEVERET_DUCK = [
    '..........',
    '..........',
    '..........',
    '..kkkkk...',
    '.kqqqttkk.',
    '.kttttttk.',
    '.ktkttktk.',
    '.kttkkttk.',
    '.kttccttk.',
    '..kkkkkk..',
];

// ---------------------------------------------------------------------------------------------------------------
// fox (side 24x16, up and down 16x20)

const SPR_FOX_TOP = [
    '........................',
    '.................k.k....',
    '................kokok...',
    '................kooook..',
    '...............kooookok.',
    '.kkk...........kooooooyk',
    'kcook.kkkkkkkkkoooccckk.',
    'kcoook.kooooooooooccck..',
    '.kooookoooooooooooocck..',
    '..kkoooooooooooooooock..',
    '....kooooooooooooook....',
    '.....kooyyyyyyyyook.....',
];
const SPR_FOX_LEGS = [
    [   '.....kok.......kok......',
        '.....kok........kok.....',
        '.....kk..........kk.....',
        '........................'],
    [   '......kok.....kok.......',
        '.......kok...kok........',
        '........kk...kk.........',
        '........................'],
];
const SPR_FOX_CROUCH = [
    '........................',
    '........................',
    '........................',
    '........................',
    '.................k.k....',
    '................kokok...',
    '.kkk............kooook..',
    'kcook..........kooookok.',
    'kcoook.kkkkkkkkkooooooyk',
    '.kooookoooooooooooccckk.',
    '..kkoooooooooooooooocck.',
    '....kooooooooooooooock..',
    '....kooyyyyyyyyyyook....',
    '....kok.kk....kk.kok....',
    '....kk............kk....',
    '........................',
];
const SPR_FOX_DASH = [
    '........................',
    '........................',
    '........................',
    '........................',
    '...................kk...',
    '..................kook..',
    '.................kookok.',
    'kk..............koooooyk',
    'kckkkkkkkkkkkkkkoooocck.',
    '.kcooooooooooooooooccck.',
    '..kkoooooooooooooooock..',
    '....kkooyyyyyyyyyookk...',
    '..kok..kk.......kk..kok.',
    '.kok..................kk',
    '.kk.....................',
    '........................',
];
const SPR_FOX_BACK = [
    '....k......k....',
    '...kok....kok...',
    '...kook..kook...',
    '....kooookook...',
    '....kooooooook..',
    '...kooooooooook.',
    '...kooooooooook.',
    '..kooooooooooook',
    '..kooooooooooook',
    '..kooooooooooook',
    '...kooooooooook.',
    '...kooooooooook.',
    '....kooookook...',
    '.....kookok.....',
    '......kook......',
    '......kcck......',
];
const SPR_FOX_FACE = [
    '..k..........k..',
    '..kok......kok..',
    '..kook....kook..',
    '...kooooooook...',
    '..kooooooooook..',
    '..kokooooookok..',
    '..koccooooccok..',
    '...kccckkccck...',
    '....kcccccck....',
];
const SPR_FOX_BELLY = [
    '...kooocccoook..',
    '..kooooccooooook',
    '..kooooooooooook',
    '..kooooooooooook',
    '...kooooooooook.',
    '...kooooooooook.',
    '....kooooooook..',
];

// ---------------------------------------------------------------------------------------------------------------
// hawk (dive 32x24, ground 24x20)

const SPR_HAWK_UP = [
    '................................',
    'k..............................k',
    'sk............................ks',
    'ssk..........................kss',
    'sask........................ksas',
    '.sask......................ksas.',
    '.ssask....................ksass.',
    '..ssask.......kkk........ksass..',
    '..sssask.....kssk.......ksasss..',
    '...sssask...kssusk.....ksasss...',
    '....sssaskkkssssssk...ksasss....',
    '.....sssassssssssssskkasss......',
    '......sssssssssssssssssss.......',
    '........ssssasasasassss.........',
    '...........ssasasass............',
    '............sssssss.............',
    '.............ksssk..............',
    '.............kaak...............',
    '.............k..k...............',
    '................................',
    '................................',
    '................................',
    '................................',
    '................................',
];
const SPR_HAWK_TUCK = [
    '................................',
    '................................',
    '................................',
    '................................',
    '..............kkk...............',
    '.............kssk...............',
    '............kssusk..............',
    '...........kssssssk.............',
    '..........ksssssssskk...........',
    '.........ksassssssasak..........',
    '.........ksassssssasak..........',
    '.........ksassssssasak..........',
    '..........ksassssasak...........',
    '..........ksasasasask...........',
    '...........ksasasask............',
    '...........ksssssssk............',
    '............kssssk..............',
    '............ksssk...............',
    '.............kaak...............',
    '.............k..k...............',
    '................................',
    '................................',
    '................................',
    '................................',
];
const SPR_HAWK_PERCH = [
    '........................',
    '........................',
    '...........kkkk.........',
    '..........ksssak........',
    '.........kssusssk.......',
    '.........ksssssyyk......',
    '........kssssssk........',
    '.......ksaasssssk.......',
    '......ksaaasssssk.......',
    '.....ksaaassssssk.......',
    '....ksaaassssssk........',
    '...ksaasssssssk.........',
    '..ksaassssssssk.........',
    '..ksssssssssk...........',
    '.kssssk.ksssk...........',
    'ksssk....kyk............',
    'kkk.....kyyk............',
    '........kk.kk...........',
    '........................',
    '........................',
];
const SPR_HAWK_FLAP = [
    '........................',
    '..k...................k.',
    '.ksk.......kkkk......ksk',
    '.ksak.....ksssak....kask',
    '..ksak...kssusssk..kask.',
    '..ksaak..ksssssyyk.kaak.',
    '...ksaakkssssssk.kaask..',
    '....ksaasssssssssaask...',
    '.....kssssssssssssk.....',
    '......kssssssssssk......',
    '.......ksssssssssk......',
    '.......kssssssssk.......',
    '........kssssssk........',
    '........ksssssk.........',
    '.......kssk.ksk.........',
    '......kssk...kyk........',
    '......kkk...kyyk........',
    '............kk.kk.......',
    '........................',
    '........................',
];

// ---------------------------------------------------------------------------------------------------------------
// boar (side 28x20, up and down 20x24)

const SPR_BOAR_TOP = [
    '............................',
    '............................',
    '............................',
    '.......kkkkkkkkkkk..........',
    '.....kkeeeeeeeeeeekkk..k....',
    '....keeeeeeeeeeeeeeeekkek...',
    '...keeeeeeeeeeeeeeeeeeeeek..',
    '..keeeeeeeeeeeeeeeeeeeekeek.',
    '.keeeeeeeeeeeeeeeeeeeeeeeeek',
    '.keeeeeeeeeeeeeeeeeeeeeeepek',
    'kkeeeeeeeeeeeeeeeeeeeeeeppk.',
    '.keeeeeeeeeeeeeeeeeeeeeckk..',
    '.keeeeeeeeeeeeeeeeeeeeck....',
    '..keeeeeeeeeeeeeeeeeeek.....',
    '...kpppppppppppppppppk......',
];
const SPR_BOAR_LEGS = [
    [   '...kek..kek.....kek..kek....',
        '...kek..kek.....kek..kek....',
        '...kpk..kpk.....kpk..kpk....',
        '...kk...kk......kk...kk.....',
        '............................'],
    [   '....kek.kek......kek.kek....',
        '...kek...kek....kek...kek...',
        '..kpk.....kpk..kpk.....kpk..',
        '..kk.......kk..kk.......kk..',
        '............................'],
];
const SPR_BOAR_BACK = [
    '....................',
    '.......kkkkkk.......',
    '.....kkeeeeeekk.....',
    '....keeeeeeeeeek....',
    '...keeeeeeeeeeeek...',
    '..keeeeeeeeeeeeeek..',
    '..keeeeeeeeeeeeeek..',
    '.keeeeeeeeeeeeeeeek.',
    '.keeeeeeeeeeeeeeeek.',
    '.keeeeeeeeeeeeeeeek.',
    '.keeeeeeeeeeeeeeeek.',
    '.keeeeeeeeeeeeeeeek.',
    '.keeeeeeeeeeeeeeeek.',
    '..keeeeeeeeeeeeeek..',
    '..keeeeeeeeeeeeeek..',
    '...keeeeeeeeeeeek...',
    '....keeeeeeeeeek....',
    '.....kkeeeeeekk.....',
    '.......kkekkkk......',
    '........kek.........',
];
const SPR_BOAR_FACE = [
    '....................',
    '...kk..........kk...',
    '..keek........keek..',
    '..keeekkkkkkkkeeek..',
    '...keeeeeeeeeeeek...',
    '..keeeeeeeeeeeeeek..',
    '.keeeeeeeeeeeeeeeek.',
    '.keekeeeeeeeeeekeek.',
    '.keeeeeeeeeeeeeeeek.',
    '.keeeeekkkkkkeeeeek.',
    '.kceeekppppppkeeeck.',
    '.kcceekpkppkpkeecck.',
    '..kceekppppppkeeck..',
    '...keeekkkkkkeeek...',
    '....keeeeeeeeeek....',
    '.....kkeeeeeekk.....',
    '.......kkkkkk.......',
    '....................',
    '....................',
    '....................',
];
const SPR_FOUR_LEGS_WIDE = [
    [   '...kek......kek.....',
        '...kpk......kpk.....',
        '...kk........kk.....',
        '....................'],
    [   '....kek....kek......',
        '....kpk....kpk......',
        '....kk......kk......',
        '....................'],
];

// ---------------------------------------------------------------------------------------------------------------
// props (16x16 unless noted)

const SPR_TUFT = [
    [   '................',
        '................',
        '....k.....k.....',
        '...kl....klk....',
        '...kgk..kgk..k..',
        '....kgk.kgk.klk.',
        '.k..kgk.klk.kgk.',
        '.klk.kgkkgk.kgk.',
        '.kgk.kgkkgkkgk..',
        '..kgkkgdkgdkgk..',
        '..kgdkgdgdgkgk..',
        '...kgdgdgdgdgk..',
        '..kdgdgdgdgdgdk.',
        '..kddddddddddk..',
        '...kkkkkkkkkkk..',
        '................'],
    [   '................',
        '................',
        '.....k.....k....',
        '....klk...kl....',
        '....kgk..kgk.k..',
        '....kgk..kgkklk.',
        '..k.kgk..klkkgk.',
        '..klkkgk.kgkkgk.',
        '..kgkkgkkgkkgk..',
        '..kgkkgdkgdkgk..',
        '..kgdkgdgdgkgk..',
        '...kgdgdgdgdgk..',
        '..kdgdgdgdgdgdk.',
        '..kddddddddddk..',
        '...kkkkkkkkkkk..',
        '................'],
];
const SPR_BALE = [
    '................',
    '..kkkkkkkkkkkk..',
    '.kyyyyyyyyyyyyk.',
    '.kyhyyyyyyyyhyk.',
    '.kyyyyyyyyyyyyk.',
    '.khhhhhhhhhhhhk.',
    '.kyyyyyyyyyyyyk.',
    '.kyyhyyyyyyhyyk.',
    '.kyyyyyyyyyyyyk.',
    '.khhhhhhhhhhhhk.',
    '.kyyyyyyyyyyyyk.',
    '.kyhyyyyyyyyhyk.',
    '.kyyyyyyyyyyyyk.',
    '.khhhhhhhhhhhhk.',
    '..kkkkkkkkkkkk..',
    '................',
];
const SPR_BALE_SQUASH = [
    '................',
    '................',
    '................',
    'kkkkkkkkkkkkkkkk',
    'kyyyyyyyyyyyyyyk',
    'kyhyyyyyyyyyyhyk',
    'khhhhhhhhhhhhhhk',
    'kyyyyyyyyyyyyyyk',
    'kyyhyyyyyyyyhyyk',
    'khhhhhhhhhhhhhhk',
    'kyyyyyyyyyyyyyyk',
    'kyhyyyyyyyyyyhyk',
    'kyyyyyyyyyyyyyyk',
    'khhhhhhhhhhhhhhk',
    'kkkkkkkkkkkkkkkk',
    '................',
];
const SPR_ROCKS = [
    [   '................',
        '................',
        '.....kkkkk......',
        '...kkaaaaakk....',
        '..kaaaawaaaak...',
        '..kaawaaaaasak..',
        '.kaaaaaaaassak..',
        '.kaaaaaaasssak..',
        '.ksaaaaasssssk..',
        '.ksssaassssssk..',
        '.kssssssssssk...',
        '..kkssssssskk...',
        '....kkkkkkk.....',
        '................',
        '................',
        '................'],
    [   '................',
        '................',
        '................',
        '.......kkkk.....',
        '.....kkaaaakk...',
        '....kaaawaaaak..',
        '..kkaaaaaaasak..',
        '.kaaaaaaaassak..',
        '.kaawaaasssssk..',
        '.ksaaaassssssk..',
        '.kssssssssssk...',
        '..kkkssssskk....',
        '.....kkkkk......',
        '................',
        '................',
        '................'],
    [   '................',
        '................',
        '................',
        '................',
        '....kkkkkk......',
        '..kkaaaaaakk....',
        '.kaaawaaaaaak...',
        '.kaaaaaaaasak...',
        'kaaaaaaaassssk..',
        'ksaaaaassssssk..',
        'ksssssssssssk...',
        '.kkssssssskk....',
        '...kkkkkkk......',
        '................',
        '................',
        '................'],
];
const SPR_BURROW = [
    '................',
    '................',
    '.....kkkkkk.....',
    '...kkeeeeeekk...',
    '..keeteeeeteek..',
    '.keeeeeeeeeeeek.',
    '.keeekkkkkkeeek.',
    'keeekkkkkkkkeeek',
    'keekkkkkkkkkkeek',
    'keekkkkkkkkkkeek',
    'keeekkkkkkkkeeek',
    '.keeeekkkkeeeek.',
    '.kteeeeeeeeeetk.',
    '..kkeeeeeeeekk..',
    '....kkkkkkkk....',
    '................',
];
const SPR_HEDGE = [
    [   '..kkkkkkkkkkkk..',
        '.kldlldlldllldk.',
        'kldgdgldgdgdlgdk',
        'kdgdgdgdgdgdgdgk',
        'kgdldgdgldgdgdlk',
        'kdgdgdldgdgdldgk',
        'kgdgdgdgdgldgdgk',
        'kdldgdgdgdgdgdgk',
        'kgdgdgldgdgdldgk',
        'kdgdgdgdgdgdgdgk',
        'kgdgldgdgldgdgdk',
        'kdgdgdgdgdgdgdgk',
        'kddddddddddddddk',
        'kddddddddddddddk',
        '.kkkkkkkkkkkkkk.',
        '................'],
    [   'kkkkkkkkkkkkkkkk',
        'ldlldlldlldlldll',
        'dgdgldgdgdlgdgdg',
        'gdgdgdgdgdgdgdgd',
        'dldgdgdgldgdgdld',
        'gdgdgdldgdgdldgd',
        'dgdgdgdgdgldgdgd',
        'gdldgdgdgdgdgdgd',
        'dgdgdgldgdgdldgd',
        'gdgdgdgdgdgdgdgd',
        'dgdgldgdgldgdgdg',
        'gdgdgdgdgdgdgdgd',
        'dddddddddddddddd',
        'dddddddddddddddd',
        'kkkkkkkkkkkkkkkk',
        '................'],
    [   'kkkkkkkkkkkk....',
        'ldlldlldlldk....',
        'dgdgldgdgdgdk...',
        'gdgdgdgdgdgdgk..',
        'dldgdgdgldgdlk..',
        'gdgdgdldgdgdgk..',
        'dgdgdgdgdgldgk..',
        'gdldgdgdgdgdgk..',
        'dgdgdgldgdgdgk..',
        'gdgdgdgdgdgdgk..',
        'dgdgldgdgldgdk..',
        'gdgdgdgdgdgdgk..',
        'dddddddddddddk..',
        'ddddddddddddk...',
        'kkkkkkkkkkkk....',
        '................'],
    [   'kkkkkkkkkkkkkkkk',
        'ldlldlldlldlldll',
        'dgdgldgdgdlgdgdg',
        'gdgdgkkkkkkdgdgd',
        'dldgkeeeeeekgdld',
        'gdgkeeeeeeeekdgd',
        'dgdkeeeeeeeekgdg',
        'gdkeeeeeeeeeekgd',
        'dgkeeeeeeeeeekdg',
        'gdkeeeeeeeeeekgd',
        'dgkeeeeeeeeeekdg',
        'gdkeeeeeeeeeekgd',
        'ddkeeeeeeeeeekdd',
        'ddkeeeeeeeeeekdd',
        'kkkeeeeeeeeeekkk',
        '................'],
];
const SPR_TRUNK = [
    '................',
    '......keek......',
    '.....keteek.....',
    '.....keeeek.....',
    '.....keteek.....',
    '.....keeeek.....',
    '.....keetek.....',
    '.....keeeek.....',
    '.....keteek.....',
    '.....keeeek.....',
    '....keeeteek....',
    '...keeeeeeeek...',
    '..keek.ee.keek..',
    '..kk..kkkk..kk..',
    '................',
    '................',
];
const SPR_CANOPY = [
    '........kkkkkkk.........',
    '.....kkkldldldlkkk......',
    '...kkldldgdgdldldlkk....',
    '..kldgdgdgdgdgdgdgdlk...',
    '.kldgdgdgdldgdgdgdgdlk..',
    '.kdgdgdldgdgdgdldgdgdk..',
    'kldgdgdgdgdgdgdgdgdgdlk.',
    'kdgdldgdgdgdldgdgdldgdk.',
    'kgdgdgdgdldgdgdgdgdgdgdk',
    'kdgdgdgdgdgdgdgldgdgdgdk',
    'kgdldgdgdgdgdgdgdgdldgdk',
    'kdgdgdgldgdgdldgdgdgdgdk',
    '.kdgdgdgdgdgdgdgdgdgdgk.',
    '.kgdgdgdgdgdgdgdgdgdgdk.',
    '..kddgdgdgdgdgdgdgddk...',
    '...kkddddgdgdgddddkk....',
    '.....kkkddddddddkk......',
    '........kkkkkkkk........',
    '........................',
    '........................',
];

// ---------------------------------------------------------------------------------------------------------------
// icons (8x8) and fx

const SPR_ICONS = [
    [   '.k...k..', // life: hare head
        'kbk.kbk.',
        'kbk.kbk.',
        '.kbkbk..',
        'kbbbbbk.',
        'kbkbkbk.',
        'kbbcbbk.',
        '.kkkkk..'],
    [   '..k..k..', // leveret full
        '.kqkkqk.',
        '.kttttk.',
        'kttttttk',
        'ktkttktk',
        'kttcttk.',
        '.ktttk..',
        '..kkk...'],
    [   '..k..k..', // leveret empty (silhouette)
        '.kpkkpk.',
        '.kppppk.',
        'kppppppk',
        'kppppppk',
        'kppppppk',
        '.kpppk..',
        '..kkk...'],
    [   '........', // thump pip
        '..kkkk..',
        '.kuuuuk.',
        '.kuwuuk.',
        '.kuuuuk.',
        '.kuuuuk.',
        '..kkkk..',
        '........'],
];
const SPR_STAR = [
    '...u...',
    '...u...',
    'uuuwuuu',
    '.uuwuu.',
    '..uuu..',
    '.uu.uu.',
    '.u...u.',
];
const SPR_BANG = [
    '.kk.',
    'kwwk',
    'kwwk',
    'kwwk',
    'kwwk',
    '.kk.',
    '.kk.',
    'kwwk',
    '.kk.',
];
const SPR_PAW = [
    'e.e',
    '.e.',
    'eee',
];

// the registry definitions: grids, frame names, pixel size
const SPR_DEFS = {
    hare_side: {frames:['idle', 'run1', 'run2', 'run3', 'lean', 'tumble'], grids: ()=> [
        SPR_HARE_SIT,
        [...SPR_HARE_RUN_TOP, ...SPR_HARE_LEGS[0]],
        [...SPR_HARE_RUN_TOP, ...SPR_HARE_LEGS[1]],
        [...SPR_HARE_RUN_TOP, ...SPR_HARE_LEGS[2]],
        sprShift([...SPR_HARE_RUN_TOP, ...SPR_HARE_LEGS[1]], 1),
        sprFlipV(SPR_HARE_SIT)]},
    hare_up: {frames:['run1', 'run2'], grids: ()=> [
        [...SPR_HARE_BACK, ...SPR_FOUR_LEGS[0]],
        [...SPR_HARE_BACK, ...SPR_FOUR_LEGS[1]]]},
    hare_down: {frames:['run1', 'run2'], grids: ()=> [
        [...SPR_HARE_FACE, ...SPR_FOUR_LEGS[0]],
        [...SPR_HARE_FACE, ...SPR_FOUR_LEGS[1]]]},
    leveret: {frames:['hop1', 'hop2', 'front', 'peek', 'duck'], grids: ()=> [
        SPR_LEVERET_SIDE,
        sprShift(SPR_LEVERET_SIDE, -1),
        SPR_LEVERET_FRONT,
        sprShift(SPR_LEVERET_FRONT, 5),
        SPR_LEVERET_DUCK]},
    fox_side: {frames:['walk1', 'walk2', 'crouch1', 'crouch2', 'dash', 'skid', 'dizzy'], grids: ()=> [
        [...SPR_FOX_TOP, ...SPR_FOX_LEGS[0]],
        [...SPR_FOX_TOP, ...SPR_FOX_LEGS[1]],
        SPR_FOX_CROUCH,
        sprShift(SPR_FOX_CROUCH, 1),
        SPR_FOX_DASH,
        sprMirror(SPR_FOX_DASH),
        sprFlipV([...SPR_FOX_TOP, ...SPR_FOX_LEGS[0]])]},
    fox_up: {frames:['walk1', 'walk2', 'dash'], grids: ()=> [
        [...SPR_FOX_BACK, ...SPR_FOUR_LEGS[0], '................'],
        [...SPR_FOX_BACK, ...SPR_FOUR_LEGS[1], '................'],
        [...sprShift(SPR_FOX_BACK, -1), ...SPR_FOUR_LEGS[1], '................']]},
    fox_down: {frames:['walk1', 'walk2', 'dash'], grids: ()=> [
        [...SPR_FOX_FACE, ...SPR_FOX_BELLY, ...SPR_FOUR_LEGS[0], '................'],
        [...SPR_FOX_FACE, ...SPR_FOX_BELLY, ...SPR_FOUR_LEGS[1], '................'],
        [...sprShift([...SPR_FOX_FACE, ...SPR_FOX_BELLY], 1), ...SPR_FOUR_LEGS[1], '................']]},
    hawk_dive: {frames:['up', 'tucked'], grids: ()=> [SPR_HAWK_UP, SPR_HAWK_TUCK]},
    hawk_ground: {frames:['perched', 'flap'], grids: ()=> [SPR_HAWK_PERCH, SPR_HAWK_FLAP]},
    boar_side: {frames:['walk1', 'walk2', 'paw', 'charge1', 'charge2', 'dizzy'], grids: ()=> [
        [...SPR_BOAR_TOP, ...SPR_BOAR_LEGS[0]],
        [...SPR_BOAR_TOP, ...SPR_BOAR_LEGS[1]],
        [...sprShift(SPR_BOAR_TOP, 1), ...SPR_BOAR_LEGS[0]],
        [...SPR_BOAR_TOP, ...SPR_BOAR_LEGS[1]],
        [...SPR_BOAR_TOP, ...SPR_BOAR_LEGS[0]],
        sprFlipV([...SPR_BOAR_TOP, ...SPR_BOAR_LEGS[0]])]},
    boar_up: {frames:['charge1', 'charge2'], grids: ()=> [
        [...SPR_BOAR_BACK, ...SPR_FOUR_LEGS_WIDE[0]],
        [...SPR_BOAR_BACK, ...SPR_FOUR_LEGS_WIDE[1]]]},
    boar_down: {frames:['charge1', 'charge2'], grids: ()=> [
        [...SPR_BOAR_FACE, ...SPR_FOUR_LEGS_WIDE[0]],
        [...SPR_BOAR_FACE, ...SPR_FOUR_LEGS_WIDE[1]]]},
    tuft: {frames:['sway1', 'sway2'], grids: ()=> SPR_TUFT},
    bale: {frames:['normal', 'squash'], grids: ()=> [SPR_BALE, SPR_BALE_SQUASH]},
    rock: {frames:['a', 'b', 'c'], grids: ()=> SPR_ROCKS},
    hedge: {frames:['single', 'middle', 'end', 'gap', 'start'], grids: ()=> [...SPR_HEDGE, sprMirror(SPR_HEDGE[2])]},
    trunk: {frames:['trunk'], grids: ()=> [SPR_TRUNK]},
    canopy: {frames:['canopy'], grids: ()=> [SPR_CANOPY]},
    burrow: {frames:['burrow'], grids: ()=> [SPR_BURROW]},
    icon: {frames:['life', 'leveret', 'leveretEmpty', 'pip'], grids: ()=> SPR_ICONS},
    star: {frames:['star'], grids: ()=> [SPR_STAR]},
    bang: {frames:['bang'], grids: ()=> [SPR_BANG]},
    paw: {frames:['paw', 'snow'], grids: ()=> [SPR_PAW, SPR_PAW.map((r)=> r.replace(/e/g, 'a'))]},
};

// ---------------------------------------------------------------------------------------------------------------
// CC0 sheet art (CREDITS.md): packed 16 px sheets with no spacing, loaded by engineInit in this order (main.js), so
// a sheet's index here is its texture index; sprites cut from them replace the placeholder grids above by name

const SHEET_FILES = [
    'assets/art/tiny-creatures.png', // Tiny Creatures by Clint Bellanger
    'assets/art/tiny-town.png',      // Tiny Town by Kenney
    'assets/art/tiny-farm.png',      // Tiny Farm by Kenney
    'assets/art/tiny-battle.png',    // Tiny Battle by Kenney
    'assets/art/tiny-ski.png',       // Tiny Ski by Kenney
];
const SHEET = {creatures: 0, town: 1, farm: 2, battle: 3, ski: 4};
const SHEET_COLUMNS = [10, 12, 12, 18, 12];

// a 16x16 canvas holding one sheet tile; blank when headless (no images load), so sizes and frames still lay out
function sheetTile(sheet, index)
{
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const image = textureInfos[sheet] && textureInfos[sheet].image;
    if (!headlessMode && image && image.width)
    {
        const columns = SHEET_COLUMNS[sheet];
        canvas.getContext('2d', {willReadFrequently: true}).drawImage(image, index % columns * 16, (index / columns | 0) * 16, 16, 16,
            0, 0, 16, 16);
    }
    return canvas;
}

// copy a tile canvas through a pixel function (x, y, [r,g,b,a]) -> [r,g,b,a] or a source pixel to read from
function sheetEdit(canvas, edit)
{
    const w = canvas.width, h = canvas.height;
    const out = document.createElement('canvas');
    out.width = w, out.height = h;
    if (headlessMode) return out;
    out.getContext('2d', {willReadFrequently: true});
    const src = canvas.getContext('2d', {willReadFrequently: true}).getImageData(0, 0, w, h).data;
    const image = out.getContext('2d').createImageData(w, h), dst = image.data;
    const read = (x, y)=> x < 0 || y < 0 || x >= w || y >= h ? [0, 0, 0, 0] :
        [...src.subarray((y * w + x) * 4, (y * w + x) * 4 + 4)];
    for (let y = 0; y < h; ++y)
        for (let x = 0; x < w; ++x)
            dst.set(edit(x, y, read(x, y), read), (y * w + x) * 4);
    out.getContext('2d').putImageData(image, 0, 0);
    return out;
}

const sheetHex = (p)=> '#' + p.slice(0, 3).map((v)=> v.toString(16).padStart(2, '0')).join('');
const sheetRGBA = (hex)=> [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16), 255];

// the pixel edits used to make frames: recolour by exact hex, move, squash, mirror
const sheetRecolor = (c, map)=> sheetEdit(c, (x, y, p)=> p[3] && map[sheetHex(p)] ? sheetRGBA(map[sheetHex(p)]) : p);
const sheetShift = (c, dx, dy)=> sheetEdit(c, (x, y, p, read)=> read(x - dx, y - dy));
const sheetMirror = (c)=> sheetEdit(c, (x, y, p, read)=> read(15 - x, y));
const sheetFlipV = (c)=> sheetEdit(c, (x, y, p, read)=> read(x, 15 - y));
// squash by one row: the rows above `row` move down one, so the art crouches into its feet
const sheetSquash = (c, row=8)=> sheetEdit(c, (x, y, p, read)=> y <= row ? read(x, y - 1) : p);
// grey out: every colour but the outline mapped by its brightness onto the sheets' slate ramp
const SHEET_GREYS = ['#3e4e6e', '#52607c', '#8b9bb4', '#c0cbdc'];
const sheetGrey = (c)=> sheetEdit(c, (x, y, p)=>
{
    if (!p[3] || sheetHex(p) === PAL.k) return p;
    const lum = (p[0] * .3 + p[1] * .59 + p[2] * .11) / 255;
    return sheetRGBA(SHEET_GREYS[clamp(lum * 4 - .6 | 0, 0, 3)]);
});
// paint pixels: a list of [x, y, hex]
const sheetPaint = (c, pixels)=> sheetEdit(c, (x, y, p)=>
{
    const hit = pixels.find((q)=> q[0] === x && q[1] === y);
    return hit ? sheetRGBA(hit[2]) : p;
});

// the boar (Tiny Creatures 160) in a dark bristly brown: the sheet draws it in the hare's own browns
const sheetBoar = ()=> sheetRecolor(sheetTile(SHEET.creatures, 160), {'#bd6c4a': '#763b36', '#763b36': '#3d212d'});
// the fox (Tiny Creatures 169) in a vivid orange, so it never reads as the brown hare
const SHEET_FOX_COLORS = {'#e19a65': '#ff9336', '#bd6c4a': '#c34b35'};
// a hedge gap: the bush with a dark hare-sized arch dug out of its foot
function sheetHedgeGap(c)
{
    return sheetEdit(c, (x, y, p)=>
    {
        const dx = x - 7.5, dy = y - 15;
        const inside = dx * dx / 16 + dy * dy / 36 < 1;
        const rim = !inside && dx * dx / 25 + dy * dy / 49 < 1 && p[3];
        return inside ? sheetRGBA(PAL.k) : rim ? sheetRGBA(PAL.e) : p;
    });
}

// sprite definitions from the sheets: frame names and a function making the frames (16x16 canvases)
const SPR_SHEET_DEFS = {
    hare_side: {frames:['idle', 'run1', 'run2', 'run3', 'lean', 'tumble'], make: ()=>
    {
        const hare = sheetTile(SHEET.creatures, 177);
        return [hare, hare, sheetShift(hare, 0, -1), sheetSquash(hare, 11), sheetShift(sheetSquash(hare, 11), 0, 1),
            sheetFlipV(hare)];
    }},
    hare_up: {frames:['run1', 'run2'], make: ()=>
    {
        const hare = sheetTile(SHEET.creatures, 177);
        return [hare, sheetShift(hare, 0, -1)];
    }},
    hare_down: {frames:['run1', 'run2'], make: ()=>
    {
        const hare = sheetTile(SHEET.creatures, 177);
        return [hare, sheetShift(hare, 0, -1)];
    }},
    fox_side: {frames:['walk1', 'walk2', 'crouch1', 'crouch2', 'dash', 'skid', 'dizzy'], make: ()=>
    {
        const fox = sheetRecolor(sheetTile(SHEET.creatures, 169), SHEET_FOX_COLORS);
        return [fox, sheetShift(fox, 0, -1), sheetSquash(fox, 10), sheetShift(sheetSquash(fox, 10), 0, 1),
            sheetSquash(fox, 7), sheetSquash(fox, 10), sheetFlipV(fox)];
    }},
    fox_up: {frames:['walk1', 'walk2', 'dash'], make: ()=>
    {
        const fox = sheetRecolor(sheetTile(SHEET.creatures, 169), SHEET_FOX_COLORS);
        return [fox, sheetShift(fox, 0, -1), sheetSquash(fox, 7)];
    }},
    fox_down: {frames:['walk1', 'walk2', 'dash'], make: ()=>
    {
        const fox = sheetRecolor(sheetTile(SHEET.creatures, 169), SHEET_FOX_COLORS);
        return [fox, sheetShift(fox, 0, -1), sheetSquash(fox, 7)];
    }},
    hawk_dive: {frames:['up', 'tucked'], make: ()=> [sheetTile(SHEET.creatures, 132), sheetTile(SHEET.creatures, 133)]},
    hawk_ground: {frames:['perched', 'flap'], make: ()=>
        [sheetTile(SHEET.creatures, 133), sheetTile(SHEET.creatures, 132)]},
    owl_dive: {frames:['up', 'tucked'], make: ()=> [sheetTile(SHEET.creatures, 130), sheetTile(SHEET.creatures, 131)]},
    owl_ground: {frames:['perched', 'flap'], make: ()=>
        [sheetTile(SHEET.creatures, 131), sheetTile(SHEET.creatures, 130)]},
    boar_side: {frames:['walk1', 'walk2', 'paw', 'charge1', 'charge2', 'dizzy'], make: ()=>
    {
        const boar = sheetBoar();
        return [boar, sheetShift(boar, 0, -1), sheetSquash(boar, 9), sheetShift(boar, 1, 0), sheetShift(boar, 1, -1),
            sheetFlipV(boar)];
    }},
    boar_up: {frames:['charge1', 'charge2'], make: ()=>
    {
        const boar = sheetBoar();
        return [boar, sheetShift(boar, 0, -1)];
    }},
    boar_down: {frames:['charge1', 'charge2'], make: ()=>
    {
        const boar = sheetBoar();
        return [boar, sheetShift(boar, 0, -1)];
    }},
    tuft: {frames:['sway1', 'sway2'], make: ()=>
    {
        const tuft = sheetTile(SHEET.farm, 65);
        return [tuft, sheetMirror(tuft)];
    }},
    bale: {frames:['normal', 'squash'], make: ()=>
    {
        const bale = sheetTile(SHEET.farm, 96);
        return [bale, sheetSquash(bale, 8)];
    }},
    rock: {frames:['a', 'b', 'c'], make: ()=>
        [sheetTile(SHEET.farm, 77), sheetTile(SHEET.farm, 89), sheetMirror(sheetTile(SHEET.farm, 77))]},
    hedge: {frames:['single', 'middle', 'end', 'gap', 'start'], make: ()=>
    {
        const bush = sheetTile(SHEET.farm, 39);
        return [bush, bush, bush, sheetHedgeGap(bush), sheetMirror(bush)];
    }},
    // trees fill their own tile, so the trunk is the whole tree and the canopy is left empty
    trunk: {frames:['green', 'autumn', 'snow'], make: ()=>
        [sheetTile(SHEET.town, 16), sheetTile(SHEET.town, 15), sheetTile(SHEET.ski, 6)]},
    canopy: {frames:['canopy'], make: ()=> [document.createElement('canvas')]},
    grass: {frames:['plain', 'tufts', 'flowers'], make: ()=>
        [sheetTile(SHEET.town, 0), sheetTile(SHEET.town, 1), sheetTile(SHEET.town, 2)]},
    // autumn: the same grass turned golden (a ground-only season colour, design 7.2)
    grassAutumn: {frames:['plain', 'tufts', 'flowers'], make: ()=> [0, 1, 2].map((i)=> sheetRecolor(
        sheetTile(SHEET.town, i), {'#84c669': '#c9b45a', '#65a556': '#a8913f', '#8bd87d': '#ddc979'}))},
    snow: {frames:['plain'], make: ()=> [sheetTile(SHEET.ski, 0)]},
    snowRock: {frames:['rock'], make: ()=> [sheetTile(SHEET.ski, 81)]},
    // ratings and UI icons: a carrot (Tiny Farm) full and greyed out, the padlock, flag and pointing hand (Tiny Battle)
    carrot: {frames:['full', 'empty'], make: ()=>
    {
        const carrot = sheetTile(SHEET.farm, 8);
        return [carrot, sheetGrey(carrot)];
    }},
    ui: {frames:['lock', 'flag', 'heart', 'hand'], make: ()=> [193, 194, 195, 196].map((i)=> sheetTile(SHEET.battle, i))},
    // the Tiny Ski bitmap letters for the logo, by character
    logo: {frames:['J', 'I', 'N', 'K', '!'], make: ()=> [105, 104, 109, 106, 122].map((i)=> sheetTile(SHEET.ski, i))},
};

// pack 16x16 frame canvases side by side into the shared pixel art sheets
function buildSheetSprite(name, def)
{
    const frames = def.make().map((c)=>
    {
        if (c.width === 16 && c.height === 16) return c;
        const blank = document.createElement('canvas'); // an empty frame (the canopy)
        blank.width = blank.height = 16;
        return blank;
    });
    const strip = document.createElement('canvas');
    strip.width = 16 * frames.length, strip.height = 16;
    headlessMode || frames.forEach((c, i)=> strip.getContext('2d').drawImage(c, i * 16, 0));
    const tile = pixelArtPack(strip, vec2(16));
    const names = {};
    def.frames.forEach((f, i)=> names[f] = i);
    ASSERT(def.frames.length === frames.length, 'frame names do not match frames for ' + name);
    return {tile, w: 16, h: 16, count: frames.length, frames: names, size: vec2(1), offset: vec2()};
}

/** Build every sprite into SPR, call in gameInit (makeSprite needs the WebGL context engineInit makes) */
function buildSprites()
{
    for (const name in SPR_DEFS)
    {
        if (SPR_SHEET_DEFS[name]) continue;
        const def = SPR_DEFS[name];
        const grids = def.grids();
        const w = grids[0][0].length, h = grids[0].length;
        const tile = makeSprite(grids.map((rows)=> rows.join('\n')), PAL);
        const frames = {};
        def.frames.forEach((f, i)=> frames[f] = i);
        ASSERT(def.frames.length === grids.length, 'frame names do not match frames for ' + name);
        SPR[name] = {tile, w, h, count: grids.length, frames, size: vec2(w, h).scale(1/16), offset: def.offset || vec2()};
    }
    for (const name in SPR_SHEET_DEFS)
        SPR[name] = buildSheetSprite(name, SPR_SHEET_DEFS[name]);
}

/** Frame index of a sprite from a name or a number */
function sprFrame(name, frame)
{
    const s = SPR[name];
    if (!s) return 0;
    const i = typeof frame === 'string' ? s.frames[frame] ?? 0 : frame | 0;
    return mod(i, s.count);
}

/** Draw a sprite in world space, its centre at pos snapped to whole pixels (design 3.1)
 *  @param {string} name - SPR key
 *  @param {string|number} frame - frame name or index
 *  @param {Vector2} pos - world centre
 *  @param {Object} [o] - {scale (number or vec2), mirror, angle, color, additive, offset (pixels)} */
function drawSprite(name, frame, pos, o={})
{
    const s = SPR[name];
    if (!s) return;
    const scale = o.scale === undefined ? 1 : o.scale;
    const size = isVector2(scale) ? s.size.multiply(scale) : s.size.scale(scale);
    // snap the bottom left edge to a whole pixel so every sprite pixel lands on a screen pixel
    const ox = (s.offset.x + (o.offset ? o.offset.x : 0)) / 16;
    const oy = (s.offset.y + (o.offset ? o.offset.y : 0)) / 16;
    const x = round((pos.x + ox - size.x / 2) * 16) / 16 + size.x / 2;
    const y = round((pos.y + oy - size.y / 2) * 16) / 16 + size.y / 2;
    drawTile(vec2(x, y), size, s.tile.frame(sprFrame(name, frame)), o.color || WHITE, o.angle || 0, !!o.mirror,
        o.additive);
}

/** Copy a sprite frame into a 2D canvas context at a pixel position (top left), for baked layers like the ground */
function sprBlit(context, name, frame, px, py)
{
    const s = SPR[name];
    if (!s || !context) return;
    const t = s.tile.frame(sprFrame(name, frame));
    context.drawImage(t.textureInfo.image, t.pos.x, t.pos.y, s.w, s.h, px, py, s.w, s.h);
}
