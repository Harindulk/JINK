/*
    Pixel font: m5x7 by Daniel Linssen (CC0, assets/font/m5x7.ttf, CREDITS.md)
    - Loaded as a web font, then every printable ASCII glyph is drawn once at 16 px (one font pixel per canvas
      pixel) and thresholded to hard pixels, so text never picks up the browser's anti-aliasing
    - pixelFontDraw draws from that atlas with Canvas2D in screen space; tinted copies are cached per colour
    - Capitals are 7 px tall from the top of the cell, descenders reach row 9; the font is proportional
*/

'use strict';

const PIXEL_FONT_FILE = 'assets/font/m5x7.ttf';
const PIXEL_FONT_FIRST = 32, PIXEL_FONT_LAST = 126;
const PIXEL_FONT_CELL = 12;  // atlas cell, wide and tall enough for any glyph
const PIXEL_FONT_HEIGHT = 7; // capital height in font pixels
const pixelFont = {atlas: undefined, advance: [], tints: new Map};

/** Load and rasterise the font; returns a promise for engineAddLoad, nothing to do when headless */
function pixelFontLoad()
{
    if (headlessMode || typeof FontFace === 'undefined') return Promise.resolve();
    const face = new FontFace('m5x7', `url(${PIXEL_FONT_FILE})`);
    return face.load().then(()=>
    {
        document.fonts.add(face);
        pixelFontBuild();
    }).catch(()=> console.warn('failed to load font: ' + PIXEL_FONT_FILE));
}

function pixelFontBuild()
{
    const count = PIXEL_FONT_LAST - PIXEL_FONT_FIRST + 1, cell = PIXEL_FONT_CELL;
    const atlas = document.createElement('canvas');
    atlas.width = count * cell, atlas.height = cell;
    const context = atlas.getContext('2d', {willReadFrequently: true});
    context.font = '16px m5x7';
    context.textBaseline = 'top';
    context.fillStyle = '#fff';
    for (let i = 0; i < count; ++i)
    {
        const ch = String.fromCharCode(PIXEL_FONT_FIRST + i);
        // at 16 px the glyphs sit 4 px below the 'top' baseline, so draw 4 px higher to put capitals at row 0
        context.fillText(ch, i * cell, -4);
        pixelFont.advance[i] = round(context.measureText(ch).width);
    }
    // threshold the anti-aliased edges to hard pixels
    const image = context.getImageData(0, 0, atlas.width, atlas.height), data = image.data;
    for (let i = 3; i < data.length; i += 4)
        data[i] = data[i] >= 128 ? 255 : 0;
    context.putImageData(image, 0, 0);
    pixelFont.atlas = atlas;
    pixelFont.tints.clear();
}

// the atlas in one colour, cached
function pixelFontTint(color)
{
    const key = typeof color === 'string' ? color : color.toString();
    let tint = pixelFont.tints.get(key);
    if (!tint)
    {
        tint = document.createElement('canvas');
        tint.width = pixelFont.atlas.width, tint.height = pixelFont.atlas.height;
        const context = tint.getContext('2d');
        context.drawImage(pixelFont.atlas, 0, 0);
        context.globalCompositeOperation = 'source-in';
        context.fillStyle = key;
        context.fillRect(0, 0, tint.width, tint.height);
        pixelFont.tints.set(key, tint);
    }
    return tint;
}

/** Width of a line of text in screen pixels at a whole number scale, without the last glyph's spacing */
function pixelFontWidth(text, scale=1)
{
    let width = 0;
    for (const ch of text)
    {
        const i = ch.charCodeAt(0) - PIXEL_FONT_FIRST;
        width += pixelFont.advance[i] ?? pixelFont.advance[0] ?? 6;
    }
    return max(0, width - 1) * scale;
}

/** Draw a line of text with its top left at x, y in screen pixels
 *  @param {CanvasRenderingContext2D} context
 *  @param {string} text
 *  @param {number} x
 *  @param {number} y
 *  @param {number} scale - whole number, font pixels to screen pixels
 *  @param {Color|string} color */
function pixelFontDraw(context, text, x, y, scale, color)
{
    if (!pixelFont.atlas) return;
    const tint = pixelFontTint(color), cell = PIXEL_FONT_CELL;
    context.imageSmoothingEnabled = false;
    let pen = round(x);
    for (const ch of text)
    {
        const i = ch.charCodeAt(0) - PIXEL_FONT_FIRST;
        if (i < 0 || i >= pixelFont.advance.length) continue;
        context.drawImage(tint, i * cell, 0, cell, cell, pen, round(y), cell * scale, cell * scale);
        pen += pixelFont.advance[i] * scale;
    }
}
