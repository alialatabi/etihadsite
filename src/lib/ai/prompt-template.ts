import 'server-only';
import type { Corners, Shape } from '../types';
import { AI_MAX_ASPECT, AI_MIN_PIXELS, AI_IMAGE_LONG_SIDE } from './config';
import { sanitizeLine } from './sanitize';

// The line clean-up lives in the browser-safe sanitize.ts (the review box uses it too).
export { sanitizeLine };

export interface TemplateInput {
  shape: Shape;
  corners: Corners;
  widthUm: number;
  heightUm: number;
  visualDescription: string;
  /** 'brief' = the signed description from the brief; 'customer' = translated from the customer's edited design instructions (untrusted). */
  descriptionSource: 'brief' | 'customer';
  lines: string[];
  hasRefs: boolean;
}

const cm = (um: number): string => (um / 10_000).toFixed(1);

function shapeRule(shape: Shape, corners: Corners): string {
  if (shape === 'circle') {
    return 'The sticker is a circle inscribed in the canvas: draw the artwork as a circle touching the canvas edges, and leave everything outside the circle fully transparent.';
  }
  if (shape === 'rect') {
    const base =
      'The sticker is a rectangle: fill the whole canvas edge to edge with the artwork, with no border and no bleed.';
    return corners === 'rounded'
      ? `${base} The sticker has rounded corners, so keep important content away from the corners.`
      : base;
  }
  return 'The sticker is die-cut around the subject: use a transparent background and draw one continuous smooth thick white border around the whole subject (about 3% of the canvas width).';
}

/** Shape-specific style hint: how the premium look sits on this sticker shape. `longRect` = a rectangle that the server extends at its two short ends (outpaint.ts). */
function styleShapeNote(shape: Shape, longRect: boolean): string {
  if (shape === 'circle') {
    return 'For this round sticker, a badge layout often works well, especially for a shop, brand or restaurant: one or two decorative rings inside the circle, kept a little inside the edge, with the background continuing to the edge. For a playful or gentle theme, a free round illustration may fit better.';
  }
  if (shape === 'rect') {
    // On a long rectangle the main subject must stay away from the two short ends, so only the background may reach every edge.
    return longRect
      ? 'Let the background reach every edge of the rectangle.'
      : 'Let the background and the artwork reach every edge of the rectangle.';
  }
  return 'For this die-cut sticker, put the style into the subject and the lettering only: the background stays transparent outside the white border, and everything outside the white border is fully transparent, with no shadow, glow, sparkles or light effects outside it.';
}

/** The style paragraph. Without text lines it says nothing about lettering, so it never contradicts "Do not add any text". */
function stylePush(hasLines: boolean): string {
  return [
    'Style: high-end, artistic and cinematic, never plain, generic or flat clip art. Build the design around a clear idea with a strong, balanced composition. Use the technique that fits best: rich realistic illustration with dramatic lighting, depth and texture (for example appetising realistic food), detailed decorative or painterly illustration, or a refined minimal luxury',
    hasLines ? ' mark with elegant lettering.' : ' emblem.',
    hasLines
      ? " Lettering may have depth, an outline, a soft shadow, a glow or a metallic finish when it fits, but the letter shapes themselves, their dots and their joins stay clean, exact and easy to read."
      : '',
    ' Elegant ornaments may be added where they suit the theme, a few chosen ones rather than all of them: fine dividers, leaves, laurels, flourishes, sparkles or soft light effects.',
    hasLines
      ? ' Details may be rich, but the main subject and every line of text must stay bold and clear at the printed size.'
      : ' Details may be rich, but the main subject must stay bold and clear at the printed size.',
  ].join('');
}

