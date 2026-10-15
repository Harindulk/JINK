/*
    Ground: one CanvasLayer per stage, drawn once with Canvas2D and uploaded (design 7.4)
    - Per tile grass from the Tiny Town sheet (golden in autumn, Tiny Ski snow in winter), picked by a
      RandomGenerator seeded by the stage and tile: plain, the odd tuft tile and, in spring, flowers
    - Baked in: the zigzag worm fence on the border (code-drawn in the sheets' wood colours, the theme on screen),
      rocks, hedges, trees, burrow, and pond and ice drawn in the sheets' water colours
    - Tufts, bales and canopies are objects drawn over it
    - Tile (tx, ty) is canvas pixel (tx*16, (14-ty)*16), canvas y runs down
*/

'use strict';

// the sheets' wood and sand colours (Tiny Town fences and paths)
const GROUND_WOOD = '#bd6c4a', GROUND_WOOD_LIGHT = '#eaa56c', GROUND_SAND = '#eaa56c';

/** Make the ground layer for a stage
 *  @param {Object} stage - a STAGES entry
 *  @param {Field} field
 *  @return {CanvasLayer} */
function buildGround(stage, field)
{
    const w = field.w, h = field.h;
    const layer = new CanvasLayer(vec2(w / 2, h / 2), vec2(w, h), 0, -1e4, vec2(w * 16, h * 16));
    const context = layer.context;
    if (!context) return layer; // headless

    const season = stage.season;
    const px = (x, y, color, sx=1, sy=1)=> { context.fillStyle = color; context.fillRect(x, y, sx, sy); };

    for (let ty = 0; ty < h; ++ty)
    for (let tx = 0; tx < w; ++tx)
    {
        const x0 = tx * 16, y0 = (h - 1 - ty) * 16;
        const c = field.get(tx, ty);
        const r = new RandomGenerator(stage.seed + tx * 131 + ty * 7);
        groundGrass(context, px, r, season, x0, y0, c === '#');
        if (c === 'R')
            season === 'winter' ? sprBlit(context, 'snowRock', 0, x0, y0) : sprBlit(context, 'rock', r.int(3), x0, y0);
        else if (c === 'h')
            sprBlit(context, 'hedge', groundHedgeFrame(field, tx, ty), x0, y0);
        else if (c === 'g')
            sprBlit(context, 'hedge', 'gap', x0, y0);
        else if (c === 'T')
            sprBlit(context, 'trunk', season === 'autumn' ? 'autumn' : season === 'winter' ? 'snow' : 'green', x0, y0);
        else if (c === 'B')
            sprBlit(context, 'burrow', 0, x0, y0);
        else if (c === '~')
            groundWater(px, r, field, tx, ty, x0, y0);
        else if (c === 'i')
            groundIce(px, r, x0, y0);
    }
    // the fence goes on top in a second pass, its posts reach over the tile edges
    for (let ty = 0; ty < h; ++ty)
    for (let tx = 0; tx < w; ++tx)
        field.get(tx, ty) === '#' && groundFence(px, field, tx, ty, tx * 16, (h - 1 - ty) * 16);
    layer.updateWebGL();
    return layer;
}

// grass: a Tiny Town grass tile, now and then the tufted one and in spring the flowered one; snow in winter
// under the fence the tile is darkened, so the field reads as fenced in
function groundGrass(context, px, r, season, x0, y0, under)
{
    if (season === 'winter')
    {
        sprBlit(context, 'snow', 0, x0, y0);
        r.bool(.3) && px(x0 + r.int(1, 15), y0 + r.int(1, 15), PAL.i);
    }
    else
    {
        const roll = r.float();
        const frame = season === 'spring' && roll < .035 ? 'flowers' : roll < .2 ? 'tufts' : 'plain';
        sprBlit(context, season === 'autumn' ? 'grassAutumn' : 'grass', under ? 'plain' : frame, x0, y0);
    }
    under && px(x0, y0, 'rgba(63,38,49,.25)', 16, 16);
}

