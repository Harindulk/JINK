/*
    Menu: a vertical list in the pixel font, for the title, pause and options (design 4, 6)
    - Keyboard and gamepad: up and down move (a held direction repeats after menuRepeatDelay s, then every
      menuRepeat s), left and right step a value item, confirm picks, back calls onBack
    - Mouse: hovering highlights, a click picks (a click on a value item steps it up); touch: a tap picks
    - Items: {label, action(), value() -> string, change(step), disabled() -> bool, confirm: 'ARE YOU SURE?'}
      a confirm item asks again (YES / NO) before its action runs
    - update() reads the Input intents, so it runs from a scene's update or updatePost (paused too)
*/

'use strict';

class Menu
{
    /** @param {Array<Object>} items
     *  @param {Object} [o] - {x, y (top of the first item), gap, scale, width, title, onBack, panel} */
    constructor(items, o={})
    {
        this.items = items;
        this.x = o.x ?? 240;
        this.y = o.y ?? 120;
        this.gap = o.gap ?? 16;
        this.scale = o.scale ?? 1;
        this.width = o.width ?? 200;
        this.title = o.title;
        this.onBack = o.onBack;
        this.panel = o.panel ?? true;
        this.index = 0;
        this.repeatDir = DIR_NONE;
        this.repeatTime = 0;
        this.asking = undefined; // the item waiting for YES / NO
        this.lastMouse = mousePosScreen.copy();
        this.skipDisabled(1);
    }

    item() { return this.items[this.index]; }

    isDisabled(i) { return !!this.items[i].disabled?.(); }

    skipDisabled(step)
    {
        for (let n = this.items.length; n-- && this.isDisabled(this.index);)
            this.index = mod(this.index + step, this.items.length);
    }

    move(step)
    {
        this.index = mod(this.index + step, this.items.length);
        this.skipDisabled(step);
        sfxPlay('menuMove');
    }

    /** The screen rect of item i: {x, y, w, h} */
    rect(i)
    {
        const h = PIXEL_FONT_HEIGHT * this.scale + 6;
        return {x: this.x - this.width / 2, y: this.y + i * this.gap - 3, w: this.width, h};
    }

    hit(i, p)
    {
        const r = this.rect(i);
        return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
    }

    pick()
    {
        const item = this.item();
        if (this.isDisabled(this.index)) return;
        if (item.confirm && this.asking !== item)
        {
            this.asking = item;
            sfxPlay('menuSelect');
            return;
        }
        this.asking = undefined;
        if (item.change && !item.action)
            return this.step(1);
        sfxPlay('menuSelect');
        item.action?.();
    }

    step(dir)
    {
        const item = this.item();
        if (!item.change) return;
        item.change(dir);
        sfxPlay('menuMove');
    }

    update()
    {
        // a held up or down repeats
        let press = Input.press;
        const held = Input.held;
        if (held === 0 || held === 2)
        {
            if (held !== this.repeatDir)
                this.repeatDir = held, this.repeatTime = 0;
            else if ((this.repeatTime += timeDelta) >= TUNE.menuRepeatDelay)
            {
                this.repeatTime -= TUNE.menuRepeat;
                press < 0 && (press = held);
            }
        }
        else
            this.repeatDir = DIR_NONE;

        if (this.asking)
        {
            // YES / NO: confirm says yes, back or any direction says no
            if (Input.confirm) return this.pick();
            if (Input.back || press >= 0 || Input.tap)
            {
                const yes = Input.tap && this.hit(this.items.indexOf(this.asking), Input.tapPos);
                if (yes) return this.pick();
                this.asking = undefined;
                sfxPlay('menuBack');
            }
            return;
        }

        if (press === 0) this.move(-1);
        else if (press === 2) this.move(1);
        else if (press === 1) this.step(1);
        else if (press === 3) this.step(-1);

        // the mouse: hover highlights once it moves, a click picks the item under it
        const mouse = mousePosScreen;
        if (mouse.distance(this.lastMouse) > 0)
        {
            this.lastMouse = mouse.copy();
            for (let i = 0; i < this.items.length; ++i)
                if (!this.isDisabled(i) && this.hit(i, mouse) && i !== this.index)
                    this.index = i;
        }
        if (Input.tap)
            for (let i = 0; i < this.items.length; ++i)
                if (!this.isDisabled(i) && this.hit(i, Input.tapPos))
                {
                    this.index = i;
                    return this.pick();
                }

        if (Input.confirm)
            this.pick();
        else if (Input.back && this.onBack)
        {
            sfxPlay('menuBack');
            this.onBack();
        }
    }

    render()
    {
        const n = this.items.length, top = this.rect(0).y - (this.title ? 26 : 6);
        const bottom = this.rect(n - 1).y + this.rect(n - 1).h + 6;
        if (this.panel)
        {
            hudRect(this.x - this.width / 2 - 8, top, this.width + 16, bottom - top, PALC.p.withAlpha(.97).toString()); // near solid: the demo's callouts never show through
            hudRect(this.x - this.width / 2 - 8, top, this.width + 16, 2, PAL.u);
        }
        this.title && hudText(this.title, this.x, top + 6, {scale: 2, color: PALC.u});
        for (let i = 0; i < n; ++i)
        {
            const item = this.items[i], r = this.rect(i), on = i === this.index;
            const disabled = this.isDisabled(i);
            let label = typeof item.label === 'function' ? item.label() : item.label;
            if (this.asking === item)
                label = item.confirm + (isTouchDevice ? ' - TAP = YES' : usingMouseInput() ? ' - CLICK = YES' : ' - ENTER = YES');
            const color = disabled ? PALC.P : on ? PALC.u : PALC.c;
            on && hudRect(r.x, r.y, r.w, r.h, PALC.k.withAlpha(.5).toString());
            if (item.value)
            {
                const value = item.value();
                hudText(label, r.x + 8, r.y + 3, {align: 'left', scale: this.scale, color});
                hudText(on ? '< ' + value + ' >' : value, r.x + r.w - 8, r.y + 3,
                    {align: 'right', scale: this.scale, color: on ? PALC.u : PALC.t});
            }
            else
            {
                const blink = on && (timeReal * 3 | 0) % 2;
                hudText(on ? (blink ? '> ' : ' >') + label + (blink ? ' <' : '< ') : label, this.x, r.y + 3,
                    {scale: this.scale, color});
            }
        }
    }
}
