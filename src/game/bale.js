/*
    Bale: a hay bale bound to its field cell (design 3.13), fake physics, no Box2D
    - Solid for everyone: the field cell is 'H' while the bale sits on it, and the cell it covered comes back when
      it leaves (grass, or an empty tuft it was pushed onto)
    - push(dir, n): a dash (fox, 1 tile) or a charge (boar, 2 tiles) into it; it moves only when every cell on the
      way is grass or an empty tuft with no animal in it, and the hare can still reach every hidden leveret (and
      get home) from the burrow, the BFS reachability check (Field); the farthest push that passes, else a wobble;
      the predator crashes either way, which is how the game avoids soft-locks
    - The slide takes 0.2 s with Ease.OUT(Ease.BACK), then squashes and throws straw
    - bump(dir): the wobble, angle +-0.15 rad over 0.3 s, with a squash
*/

'use strict';

class Bale extends EngineObject
{
    /** @param {Field} field
     *  @param {{tx:number, ty:number}} t
     *  @param {Object} [scene] - the PlayScene, for the animals in the way and the reachability check */
    constructor(field, t, scene)
    {
        super(field.center(t.tx, t.ty), vec2(1));
        this.field = field;
        this.scene = scene;
        this.tile = vec2(t.tx, t.ty);
        this.under = '.';         // the cell under the bale
        this.wobble = 0;
        this.squash = false;
        this.bumpTime = -1e9;
        this.bumpSign = 1;
        this.slideFrom = undefined;
        this.slideStart = -1e9;
        this.landTime = -1e9;
        this.renderOrder = -this.pos.y * 10;
    }

    /** A crash into it that does not move it: wobble and squash (design 3.13) */
    bump(dir)
    {
        this.bumpTime = time;
        this.bumpSign = dir === 3 || dir === 2 ? -1 : 1;
    }

    /** Pushed by a dash or a charge, up to n tiles along dir; wobbles when it can not move
     *  @param {number} dir
     *  @param {number} [n]
     *  @return {number} - tiles moved */
    push(dir, n=1)
    {
        for (let k = n; k > 0; --k)
            if (this.canMove(dir, k))
            {
                this.moveTo(dir, k);
                return k;
            }
        this.bump(dir);
        return 0;
    }

    /** Could it slide k tiles along dir? Free cells on the way, then the reachability check */
    canMove(dir, k)
    {
        if (this.slideFrom) return false; // still sliding
        const field = this.field, t = this.tile;
        for (let i = 1; i <= k; ++i)
        {
            const x = t.x + DIR_X[dir] * i, y = t.y + DIR_Y[dir] * i;
            const c = field.get(x, y);
            if (c !== '.' && c !== '"') return false;
            if (this.scene?.tileOccupied?.(x, y)) return false;
        }
        // try it on the field: nothing the hare needs may be cut off
        const to = vec2(t.x + DIR_X[dir] * k, t.y + DIR_Y[dir] * k);
        const under = field.get(to.x, to.y);
        field.set(t.x, t.y, this.under);
        field.set(to.x, to.y, 'H');
        const hare = this.scene?.hare;
        const ok = field.leveretsReachable() && (!hare || field.hareCanGoHome(hare.mover.tile()));
        field.set(to.x, to.y, under);
        field.set(t.x, t.y, 'H');
        return ok;
    }

    moveTo(dir, k)
    {
        const field = this.field, t = this.tile;
        const to = vec2(t.x + DIR_X[dir] * k, t.y + DIR_Y[dir] * k);
        field.set(t.x, t.y, this.under);
        this.under = field.get(to.x, to.y);
        field.set(to.x, to.y, 'H');
        this.tile = to;
        this.slideFrom = this.pos.copy();
        this.slideStart = time;
        this.bumpSign = dir === 3 || dir === 2 ? -1 : 1;
    }

    update()
    {
        if (this.slideFrom)
        {
            // slide over 0.2 s, overshooting a little, then land: squash and straw
            const p = clamp((time - this.slideStart) / .2);
            const to = this.field.center(this.tile.x, this.tile.y);
            this.pos.setFrom(juiceLerpVec(this.slideFrom, to, Ease.OUT(Ease.BACK)(p)));
            if (p >= 1)
            {
                this.pos.setFrom(to);
                this.slideFrom = undefined;
                this.landTime = time;
                particleEffect('debris', this.pos.add(vec2(0, -.2)), {scale: .5, hue: juiceHue('debris', .12)});
                particleEffect('dust', this.pos.add(vec2(0, -.35)), {scale: .4});
            }
        }
        const t = time - this.bumpTime;
        this.wobble = t < .3 ? Math.sin(t / .3 * PI * 3) * .15 * (1 - t / .3) * this.bumpSign : 0;
        this.squash = t < .12 || time - this.landTime < .12;
        this.renderOrder = -this.pos.y * 10;
    }

    render()
    {
        drawSprite('bale', this.squash ? 'squash' : 'normal', this.pos, {angle: this.wobble});
    }
}