// zigzag split-rail (worm) fence on a border tile (design 7.4)
// each rail runs from one tile edge at the inner third to the next at the outer third, alternating every tile,
// two parallel rails 2 px thick, a 3x5 post at each joint, a post block in each corner
function groundFence(px, field, tx, ty, x0, y0)
{
    const w = field.w, h = field.h;
    const left = tx === 0, right = tx === w - 1, bottom = ty === 0, top = ty === h - 1;
    if ((left || right) && (top || bottom))
    {
        // corner post block
        px(x0 + 4, y0 + 4, PAL.k, 8, 8);
        px(x0 + 5, y0 + 5, GROUND_WOOD, 6, 6);
        px(x0 + 5, y0 + 5, GROUND_WOOD_LIGHT, 6, 1);
        return;
    }

    // u runs along the fence, v across it from the outside (0) to the field (15)
    const horizontal = top || bottom;
    const plot = (u, v, color, su=1, sv=1)=>
    {
        if (top)         px(x0 + u, y0 + v, color, su, sv);
        else if (bottom) px(x0 + u, y0 + 15 - v - (sv - 1), color, su, sv);
        else if (left)   px(x0 + v, y0 + u, color, sv, su);
        else             px(x0 + 15 - v - (sv - 1), y0 + u, color, sv, su);
    };
    const i = horizontal ? tx : ty;
    const inner = 10.5, outer = 5.5;
    const vStart = i % 2 ? outer : inner, vEnd = i % 2 ? inner : outer;

    // shadow on the grass, then the two rails
    for (let u = 0; u < 16; ++u)
    {
        const vc = vStart + (vEnd - vStart) * (u + .5) / 16;
        for (const o of [-3, 1])
        {
            const v = round(vc + o);
            plot(u, v + 2, 'rgba(63,38,49,.35)');
        }
    }
    for (let u = 0; u < 16; ++u)
    {
        const vc = vStart + (vEnd - vStart) * (u + .5) / 16;
        for (const o of [-3, 1])
        {
            const v = round(vc + o);
            plot(u, v, GROUND_WOOD_LIGHT);
            plot(u, v + 1, GROUND_WOOD);
        }
    }

    // a 3x5 post at the joint on this tile's start edge, outlined in ink; the corner blocks cap the ends
    const v = round(vStart);
    plot(-1, v - 3, PAL.k, 3, 7);
    plot(0, v - 2, GROUND_WOOD, 1, 5);
    plot(-1, v - 2, GROUND_WOOD_LIGHT, 1, 1);
}

// pick the hedge frame from its neighbours along the row
function groundHedgeFrame(field, tx, ty)
{
    const isHedge = (x)=> 'hg'.includes(field.get(x, ty));
    const l = isHedge(tx - 1), r = isHedge(tx + 1);
    return l && r ? 'middle' : l ? 'end' : r ? 'start' : 'single';
}

// pond water in the Tiny Battle water colours: a sandy bank and a deeper rim where it meets land, light ripples
function groundWater(px, r, field, tx, ty, x0, y0)
{
    px(x0, y0, '#75e3ff', 16, 16);
    for (let i = 3; i--;)
        px(x0 + r.int(2, 11), y0 + r.int(2, 14), '#d9f7ff', r.int(2, 5), 1);
    r.bool(.5) && px(x0 + r.int(3, 13), y0 + r.int(3, 13), PAL.w);
    const n = field.get(tx, ty + 1) !== '~', s = field.get(tx, ty - 1) !== '~';
    const w = field.get(tx - 1, ty) !== '~', e = field.get(tx + 1, ty) !== '~';
    n && (px(x0, y0, '#46c4e4', 16, 3), px(x0, y0, GROUND_SAND, 16, 2));
    s && (px(x0, y0 + 13, '#46c4e4', 16, 3), px(x0, y0 + 14, GROUND_SAND, 16, 2));
    w && (px(x0, y0, '#46c4e4', 3, 16), px(x0, y0, GROUND_SAND, 2, 16));
    e && (px(x0 + 13, y0, '#46c4e4', 3, 16), px(x0 + 14, y0, GROUND_SAND, 2, 16));
}

// ice: the palest water colour, blue streaks and a white glint
function groundIce(px, r, x0, y0)
{
    px(x0, y0, PAL.i, 16, 16);
    for (let i = 2; i--;)
    {
        const x = x0 + r.int(1, 10), y = y0 + r.int(2, 14);
        for (let j = 0; j < 4; ++j)
            px(x + j, y - (j >> 1), '#9febff');
    }
    px(x0 + r.int(2, 14), y0 + r.int(2, 14), PAL.w);
}
