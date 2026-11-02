/*
    EndingScene (design 5.7): after stage 6's results, HOME
    - A cut-away of the warren under the night meadow: the chamber in earth browns, warm lamplight, the hare curled
      up in the middle; every leveret banked across the stages hops in one by one and snuggles round it
    - Then "ALL HOME.", the total best and the carrots, and ENDLESS MOONLIGHT UNLOCKED; any key back to the title
    - The title music plays softly
*/

'use strict';

const EndingScene =
{
    enter()
    {
        tweenStopAll();
        Juice.reset();
        Input.reset();
        setPaused(false);
        ambienceOff();
        musicPlay('title');
        musicDuck(true);
        this.time = 0;
        const s = Save.data;
        this.leverets = min(29, STAGES.reduce((n, st, i)=> n + (s.stages[i].cleared ? [3, 4, 5, 5, 6, 6][i] : 0), 0));
        this.newlyUnlocked = !s.endlessUnlocked;
        s.endlessUnlocked = true;
        Save.write();
        // where each leveret settles: arcs over the hare in the chamber, from the floor on one side to the other,
        // clear of the hare (x 224-256, y 134-166) and inside the chamber's dome (centre 240,170, radius 86)
        this.spots = [];
        for (let i = 0; i < this.leverets; ++i)
        {
            const ring = i < 10 ? 0 : i < 22 ? 1 : 2, k = i - [0, 10, 22][ring], n = [10, 12, 7][ring];
            const angle = (k + .5) / n * PI, rx = 44 + ring * 20, ry = 40 + ring * 14;
            this.spots.push(vec2(240 - Math.cos(angle) * rx, 162 - Math.sin(angle) * ry));
        }
    },

    leave() { musicDuck(false); },

    update() { this.time += timeDelta; },

    updatePost()
    {
        if (this.time > 4 && (Input.any || Input.confirm || Input.tap || Input.back))
        {
            sfxPlay('menuSelect');
            setScene(TitleScene);
        }
    },

    render() {},

    renderPost()
    {
        const t = this.time;
        // the night sky and the meadow strip over the warren
        hudRect(0, 0, 480, 270, '#262b44');
        for (let i = 0; i < 40; ++i)
        {
            const x = (i * 97) % 480, y = (i * 53) % 70, on = (t * 2 + i) % 7 > 1;
            on && hudRect(x, y, 1, 1, i % 5 ? '#c0cbdc' : PAL.y);
        }
        hudRect(0, 74, 480, 8, '#479f4a');
        hudRect(0, 74, 480, 2, '#84c669');
        // the earth, then the chamber lit by its lamp
        hudRect(0, 82, 480, 188, '#763b36');
        for (let i = 0; i < 60; ++i)
            hudRect((i * 131) % 480, 86 + (i * 71) % 180, 2, 1, '#3d212d');
        hudCircle(240, 170, 86, '#bd6c4a', '#3d212d', 3);
        const glow = .25 + .05 * Math.sin(t * 2);
        hudCircle(240, 150, 60, `rgba(253,190,83,${glow})`); // the lamp, under the floor's earth so it stays inside
        hudRect(150, 170, 180, 90, '#763b36'); // the chamber's flat floor
        hudRect(150, 168, 180, 3, '#3d212d');
        // the tunnel up to the meadow
        hudRect(316, 82, 14, 60, '#bd6c4a');

        // the hare curled up in the middle
        hudSprite('hare_side', 'idle', 240 - 16, 134, 2);
        // the leverets hop in down the tunnel one by one and settle
        for (let i = 0; i < this.leverets; ++i)
        {
            const start = 1 + i * .12, p = clamp((t - start) / .7);
            if (p <= 0) continue;
            const from = vec2(323, 84), to = this.spots[i];
            const at = from.lerp(to, Ease.OUT(Ease.POWER(2))(p));
            const hop = round(Math.sin(p * PI * 3) * 6 * (1 - p));
            hudSprite('leveret', p < 1 ? 'hop1' : 'front', round(at.x) - 5, round(at.y) - 5 - hop);
        }

        const done = 1 + this.leverets * .12 + .8;
        if (t > done)
        {
            hudText('ALL HOME.', 240, 20, {scale: 3, color: PALC.c});
            const s = Save.data;
            hudText('TOTAL ' + String(Save.totalBest()).padStart(6, '0'), 210, 50, {scale: 2, color: PALC.u});
            hudSprite('carrot', 'full', 286, 47);
            hudText(Save.totalCarrots() + '/' + STAGES.length * 3, 304, 50, {scale: 2, align: 'left', color: PALC.c});
        }
        if (t > done + 1)
        {
            hudText(this.newlyUnlocked ? 'ENDLESS MOONLIGHT UNLOCKED!' : 'ENDLESS MOONLIGHT IS ON THE TITLE', 240, 238,
                {color: PALC.u});
            (timeReal * 2 | 0) % 2 || hudText(isTouchDevice ? 'TAP TO GO ON' : 'PRESS ANY KEY', 240, 252,
                {color: PALC.c});
        }
    },
};
