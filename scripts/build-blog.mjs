#!/usr/bin/env node
// Gera o blog estático a partir de blog/*.md.
//   node scripts/build-blog.mjs
// Saída: public/blog/ (páginas e feed.xml) e as entradas /blog/ do public/sitemap.xml.
// As páginas geradas vão para o Git, então a Cloudflare continua publicando sem build.
//
// Formato de um post (blog/meu-post.md):
//   ---
//   title: Título do post
//   description: Resumo de 120 a 160 caracteres para o Google
//   date: 2026-01-15
//   updated: 2026-02-01        (opcional)
//   image: /img/arq-casa.jpg   (opcional, imagem ao compartilhar; padrão /og.jpg)
//   draft: true                (opcional, não publica)
//   ---
//   Texto em Markdown. Use ## e ### para os subtítulos (o # é o título).

import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "blog");
const PUB = join(ROOT, "public");
const OUT = join(PUB, "blog");
const SITE = "https://colombodesign.com.br";
const GENERATED = "<!-- Gerado por scripts/build-blog.mjs a partir de blog/*.md. Não edite aqui. -->";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmtDate = (d) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z"));

// ---------- Markdown mínimo ----------
function inline(t) {
  const codes = [];
  t = t.replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  t = esc(t).replace(/R\$ (?=\d)/g, "R$$\u00a0"); // valor não quebra de linha
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, a, u) => `<img src="${u}" alt="${a}" loading="lazy" decoding="async">`);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, a, u) => {
    const ext = /^https?:\/\//.test(u) && !u.startsWith(SITE);
    return `<a href="${u}"${ext ? ' rel="noopener" target="_blank"' : ""}>${a}</a>`;
  });
  t = t.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>");
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${esc(codes[i])}</code>`);
}

function markdown(src) {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = l.match(/^(#{2,3})\s+(.+)$/))) {
      const n = m[1].length;
      const text = m[2].trim();
      const id = text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      out.push(`<h${n} id="${id}">${inline(text)}</h${n}>`); i++; continue;
    }
    if (/^#\s/.test(l)) throw new Error("Use ## nos subtítulos; o título vem do front matter: " + l);
    if (/^---+$/.test(l.trim())) { out.push("<hr>"); i++; continue; }
    if (/^>\s?/.test(l)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote><p>${inline(buf.join(" "))}</p></blockquote>`); continue;
    }
    if (/^\s*[-*]\s+/.test(l) || /^\s*\d+\.\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l);
      const re = ordered ? /^\s*\d+\.\s+(.*)$/ : /^\s*[-*]\s+(.*)$/;
      const items = [];
      while (i < lines.length && re.test(lines[i])) items.push(`<li>${inline(lines[i++].match(re)[1])}</li>`);
      out.push(`<${ordered ? "ol" : "ul"}>${items.join("")}</${ordered ? "ol" : "ul"}>`); continue;
    }
    if (/^\|.+\|$/.test(l.trim()) && /^\|[\s:|-]+\|$/.test((lines[i + 1] || "").trim())) {
      const row = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = row(l); i += 2;
      const body = [];
      while (i < lines.length && /^\|.+\|$/.test(lines[i].trim())) body.push(row(lines[i++]));
      out.push(`<div class="tw"><table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
      continue;
    }
    if ((m = l.match(/^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/))) {
      if (!m[1].trim()) throw new Error("Imagem sem texto alternativo: " + l);
      out.push(`<figure>${inline(l)}</figure>`); i++; continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|>|\s*[-*]\s|\s*\d+\.\s|---+$|\|)/.test(lines[i])) buf.push(lines[i++]);
    out.push(`<p>${inline(buf.join(" "))}</p>`);
  }
  return out.join("\n");
}

// ---------- Leitura dos posts ----------
function readPost(file) {
  const raw = readFileSync(join(SRC, file), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: faltou o front matter (--- no topo)`);
  const meta = {};
  for (const line of m[1].split("\n")) {
    const k = line.match(/^([a-z]+):\s*(.*)$/);
    if (k) meta[k[1]] = k[2].trim().replace(/^["']|["']$/g, "");
  }
  for (const k of ["title", "description", "date"]) if (!meta[k]) throw new Error(`${file}: falta "${k}"`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) throw new Error(`${file}: date deve ser AAAA-MM-DD`);
  if (meta.updated && !/^\d{4}-\d{2}-\d{2}$/.test(meta.updated)) throw new Error(`${file}: updated deve ser AAAA-MM-DD`);
  const slug = (meta.slug || file.replace(/\.md$/, "")).toLowerCase();
  if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`${file}: slug só aceita a-z, 0-9 e hífen`);
  const body = m[2].trim();
  const words = body.split(/\s+/).length;
  return { ...meta, slug, draft: meta.draft === "true", html: markdown(body), minutes: Math.max(1, Math.round(words / 200)) };
}

const files = existsSync(SRC) ? readdirSync(SRC).filter((f) => f.endsWith(".md") && !f.startsWith("_")) : [];
const posts = files.map(readPost).filter((p) => !p.draft).sort((a, b) => b.date.localeCompare(a.date));
const slugs = new Set();
for (const p of posts) { if (slugs.has(p.slug)) throw new Error("slug repetido: " + p.slug); slugs.add(p.slug); }

// ---------- Layout ----------
const indexHtml = readFileSync(join(PUB, "index.html"), "utf8");
const waSymbol = indexHtml.match(/<symbol id="wa"[\s\S]*?<\/symbol>/)[0];
const fonts = indexHtml.match(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^>]+>/)[0];

