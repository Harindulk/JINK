/*
    GridMover: continuous Pac-Man movement on the tile grid (design 3.2), shared by the hare and walking predators
    - Runs along its lane at speed u/f, turning only at tile centres
    - request(dir) buffers a turn for turnBuffer seconds, or as long as it is asked for again each frame (held)
    - Buffered pre-turn: executes at the first centre whose tile in that direction is free
    - Late turn: a request within turnWindow u after passing a centre turns at once onto that centre's lane,
      the off-lane offset is then corrected at cornerSpeed u/f while moving, so the corner is cut diagonally;
      never at the centre the mover just turned or started on (design 3.2: "after passing a centre"), so holding
      the run key while tapping the turn key makes a one-tile step instead of snapping back onto the old lane
    - Reverse (180 degrees) is instant and needs no centre, but right on a centre it is ignored when the tile
      behind is solid, as a start from rest would be
    - Stops at the centre before a blocked tile and waits for a new request; leaving a centre it checks the next
      tile again, so a tile that turned solid after the centre was reached (a pushed bale) is never walked into
    - Ice rule (iceRule): on an ice tile speed is iceSpeed and turns wait for the next centre that is not ice,
      reversing is still allowed; the buffer does not run out while on ice
    - Callbacks: onTurn(oldDir, newDir, type) with type 'start' | 'turn' | 'late' | 'reverse',
      onCenter(tx, ty) at every centre reached, onStop(tx, ty) when blocked
*/

'use strict';

class GridMover
{
    /** @param {Field} field
     *  @param {string} kind - 'hare' or 'pred', which walkability rule to use
     *  @param {Vector2} tile - starting tile, the mover starts on its centre, stopped
     *  @param {number} speed - u/f */
    constructor(field, kind, tile, speed)
    {
        this.field = field;
        this.kind = kind;
        this.pos = field.center(tile.x, tile.y);
        this.dir = 1;            // facing, and the way it runs while moving
        this.moving = false;
        this.speed = speed;
        this.iceSpeed = undefined; // set to use the ice rule (the hare)
        this.turnWindow = TUNE.turnWindow;
        this.turnBuffer = TUNE.turnBuffer;
        this.cornerSpeed = TUNE.hareSpeed;
        this.want = DIR_NONE;    // buffered request
        this.wantTime = 0;       // seconds the request has left
        this.turnTile = undefined; // the tile of the last start or turn, no late turn there until the next centre
        this.distance = 0;       // total distance run, for animation and footsteps
        this.lastMove = 0;       // distance run in the last step
        this.canEnterFn = undefined; // optional extra test (tx, ty, dir) => bool, for things that are not in the field
        this.onTurn = undefined;
        this.onCenter = undefined;
        this.onStop = undefined;
    }

    get iceRule() { return this.iceSpeed !== undefined; }

    /** The tile the mover is in */
    tile() { return vec2(floor(this.pos.x), floor(this.pos.y)); }

    /** Is the mover on an ice tile under the ice rule? */
    onIce()
    {
        if (!this.iceRule) return false;
        return this.field.isIce(floor(this.pos.x), floor(this.pos.y));
    }

    /** Can the mover step from tile t in direction d? */
    canEnter(t, d)
    {
        const tx = t.x + DIR_X[d], ty = t.y + DIR_Y[d];
        if (!this.field.isWalk(this.kind, tx, ty)) return false;
        return !this.canEnterFn || this.canEnterFn(tx, ty, d);
    }

    /** Signed distance past the centre of the current tile along dir, negative while approaching it */
    alongOffset(d=this.dir)
    {
        const c = this.field.center(floor(this.pos.x), floor(this.pos.y));
        return (this.pos.x - c.x) * DIR_X[d] + (this.pos.y - c.y) * DIR_Y[d];
    }

    /** Ask to go in a direction, buffered for turnBuffer seconds; calling again each frame keeps it alive */
    request(dir)
    {
        if (dir < 0) return;
        this.want = dir;
        this.wantTime = this.turnBuffer;
        this.tryWant(); // a reverse, a start or a late turn happens at once
    }

    /** Drop any buffered request */
    clearRequest() { this.want = DIR_NONE; this.wantTime = 0; }

    /** Put the mover on a tile centre, stopped */
    place(tile, dir=this.dir)
    {
        this.pos = this.field.center(tile.x, tile.y);
        this.dir = dir;
        this.moving = false;
        this.turnTile = undefined;
        this.clearRequest();
    }

