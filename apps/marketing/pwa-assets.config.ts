import { defineConfig } from '@vite-pwa/assets-generator/config';

// Light ink from packages/ui/tokens.css, oklch(0.205 0.006 271). It fills the area around the
// tile on the opaque icons, so the tile edge disappears into it.
const ink = '#16171a';

// `public/pwa-icon.svg` is the square-cut mark with its cut-outs filled by the canvas colour, so every
// icon stays visible on a dark surface. Only the rounded corners outside the tile stay transparent.
// The generator writes next to the source image, so it lives in `public/`.
export default defineConfig({
  preset: {
    transparent: {
      sizes: [64, 192, 512],
      padding: 0,
      favicons: [[48, 'favicon.ico']],
    },
    // The glyph box (64 to 448 of 512) must stay inside the 80% safe-zone circle. At padding 0.28
    // its corner sits about 196 px from the centre of a 512 px icon; the circle radius is 204.8 px.
    maskable: {
      sizes: [512],
      padding: 0.28,
      resizeOptions: { background: ink },
    },
    // iOS fills transparency with black and rounds the corners itself, so the icon is full bleed.
    apple: {
      sizes: [180],
      padding: 0,
      resizeOptions: { background: ink },
    },
  },
  images: ['public/pwa-icon.svg'],
});