function page({ path, title, description, image = "/og.jpg", type = "website", jsonld = [], body, published, modified }) {
  const url = SITE + path;
  return `<!doctype html>
${GENERATED}
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="format-detection" content="telephone=no">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#0F1A17">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="canonical" href="${url}">
<link rel="alternate" type="application/rss+xml" title="Blog da Colombo Design" href="${SITE}/blog/feed.xml">
<meta property="og:type" content="${type}">
<meta property="og:locale" content="pt_BR">
<meta property="og:site_name" content="Colombo Design">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}${image}">
${published ? `<meta property="article:published_time" content="${published}">\n` : ""}${modified ? `<meta property="article:modified_time" content="${modified}">\n` : ""}<meta name="twitter:card" content="summary_large_image">
${jsonld.map((j) => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join("\n")}
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${fonts}
<link rel="stylesheet" href="/assets/blog.css">
</head>
<body>
<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  ${waSymbol}
</svg>
<header>
  <div class="wrap nav">
    <a class="logo" href="/" aria-label="Colombo Design, início">colombo<i></i><small>design</small></a>
    <nav class="menu" aria-label="Principal">
      <a href="/#servicos">Serviços</a>
      <a href="/#portfolio">Portfólio</a>
      <a href="/#como-funciona">Como funciona</a>
      <a href="/#duvidas">Dúvidas</a>
      <a href="/blog/"${path === "/blog/" ? ' aria-current="page"' : ""}>Blog</a>
    </nav>
    <a class="btn btn-wa" data-wa="blog" href="#"><svg><use href="#wa"/></svg><span>Falar com o designer</span></a>
    <details class="mnav"><summary aria-label="Menu"><i></i></summary><nav aria-label="Menu do celular">
      <a href="/#servicos">Serviços</a>
      <a href="/#portfolio">Portfólio</a>
      <a href="/#como-funciona">Como funciona</a>
      <a href="/#duvidas">Dúvidas</a>
      <a href="/blog/"${path === "/blog/" ? ' aria-current="page"' : ""}>Blog</a>
    </nav></details>
  </div>
</header>
<main>
${body}
</main>
<footer>
  <div class="wrap foot">
    <a class="logo" href="/">colombo<i></i><small>design</small></a>
    <span>Sites e landing pages sob medida · Atendimento em todo o Brasil</span>
    <span>© <span id="ano">2026</span> Colombo Design · colombodesign.com.br</span>
    <span class="foot-links"><a href="/blog/">Blog</a><a href="/privacidade">Política de privacidade</a><button type="button" id="cookie-prefs">Preferências de cookies</button></span>
  </div>
</footer>
<div class="cookie" id="cookie" role="dialog" aria-labelledby="cookie-t" hidden>
  <h2 id="cookie-t">Sua privacidade</h2>
  <p>Uso cookies para medir visitas e anúncios, só se você permitir. Sem eles, o site funciona igual. Detalhes na <a href="/privacidade">política de privacidade</a>.</p>
  <div class="cookie-btns"><button type="button" class="btn btn-ok" id="cookie-yes">Aceitar</button><button type="button" class="btn btn-ghost" id="cookie-no">Recusar</button></div>
</div>
<a class="fab" data-wa="blog" href="#" aria-label="Falar com o designer no WhatsApp"><svg><use href="#wa"/></svg><span>Falar com o designer</span></a>
<script src="/assets/site.js"></script>
</body>
</html>
`;
}

const card = (p) => `<a class="post-card" href="/blog/${p.slug}"><span class="meta">${fmtDate(p.date)} · ${p.minutes} min de leitura</span><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p></a>`;
const publisher = { "@type": "Organization", name: "Colombo Design", url: SITE + "/", logo: { "@type": "ImageObject", url: SITE + "/apple-touch-icon.png" } };

