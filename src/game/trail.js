/*
    Trail: the hare's living zigzag (design 7.4, 10.3, 10.6)
    - The path: a ring buffer of the hare's positions, a point every pathStep u and one at every turn (pathMax kept);
      pathAt(d) is the position d u back along it from the hare, exact on corners, so the leveret line replays
      the zigzag
    - odo: the total distance the hare has moved, the leveret line reads how far it went each update
    - Stripe: a point every trailStep u, drawn as a 0.5 u square of flattened grass at alpha
      0.55 x (1 - age / trailLife)^1.5, the squares overlap into a stripe
    - Paw prints every pawStep u, 3 px to the side, alternating left and right, fading the same way; in winter they
      are also stamped into the ground layer for good (uploaded at most every 0.1 s)
    - Route: a point every routeStep u (and at every turn) for the whole stage, in segments (a respawn starts a new
      one), with jink markers; renderRoute(p) draws the first p of it in gold for the results
    - The hare feeds it: record(pos, force) every update and at every turn, restart(pos) on a respawn,
      markJink(pos, perfect) on a jink; the scene draws render() in its under-sprite pass
*/

'use strict';

class Trail
{
    /** @param {Vector2} pos - where the hare starts
     *  @param {CanvasLayer} [stampLayer] - the ground layer to stamp prints into for good (winter) */
    constructor(pos, stampLayer)
    {
        const n = TUNE.pathMax;
        this.ringX = new Float64Array(n);
        this.ringY = new Float64Array(n);
        this.ringStart = 0;
        this.ringCount = 0;
        this.head = pos.copy();     // the hare now
        this.odo = 0;
        this.stripe = [];           // {x, y, t}
        this.prints = [];           // {x, y, t}
        this.stripeDist = 0;
        this.printDist = 0;
        this.printSide = 1;
        this.route = [];            // segments, each an array of Vector2
        this.routeDist = 0;
        this.jinks = [];            // {pos, perfect, at}: at is the route point count when it happened
        this.stampLayer = stampLayer;
        this.stampDirty = false;
        this.stampTime = 0;
        this.restart(pos);
    }

    /** The hare jumped (a respawn): a fresh path from pos and a new route segment */
    restart(pos)
    {
        this.head = pos.copy();
        this.ringStart = this.ringCount = 0;
        this.pathPush(pos.x, pos.y);
        this.route.push([pos.copy()]);
        this.routeDist = 0;
    }

    pathPush(x, y)
    {
        const n = TUNE.pathMax;
        const i = (this.ringStart + this.ringCount) % n;
        this.ringX[i] = x;
        this.ringY[i] = y;
        if (this.ringCount < n) ++this.ringCount;
        else this.ringStart = (this.ringStart + 1) % n;
    }

    /** The newest path point */
    pathLast()
    {
        const i = (this.ringStart + this.ringCount - 1) % TUNE.pathMax;
        return vec2(this.ringX[i], this.ringY[i]);
    }

    /** The total number of route points so far */
    routeCount() { return this.route.reduce((n, s)=> n + s.length, 0); }

    /** The hare is at pos this update; force records a path point at once (a turn)
     *  @param {Vector2} pos
     *  @param {boolean} [force] */
    record(pos, force=false)
    {
        const moved = hypot(pos.x - this.head.x, pos.y - this.head.y);
        const dx = pos.x - this.head.x, dy = pos.y - this.head.y;
        this.head.set(pos.x, pos.y);
        this.odo += moved;

        // the path, for the leveret line
        const last = this.pathLast();
        const gap = hypot(pos.x - last.x, pos.y - last.y);
        if (gap > 0 && (force || gap >= TUNE.pathStep))
            this.pathPush(pos.x, pos.y);

        // the route for the results, a point every routeStep and every corner
        const segment = this.route[this.route.length - 1];
        this.routeDist += moved;
        if (moved > 0 && (force || this.routeDist >= TUNE.routeStep))
        {
            this.routeDist = 0;
            segment.push(pos.copy());
        }

