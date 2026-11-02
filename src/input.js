/*
    Input: device input turned into game intents once per fixed update (design 4)
    - press: a new direction this update, or -1; held: the direction being held, or -1; heldAlt: while the
      pointer steers, the other axis's way toward it (or -1), for the hare to take when held is walled off
    - thump, pause, mute, confirm, back, any: pressed this update; restartHeld: seconds R / Y has been held
    - tap: a left click or a tap this update, with tapPos its canvas pixel; the menus and the results read it
    - Keyboard arrows and WASD (WASD is routed onto the arrows by the engine's inputWASDEmulateDirection)
    - Gamepad left stick, the d-pad emulated onto it, dominant axis with hysteresis
    - Mouse: hold the left button and the hare heads toward the pointer along the dominant axis, with the stick's
      hysteresis, so a pointer near a diagonal does not flip the way every frame
    - Touch: swipe of swipePx canvas px picks a direction and keeps chaining; holding still acts like the mouse
    - inject(dir, hold) drives it from tests and the debug console: the next update reads dir as pressed,
      and as held while hold is true; injectHold(dir) holds with no press; injectAction(name, pos) presses thump,
      pause, mute, confirm, back, next, restart or tap (at pos)
    - A direction pressed on a frozen tick (hit-stop, time scale 0) is kept for the next tick that runs the game
    - update() runs once per tick, from gameUpdate, or from gameUpdatePost on a frozen tick (paused or time scale 0)
*/

'use strict';

const INPUT_DIR_KEYS = [['ArrowUp'], ['ArrowRight'], ['ArrowDown'], ['ArrowLeft']];