// ---------- Saída ----------
rmSync(OUT, { recursive: true, force: true });
if (posts.length) {
  mkdirSync(OUT, { recursive: true });

  writeFileSync(join(OUT, "index.html"), page({
    path: "/blog/",
    title: "Blog | Colombo Design",
    description: "Artigos sobre sites, landing pages e presença online para profissionais liberais e empresas, escritos por quem faz o site.",
    jsonld: [{ "@context": "https://schema.org", "@type": "Blog", name: "Blog da Colombo Design", url: SITE + "/blog/", inLanguage: "pt-BR", publisher }],
    body: `<div class="wrap">
  <section class="blog-hero" style="padding-inline:0">
    <span class="eyebrow">Blog</span>
    <h1>Site profissional sem enrolação.</h1>
    <p class="lead">Guias práticos para quem quer um site que passa credibilidade e traz clientes.</p>
  </section>
  <div class="posts">
${posts.map(card).join("\n")}
  </div>
</div>`,
  }));

  for (const p of posts) {
    const related = posts.filter((x) => x.slug !== p.slug).slice(0, 2);
    const image = p.image || "/og.jpg";
    writeFileSync(join(OUT, p.slug + ".html"), page({
      path: `/blog/${p.slug}`,
      title: `${p.title} | Colombo Design`,
      description: p.description,
      image,
      type: "article",
      published: p.date,
      modified: p.updated || p.date,
      jsonld: [
        {
          "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, description: p.description,
          image: SITE + image, datePublished: p.date, dateModified: p.updated || p.date, inLanguage: "pt-BR",
          mainEntityOfPage: `${SITE}/blog/${p.slug}`, author: { "@type": "Organization", name: "Colombo Design", url: SITE + "/" }, publisher,
        },
        {
          "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
            { "@type": "ListItem", position: 1, name: "Início", item: SITE + "/" },
            { "@type": "ListItem", position: 2, name: "Blog", item: SITE + "/blog/" },
            { "@type": "ListItem", position: 3, name: p.title, item: `${SITE}/blog/${p.slug}` },
          ],
        },
      ],
      body: `<div class="wrap">
  <nav class="crumbs" aria-label="Você está em"><a href="/">Início</a> / <a href="/blog/">Blog</a></nav>
  <article class="article">
    <p class="meta">${fmtDate(p.date)}${p.updated ? ` · atualizado em ${fmtDate(p.updated)}` : ""} · ${p.minutes} min de leitura</p>
    <h1>${esc(p.title)}</h1>
    <p class="lead">${esc(p.description)}</p>
    <div class="prose">
${p.html}
    </div>
    <aside class="post-cta">
      <h2>Quer um site assim para o seu negócio?</h2>
      <p>Me conte o que você faz e eu mostro como o seu site pode ficar. A conversa é sem compromisso.</p>
      <a class="btn btn-wa" data-wa="blog" href="#"><svg><use href="#wa"/></svg>Falar com o designer</a>
    </aside>${related.length ? `
    <section class="related"><h2>Continue lendo</h2><div class="posts">${related.map(card).join("")}</div></section>` : ""}
  </article>
</div>`,
    }));
  }

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>Blog da Colombo Design</title><link>${SITE}/blog/</link><description>Artigos sobre sites e landing pages para profissionais e empresas.</description><language>pt-BR</language>
<atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml"/>
${posts.map((p) => `<item><title>${esc(p.title)}</title><link>${SITE}/blog/${p.slug}</link><guid>${SITE}/blog/${p.slug}</guid><pubDate>${new Date(p.date + "T12:00:00Z").toUTCString()}</pubDate><description>${esc(p.description)}</description></item>`).join("\n")}
</channel></rss>
`;
  writeFileSync(join(OUT, "feed.xml"), rss);
}

// ---------- Sitemap ----------
const smPath = join(PUB, "sitemap.xml");
const sm = readFileSync(smPath, "utf8");
const keep = [...sm.matchAll(/<url>[\s\S]*?<\/url>/g)].map((x) => x[0]).filter((u) => !u.includes("/blog"));
const urls = [...keep];
if (posts.length) {
  const last = posts.map((p) => p.updated || p.date).sort().pop();
  urls.push(`  <url><loc>${SITE}/blog/</loc><lastmod>${last}</lastmod><priority>0.7</priority></url>`);
  for (const p of posts) urls.push(`  <url><loc>${SITE}/blog/${p.slug}</loc><lastmod>${p.updated || p.date}</lastmod><priority>0.6</priority></url>`);
}
writeFileSync(smPath, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => (u.startsWith("  ") ? u : "  " + u.trim())).join("\n")}\n</urlset>\n`);

console.log(posts.length ? `Blog gerado: ${posts.length} post(s) em public/blog/` : "Nenhum post publicado: public/blog/ não foi criado.");
