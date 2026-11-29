// The slanted letters of Inter and Inter Display, for caption text marked <i> (stop 3d). They come
// from the font package the app already ships (inter-ui, SIL Open Font License 1.1), loaded from
// the app's own files. Like the title fonts, they draw the owner's content inside the video frame,
// never the app's own screens, so the style guard leaves this one file's slanted letters alone.
import i100 from '../../../../node_modules/inter-ui/web/Inter-ThinItalic.woff2?url';
import i200 from '../../../../node_modules/inter-ui/web/Inter-ExtraLightItalic.woff2?url';
import i300 from '../../../../node_modules/inter-ui/web/Inter-LightItalic.woff2?url';
import i400 from '../../../../node_modules/inter-ui/web/Inter-Italic.woff2?url';
import i500 from '../../../../node_modules/inter-ui/web/Inter-MediumItalic.woff2?url';
import i600 from '../../../../node_modules/inter-ui/web/Inter-SemiBoldItalic.woff2?url';
import i700 from '../../../../node_modules/inter-ui/web/Inter-BoldItalic.woff2?url';
import i800 from '../../../../node_modules/inter-ui/web/Inter-ExtraBoldItalic.woff2?url';
import i900 from '../../../../node_modules/inter-ui/web/Inter-BlackItalic.woff2?url';
import d100 from '../../../../node_modules/inter-ui/display/InterDisplay-ThinItalic.woff2?url';
import d200 from '../../../../node_modules/inter-ui/display/InterDisplay-ExtraLightItalic.woff2?url';
import d300 from '../../../../node_modules/inter-ui/display/InterDisplay-LightItalic.woff2?url';
import d400 from '../../../../node_modules/inter-ui/display/InterDisplay-Italic.woff2?url';
import d500 from '../../../../node_modules/inter-ui/display/InterDisplay-MediumItalic.woff2?url';
import d600 from '../../../../node_modules/inter-ui/display/InterDisplay-SemiBoldItalic.woff2?url';
import d700 from '../../../../node_modules/inter-ui/display/InterDisplay-BoldItalic.woff2?url';
import d800 from '../../../../node_modules/inter-ui/display/InterDisplay-ExtraBoldItalic.woff2?url';
import d900 from '../../../../node_modules/inter-ui/display/InterDisplay-BlackItalic.woff2?url';
import type { TitleFont } from '../../../shared/titles';

export const SLANTED_FILES: readonly [TitleFont, number, string][] = [
  ['inter', 100, i100],
  ['inter', 200, i200],
  ['inter', 300, i300],
  ['inter', 400, i400],
  ['inter', 500, i500],
  ['inter', 600, i600],
  ['inter', 700, i700],
  ['inter', 800, i800],
  ['inter', 900, i900],
  ['inter-display', 100, d100],
  ['inter-display', 200, d200],
  ['inter-display', 300, d300],
  ['inter-display', 400, d400],
  ['inter-display', 500, d500],
  ['inter-display', 600, d600],
  ['inter-display', 700, d700],
  ['inter-display', 800, d800],
  ['inter-display', 900, d900],
];

let loading: Promise<void> | null = null;

/** Loads the slanted faces once, under the same names as the title fonts (titles.ts FAMILY). */
export function slantedFontsReady(family: Record<TitleFont, string>): Promise<void> {
  loading ??= Promise.all(
    SLANTED_FILES.map(async ([font, weight, url]) => {
      const face = new FontFace(family[font], `url(${url})`, { weight: String(weight), style: 'italic' });
      document.fonts.add(await face.load());
    }),
  ).then(() => undefined);
  return loading;
}

/** A canvas font for slanted caption letters. */
export const slantedFont = (upright: string) => `italic ${upright}`;
