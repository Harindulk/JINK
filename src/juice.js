/*
    Juice: screen shake, hit-stop, slow motion and screen flashes (design 9)
    - Owns timeScale: update() runs in gameUpdatePost on real time, so it keeps running through its own freezes,
      and picks the scale by priority: tutorial freeze, then hit-stop, then slow motion, then normal
    - Shake model: offset = trauma^2 x shakeMaxPx px in a random direction, rounded to whole pixels, trauma decays
      traumaDecay per real second; the scene sets cameraBase each update and the shake is added to it here
    - Flashes are drawn by renderPost() in screen space, over the field and under the HUD
    - juiceLerp / juiceLerpVec: interpolation that does not clamp, for eased values that overshoot (OUT(BACK),
      OUT(ELASTIC)); the engine's lerp and Vector2.lerp clamp the percent to 0-1 and cut the overshoot off
    - juiceHue(name, hue): the hue turn that gives a particle effect an absolute hue; particleEffect's hue option
      turns the effect's own colors, so it is relative to the effect's first color
*/

'use strict';

const Juice =
{
    trauma: 0,
    shakeScale: 1,          // the Options shake setting: 1, .4 or 0
    cameraBase: undefined,  // world position the scene wants the camera at, shake is added to it
    freezeOn: false,        // tutorial freeze-frame prompt (design 5.4)
    hitStopTimer: new Timer(undefined, true),
    slowMoTimer: new Timer(undefined, true),
    slowMoScale: 1,
    flashes: [],            // {color, start, length} screen flashes, real time
    lastReal: 0,

    /** Back to normal, on every scene change */
    reset()
    {
        this.trauma = 0;
        this.cameraBase = undefined;
        this.freezeOn = false;
        this.hitStopTimer.unset();
        this.slowMoTimer.unset();
        this.slowMoScale = 1;
        this.flashes.length = 0;
        this.lastReal = timeReal;
        setTimeScale(1);
    },

    /** Add trauma, 0 to 1 */
    shake(amount) { this.trauma = min(1, this.trauma + amount); },

    /** Freeze the game for real seconds */
    hitStop(seconds)
    {
        if (!this.hitStopTimer.active() || -this.hitStopTimer.get() < seconds)
            this.hitStopTimer.set(seconds);
    },

    /** Slow the game to scale for real seconds */
    slowMo(seconds, scale=TUNE.slowMoScale)
    {
        if (!this.slowMoTimer.active() || -this.slowMoTimer.get() < seconds)
            this.slowMoTimer.set(seconds);
        this.slowMoScale = scale;
    },

    /** Hold the game frozen (true) for a tutorial prompt, or let it go (false) */
    freeze(on)
    {
        this.freezeOn = on;
        paused || setTimeScale(this.wantedScale()); // at once, not on the next tick
    },

    /** Flash the screen a color, fading over real seconds */
    flash(color, seconds=.08) { this.flashes.push({color, start: timeReal, length: seconds}); },

    /** The time scale the arbiter wants now */
    wantedScale()
    {
        if (this.freezeOn) return 0;
        if (this.hitStopTimer.active()) return 0;
        if (this.slowMoTimer.active()) return this.slowMoScale;
        return 1;
    },

    /** Once per tick from gameUpdatePost */
    update()
    {
        const dt = clamp(timeReal - this.lastReal, 0, .1);
        this.lastReal = timeReal;
        if (!paused)
        {
            const scale = this.wantedScale();
            scale === timeScale || setTimeScale(scale);
        }
        this.trauma = max(0, this.trauma - TUNE.traumaDecay * dt);
        this.flashes = this.flashes.filter((f)=> timeReal - f.start < f.length);

        if (this.cameraBase)
        {
            const t = this.trauma * this.shakeScale;
            const px = t * t * TUNE.shakeMaxPx;
            const offset = px >= .5 ? randVec2(px).round().scale(1 / TUNE.cameraScale) : vec2();
            setCameraPos(this.cameraBase.add(offset));
        }
    },

    /** Draw the screen flashes, from the scene's renderPost */
    renderPost()
    {
        for (const f of this.flashes)
        {
            const a = 1 - (timeReal - f.start) / f.length;
            if (f.vignette)
            {
                // a red frame pulsing in from the screen edges, three bands darkening toward the edge
                for (let i = 0; i < 3; ++i)
                {
                    const w = 4 * (3 - i);
                    const c = f.color.withAlpha(f.color.a * a * (i + 1) / 4).toString();
                    hudRect(0, 0, 480, w, c);
                    hudRect(0, 270 - w, 480, w, c);
                    hudRect(0, w, w, 270 - 2 * w, c);
                    hudRect(480 - w, w, w, 270 - 2 * w, c);
                }
                continue;
            }
            hudRect(0, 0, 480, 270, f.color.withAlpha(f.color.a * a).toString());
        }
    },

    /** A red vignette pulse (caught) */
    vignette(color, seconds=.5) { this.flashes.push({color, start: timeReal, length: seconds, vignette: true}); },
};

/** a + (b - a) x k with k not clamped, for an eased k that overshoots
 *  @param {number} a
 *  @param {number} b
 *  @param {number} k */
function juiceLerp(a, b, k) { return a + (b - a) * k; }

/** Vector a + (b - a) x k with k not clamped
 *  @param {Vector2} a
 *  @param {Vector2} b
 *  @param {number} k
 *  @return {Vector2} */
function juiceLerpVec(a, b, k) { return vec2(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k); }

// the hue of each effect's first start color, looked up once
const JUICE_EFFECT_HUE = new Map;

/** The particleEffect hue option that makes the named effect's first color the absolute hue given
 *  @param {string} name - a built-in or added effect
 *  @param {number} hue - 0-1 around the color wheel
 *  @return {number} */
function juiceHue(name, hue)
{
    if (!JUICE_EFFECT_HUE.has(name))
    {
        const effect = particleEffectSanitize(particleEffectsGet(name));
        JUICE_EFFECT_HUE.set(name, new Color(...effect.settings.colorStartA).HSLA()[0]);
    }
    return hue - JUICE_EFFECT_HUE.get(name);
}