        if (!moved) return;
        // the stripe of flattened grass
        if ((this.stripeDist += moved) >= TUNE.trailStep)
        {
            this.stripeDist -= TUNE.trailStep;
            this.stripe.push({x: pos.x, y: pos.y, t: time});
        }
        // paw prints, alternating sides of the way it runs
        if ((this.printDist += moved) >= TUNE.pawStep)
        {
            this.printDist -= TUNE.pawStep;
            this.printSide = -this.printSide;
            const side = 3 / 16 * this.printSide / moved;
            const print = {x: pos.x - dy * side, y: pos.y + dx * side, t: time};
            this.prints.push(print);
            this.stamp(print);
        }
    }

    /** A jink happened here; the route marks it with a star (a bigger one for a PERFECT) */
    markJink(pos, perfect)
    {
        this.jinks.push({pos: pos.copy(), perfect: !!perfect, at: this.routeCount()});
    }

    /** Where the hare was d u back along its path, the oldest point when the path is shorter
     *  @param {number} d
     *  @return {Vector2} */
    pathAt(d)
    {
        let px = this.head.x, py = this.head.y, remaining = d;
        for (let j = this.ringCount; j--;)
        {
            const i = (this.ringStart + j) % TUNE.pathMax;
            const qx = this.ringX[i], qy = this.ringY[i];
            const seg = hypot(qx - px, qy - py);
            if (seg >= remaining && seg > 0)
            {
                const p = remaining / seg;
                return vec2(px + (qx - px) * p, py + (qy - py) * p);
            }
            remaining -= seg;
            px = qx;
            py = qy;
        }
        return vec2(px, py);
    }

    /** The length of the path kept */
    pathLength()
    {
        let length = 0, px = this.head.x, py = this.head.y;
        for (let j = this.ringCount; j--;)
        {
            const i = (this.ringStart + j) % TUNE.pathMax;
            length += hypot(this.ringX[i] - px, this.ringY[i] - py);
            px = this.ringX[i];
            py = this.ringY[i];
        }
        return length;
    }

    // winter: the print goes into the snow for good
    stamp(print)
    {
        const layer = this.stampLayer;
        if (!layer || !layer.context) return;
        const s = SPR.paw;
        sprBlit(layer.context, 'paw', 'snow', round(print.x * 16 - s.w / 2), round((TUNE.mapH - print.y) * 16 - s.h / 2));
        this.stampDirty = true;
    }

    /** Drop faded points and upload the stamped prints, once per update */
    update()
    {
        const old = time - TUNE.trailLife;
        while (this.stripe.length && this.stripe[0].t < old) this.stripe.shift();
        while (this.prints.length && this.prints[0].t < old) this.prints.shift();
        if (this.stampDirty && timeReal - this.stampTime >= .1)
        {
            this.stampDirty = false;
            this.stampTime = timeReal;
            this.stampLayer.updateWebGL();
        }
    }

    /** The stripe and the prints, from the scene's under-sprite pass */
    render()
    {
        const life = TUNE.trailLife, size = vec2(.5);
        const fade = (t)=> (1 - clamp((time - t) / life)) ** 1.5;
        for (const p of this.stripe)
        {
            const a = .55 * fade(p.t);
            a > .01 && drawRect(vec2(round(p.x * 16) / 16, round(p.y * 16) / 16), size, PALC.f.withAlpha(a));
        }
        for (const p of this.prints)
        {
            const a = fade(p.t);
            a > .01 && drawSprite('paw', 'paw', vec2(p.x, p.y), {color: WHITE.withAlpha(a)});
        }
    }

    /** The gold route for the results: the first part p (0-1) of it, with stars on the jinks it has reached
     *  @param {number} p */
    renderRoute(p)
    {
        const shown = this.routeCount() * clamp(p);
        const pass = (width, color)=>
        {
            let left = shown;
            for (const segment of this.route)
            {
                if (left <= 0) break;
                const n = min(segment.length, ceil(left));
                n > 1 && drawLineList(segment.slice(0, n), width, color);
                left -= segment.length;
            }
        };
        setAdditiveBlendMode(true);
        pass(.5, PALC.u.withAlpha(.25));
        setAdditiveBlendMode(false);
        pass(.18, PALC.u);
        for (const j of this.jinks)
            j.at <= shown && drawSprite('star', 0, j.pos, {scale: j.perfect ? 2 : 1});
    }
}
