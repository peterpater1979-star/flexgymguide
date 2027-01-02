import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { slug } from 'github-slugger';

// Sitemap: <lastmod> per pagina = datum van de laatste commit van het Markdown-bestand.
function wijzigingsdata() {
  const data = new Map();
  for (const f of readdirSync('src/content/pages', { recursive: true })) {
    if (!String(f).endsWith('.md')) continue;
    const bestand = `src/content/pages/${f}`;
    const pad = readFileSync(bestand, 'utf8').match(/^path: "?([^"\n]+)"?$/m)?.[1];
    try {
      const datum = execFileSync('git', ['log', '-1', '--format=%cI', '--', bestand], { encoding: 'utf8' }).trim();
      if (pad && datum) data.set(new URL(pad, 'https://flexgymguide.com').href, datum);
    } catch { /* geen git: dan zonder lastmod */ }
  }
  return data;
}
const lastmod = wijzigingsdata();

// Pagina's met noindex: true of noindex: google horen niet in de sitemap.
function noindexPaden() {
  const paden = new Set();
  for (const f of readdirSync('src/content/pages', { recursive: true })) {
    if (!String(f).endsWith('.md')) continue;
    const tekst = readFileSync(`src/content/pages/${f}`, 'utf8');
    const pad = tekst.match(/^path: "?([^"\n]+)"?$/m)?.[1];
    if (pad && /^noindex: "?(true|google)"?$/m.test(tekst)) paden.add(new URL(pad, 'https://flexgymguide.com').href);
  }
  return paden;
}
const zonderIndex = noindexPaden();

// Actie van Fitness First DE: src/data/fitness-first-actie.json (tekst, korte tekst voor tegels, einddatum). Vervangt <div data-ff-actie></div> door een infoblok (tegels), <div data-ff-actie="pagina"></div> door infoblok + banner ("pagina-en" = Engelse versie),
// of haalt de marker weg als er geen actie is of de einddatum (laatste dag, Europe/Berlin) voorbij is. Werkt bij elke build.
function fitnessFirstActie() {
  const { tekst = '', tegel = '', tekstEn = '', einddatum = '' } = JSON.parse(readFileSync('src/data/fitness-first-actie.json', 'utf8'));
  const vandaag = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());
  const actief = tekst.trim() && (!einddatum || vandaag <= einddatum);
  const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const blok = (t) => `<div class="infoblok kort actie"><p class="proef"><span aria-hidden="true">✓</span> ${esc(t.trim())}</p></div>`;
  const info = actief ? blok(tekst) : '';
  const banner = (label, ref, alt) => `<figure class="banner-pub banner-pub-336"><figcaption>${label}</figcaption><a href="/go/fitness-first-de-actie-banner/?clickref=${ref}" rel="sponsored nofollow noopener" target="_blank"><img src="https://www.awin1.com/cshow.php?s=4534363&v=15968&q=376982&r=371173" width="336" height="280" loading="lazy" onerror="this.closest('figure').hidden=true" alt="${alt}"></a></figure>`;
  // Infoblok en banner staan naast elkaar (pc) of onder elkaar (mobiel).
  // Op de tegels (/de/ en stadspagina's) alleen het infoblok; de banner staat alleen op /de/fitness-first/ (marker met "pagina").
  const html = actief ? `<div class="met-banner">${info}${banner('Anzeige', 'fgg-de-fitness-first-actie', 'Fitness First Aktion')}</div>` : '';
  const htmlEn = actief && tekstEn.trim() ? `<div class="met-banner">${blok(tekstEn)}${banner('Ad', 'fgg-de-fitness-first-prices-actie', 'Fitness First offer')}</div>` : ''; // Engelse pagina /de/fitness-first-prices/
  const htmlTegel = actief ? blok(tegel.trim() || tekst) : ''; // korte tekst, anders worden de tegels ernaast veel te hoog
  const walk = (node) => {
    if (node.type === 'raw') node.value = node.value.replaceAll('<div data-ff-actie="pagina"></div>', html).replaceAll('<div data-ff-actie="pagina-en"></div>', htmlEn).replaceAll('<div data-ff-actie></div>', htmlTegel).replaceAll('<div data-ff-banner></div>', '');
    node.children?.forEach(walk);
  };
  return (tree) => walk(tree);
}