    /** Advance one fixed update */
    step()
    {
        this.lastMove = 0;
        const ice = this.onIce();
        if (this.want >= 0)
        {
            this.tryWant();
            // on ice the request is held until a centre that is not ice (design 3.2)
            if (this.want >= 0 && !ice && (this.wantTime -= timeDelta) <= 0)
                this.clearRequest();
        }
        if (!this.moving) return;

        this.correctLane();
        this.advance(ice ? this.iceSpeed : this.speed);
    }

    // a start from rest, a reversal or a late turn, the things that do not wait for a centre
    tryWant()
    {
        const w = this.want;
        if (w < 0) return;
        const t = this.tile();
        if (!this.moving)
        {
            // from rest the mover sits on a centre, it starts if that way is free
            if (this.canEnter(t, w))
                this.turnTo(w, 'start');
            return;
        }
        if (w === this.dir)
            return this.clearRequest();
        if (w === dirOpposite(this.dir))
        {
            // right on a centre the tile behind may be solid (the centre a buffered turn was just made on)
            if (abs(this.alongOffset()) < 1e-6 && !this.canEnter(t, w))
                return this.clearRequest();
            return this.turnTo(w, 'reverse');
        }

        // perpendicular: a late turn within the window after the centre just passed; not on the centre of the
        // last start or turn, the request then waits for the next centre
        if (this.onIce()) return;
        const tt = this.turnTile;
        if (tt && tt.x === t.x && tt.y === t.y) return;
        const s = this.alongOffset();
        if (s >= 0 && s <= this.turnWindow && this.canEnter(t, w))
            this.turnTo(w, 'late');
    }

    turnTo(d, type)
    {
        const old = this.dir;
        this.dir = d;
        this.moving = true;
        this.clearRequest();
        if (type !== 'reverse')
            this.turnTile = this.tile();
        this.onTurn?.(old, d, type);
    }

    // pull the off-lane offset back toward the lane centre, cutting a late turn's corner (design 3.2 cornering)
    correctLane()
    {
        const horizontal = this.dir % 2 === 1;
        const lane = horizontal ? floor(this.pos.y) + .5 : floor(this.pos.x) + .5;
        const off = (horizontal ? this.pos.y : this.pos.x) - lane;
        if (!off) return;
        const fix = sign(off) * min(abs(off), this.cornerSpeed);
        if (horizontal) this.pos.y -= fix; else this.pos.x -= fix;
    }

    // move along dir, stopping at every centre crossed to turn or stop there
    advance(distance)
    {
        let remaining = distance;
        for (let guard = 8; remaining > 1e-9 && this.moving && guard--;)
        {
            const d = this.dir, t = this.tile();
            const s = this.alongOffset(d);
            // the next centre ahead: this tile's if not reached yet, else the next tile's
            const ahead = s < -1e-9;
            if (!ahead && !this.canEnter(t, d))
            {
                // leaving a centre toward a tile that is solid now: back on the centre, turn or stop there
                this.pos = this.field.center(t.x, t.y);
                this.decide(t);
                continue;
            }
            const toCenter = ahead ? -s : 1 - s;
            if (remaining < toCenter - 1e-9)
            {
                this.move(d, remaining);
                remaining = 0;
                break;
            }

            // reach the centre exactly
            this.move(d, toCenter);
            remaining -= toCenter;
            const ct = ahead ? t : vec2(t.x + DIR_X[d], t.y + DIR_Y[d]);
            const c = this.field.center(ct.x, ct.y);
            if (d % 2) this.pos.x = c.x; else this.pos.y = c.y;
            this.reachCenter(ct);
        }
    }

    move(d, amount)
    {
        this.pos.x += DIR_X[d] * amount;
        this.pos.y += DIR_Y[d] * amount;
        this.distance += amount;
        this.lastMove += amount;
    }

    reachCenter(t)
    {
        this.turnTile = undefined; // a centre passed: late turns are open again
        this.onCenter?.(t.x, t.y);
        if (!this.moving) return; // a callback may have stopped it
        this.decide(t);
    }

    // on a centre: a buffered perpendicular request turns here if that way is free, never on ice under the ice
    // rule; else it stops here when the way on is blocked
    decide(t)
    {
        const w = this.want;
        if (w >= 0 && dirIsPerp(w, this.dir) && !(this.iceRule && this.field.isIce(t.x, t.y)) && this.canEnter(t, w))
            return this.turnTo(w, 'turn');

        if (!this.canEnter(t, this.dir))
        {
            // blocked: stop on this centre, square on both axes
            this.pos = this.field.center(t.x, t.y);
            this.moving = false;
            this.onStop?.(t.x, t.y);
        }
    }
}
