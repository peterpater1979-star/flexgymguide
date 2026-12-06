// Maakt de deelafbeeldingen (og:image, 1200x630) per landsectie: public/og/<land>.png.
// Gebruik: node scripts/og-afbeeldingen.mjs   (Playwright + Chromium nodig; uitvoer wordt in git gezet)
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Playwright staat niet in package.json (alleen nodig voor dit script): globaal geïnstalleerd.
const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const font = (n) => readFileSync(`${root}node_modules/@fontsource-variable/inter/files/${n}`).toString('base64');
const logo = readFileSync(`${root}public/favicon.svg`, 'utf8');

const EN = 'Your independent guide to fitness passes and flexible gyms';
const landen = {
  global: [EN, 'Nederland · Deutschland · France · España'],
  nl: ['Je onafhankelijke gids voor sportpassen en flexibele sportscholen', 'Nederland'],
  be: ['Je onafhankelijke gids voor sportpassen en flexibele sportscholen', 'België'],
  de: ['Dein unabhängiger Guide für Sportpässe und flexible Fitnessstudios', 'Deutschland'],
  at: ['Dein unabhängiger Guide für Sportpässe und flexible Fitnessstudios', 'Österreich'],
  ch: ['Dein unabhängiger Guide für Sportpässe und flexible Fitnessstudios', 'Schweiz'],
  uk: [EN, 'United Kingdom'],
  ie: [EN, 'Ireland'],
  lu: [EN, 'Luxembourg'],
  guides: [EN, 'Guides'],
  fr: ['Votre guide indépendant des pass sportifs et des salles de sport flexibles', 'France'],
  es: ['Tu guía independiente de pases deportivos y gimnasios flexibles', 'España'],
  pt: ['O seu guia independente de passes desportivos e ginásios flexíveis', 'Portugal'],
  dk: ['Din uafhængige guide til fitnesspas og fleksible fitnesscentre', 'Danmark'],
  se: ['Din oberoende guide till träningskort och flexibla gym', 'Sverige'],
  no: ['Din uavhengige guide til treningskort og fleksible treningssentre', 'Norge'],
  fi: ['Riippumaton opas kuntosalikortteihin ja joustaviin kuntosaleihin', 'Suomi'],
};

const html = (kop, land) => `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${font('inter-latin-wght-normal.woff2')}) format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:Inter;font-weight:100 900;src:url(data:font/woff2;base64,${font('inter-latin-ext-wght-normal.woff2')}) format('woff2');unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}
*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;background:#fff;font-family:Inter,sans-serif;padding:0 96px;display:flex;flex-direction:column;justify-content:center;position:relative}
.m{display:flex;align-items:center;gap:22px;font-size:40px;font-weight:700;color:#017a78;margin-bottom:56px}.m svg{width:72px;height:72px}
h1{font-size:${kop.length > 60 ? 56 : 64}px;line-height:1.14;font-weight:800;color:#0f1d24;max-width:1000px;letter-spacing:-.01em}
p{margin-top:34px;font-size:34px;font-weight:600;color:#017a78}
.b{position:absolute;left:0;right:0;bottom:0;height:18px;background:#017a78}</style>
<div class="m">${logo}FlexGymGuide</div><h1>${kop}</h1><p>${land}</p><div class="b"></div>`;

mkdirSync(`${root}public/og`, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [code, [kop, land]] of Object.entries(landen)) {
  await page.setContent(html(kop, land));
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${root}public/og/${code}.png` });
}
await browser.close();
console.log(Object.keys(landen).length, 'afbeeldingen gemaakt');