// Links naar /go/ (affiliate) en naar andere websites openen in een nieuw tabblad.
// /go/-links krijgen rel="sponsored nofollow", zoals ThirstyAffiliates dat deed.
// Een kop als "### ClassPass" krijgt automatisch id="classpass", net als het blok
// <div id="classpass">. Dan springt een link naar #classpass naar de kop in plaats van
// naar het blok. Bij zo'n botsing krijgt de kop id "[naam]-kop".
function dubbeleIds() {
  const tekst = (n) => n.type === 'text' ? n.value : (n.children ?? []).map(tekst).join('');
  return (tree) => {
    const ids = new Set();
    const verzamel = (n) => {
      if (n.type === 'raw') for (const m of n.value.matchAll(/\bid="([^"]+)"/g)) ids.add(m[1]);
      n.children?.forEach(verzamel);
    };
    verzamel(tree);
    const kop = (n) => {
      if (n.type === 'element' && /^h[1-6]$/.test(n.tagName) && !n.properties?.id) {
        const s = slug(tekst(n));
        if (ids.has(s)) n.properties.id = `${s}-kop`;
      }
      n.children?.forEach(kop);
    };
    kop(tree);
  };
}

function externeLinks() {
  const walk = (node) => {
    if (node.type === 'element' && node.tagName === 'a') {
      const href = String(node.properties?.href ?? '');
      if (href.startsWith('/go/')) {
        node.properties.target = '_blank';
        node.properties.rel = ['sponsored', 'nofollow', 'noopener'];
      } else if (/^https?:\/\//.test(href) && !/^https?:\/\/(www\.)?flexgymguide\.com/.test(href)) {
        node.properties.target = '_blank';
        node.properties.rel = ['noopener'];
      }
    }
    // Knoppen staan als HTML in de Markdown en komen hier als ruwe tekst langs.
    if (node.type === 'raw') {
      node.value = node.value.replace(/<a ([^>]*?)href="([^"]+)"([^>]*)>/g, (tag, voor, href, na) => {
        if (/\btarget=/.test(tag)) return tag;
        if (href.startsWith('/go/')) return `<a ${voor}href="${href}"${na} target="_blank" rel="sponsored nofollow noopener">`;
        if (/^https?:\/\//.test(href) && !/^https?:\/\/(www\.)?flexgymguide\.com/.test(href)) return `<a ${voor}href="${href}"${na} target="_blank" rel="noopener">`;
        return tag;
      });
    }
    node.children?.forEach(walk);
  };
  return (tree) => walk(tree);
}

// Heeft een pagina meer dan 8 veelgestelde vragen, dan blijven de eerste 6 zichtbaar en
// gaan de rest automatisch onder één knop "Meer vragen". Zet de belangrijkste vragen dus bovenaan.
// Telt alleen losse <details> onder de laatste h2 (de vragenlijst), zonder class.
function meerVragen() {
  const ZICHTBAAR = 6, VANAF = 9;
  const KOP = /^(Veelgestelde vragen|Häufige Fragen|Questions fréquentes|Preguntas frecuentes|Perguntas frequentes|Frequently asked questions)$/i;
  const LABEL = { nl: 'Meer vragen', de: 'Weitere Fragen', fr: 'Plus de questions', es: 'Más preguntas', pt: 'Mais perguntas' };
  const TAAL = { v: 'nl', h: 'de', q: 'fr', p: 'es', f: 'en' };
  const tekst = (n) => n.type === 'text' ? n.value : (n.children ?? []).map(tekst).join('');
  return (tree) => {
    const kids = tree.children;
    const kopIndex = kids.findIndex((n) => (n.type === 'element' && n.tagName === 'h2' && KOP.test(tekst(n).trim()))
      || (n.type === 'raw' && /^<h2[^>]*>/.test(n.value) && KOP.test(n.value.replace(/<[^>]+>/g, '').trim())));
    if (kopIndex < 0) return;
    const kop = kids[kopIndex];
    const titel = (kop.type === 'raw' ? kop.value.replace(/<[^>]+>/g, '') : tekst(kop)).trim();
    const starts = []; let diepte = 0, eind = -1;
    for (let i = kopIndex + 1; i < kids.length; i++) {
      const n = kids[i];
      if (n.type === 'element' && n.tagName === 'h2') break;
      if (n.type !== 'raw') {
        if (diepte === 0 && !(n.type === 'text' && !n.value.trim())) break;
        continue;
      }
      if (diepte === 0 && !/^\s*<details(\s+open)?>/.test(n.value)) break;
      const open = (n.value.match(/<details\b/g) ?? []).length, dicht = (n.value.match(/<\/details>/g) ?? []).length;
      if (diepte === 0) starts.push(i);
      diepte += open - dicht;
      if (diepte === 0) eind = i;
    }
    if (starts.length < VANAF || diepte !== 0) return;
    const label = titel.startsWith('Perguntas') ? LABEL.pt : LABEL[TAAL[titel[0].toLowerCase()]] ?? 'More questions';
    kids.splice(eind + 1, 0, { type: 'raw', value: '</div></details>' });
    kids.splice(starts[ZICHTBAAR], 0, { type: 'raw', value: `<details class="meer-vragen"><summary>${label} (${starts.length - ZICHTBAAR})</summary><div>` });
  };
}

