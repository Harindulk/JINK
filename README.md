# JINK!

A zigzag hare arcade for [LittleJS Jam 3](https://itch.io/jam/littlejs-jam) (theme: ZIGZAG).

Every predator in the meadow is faster than you, so your only weapon is the zigzag. Bring your leverets home and,
when a fox, hawk or boar telegraphs along your row or column, turn off the line at the last instant: a jink.

## Run it

```bash
python3 tools/serve.py
```

Then open http://localhost:8080/ (the tests are at http://localhost:8080/tests/).

## Release build

```bash
tools/build-release.sh
```

Writes `dist/` and `jink-itch.zip` with `index.html` at the root, ready for itch.io.

## Made with

- [LittleJS](https://github.com/KilledByAPixel/LittleJS) 1.27.2 by Frank Force (MIT), in `vendor/littlejs/`
- CC0 art, music, sound and font by Kenney, Clint Bellanger, Juhani Junkala and Daniel Linssen; see
  [CREDITS.md](CREDITS.md)
