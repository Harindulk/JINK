/*
    Sound effects (design 8.1, Appendix D): ZzFX arrays built once into engine Sounds
    - sfxPlay(name, {semi, vol}) scales by the SFX volume option, throttles each sound to one play per 0.05 s
      and plays a note (semi) or a plain sound
    - sfxLater(name, delay, o) plays one after a delay in real seconds, sfxUpdate() runs the queue each tick
    - sfxJink(zig, chain, stage) plays the jink pluck on the stage's pentatonic scale (design 8.1)
    - sfxCaught() the deep thump and the falling "aww" (design 8.1)
    - Parameter order: volume, randomness, frequency, attack, sustain, release, shape, shapeCurve, slide,
      deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise, modulation, bitCrush, delay, sustainVolume, decay,
      tremolo, filter; shapes 0 sine, 1 triangle, 2 saw, 3 tan, 4 noise, 5 square
*/

'use strict';

const SFX_DEF = {
    step:        [.08,.3,180,0,0,.02,4,1,0,0,0,0,0,0,0,0,0,1,0,0,-1200],
    jinkZig:     [.45,0,784,.002,.02,.14,5,.5,0,0,0,0,0,0,0,0,0,.5,.03],
    jinkZag:     [.55,0,392,.002,.03,.18,1,1,0,0,0,0,0,0,0,0,0,.5,.04],
    perfect:     [.5,0,1568,0,.04,.5,0,1,0,0,0,0,0,0,0,0,.12,.6,.02],
    foxYip:      [.4,.05,700,.01,.02,.07,2,1,12,0,0,0,0,0,0,0,0,.8,.02],
    lungeWhoosh: [.35,.05,240,.01,.06,.12,4,1,-6,0,0,0,0,.6,0,0,0,1,0,0,-2500],
    skid:        [.3,.2,140,0,.18,.08,4,1,0,0,0,0,.03,.9,0,2,0,.8,0,.3,-1800],
    crash:       [.8,.05,80,0,.04,.28,0,1,-3,0,0,0,0,.3,0,0,0,1,.02],
    bonk:        [.7,0,330,0,.06,.25,1,1,0,0,180,.05,0,0,0,0,0,1,.01],
    dizzy:       [.18,0,1900,0,.03,.04,0,1,0,0,-400,.04,.09],
    hawkScreech: [.45,.05,1500,.04,.22,.18,2,2,-8,0,0,0,0,.2,25,0,0,.7,.04,.25],
    hawkDive:    [.4,.05,180,.25,.05,.06,4,1,6,0,0,0,0,.7,0,0,0,1,0,0,-3000],
    hawkLand:    [.6,.1,110,0,.03,.2,4,1,-2,0,0,0,0,.5,0,0,0,1,.02],
    owlHoot:     [.4,0,330,.05,.15,.2,0,1,-1,0,0,0,0,0,5,0,.1,.8],
    boarSnort:   [.55,.2,70,.02,.08,.12,4,1.8,0,0,0,0,0,1,0,0,0,1,0,0,-500],
    boarCharge:  [.55,.1,55,.05,.55,.25,2,1,0,0,0,0,.06,.6,0,0,0,1,0,.4,-800],
    hedgeBurst:  [.3,.4,400,0,.05,.15,4,1,0,0,0,0,.02,1,0,0,0,1,0,0,1200],
    rustle:      [.08,.4,900,0,.02,.06,4,1,0,0,0,0,.02,1,0,0,0,1,0,0,1800],
    leveretChirp:[.4,0,1180,0,.02,.06,0,1,10,0,500,.04],
    leveretFound:[.4,0,1180,0,.02,.06,0,1,10,0,500,.04],
    bankPop:     [.45,0,523,0,.02,.07,1,1,0,0,0,0,0,0,0,0,0,1,.01],
    caught:      [.9,.05,65,0,.08,.4,0,1,-2,0,0,0,0,.25,0,0,0,1,.03],
    thump:       [1,0,48,0,.06,.4,0,1,-.8,0,0,0,0,.35,0,0,0,1,0,0,-350],
    ready:       [.3,0,523,0,.05,.08,5,.5],
    go:          [.3,0,1046,0,.1,.1,5,.5],
    menuMove:    [.2,0,660,0,0,.03,5,.5],
    menuSelect:  [.3,0,880,0,.02,.06,5,.5,0,0,440,.03],
    menuBack:    [.25,0,440,0,.02,.06,5,.5,0,0,-110,.03],
    heart:       [.55,0,62,.004,.02,.11,0,1,-2,0,0,0,0,0,0,0,0,1,.02],
    iceHiss:     [.15,.2,2000,.05,.2,.1,4,1,0,0,0,0,0,1,0,0,0,.6,0,0,3000],
};

