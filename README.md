# JINK!

![A hare jinks off a fox's line at the last moment](docs/itch/0-jink.gif)

You're a hare, and everything in the meadow is faster than you. When a fox, a hawk or a boar locks onto your row or
column, you wait, and at the last instant you turn off the line. Hunters call that a jink. Pull it off and the
predator overshoots, sometimes straight into a fence or another predator. Then bring your leverets home before the
next one comes.

Made by StarFun Games for [LittleJS Jam 3](https://itch.io/jam/littlejs-jam) (theme: ZIGZAG). It placed 15th of 95,
and 5th for audio.

**Play it in the browser: [starfun-games.itch.io/jink](https://starfun-games.itch.io/jink)**

## Jam results

Rated by the other entrants in the jam. [See the results on itch.io](https://itch.io/jam/littlejs-jam/rate/5285883).

| Criteria | Rank | Score* | Raw Score |
|---|---|---|---|
| Audio | #5 | 3.571 | 3.571 |
| Gameplay | #11 | 3.571 | 3.571 |
| Graphics | #13 | 3.857 | 3.857 |
| Overall | #15 | 3.571 | 3.571 |
| Innovation | #19 | 3.286 | 3.286 |
| Theme | #24 | 3.857 | 3.857 |

\* Scores are out of 5. itch.io adjusts the score of entries with few ratings; JINK! had enough that no adjustment
was made, so both columns match.

## The game

- Six stages through a year in the meadow: Clover Field, Hawk Hill, Hedgerows, Boar Wood, First Frost and Moonlit
  Meadow, plus Endless Moonlight.
- Three hunters that each threaten you differently. The fox runs down your line, the hawk circles overhead and dives
  where its shadow lands, and the boar charges to the nearest wall and flattens whatever is in the way, foxes included.
- Jink late for a PERFECT. Chain jinks that alternate left and right to build a zigzag.
- From stage 2 the hare can thump. Fill the meter with jinks, then stamp to stun every predator nearby.
- Eight medals to earn, from "Hare's Breadth" (a last-instant jink) to "Bowled Over" (let the boar take out a fox).
- Unlocks, best scores, carrots and medals are saved in the browser.

| | |
|---|---|
| ![Jinking off a fox line](docs/itch/1-jink.png) | ![Moonlit Meadow at night](docs/itch/2-night.png) |
| ![The boar charging in Boar Wood](docs/itch/3-boar.png) | ![Stage results](docs/itch/4-results.png) |

## Controls

| | Keyboard | Gamepad | Mouse / touch |
|---|---|---|---|
| Move | Arrows or WASD | Left stick or d-pad | Hold the left button, or swipe |
| Thump | Space, X or K | A or X | Right click, or the THUMP button |
| Pause | P or Esc | Start | Pause button |
| Mute | M | Select | |
| Restart stage | Hold R | Hold Y | |

On a phone, play it sideways.

## Run it locally

You only need Python 3. There's no build step and nothing to install: `index.html` loads the engine and the
scripts in `src/` directly.

```bash
python3 tools/serve.py
```

Open http://localhost:8080/. The test page is at http://localhost:8080/tests/ and runs 27 checks in the browser,
including a bot that plays through the stages.

## Release build

```bash
tools/build-release.sh
```

This writes `dist/` and `jink-itch.zip`, with `index.html` at the root of the zip, ready to upload to itch.io as an
HTML game. It uses the minified engine and copies only the assets the game loads.

## How the code is laid out

```
index.html        loads the engine and every script in order
src/config.js     tuning values: speeds, timings, scoring
src/main.js       engine setup and the scene loop
src/scenes/       title, stage select, play, results and the ending
src/game/         the hare, leverets, each predator, the director that decides who attacks, scoring, thump, effects
src/level/        the six stages and the field layout
src/art/          sprites and ground tiles
src/audio/        music and sound effects
src/ui/           HUD, menus and the pixel font
src/meta/         medals
src/save.js       local saves
tests/            browser tests and the playthrough bot
tools/            dev server, release script, screenshot helper
vendor/littlejs/  LittleJS 1.27.2
```

## Credits

- Engine: [LittleJS](https://github.com/KilledByAPixel/LittleJS) by Frank Force (MIT), with ZzFX for the
  synthesised sounds.
- Art: Kenney's Tiny Town, Tiny Farm, Tiny Battle and Tiny Ski, and Tiny Creatures by Clint Bellanger (all CC0).
- Music and sound: Chiptune Adventures and the 512 retro sound effects by Juhani Junkala, and Kenney's NES jingles
  (all CC0).
- Font: m5x7 by Daniel Linssen (CC0).

Links for every pack are in [CREDITS.md](CREDITS.md), and the licence text that came with each pack is in
`assets/licenses/`.