// De eerste fotobanner van een pagina krijgt class "kop-banner": staat de foto dan in de kopzone en verdwijnt de banner op pc (CSS .kop-foto + article .kop-banner).
// Een kopie ("kop-terug", alleen zichtbaar op pc) komt verderop terug, liefst niet vlak naast een andere foto en naast een flink stuk lopende tekst vanaf de derde h2; zonder h2 geen kopie.
function eersteBanner() {
  return (tree) => {
    const kids = tree.children ?? [];
    const isH2 = (n) => (n.type === 'element' && n.tagName === 'h2') || (n.type === 'raw' && /^\s*<h2[\s>]/.test(n.value));
    const idx = kids.findIndex((n) => n.type === 'raw' && n.value.includes('<div class="fotobanner'));
    if (idx < 0) return; // Banner niet op het hoogste niveau: geen kopie en de banner blijft staan.
    const blok = kids[idx].value;
    kids[idx].value = blok.replace('<div class="fotobanner', '<div class="fotobanner kop-banner');
    const m = blok.match(/<div class="fotobanner[^>]*>[\s\S]*?<\/div>/);
    if (!m) return;
    let h2s = kids.map((n, k) => (k > idx && isH2(n) ? k : -1)).filter((k) => k >= 0);
    // Altijd terug in de tekst; liefst niet vlak naast een andere foto (geen banner binnen 4 elementen eromheen).
    const isBanner = (n) => n.type === 'raw' && n.value.includes('<div class="fotobanner');
    const rustig = h2s.filter((k) => !kids.slice(Math.max(idx + 1, k - 4), k + 6).some(isBanner));
    if (rustig.length) h2s = rustig;
    if (!h2s.length) return;
    // Liefst naast een flink stuk lopende tekst (alinea's achter elkaar, samen minstens 300 tekens), zodat de foto niet naast een korte zin
    // gevolgd door een tabel, lijst of FAQ komt (dat gaf witte gaten of een foto over een vak heen). Eerst vanaf de derde kop zoeken, dan ervoor.
    const tekst = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(tekst).join(''));
    const isP = (n) => n?.type === 'element' && n.tagName === 'p';
    const leeg = (n) => n?.type === 'text' && !n.value.trim();
    const looptekst = (k) => { let len = 0; for (let v = k; v < kids.length; v++) { if (leeg(kids[v])) continue; if (!isP(kids[v])) break; len += tekst(kids[v]).length; } return len; };
    // Alinea's binnen een open <details> of <div> (FAQ, uitklapblok) tellen niet: de foto zou dan in het vak komen.
    const diepte = []; { let d = 0; kids.forEach((n, k) => { diepte[k] = d; if (n.type === 'raw') d += (n.value.match(/<(details|div|section|aside)\b/g) ?? []).length - (n.value.match(/<\/(details|div|section|aside)>/g) ?? []).length; }); }
    const vrij = (k) => k > idx + 6 && diepte[k] === 0 && !kids.slice(Math.max(idx + 1, k - 4), k + 6).some(isBanner);
    const alineas = kids.map((n, k) => (k > idx && isP(n) && !isP(kids.slice(0, k).reverse().find((x) => !leeg(x))) && looptekst(k) >= 300 && vrij(k) ? k : -1)).filter((k) => k >= 0);
    const start = Math.min(2, h2s.length - 1);
    const derde = h2s[start];
    const volgorde = (lijst) => [...lijst.filter((k) => k > derde), ...lijst.filter((k) => k < derde).reverse()];
    // Tweede keus: kortere tekst, als er daarna geen tabel of kolommenblok komt (een lijst loopt gewoon langs de foto).
    const naTekst = (k) => { let v = k; while (v < kids.length && (leeg(kids[v]) || isP(kids[v]))) v++; return kids[v]; };
    const geenBlok = (k) => { const n = naTekst(k); return !(n?.type === 'element' && n.tagName === 'table') && !(n?.type === 'raw' && /^\s*<(table|div)[\s>]/.test(n.value)); };
    const kortere = kids.map((n, k) => (k > idx && isP(n) && !isP(kids.slice(0, k).reverse().find((x) => !leeg(x))) && looptekst(k) >= 120 && vrij(k) && geenBlok(k) ? k : -1)).filter((k) => k >= 0);
    const voorkeur = [...volgorde(alineas), ...volgorde(kortere)];
    // Anders zoals eerst: onder de derde kop (of de laatste bij minder dan drie).
    const waar = voorkeur.length ? voorkeur[0] - 1 : derde;
    const kopie = m[0].replace('<div class="fotobanner', '<div class="fotobanner kop-terug').replace(/ loading="[a-z]+"/, '').replace('<img ', '<img loading="lazy" ')
      // Banner uit een intro-blok (fr/neoness) had geen zijfoto-klassen: de kopie toont dan als zijfoto, niet over de volle breedte.
      .replace('<div class="fotobanner kop-terug met-img h340"', '<div class="fotobanner kop-terug smal foto-naast klein met-img h340"')
      // Marker data-terug-zij in het bronbestand (Peter, 2-1-2027: /de/xtrafit/): de kopie toont ook als kleinere zijfoto.
      .replace(/<div class="fotobanner kop-terug met-img"([^>]*) data-terug-zij/, '<div class="fotobanner kop-terug smal foto-naast klein met-img"$1');
    kids.splice(waar + 1, 0, { type: 'raw', value: kopie });
  };
}

