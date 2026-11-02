/*
    Effects objects (design 7.4, 7.5, 9)
    - FloatText: a world callout (JINK!, ZIG!, ZAG!, PERFECT!, BONK!, +100) drawn with the font in screen space:
      scale 2 -> 1 over 0.12 s with OUT(BACK), rises 0.6 u, fades out by 0.8 s; real time, so slow motion and
      hit-stop do not stretch it; an optional delay holds it back
    - DangerOverlay: draws every live attack's danger line from the Director (design 3.3), over every sprite and
      the tree canopies (under the callouts), so a line is never hidden: dashes 4 px on 3 px off,
      2 px wide (3 px for a thick line), red, marching toward the hare at 12 px/s, alpha pulsing .6 to 1 at 8 Hz;
      an attack with a render() of its own draws its own tell (the hawk's ring and lane line)
    - StarOrbit: the dizzy stars, three star sprites circling over a predator's head (design 9), drawn by its owner
*/

'use strict';

class FloatText extends EngineObject
{
    /** @param {string} text
     *  @param {Vector2} pos - world position the text starts at
     *  @param {Object} [o] - {color, scale (base, 2 for callouts), angle (lean), delay (real s), life (real s)} */
    constructor(text, pos, o={})
    {
        super(pos.copy(), vec2());
        this.text = text;
        this.color = o.color || PALC.c;
        this.textScale = o.scale || 2;
        this.lean = o.angle || 0;
        this.start = timeReal + (o.delay || 0);
        this.life = o.life || .8;
        this.renderOrder = 2e3;
    }

    age() { return timeReal - this.start; }

    update()
    {
        this.age() > this.life && this.destroy();
    }

    render()
    {
        const age = this.age();
        if (age < 0 || age > this.life || Tutorial.active) return; // the freeze prompt reads alone
        const pop = clamp(age / .12);
        const scale = this.textScale * juiceLerp(1.5, 1, Ease.OUT(Ease.BACK)(pop)); // pops in, then settles
        const rise = .6 * Ease.OUT(Ease.POWER(2))(clamp(age / this.life));
        const fade = clamp((this.life - age) / .25);
        const p = worldToScreen(this.pos.add(vec2(0, rise)));
        // keep it on screen and below the HUD band
        const half = this.text.length * 4 * scale;
        const x = clamp(p.x, half + 2, 478 - half);
        const y = max(p.y - 4 * scale, 34);
        hudText(this.text, x, y, {scale, color: this.color, angle: this.lean, alpha: fade});
    }
}

/** Spawn a callout over a world position
 *  @param {string} text
 *  @param {Vector2} pos
 *  @param {Object} [o] - FloatText options */
function fxCallout(text, pos, o)
{
    return new FloatText(text, pos, o);
}

class DangerOverlay extends EngineObject
{
    constructor()
    {
        super(vec2(), vec2());
        this.renderOrder = 1050; // over the canopies (1000), under the diving hawk (1100) and the callouts (2000)
        this.emissive = 1; // glows at night (stage 6)
    }

    update() {}

    render()
    {
        // an attack may draw its own tell (the hawk's ring and lane line)
        for (const a of Director.attacks)
            a.render ? a.render() : fxDangerLine(a.lineStart(), a.lineEnd(), a.thick ? 5 : 3);
    }
}

/** A red dashed danger line from a to b (an axis-aligned lane), marching from a toward b
 *  @param {Vector2} a
 *  @param {Vector2} b
 *  @param {number} [widthPx] */
function fxDangerLine(a, b, widthPx=3)
{
    // whole pixels: the start snapped (it moves with a dash), the march stepping a pixel at a time
    a = vec2(round(a.x * 16) / 16, round(a.y * 16) / 16);
    const length = a.distance(b);
    if (length < .01) return;
    const dir = b.subtract(a).scale(1 / length);
    if (widthPx % 2)
    {
        // an odd width centred on a lane would straddle pixels, nudge it half a pixel across
        const nudge = vec2(dir.y, -dir.x).scale(.5 / 16);
        a = a.add(nudge);
        b = b.add(nudge);
    }
    const on = 4 / 16, period = 7 / 16;
    const march = (floor(timeReal * 12) % 7) / 16; // 12 px/s
    const alpha = .8 + .2 * Math.sin(timeReal * PI * 2 * 8);
    const color = PALC.r.withAlpha(alpha);
    const w = widthPx / 16;
    for (let s = march - period; s < length; s += period)
    {
        const s0 = max(s, 0), s1 = min(s + on, length);
        if (s1 <= s0) continue;
        // a 1 px ink edge along each dash (not its ends, so the gaps stay open): it reads over the pale trail
        drawLine(a.add(dir.scale(s0)), a.add(dir.scale(s1)), w + 2 / 16, PALC.k);
        drawLine(a.add(dir.scale(s0)), a.add(dir.scale(s1)), w, color);
    }
}

class StarOrbit
{
    constructor() { this.phase = rand(); }

    /** Draw the stars around a point over the head
     *  @param {Vector2} pos - the orbit centre */
    render(pos)
    {
        const t = timeReal * 1.6 + this.phase;
        for (let i = 0; i < 3; ++i)
        {
            const a = (t + i / 3) * PI * 2;
            const p = pos.add(vec2(Math.cos(a) * .4, Math.sin(a) * .12));
            drawSprite('star', 0, p, {scale: Math.sin(a) < 0 ? .75 : 1});
        }
    }
}