// sampled sounds from Juhani Junkala's CC0 512-sound pack (assets/sfx/SOURCES.txt) for the events that want a real
// pickup, thud or hit; they replace the ZzFX array of the same name: [file, volume scale]
const SFX_FILES = {
    leveretFound: ['assets/sfx/found.wav', .6],
    bankPop:      ['assets/sfx/bank.wav', .55],
    caught:       ['assets/sfx/caught.wav', .9],
    crash:        ['assets/sfx/crash.wav', .8],
    menuSelect:   ['assets/sfx/select.wav', .5],
};

// notes are played on a scale, so they get no pitch randomness
const SFX_NOTES = new Set(['jinkZig', 'jinkZag', 'bankPop']);
const SFX_THROTTLE = .05;

const SFX = {};
const sfxLastPlay = {};
let sfxVolume = .8; // the SFX option (0-1), the save system sets it
let sfxQuiet = false; // the title's attract demo plays at a quarter volume

/** Build every sound, call in gameInit */
function sfxInit()
{
    for (const name in SFX_DEF)
        SFX[name] = new Sound(SFX_DEF[name], SFX_NOTES.has(name) ? 0 : undefined);
    // headless runs keep the ZzFX versions, so tests load no files
    if (!headlessMode)
        for (const name in SFX_FILES)
            SFX[name] = new Sound(SFX_FILES[name][0], SFX_NOTES.has(name) ? 0 : .05);
}

/** Play a sound effect by name
 *  @param {string} name - SFX_DEF key
 *  @param {Object} [o] - {semi: semitone offset to play it as a note, vol: volume scale, pos: world position}
 *  @return {SoundInstance|undefined} */
function sfxPlay(name, o={})
{
    const sound = SFX[name];
    ASSERT(!!sound || !SFX_DEF[name] || !Object.keys(SFX).length, 'sfxPlay before sfxInit: ' + name);
    ASSERT(!!SFX_DEF[name], 'no sound named ' + name); // a sampled sound still has its ZzFX fallback here
    if (!sound) return;

    // real time, so slow motion does not let a burst through
    const last = sfxLastPlay[name];
    if (last !== undefined && timeReal - last < SFX_THROTTLE && timeReal >= last) return;
    sfxLastPlay[name] = timeReal;

    const file = !headlessMode && SFX_FILES[name];
    const volume = (o.vol === undefined ? 1 : o.vol) * sfxVolume * (file ? file[1] : 1) * (sfxQuiet ? .25 : 1);
    if (volume <= 0) return;
    if (o.semi !== undefined)
        return sound.playNote(o.semi, o.pos, volume);
    return sound.play(o.pos, volume);
}

// pentatonic offsets in semitones from the stage tonic (design 8.1), the chain index is capped at the last entry
const SFX_PENTA = {
    major: [0,2,4,7,9,12,14,16,19,21,24],
    minor: [0,3,5,7,10,12,15,17,19,22,24],
};
// each song's key: tonic offset from G and mode (design 8.2 variants)
const SFX_KEYS = {
    spring: [0, 'major'], summer: [2, 'major'], autumn: [0, 'minor'], winter: [2, 'minor'], night: [0, 'minor'],
    title: [0, 'major'],
};

const sfxQueue = [];

/** Play a sound effect after a delay in real seconds (slow motion does not stretch it) */
function sfxLater(name, delay, o={})
{
    sfxQueue.push({name, at: timeReal + delay, o});
}

/** Run the delayed sounds, once per tick from gameUpdatePost */
function sfxUpdate()
{
    for (let i = sfxQueue.length; i--;)
    {
        const q = sfxQueue[i];
        if (timeReal < q.at && q.at - timeReal < 10) continue; // a reset clock plays it at once
        sfxQueue.splice(i, 1);
        sfxPlay(q.name, q.o);
    }
}

/** The semitone offset of a chain step on a stage's pentatonic scale
 *  @param {number} chain - 1 for the first jink of a chain
 *  @param {Object} [stage] - a STAGES entry, for its song's key */
function sfxScaleSemi(chain, stage)
{
    const [key, mode] = SFX_KEYS[stage && stage.song] || SFX_KEYS.spring;
    const scale = SFX_PENTA[mode];
    return scale[clamp(chain - 1, 0, scale.length - 1)] + key;
}

/** The jink pluck: ZIG is the bright square, ZAG the round triangle, climbing the scale with the chain
 *  @param {boolean} zig
 *  @param {number} chain
 *  @param {Object} [stage]
 *  @param {boolean} [zigzag] - add the other voice 0.05 s later, the two-note zigzagBonus chime */
function sfxJink(zig, chain, stage, zigzag=false)
{
    const semi = sfxScaleSemi(chain, stage);
    sfxPlay(zig ? 'jinkZig' : 'jinkZag', {semi});
    zigzag && sfxLater(zig ? 'jinkZag' : 'jinkZig', .05, {semi});
}

/** Caught: a deep thump, then an "aww" of three falling jinkZag notes 0.12 s apart */
function sfxCaught()
{
    sfxPlay('caught');
    [0, -3, -7].forEach((semi, i)=> sfxLater('jinkZag', .12 * (i + 1), {semi}));
}
