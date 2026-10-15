/*
    JINK! config: platform, save key, tuning (design Appendix A), palette (design 7.2), directions (design 3.1)
    - Every gameplay number lives in TUNE, nothing is hard-coded in the game code
*/

'use strict';

const PLATFORM = 'web';              // 'web' (itch + Wavedash) | 'newgrounds'
const SAVE_NAME = 'jink_save_v1';

const TUNE = {
    // world
    mapW:30, mapH:15, cameraPos:[15, 8.4375], cameraScale:16,
    // hare
    hareSpeed:.10, hareIceSpeed:.12, turnWindow:.30, turnBuffer:.25, hareRadius:.35,
    lives:3, livesAssist:5, respawnDelay:1.2, invuln:2.0, invulnAssist:3.0, burrowGrace:1.0,
    // leverets
    leveretSpacing:.85, lineMax:6, rustleMin:1.5, rustleMax:3.0, popTime:.3, scatterTime:.6, bankDive:.15,
    // fox; foxRangeHeadOn starts at 5, not design 3.5's 4: at 4 the hare runs 3.6 tiles in the 0.6 s telegraph
    // and touches the crouched fox before the dash plays (hareSpeed x 60 x foxTelegraph + contactRadius + .5 = 4.7)
    foxStalk:[.07,.075,.08,.08,.085,.085], foxStalkIntro:.055, foxStalkIntroTime:15, foxEnterTime:3,
    foxTelegraph:.6, foxDash:.30, foxOvershoot:.5, foxSkid:.6, foxSkidTime:.25, foxIceExtra:3,
    foxRangeChase:[2,7], foxRangeHeadOn:[5,9], foxRangeIdle:[2,7], foxCooldown:[2.5,2.5,2.5,2.5,2.5,2.0],
    ambushAhead:4, alignTol:.25, reverseMinGap:.5, flowRecompute:.2,
    // shared hits
    contactRadius:.6, catchRadius:.55, bonkRadius:.8,
    dizzySkid:.8, dizzyCrash:2.0, dizzyBonk:2.5, dizzyBowled:3.0, crashKnockback:.3,
    // hawk
    hawkArrive:6, hawkFirst:8, hawkCooldown:[0,6,5.5,0,5,5], hawkTelegraph:1.0, hawkGlideIn:.25,
    hawkDive:.15, hawkStrike:.70, hawkGround:1.0, hawkTakeoff:.4, hawkIdleSpeed:.05,
    // boar
    boarWalk:.035, boarTelegraph:.9, boarCharge:.30, boarRange:[2,12], boarCooldown:4, boarFirst:6, boarDizzy:1.6,
    boarEnterTime:3, boarHalfMargin:2, bowledDist:2, bowledTime:.45,
    // director
    firstAttack:[6,3,3,3,3,3], attackGap:[1.5,1.2,1.0,1.0,.9,.8], jinkGrace:1.0, respawnNoAttack:3.0,
    // scoring
    perfectWindow:.3, chainWindow:4.0, jinkBase:50, perfectBonus:150, crashBonus:100, bonkBonus:500,
    bowledBonus:500, bankBase:100, clearBonus:1000, noCatchBonus:2000, timeBonusPerSec:20,
    par:[60,90,110,120,140,150], goldScore:[2500,4500,6500,7500,9000,11000],
    // thump
    thumpPips:3, thumpRadius:3.5, thumpStun:2.0, thumpStunAssist:3.0, thumpHawkRadius:5, thumpFromStage:2,
    // assist
    assistTell:1.5, assistGapAdd:.5,
    // juice
    slowMoScale:.35, slowMoTime:.4, hitStopCaught:.25, hitStopBonk:.12, hitStopCrash:.06,
    shakeMaxPx:4, traumaDecay:1.5,
    // trail
    trailLife:6, trailStep:.125, pawStep:.5, routeStep:.25, pathStep:.0625,
    // input
    swipePx:14, stickThreshold:.5, stickHysteresis:1.3, pointerDeadzone:.6, restartHold:.4,
    menuRepeatDelay:.35, menuRepeat:.12,
    // presentation (not in Appendix A: stage intro iris and banner, design 5.3 / 6)
    introTime:.8, introZoom:2, pathMax:256,
    // not in Appendix A, numbers from the design text (3.6, 3.9, 6, 7.4) or the builder's own where it gives none:
    // leveret line: bunch spacing when the hare stops, catch-up hop speed (u/f), touch radius for a stalking
    // predator, duck time, the gap that ends a bank group (s)
    leveretBunch:.5, leveretCatchUp:.15, leveretTouch:.5, leveretDuck:.3, bankGroupGap:.5,
    // a predator stays harmless this long after a dizzy ends (s); design 3.5 has none
    dizzyRecover:.3,
    // hawk: shadow sweep-in time, idle and telegraph shadow sizes (u), alphas
    hawkSweepIn:1.0, hawkShadowIdle:[1.4,.8], hawkShadowTele:[1.8,1.0], hawkShadowAlpha:[.25,.6],
    // stage clear and results
    clearTime:2.0, routeDrawTime:2.5,
};

