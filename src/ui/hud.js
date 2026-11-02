/*
    HUD and screen text (design 7.5), drawn with Canvas2D in screen space so it stays crisp
    - Text is the m5x7 pixel font (src/ui/font.js), sprites come from the SPR registry
    - Screen space is the 480x270 canvas, y down; the HUD band is the top 30 px
*/

'use strict';

/** Draw text in screen pixels with a drop shadow, in the m5x7 pixel font (src/ui/font.js)
 *  @param {string} text
 *  @param {number} x - centre, or left edge when align is 'left', right edge when 'right'
 *  @param {number} y - top of the capitals
 *  @param {Object} [o] - {scale (whole number, 1 = 7 px capitals), color, shadowColor, align: 'center' | 'left' |
 *                         'right', shadow, angle (radians, clockwise, about the text's middle), alpha} */
function hudText(text, x, y, o={})
{
    if (headlessMode || !pixelFont.atlas) return;
    text = String(text).toUpperCase();
    const scale = max(1, round(o.scale || 1));
    const align = o.align || 'center';
    const width = pixelFontWidth(text, scale), height = PIXEL_FONT_HEIGHT * scale;
    let left = align === 'left' ? x : align === 'right' ? x - width : x - width / 2, top = y;
    const context = mainContext;
    context.save();
    context.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
    if (o.angle)
    {
        context.translate(round(left + width / 2), round(top + height / 2));
        context.rotate(o.angle);
        left = -width / 2, top = -height / 2;
    }
    if (o.shadow !== false)
    {
        const drop = min(scale, 2);
        pixelFontDraw(context, text, left + drop, top + drop, scale, o.shadowColor || PALC.k);
    }
    pixelFontDraw(context, text, left, top, scale, o.color || PALC.c);
    context.restore();
}

/** Fill a rectangle in screen pixels, top left x, y */
function hudRect(x, y, w, h, color)
{
    if (headlessMode) return;
    mainContext.fillStyle = typeof color === 'string' ? color : color.toString();
    mainContext.fillRect(x, y, w, h);
}

/** Draw a sprite frame in screen pixels, top left x, y, scaled by a whole number */
function hudSprite(name, frame, x, y, scale=1, alpha=1)
{
    const s = SPR[name];
    if (headlessMode || !s) return;
    const t = s.tile.frame(sprFrame(name, frame));
    mainContext.save();
    mainContext.imageSmoothingEnabled = false;
    mainContext.globalAlpha = alpha;
    mainContext.drawImage(t.textureInfo.image, t.pos.x, t.pos.y, s.w, s.h, x, y, s.w * scale, s.h * scale);
    mainContext.restore();
}

/** The HUD band: plum with a zigzag bottom edge of 4 px teeth (design 7.5) */
function hudBand()
{
    hudRect(0, 0, 480, 30, PAL.p);
    for (let x = 0; x < 480; ++x)
    {
        const m = x % 8, tooth = m < 4 ? m : 8 - m;
        tooth && hudRect(x, 30, 1, tooth, PAL.p);
    }
}

/** The play HUD (design 7.5), M1 subset: lives, score, jink chain, leveret tracker, stage number */
function hudDraw(scene)
{
    hudBand();
    for (let i = 0; i < scene.lives; ++i)
        hudSprite('icon', 'life', 6 + i * 11, 5);
    // the life just lost pops up off the band and fades
    const pop = (timeReal - scene.lifeLostTime) / .5;
    if (pop >= 0 && pop < 1)
        hudSprite('icon', 'life', 6 + scene.lives * 11, round(5 - 14 * Ease.OUT(Ease.POWER(2))(pop)), 1, 1 - pop);
    hudText(String(scene.score | 0).padStart(6, '0'), 240, 3, {scale: 2, color: PALC.c});

    // the jink chain under the score, with its timer bar (design 7.5)
    if (Score.chain)
    {
        const left = Score.chainLeft() / TUNE.chainWindow;
        hudText('JINK X' + Score.chain, 240, 21, {color: Score.chain >= 3 ? PALC.u : PALC.c});
        hudRect(220, 30, 40, 2, PAL.k);
        hudRect(220, 30, round(40 * left), 2, PAL.u);
    }
    // the leveret tracker: filled when banked, blinking while in the line, a dark silhouette while hidden
    const total = scene.leveretTotal, inLine = scene.line ? scene.line.length : 0;
    const blink = (timeReal * 4 | 0) % 2;
    for (let i = 0; i < total; ++i)
    {
        const banked = i < scene.banked, carried = !banked && i < scene.banked + inLine;
        hudSprite('icon', banked || carried && blink ? 'leveret' : 'leveretEmpty', 330 + i * 11, 5);
    }
    hudThump();
    hudPauseButton();
    if (scene.endless)
    {
        hudText('LV ' + (scene.endlessLevel + 1) + '  HOME ' + scene.endlessHome, 470, 5, {align: 'right', color: PALC.u});
        hudText(formatTime(scene.stageTime), 470, 17, {align: 'right', color: PALC.a});
        return;
    }
    hudText('STAGE ' + (scene.stageIndex + 1), 470, 5, {align: 'right', color: PALC.u});
    hudText(formatTime(scene.stageTime), 470, 17, {align: 'right', color: PALC.a});
}

