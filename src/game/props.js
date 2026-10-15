/*
    Props: the dynamic parts of the meadow drawn over the ground (design 7.4)
    - Tuft: tall grass that sways; one hiding a leveret rustles every rustleMin-rustleMax s (design 3.9): it shakes
      +-1 px for 0.3 s, 3 grass particles fly and a faint squeak plays; leveret is set by the leverets (hide / pop);
      a hay bale pushed onto it covers it (the field cell is 'H' then) and it is not drawn
    - Canopy: a tree's leaves, drawn above every sprite; it fades to alpha .5 while an animal (or the hawk's
      attack) is under it (design 3.12), so nothing hides under a tree
    - SceneUnderlay: draws a scene's pass at a render order of its own: the under-sprite pass (trail, shadows)
      between the ground and the sprites (the default), or an over-sprite pass (the results' dim and gold route);
      the engine's scene.render runs before objects, under the ground layer, so the pass needs an object of its own
*/

'use strict';

class Tuft extends EngineObject
{
    /** @param {Field} field
     *  @param {{tx:number, ty:number, leveret:boolean}} t */
    constructor(field, t)
    {
        super(field.center(t.tx, t.ty), vec2(1));
        this.field = field;
        this.tile = vec2(t.tx, t.ty);
        this.leveret = t.leveret;
        this.phase = (t.tx * 7 + t.ty * 3) % 5 / 5;
        this.rustleTimer = new Timer(rand(TUNE.rustleMin, TUNE.rustleMax));
        this.shakeUntil = 0;
        this.renderOrder = -this.pos.y * 10;
    }

    /** Is a hay bale sitting on it? */
    covered() { return this.field.get(this.tile.x, this.tile.y) === 'H'; }

    update()
    {
        if (this.leveret && this.rustleTimer.elapsed())
            this.rustle();
    }

    /** Shake for 0.3 s, throw 3 blades of grass and squeak faintly; the next rustle comes in rustleMin-rustleMax s */
    rustle()
    {
        this.shakeUntil = time + .3;
        this.rustleTimer.set(rand(TUNE.rustleMin, TUNE.rustleMax));
        sfxPlay('rustle', {pos: this.pos});
        particleEffect('debris', this.pos.add(vec2(0, .2)), {scale: .3, hue: .2, emitTime: .015});
    }

    render()
    {
        if (this.covered()) return;
        const shaking = time < this.shakeUntil;
        const offset = shaking ? vec2((time * 30 | 0) % 2 ? 1 : -1, 0) : undefined;
        const frame = (time * 1.5 + this.phase | 0) % 2;
        drawSprite('tuft', frame, this.pos, {offset});
    }
}

class Canopy extends EngineObject
{
    /** @param {Field} field
     *  @param {number} tx
     *  @param {number} ty - the trunk's tile
     *  @param {Object} [scene] - the PlayScene, for the animals that may be under it */
    constructor(field, tx, ty, scene)
    {
        super(field.center(tx, ty).add(vec2(0, 1)), vec2(1.5, 1.25));
        this.scene = scene;
        this.renderOrder = 1e3;
        this.fade = 1;
    }

    /** Is an animal, or the hawk's attack, under the leaves? */
    covering()
    {
        const s = this.scene;
        if (!s || !s.hare) return false;
        const under = (p)=> abs(p.x - this.pos.x) < 1.2 && abs(p.y - this.pos.y) < 1;
        if (s.hare.state !== 'hidden' && under(s.hare.pos)) return true;
        if (s.leverets.some((l)=> (l.inLine() || l.state === 'scatter') && under(l.pos))) return true;
        return s.predators.some((p)=> (p.isOut() || p.attack) && under(p.pos));
    }

    update()
    {
        // eases to .5 over about 5 frames and back
        const target = this.covering() ? .5 : 1;
        this.fade += clamp(target - this.fade, -.1, .1);
    }

    render()
    {
        drawSprite('canopy', 0, this.pos, {color: WHITE.withAlpha(this.fade)});
    }
}

class SceneUnderlay extends EngineObject
{
    /** @param {function():void} draw
     *  @param {number} [renderOrder] - under the sprites by default */
    constructor(draw, renderOrder=-9e3)
    {
        super(vec2(), vec2(), undefined, 0, WHITE, renderOrder);
        this.draw = draw;
    }

    update() {}

    render() { this.draw(); }
}