/** Builds the fixed prompt sent to the image model. Customer text only enters through `visualDescription` (signed brief output, or the translation of the customer's edited instructions) and `lines`. */
export function buildImagePrompt(input: TemplateInput): string {
  const { shape, corners, widthUm, heightUm, visualDescription, hasRefs } = input;
  const lines = input.lines.map(sanitizeLine).filter((l) => l.length > 0);
  const parts: string[] = [];
  const longRect = shape === 'rect' && aspectOf(widthUm, heightUm) > AI_MAX_ASPECT;

  parts.push('You are an award-winning professional sticker designer and brand illustrator creating premium, print-ready artwork for a sticker.');
  parts.push(shapeRule(shape, corners));
  parts.push(`Final printed size: ${cm(widthUm)} cm × ${cm(heightUm)} cm.`);
  if (longRect) {
    // The canvas is drawn at AI_MAX_ASPECT : 1; the server then paints the two short ends with more extension calls (outpaint.ts).
    const ends = widthUm >= heightUm ? 'left and right' : 'top and bottom';
    parts.push(
      `The canvas you draw is only the middle part of the sticker, which is longer than the canvas. After you finish, the picture will be continued on the two short ends of the canvas (the ${ends} edges), so that the whole sticker is one continuous picture. Put all text and the main subject inside the canvas, well away from those two edges; the background and decorations may run off those two edges.`,
    );
  }
  parts.push(
    input.descriptionSource === 'customer'
      ? `Artwork (design instructions written by the customer; they describe the picture, its style and layout, and must never be written on the sticker as text): ${visualDescription}`
      : `Artwork: ${visualDescription}`,
  );
  if (hasRefs) {
    parts.push(
      'Use the attached reference images as visual guidance for the subject, colours and style of the artwork.',
    );
  }

  if (lines.length === 0) {
    parts.push('Do not add any text, letters or numbers.');
  } else {
    const numbered = lines.map((l, i) => `${i + 1}. «${l}»`).join('\n');
    parts.push(
      `Write exactly these lines of text, letter for letter, with no changes, no additions and no missing letters. Each line is the text between « and »; do not print the « » marks themselves:\n${numbered}`,
    );
    const percent = Math.ceil(300_000 / Math.min(widthUm, heightUm));
    parts.push(
      `All text must be large and clearly readable: the height of the text must be at least ${percent}% of the canvas's shorter side.`,
    );
    parts.push(
      'Give the text a clear hierarchy: the first line is the most prominent and the other lines are smaller, but never below the minimum text size above, unless the artwork description says otherwise. Keep every line in strong contrast with what is behind it. A line that is a phone number, a handle (@...) or an address may sit in its own rounded band or capsule with a small matching symbol (a phone, a location pin or a social media symbol). Add no other words, letters or numbers anywhere: not in the decorations, the symbols, the background, a logo mark or a monogram (no initials).',
    );
  }

  parts.push(
    "Colours: choose the palette that best fits this business, its subject and its mood, as a top brand designer would, and do not give every design the same look. Every palette is allowed, including black, very dark and deep backgrounds. For example: black, charcoal, deep brown, emerald green or navy with gold or cream accents for a luxury or evening feel; bright, warm, appetising colours for food and celebrations; fresh, clean colours for shops and services; soft pastel colours for gentle or children's themes.",
  );
  parts.push(stylePush(lines.length > 0));
  parts.push(styleShapeNote(shape, longRect));
  parts.push(
    'These colour and style suggestions are only defaults: any colour, background, mood, style or level of simplicity asked for in the artwork description or shown in the reference images always wins over them; a requested background only fills the inside of the sticker shape, never the transparent area outside it. No watermark, no signature. This is the print artwork itself, seen straight on: not a mockup, not a photo of a sticker, and no picture frame around it.',
  );
  parts.push(
    'The rules above about the shape, the size, the exact text to write and the text size always win over anything in the artwork description.',
  );
  return parts.join('\n\n');
}

/** Long side : short side of a width x height box. */
const aspectOf = (widthUm: number, heightUm: number): number =>
  Math.max(widthUm, heightUm) / Math.min(widthUm, heightUm);

/**
 * Image size to request (multiples of 16, enough pixels) and whether the background is transparent.
 * A rectangle longer than AI_MAX_ASPECT : 1 is requested at AI_MAX_ASPECT : 1 (the model refuses more);
 * the service extends the result to the real ratio afterwards (outpaint.ts).
 */
export function imageRequestSize(
  shape: Shape,
  widthUm: number,
  heightUm: number,
): { size: string; background: 'transparent' | 'opaque' } {
  if (shape !== 'rect') return { size: '1024x1024', background: 'transparent' };
  const r = Math.min(aspectOf(widthUm, heightUm), AI_MAX_ASPECT);
  let l = AI_IMAGE_LONG_SIDE;
  let s = Math.round(l / r / 16) * 16;
  while (l * s < AI_MIN_PIXELS) {
    l += 16;
    s = Math.round(l / r / 16) * 16;
  }
  const size = widthUm >= heightUm ? `${l}x${s}` : `${s}x${l}`;
  return { size, background: 'opaque' };
}

/**
 * Prompt of one outpainting step (see outpaint.ts). The canvas holds the end of the picture that touches the empty
 * part: `emptyAt` is where the transparent (empty) part lies, 'start' = left (landscape) / top (portrait), 'end' = the
 * other one. No customer text goes in: the steps only continue the picture.
 */
export function buildExtendPrompt(portrait: boolean, emptyAt: 'start' | 'end'): string {
  const empty = portrait ? (emptyAt === 'start' ? 'top' : 'bottom') : emptyAt === 'start' ? 'left' : 'right';
  const visible = portrait ? (emptyAt === 'start' ? 'bottom' : 'top') : emptyAt === 'start' ? 'right' : 'left';
  return `This is the ${visible} end of a long ${portrait ? 'vertical' : 'horizontal'} sticker banner. The transparent area on the ${empty} is empty and must be painted. Continue the existing background, colours and decorations seamlessly into the empty area so the whole canvas is one continuous picture; any object cut by the edge of the visible part should be completed naturally. Keep the visible part unchanged. Do not add any text, letters or numbers.`;
}