/** A filled pixel circle in screen pixels, with an optional outline ring of lineWidth px */
function hudCircle(x, y, r, color, lineColor, lineWidth=1)
{
    if (headlessMode) return;
    const disc = (radius, c)=>
    {
        for (let dy = -radius; dy <= radius; ++dy)
        {
            const w = floor(Math.sqrt(radius * radius - dy * dy + radius * .8));
            hudRect(round(x) - w, round(y) + dy, w * 2 + 1, 1, c);
        }
    };
    lineColor && disc(r, lineColor);
    color && disc(lineColor ? r - lineWidth : r, color);
}

/** A pixel line of a whole number width in screen pixels */
function hudLine(x0, y0, x1, y1, width, color)
{
    if (headlessMode) return;
    const steps = max(1, ceil(max(abs(x1 - x0), abs(y1 - y0))));
    const h = width / 2 | 0;
    for (let i = 0; i <= steps; ++i)
    {
        const x = round(x0 + (x1 - x0) * i / steps), y = round(y0 + (y1 - y0) * i / steps);
        hudRect(x - h, y - h, width, width, color);
    }
}

// a short message in the bottom left corner (sound on or off), over every scene
const hudToastState = {text: '', until: 0};

/** Show a toast for real seconds */
function hudToast(text, seconds=1.2) { hudToastState.text = text, hudToastState.until = timeReal + seconds; }

/** Draw what goes over every scene; from gameRenderPost */
function hudOverlays()
{
    const t = hudToastState;
    if (timeReal >= t.until) return;
    const a = min(1, (t.until - timeReal) / .3);
    const w = pixelFont.atlas ? pixelFontWidth(t.text) + 12 : 80, y = getScene() === TitleScene ? 216 : 252;
    hudRect(4, y, w, 14, PALC.k.withAlpha(.8 * a).toString());
    hudText(t.text, 10, y + 3, {align: 'left', color: PALC.c, alpha: a});
}

/** M or the gamepad's Back: sound off and on, from any scene */
function gameMute()
{
    const o = Save.data.options;
    o.muted = !o.muted;
    Save.apply();
    Save.write();
    hudToast(o.muted ? 'SOUND OFF  (M)' : 'SOUND ON  (M)');
}

/** The THUMP meter under the lives (design 7.5), its first-fill hint, and the touch button */
function hudThump()
{
    if (!Thump.enabled()) return;
    const full = Thump.ready(), flash = timeReal - Thump.fullTime < .6 && (timeReal * 10 | 0) % 2;
    const pulse = full && (timeReal * 4 | 0) % 2;
    for (let i = 0; i < TUNE.thumpPips; ++i)
    {
        const lit = i < Thump.pips;
        hudRect(6 + i * 8, 17, 6, 6, PAL.k);
        hudRect(7 + i * 8, 18, 4, 4, flash ? PAL.w : lit ? (pulse ? PAL.y : PAL.u) : PAL.P);
    }
    full && hudText(isTouchDevice ? 'THUMP!' : 'THUMP: SPACE', 32, 17, {align: 'left', color: pulse ? PALC.u : PALC.c});
    if (timeReal < Thump.hintUntil)
    {
        const hint = 'PRESS ' + (isTouchDevice ? 'THUMP' : 'SPACE') + ' - STUNS EVERY PREDATOR NEAR YOU';
        const w = pixelFontWidth(hint) + 10;
        hudRect(240 - w / 2, 33, w, 13, PALC.k.withAlpha(.8).toString()); // a backing, it sits on the top fence
        hudText(hint, 240, 36, {color: (timeReal * 4 | 0) % 2 ? PALC.u : PALC.c});
    }
    if (isTouchDevice && !hudTouchPadOn())
    {
        hudCircle(450, 240, 18, full ? PAL.u : PAL.P, PAL.k, 2);
        hudText('THUMP', 450, 237, {color: full ? PALC.k : PALC.c, shadow: false});
    }
}

// the pause button between the score and the leveret tracker, shown to touch and mouse players (design 7.5)
const HUD_PAUSE = {x: 302, y: 4, w: 12, h: 12};

/** Is the engine's on-screen d-pad up? It has its own THUMP button, so the HUD's circle steps aside */
function hudTouchPadOn() { return !!(isTouchDevice && Save.data && Save.data.options.touchPad); }

function hudPauseButtonShown() { return isTouchDevice || usingMouseInput(); }

function hudPauseButtonHit(p)
{
    const b = HUD_PAUSE;
    return hudPauseButtonShown() && p.x >= b.x - 4 && p.x < b.x + b.w + 4 && p.y >= b.y - 4 && p.y < b.y + b.h + 4;
}

function hudPauseButton()
{
    if (!hudPauseButtonShown()) return;
    const b = HUD_PAUSE;
    hudRect(b.x, b.y, b.w, b.h, PAL.k);
    hudRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, PAL.P);
    hudRect(b.x + 3, b.y + 3, 2, 6, PAL.c);
    hudRect(b.x + 7, b.y + 3, 2, 6, PAL.c);
}