// Vak "Op deze pagina" met links naar de h2-kopjes, automatisch op pagina's met minstens VANAF kopjes met een id.
// Komt vlak voor de eerste h2, dus onder de inleiding. Pagefind slaat het vak over.
function inhoudsopgave() {
  const VANAF = 6;
  const TITEL = { nl: 'Op deze pagina', de: 'Auf dieser Seite', fr: 'Sur cette page', es: 'En esta página', pt: 'Nesta página', en: 'On this page' };
  const MEER = { nl: 'Toon alles', de: 'Alle anzeigen', fr: 'Tout afficher', es: 'Ver todo', pt: 'Ver tudo', en: 'Show all' };
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const tekst = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(tekst).join(''));
  return (tree, file) => {
    const fm = file?.data?.astro?.frontmatter ?? {};
    const lang = fm.lang;
    if (!TITEL[lang]) return;
    // Peter (1-1-2027): niet op landpagina's en stadspagina's; zonder-contract-overzichten per stad wel.
    if (/^\/([a-z]{2}\/)?$/.test(fm.path ?? '')) return;
    if (/^(Guía de ciudad|Guide ville|Stadtguide|Stadsgids|Guia da cidade|City guide)/.test(fm.kicker ?? '')
      && !/(sin-permanencia|sans-engagement|ohne-vertrag|zonder-contract|sem-fidelizacao|without-contract)/.test(fm.path ?? '')) return;
    const kids = tree.children ?? [];
    const koppen = [];
    kids.forEach((n, k) => {
      if (n.type === 'element' && n.tagName === 'h2' && n.properties?.id) koppen.push({ k, id: String(n.properties.id), titel: tekst(n).trim() });
      else if (n.type === 'raw') {
        const m = n.value.match(/^\s*<h2[^>]*\sid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/);
        if (m) koppen.push({ k, id: m[1], titel: m[2].replace(/<[^>]+>/g, '').trim() });
      }
    });
    if (koppen.length < VANAF) return;
    const titel = TITEL[lang];
    const item = (c) => `<li><a href="#${c.id}">${esc(c.titel)}</a></li>`;
    // De eerste 3 regels staan open, de rest klapt uit.
    const open = koppen.slice(0, 3), rest = koppen.slice(3);
    const li = `<ol>${open.map(item).join('')}</ol><details><summary>${MEER[lang]} (${koppen.length})</summary><ol start="4">${rest.map(item).join('')}</ol></details>`;
    kids.splice(koppen[0].k, 0, { type: 'raw', value: `<nav class="inhoud" aria-label="${titel}" data-pagefind-ignore><strong>${titel}</strong>${li}</nav>` });
  };
}

export default defineConfig({
  site: 'https://flexgymguide.com',
  trailingSlash: 'always',
  build: { format: 'directory' },
  integrations: [sitemap({
    filter: (url) => !url.includes('/contact/thanks/') && !zonderIndex.has(url),
    serialize: (item) => (lastmod.has(item.url) ? { ...item, lastmod: lastmod.get(item.url) } : item),
  })],
  markdown: { rehypePlugins: [eersteBanner, fitnessFirstActie, externeLinks, dubbeleIds, meerVragen, inhoudsopgave] },
});