// palette (design 7.2): character -> hex, the same characters the sprite grids use
// retuned to the colours of the CC0 Kenney Tiny sheets (assets/art), so code-drawn sprites, the HUD and the
// sheet art read as one set; k is the sheets' outline, b/e/t the Tiny Creatures hare, g/d/l Tiny Town grass
const PAL = {
    k:'#3f2631', // ink, the sheet outline
    p:'#4f3448', // plum
    P:'#7a4e66', // dusk
    e:'#763b36', // earth
    b:'#bd6c4a', // hare brown
    t:'#f7c282', // hare tan
    c:'#fdd6b4', // cream
    w:'#ffffff', // white
    o:'#e38628', // fox rust
    y:'#fdbe53', // amber
    h:'#e38628', // hay shade
    u:'#feae34', // gold
    r:'#e84537', // danger red
    q:'#f28462', // clover pink
    d:'#479f4a', // grass dark
    g:'#84c669', // grass
    l:'#8bd87d', // grass light
    f:'#c6e58d', // flattened grass
    s:'#52607c', // slate
    a:'#8b9bb4', // ash
    i:'#d9f7ff', // ice
    n:'#262b44', // night
};

// the palette as engine Colors, for draw calls; frozen like the engine's own color constants, copy() to change
const PALC = {};
for (const key in PAL)
    PALC[key] = Object.freeze(new Color().setHex(PAL[key]));

// season ground sets (design 7.2): base, shade, highlight, flower accents; extra hex values allowed for the ground only
const SEASONS = {
    spring: {base:PAL.g, shade:PAL.d, light:PAL.l, flowers:[PAL.c, PAL.q, PAL.w]},
    summer: {base:'#5f9a3a', shade:'#3a6a2e', light:'#9fc456', flowers:[PAL.u, PAL.c]},
    autumn: {base:'#7a7f35', shade:'#4f5a2a', light:'#b39a48', flowers:[PAL.o, PAL.y]},
    winter: {base:'#e9f1f4', shade:'#c9dbe6', light:PAL.w, flowers:['#9fb3c8']},
    night:  {base:PAL.g, shade:PAL.d, light:PAL.l, flowers:[PAL.c, PAL.q, PAL.w]},
};

// directions (design 3.1): 0 up, 1 right, 2 down, 3 left, matching Vector2.setDirection / direction()
// a clockwise turn (d+1)%4 is ZAG, a counter-clockwise turn (d+3)%4 is ZIG
const DIR_NONE = -1;
const DIR_X = [0, 1, 0, -1];
const DIR_Y = [1, 0, -1, 0];
const DIRS = DIR_X.map((x, d)=> Object.freeze(vec2(x, DIR_Y[d])));

function dirOpposite(d) { return (d + 2) % 4; }
function dirIsPerp(a, b) { return a >= 0 && b >= 0 && (a - b) % 2 !== 0; }
// +1 for a clockwise turn (ZAG), -1 for counter-clockwise (ZIG), 0 for none or a reversal
function dirTurnSign(from, to) { return to === (from + 1) % 4 ? 1 : to === (from + 3) % 4 ? -1 : 0; }
