/*
    Ambience: post-processing, weather and night light (design 7.6)
    - ambienceInit() in gameInit: the 2D light system first (off), then the post-process plugin, as the engine
      needs (lights before post-processing); a soft glow on bright pixels (gold, white, emissive) and a vignette,
      or the TV filter when the option is on; the HUD and text are Canvas2D, so neither touches them
    - ambienceStage(scene) on every stage start: autumn leaves (stage 4), snowfall (stage 5), and the night of
      stage 6: the light system on with a moonlit ambient, a lantern light riding with the hare, a warm glow over
      the burrow, fireflies wandering (each an emissive dot carrying a small light); the danger lines are emissive,
      so they read in the dark
    - ambienceOff() for the other scenes
*/

'use strict';

/** The post-process shader for the current option */
function ambienceShader()
{
    if (Save.data && Save.data.options.tv)
        return postProcessEffects(postProcessTV({noise: .04, scanlines: .18, scanlineSpacing: 2, glow: .4,
            vignette: .6, curve: .02}));
    return postProcessEffects(postProcessGlow(.85, .5, 4), postProcessVignette(.45, 3));
}

function ambienceInit()
{
    if (headlessMode || !glEnable) return;
    new LightSystemPlugin();
    lightSystem.enabled = false;
    new PostProcessPlugin(ambienceShader());
}

/** Switch the TV filter on or off (Options) */
function ambienceApplyFilter()
{
    typeof postProcess !== 'undefined' && postProcess && postProcess.setShaderCode(ambienceShader());
}

function ambienceOff()
{
    if (typeof lightSystem !== 'undefined' && lightSystem) lightSystem.enabled = false;
}

/** The weather and light of a stage, made when it starts (its objects go with the scene) */
function ambienceStage(scene)
{
    ambienceOff();
    if (headlessMode) return;
    const field = scene.field, season = scene.stage.season;
    const center = vec2(field.w / 2, field.h / 2), area = vec2(field.w - 2, field.h - 2);
    if (season === 'autumn')
        particleEffect('leaves', center, {emitSize: area, emitRate: 9});
    if (season === 'winter')
        particleEffect('snow', center, {emitSize: area, emitRate: 45});
    if (season !== 'night' || typeof lightSystem === 'undefined' || !lightSystem) return;

    lightSystem.enabled = true;
    lightSystem.ambientColor = rgb(.32, .34, .55);
    // the lantern rides with the hare, a warm glow sits over the burrow
    // lights add onto the ambient, so ambient + light stays near 1 and lit sprites keep their own colours
    scene.hare.addChild(new Light(vec2(), 5, rgb(.68, .64, .5)), vec2());
    const b = field.burrow, glow = new Light(field.center(b.tx, b.ty), 3, rgb(.7, .5, .3));
    glow.glow = 1.5;
    glow.glowFalloff = 2;
    for (let i = 0; i < 8; ++i)
        new Firefly(field);
}

/** A firefly: an emissive dot wandering on noise over the field, carrying a small light */
class Firefly extends EngineObject
{
    constructor(field)
    {
        super(vec2(rand(2, field.w - 2), rand(2, field.h - 2)), vec2(.125));
        this.field = field;
        this.seed = rand(1e3);
        this.emissive = 1;
        this.castShadow = false;
        this.renderOrder = 900;
        this.addChild(new Light(vec2(), .8, rgb(.35, .4, .15), .8), vec2());
    }

    update()
    {
        const t = time * .25 + this.seed, f = this.field;
        this.pos.x = clamp(this.pos.x + (noise1D(t) - .5) * .05, 1.5, f.w - 1.5);
        this.pos.y = clamp(this.pos.y + (noise1D(t + 50) - .5) * .05, 1.5, f.h - 1.5);
    }

    render()
    {
        const blink = .55 + .45 * Math.sin(time * 3 + this.seed);
        drawRect(vec2(round(this.pos.x * 16) / 16, round(this.pos.y * 16) / 16), vec2(2 / 16),
            rgb(.95, 1, .6, blink));
    }
}
