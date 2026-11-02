/*
    Shared screens (design 6): the Options menu (from the title and the pause menu) and the credits text
    - Options: music and SFX volume (0-10), sound on or off (M), Assist (longer tells, 5 lives), screen shake
      (on, low, off), unlock all stages, reset save (asks first), back; every change is saved at once
*/

'use strict';

/** The Options menu; onClose runs on BACK or Esc
 *  @param {Function} onClose
 *  @param {number} [y] - top of the first item */
function makeOptionsMenu(onClose, y=76)
{
    const o = ()=> Save.data.options;
    const save = ()=> { Save.apply(); Save.write(); };
    const volume = (key, sample)=> ({
        value: ()=> String(round(o()[key] * 10)),
        change: (step)=>
        {
            o()[key] = clamp(round(o()[key] * 10 + step) / 10, 0, 1);
            save();
            sample && sfxPlay(sample);
        },
    });
    const shakes = [1, .4, 0], shakeNames = ['ON', 'LOW', 'OFF'];
    const shakeIndex = ()=> max(0, shakes.indexOf(o().shake));
    return new Menu([
        {label: 'MUSIC', ...volume('music')},
        {label: 'SOUND EFFECTS', ...volume('sfx', 'leveretFound')},
        {label: 'SOUND', value: ()=> o().muted ? 'OFF' : 'ON', change: ()=> gameMute()},
        {label: 'ASSIST: 5 LIVES, LONG WARNINGS', value: ()=> o().assist ? 'ON' : 'OFF',
            change: ()=> { o().assist = !o().assist; save(); }},
        {label: 'SCREEN SHAKE', value: ()=> shakeNames[shakeIndex()],
            change: (step)=> { o().shake = shakes[mod(shakeIndex() + step, 3)]; save(); Juice.shake(.5); }},
        ...(isTouchDevice ? [{label: 'TOUCH D-PAD', value: ()=> o().touchPad ? 'ON' : 'OFF',
            change: ()=> { o().touchPad = !o().touchPad; save(); }}] : []),
        {label: 'TV FILTER', value: ()=> o().tv ? 'ON' : 'OFF', change: ()=> { o().tv = !o().tv; save(); }},
        {label: 'UNLOCK ALL STAGES', value: ()=> Save.data.unlockAll ? 'ON' : 'OFF',
            change: ()=> { Save.data.unlockAll = !Save.data.unlockAll; Save.write(); }},
        {label: 'REPLAY TUTORIAL', action: ()=> { Tutorial.replay(); hudToast('THE JINK LESSONS WILL SHOW AGAIN'); }},
        {label: 'RESET SAVE', confirm: 'RESET? ALL BESTS GO', action: ()=> { Save.reset(); hudToast('SAVE RESET'); }},
        {label: 'BACK', action: onClose},
    ], {title: 'OPTIONS', y, width: 236, onBack: onClose});
}

// the credits panel's lines (CREDITS.md in full)
const CREDITS_LINES = [
    ['JINK!', PALC.u],
    ['A ZIGZAG HARE ARCADE FOR LITTLEJS JAM 3', PALC.c],
    ['', 0],
    ['GAME BY STARFUN GAMES', PALC.c],
    ['ENGINE: LITTLEJS BY FRANK FORCE (MIT)', PALC.c],
    ['ART: KENNEY - TINY TOWN, FARM, BATTLE, SKI (CC0)', PALC.c],
    ['ANIMALS: CLINT BELLANGER - TINY CREATURES (CC0)', PALC.c],
    ['MUSIC: JUHANI JUNKALA - CHIPTUNE ADVENTURES (CC0)', PALC.c],
    ['SOUND: JUHANI JUNKALA (CC0) AND ZZFX BY FRANK FORCE', PALC.c],
    ['JINGLES: KENNEY (CC0)   FONT: M5X7 BY DANIEL LINSSEN (CC0)', PALC.c],
    ['', 0],
    ['THANK YOU FOR PLAYING!', PALC.l],
];

/** Draw the credits panel */
function drawCredits()
{
    hudRect(24, 50, 432, 196, PALC.p.withAlpha(.92).toString());
    hudRect(24, 50, 432, 2, PAL.u);
    hudText('CREDITS', 240, 58, {scale: 2, color: PALC.u});
    CREDITS_LINES.forEach(([text, color], i)=> text && hudText(text, 240, 84 + i * 12, {color}));
    (timeReal * 2 | 0) % 2 || hudText(isTouchDevice ? 'TAP TO GO BACK' : 'ESC OR ENTER TO GO BACK', 240, 232,
        {color: PALC.a});
}