const Input =
{
    press: DIR_NONE,
    held: DIR_NONE,
    heldAlt: DIR_NONE,
    thump: false,
    pause: false,
    mute: false,
    confirm: false,
    back: false,
    next: false,           // N: the next stage on the results
    tap: false,            // a left click or a tap this update
    tapPos: vec2(),        // where, in canvas pixels
    any: false,
    restartHeld: 0,
    restartLatch: false,   // set by a restart: R must be let go before it counts again
    pointerRef: undefined, // world position the pointer steers from, the hare's, set by the play scene

    // internal state
    tickDone: false,
    keyOrder: [],          // direction keys, most recent press first
    stickDir: DIR_NONE,
    stickAxis: -1,         // 0 vertical, 1 horizontal, -1 none
    pointerDir: DIR_NONE,
    pointerAxis: -1,       // 0 vertical, 1 horizontal, -1 none
    swipeAnchor: undefined,
    swipeMoved: false,
    swipeStill: 0,
    lastHeld: DIR_NONE,
    injectPress: DIR_NONE,
    injectHeld: DIR_NONE,
    injectActions: new Set,
    injectTapPos: vec2(),
    frozenPress: DIR_NONE,
    anyPending: false,

    /** Test hook: press dir on the next update, and keep holding it while hold is true; inject(-1) lets go */
    inject(dir, hold=false)
    {
        this.injectPress = dir;
        this.injectHeld = hold ? dir : DIR_NONE;
    },

    /** Test hook: hold dir from the next update on with no new press (a key that stays down while another one is
     *  let go) */
    injectHold(dir) { this.injectHeld = dir; },

    /** Test hook: press a button on the next update: thump, pause, mute, confirm, back, next or restart; 'tap'
     *  taps at pos (canvas pixels) */
    injectAction(name, pos)
    {
        this.injectActions.add(name);
        pos && (this.injectTapPos = pos.copy());
    },

    /** Forget everything held, after a scene change (design 4: call inputClear after every scene change) */
    reset()
    {
        inputClear();
        this.press = this.held = this.heldAlt = this.lastHeld = DIR_NONE;
        this.keyOrder.length = 0;
        this.stickDir = this.pointerDir = DIR_NONE;
        this.stickAxis = this.pointerAxis = -1;
        this.swipeAnchor = undefined;
        this.injectPress = this.injectHeld = this.frozenPress = DIR_NONE;
        this.injectActions.clear();
        this.restartHeld = 0;
        this.anyPending = false;
        this.thump = this.pause = this.mute = this.confirm = this.back = this.next = this.tap = this.any = false;
    },

    /** Read the devices, once per tick */
    update()
    {
        if (this.tickDone) return;
        this.tickDone = true;

        let press = DIR_NONE;

        // keyboard: a press is new this update, held is the most recently pressed key still down
        for (let d = 0; d < 4; ++d)
            if (INPUT_DIR_KEYS[d].some((k)=> keyWasPressed(k)))
            {
                press = d;
                this.keyOrder = [d, ...this.keyOrder.filter((o)=> o !== d)];
            }
        this.keyOrder = this.keyOrder.filter((d)=> INPUT_DIR_KEYS[d].some((k)=> keyIsDown(k)));
        let held = this.keyOrder.length ? this.keyOrder[0] : DIR_NONE;

        // gamepad stick with hysteresis
        const stick = this.readStick();
        if (stick !== this.stickDir)
        {
            this.stickDir = stick;
            stick >= 0 && (press = stick);
        }
        if (held < 0) held = this.stickDir;

        // pointer: mouse hold toward the pointer, touch swipe
        const pointer = this.readPointer();
        if (pointer.press >= 0) press = pointer.press;
        let heldAlt = DIR_NONE;
        if (held < 0)
        {
            held = pointer.held;
            heldAlt = pointer.alt;
        }

        // injected test input wins
        if (this.injectPress >= 0)
        {
            press = this.injectPress;
            this.injectPress = DIR_NONE;
        }
        if (this.injectHeld >= 0)
        {
            held = this.injectHeld;
            heldAlt = DIR_NONE;
        }

        // a press on a frozen tick is not lost: the game reads it on the next tick it runs
        const frozen = paused || !timeScale;
        if (frozen)
            press >= 0 && (this.frozenPress = press);
        else if (this.frozenPress >= 0)
        {
            press < 0 && (press = this.frozenPress);
            this.frozenPress = DIR_NONE;
        }

        this.press = press;
        this.held = held;
        this.heldAlt = heldAlt;
        this.lastHeld = held;

        // buttons
        this.thump = keyWasPressed('Space') || keyWasPressed('KeyX') || keyWasPressed('KeyK') ||
            gamepadWasPressed(0) || gamepadWasPressed(2) || mouseWasPressed(2);
        this.pause = keyWasPressed('KeyP') || keyWasPressed('Escape') || gamepadWasPressed(9);
        this.mute = keyWasPressed('KeyM') || gamepadWasPressed(8);
        this.confirm = keyWasPressed('Enter') || keyWasPressed('Space') || keyWasPressed('KeyZ') ||
            gamepadWasPressed(0);
        this.back = keyWasPressed('Escape') || keyWasPressed('Backspace') || gamepadWasPressed(1);
        this.next = keyWasPressed('KeyN');
        this.tap = mouseWasPressed(0);
        this.tap && (this.tapPos = mousePosScreen.copy());
        const act = this.injectActions;
        this.thump ||= act.has('thump');
        this.pause ||= act.has('pause');
        this.mute ||= act.has('mute');
        this.confirm ||= act.has('confirm');
        this.back ||= act.has('back');
        this.next ||= act.has('next');
        if (act.has('tap'))
        {
            this.tap = true;
            this.tapPos = this.injectTapPos.copy();
        }
        const restartDown = keyIsDown('KeyR') || gamepadIsDown(3) || act.has('restart');
        restartDown || (this.restartLatch = false);
        this.restartHeld = restartDown && !this.restartLatch ? this.restartHeld + timeDelta : 0;
        act.clear();
        let anyPad = false;
        for (let b = 0; b < 16; ++b)
            anyPad ||= gamepadWasPressed(b);
        this.any = this.anyPending || anyPad || press >= 0;
        this.anyPending = false;
    },

    // the stick direction, keeping the current axis until the other is stickHysteresis times larger
    readStick()
    {
        const v = gamepadStick(0);
        const ax = abs(v.x), ay = abs(v.y);
        if (max(ax, ay) < TUNE.stickThreshold)
        {
            this.stickAxis = -1;
            return DIR_NONE;
        }
        let axis = this.stickAxis;
        if (axis < 0)
            axis = ax > ay ? 1 : 0;
        else if (axis === 1 && ay >= ax * TUNE.stickHysteresis)
            axis = 0;
        else if (axis === 0 && ax >= ay * TUNE.stickHysteresis)
            axis = 1;
        // the kept axis must still be past the threshold itself
        if ((axis ? ax : ay) < TUNE.stickThreshold)
            axis = axis ? 0 : 1;
        this.stickAxis = axis;
        return axis ? (v.x > 0 ? 1 : 3) : (v.y > 0 ? 0 : 2);
    },

    // mouse and touch: returns {press, held, alt}
    readPointer()
    {
        const result = {press: DIR_NONE, held: DIR_NONE, alt: DIR_NONE};
        if (!mouseIsDown(0))
        {
            this.swipeAnchor = undefined;
            this.pointerDir = DIR_NONE;
            this.pointerAxis = -1;
            this.pointerLatch = false;
            return result;
        }
        // a press on the pause menu or the HUD pause button is a button, not a turn, until it is let go
        if (mouseWasPressed(0) && (paused || hudPauseButtonHit(mousePosScreen)))
            this.pointerLatch = true;
        if (this.pointerLatch) return result;

        if (isTouchDevice)
        {
            // swipe: a drag of swipePx picks a direction, the anchor moves so dragging on chains turns
            if (mouseWasPressed(0) || !this.swipeAnchor)
            {
                this.swipeAnchor = mousePosScreen.copy();
                this.swipeMoved = false;
                this.swipeStill = 0;
            }
            const drag = mousePosScreen.subtract(this.swipeAnchor);
            if (drag.length() >= TUNE.swipePx)
            {
                // screen y is down, so flip it to get the world direction
                const d = abs(drag.x) > abs(drag.y) ? (drag.x > 0 ? 1 : 3) : (drag.y > 0 ? 2 : 0);
                this.swipeAnchor = mousePosScreen.copy();
                this.swipeMoved = true;
                this.swipeStill = 0;
                if (d !== this.pointerDir) result.press = d;
                this.pointerDir = d;
                result.held = d;
                return result;
            }
            // holding still before any swipe acts like the mouse
            this.swipeStill += timeDelta;
            if (this.swipeMoved || this.swipeStill < .2)
            {
                result.held = this.swipeMoved ? this.pointerDir : DIR_NONE;
                return result;
            }
        }

        // mouse: head toward the pointer along the dominant axis, ignored close to the hare; the axis is kept
        // until the other one is stickHysteresis times larger (design 4, as the stick)
        if (!this.pointerRef) return result;
        const delta = mousePos.subtract(this.pointerRef);
        let d = DIR_NONE;
        if (delta.length() >= TUNE.pointerDeadzone)
        {
            const ax = abs(delta.x), ay = abs(delta.y);
            let axis = this.pointerAxis;
            if (axis < 0)
                axis = ax > ay ? 1 : 0;
            else if (axis === 1 && ay >= ax * TUNE.stickHysteresis)
                axis = 0;
            else if (axis === 0 && ax >= ay * TUNE.stickHysteresis)
                axis = 1;
            this.pointerAxis = axis;
            d = axis ? (delta.x > 0 ? 1 : 3) : (delta.y > 0 ? 0 : 2);
            // the other axis's way, when the pointer is at least half a tile off that way
            if ((axis ? ay : ax) >= .5)
                result.alt = axis ? (delta.y > 0 ? 0 : 2) : (delta.x > 0 ? 1 : 3);
        }
        else
            this.pointerAxis = -1;
        if (d >= 0 && d !== this.pointerDir) result.press = d;
        this.pointerDir = d;
        result.held = d;
        return result;
    },
};

// any key, click or tap counts for "press any key", the engine has no single test for it
addEventListener('keydown', (e)=> { e.repeat || (Input.anyPending = true); });
addEventListener('pointerdown', ()=> { Input.anyPending = true; });
