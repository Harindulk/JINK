/*
    Tutorial freeze-frame prompts (design 5.3, 5.4): the first fox, hawk and boar telegraph of a save
    - 0.25 s into the telegraph (0.3 s for the hawk) the game freezes (Juice.freeze, time scale 0)
    - Everything but the danger lane, the hare and the attacker is dimmed; the open directions that leave the line
      pulse beside the hare (keycaps, or swipe arrows on a touch device) under a big "JINK!"
    - It waits for a press that leaves the line, kept for the next tick as a buffered turn, then the game runs on;
      a press along the line is dropped; nothing else is needed, the same word and gesture teach all three
    - Seen once per save (Save.data.tutorial); Options > REPLAY TUTORIAL clears the flags
    - Off in the attract demo and in headless runs unless a test turns it on (Tutorial.enabledInHeadless)
*/

'use strict';

const TUTORIAL_KINDS = ['fox', 'hawk', 'boar'];

const Tutorial =
{
    active: undefined,        // {attack, kind, start (real time)}
    enabledInHeadless: false,

    reset()
    {
        this.active && Juice.freeze(false);
        this.active = undefined;
    },

    /** The prompt kind for a predator, or undefined */
    kindOf(pred) { return pred instanceof Fox ? 'fox' : pred instanceof Hawk ? 'hawk' : pred instanceof Boar ? 'boar' : undefined; },

    /** Has this kind been taught on this save? */
    seen(kind) { return !Save.data || !!Save.data.tutorial[kind]; },

    /** From the play scene's updatePost (it runs frozen too): start a prompt, or wait for the answer */
    update(scene)
    {
        if (headlessMode && !this.enabledInHeadless) return;
        if (scene.isDemo) return;
        if (this.active)
            return this.answer(scene);
        if (scene.state !== 'play') return;
        const a = Director.attacks[0];
        if (!a || a.phase !== 'telegraph') return;
        const kind = this.kindOf(a.pred);
        if (!kind || this.seen(kind)) return;
        if (a.jinked)
        {
            // already dodged on their own: nothing to teach, and a freeze now would ask for a second turn
            Save.data.tutorial[kind] = true;
            Save.write();
            return;
        }
        const wait = kind === 'hawk' ? .3 : .25;
        if (time - a.start < wait) return;
        this.active = {attack: a, kind, start: timeReal};
        Juice.freeze(true);
        sfxPlay('ready');
    },

    // a press that leaves the line ends it; one along the line, or into a fence beside the hare, is dropped
    answer(scene)
    {
        const t = this.active, a = t.attack;
        if (scene.state !== 'play' || !Director.attacks.includes(a))
            return this.finish(scene, false);
        const press = Input.press;
        if (press < 0) return;
        if (!this.ways(scene, a).includes(press))
        {
            Input.frozenPress = DIR_NONE;
            return;
        }
        Input.frozenPress = press; // the hare takes it on the next tick, a buffered turn
        this.finish(scene, true);
    },

    finish(scene, answered)
    {
        const t = this.active;
        this.active = undefined;
        Juice.freeze(false);
        if (Save.data)
        {
            Save.data.tutorial[t.kind] = true;
            Save.write();
        }
        answered && sfxPlay('go');
    },

    /** The ways off the line the hare can take from its tile (a fence beside it rules one out); both if neither */
    ways(scene, a)
    {
        const m = scene.hare.mover, t = m.tile();
        const off = [0, 1, 2, 3].filter((d)=> d % 2 !== a.axis);
        const open = off.filter((d)=> m.canEnter(t, d));
        return open.length ? open : off;
    },

    /** Forget what was taught (Options) */
    replay()
    {
        for (const kind of TUTORIAL_KINDS)
            Save.data.tutorial[kind] = false;
        Save.data.tutorial.thump = false;
        Save.write();
    },

    /** The prompt, drawn over everything in screen space */
    render(scene)
    {
        const t = this.active;
        if (!t) return;
        const a = t.attack, hare = scene.hare;
        const s = worldToScreen(a.lineStart()), e = worldToScreen(a.lineEnd()), h = worldToScreen(hare.pos);
        const p = worldToScreen(a.pred.pos);

        // dim everything but a band along the lane and circles around the hare and the attacker
        const context = mainContext;
        context.save();
        context.beginPath();
        context.rect(0, 0, 480, 270);
        context.arc(p.x, p.y, 20, 0, PI * 2);
        context.clip('evenodd');
        context.beginPath();
        context.rect(0, 0, 480, 270);
        const pad = 14;
        context.rect(min(s.x, e.x, h.x) - pad, min(s.y, e.y, h.y) - pad,
            abs(max(s.x, e.x, h.x) - min(s.x, e.x, h.x)) + pad * 2, abs(max(s.y, e.y, h.y) - min(s.y, e.y, h.y)) + pad * 2);
        context.fillStyle = PALC.p.withAlpha(.55).toString();
        context.fill('evenodd');
        context.restore();

        // the open ways off the line, pulsing beside the hare, under JINK!
        const pulse = (timeReal * 3 | 0) % 2, r = 20 + pulse;
        const glyph = ['^', '>', 'V', '<'];
        const ways = this.ways(scene, a);
        for (const d of ways)
        {
            const x = round(h.x + DIR_X[d] * r), y = clamp(round(h.y - DIR_Y[d] * r), 8, 262); // inside the frame
            hudRect(x - 7, y - 7, 14, 14, PAL.k);
            hudRect(x - 6, y - 6, 12, 12, pulse ? PAL.u : PAL.c);
            hudText(glyph[d], x + 1, y - 3, {color: PALC.k, shadow: false});
        }
        const hint = isTouchDevice ? 'SWIPE OFF THE RED LINE' : 'TURN OFF THE RED LINE';
        const half = max(pixelFontWidth(hint), pixelFontWidth('JINK!', 3)) / 2 + 6;
        let x, top;
        if (a.axis === 0)
        {
            // the line runs up or down the hare's column: the words go beside it, on the roomier side, past the keys
            const side = h.x < 240 ? 1 : -1;
            x = clamp(h.x + side * (half + 24), half, 480 - half);
            top = clamp(h.y - 18, 38, 226);
        }
        else
        {
            // above the hare (higher when the ^ key shows, so the hint never sits on it), or under it near the top
            const above = h.y - (ways.includes(0) ? 78 : 62);
            top = above >= 38 ? above : min(h.y + 30, 226);
            x = clamp(h.x, half, 480 - half); // on screen at the edges
        }
        hudText('JINK!', x, top, {scale: 3, color: PALC.u});
        hudText(hint, x, top + 26, {color: PALC.c});
        hudText('AND NEVER RUN INTO ONE', x, top + 36, {color: PALC.t});
    },
};
