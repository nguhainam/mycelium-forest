// The reader: files in the owner's repos (cards, prints, briefs, pixel's plan documents) open inside the page instead
// of on GitHub. Markdown is turned into page elements here (never innerHTML, as the page's rules say), with a contents
// list for long documents, links that open in the reader again, a Back button, and "Open in GitHub".

/* global el, safeLink, CONFIG, World */

const READ_LINK = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/([^#?]+)(?:\?[^#]*)?(#.*)?$/;
const TEXT_FILE = /\.(md|txt|json|jsonl|ya?ml|py|sh|js|css|html|toml|cfg|ini|csv)$/i;

/** Reads one file of the owner's repos; set by run() for the token or the demo. */
let readFile = async () => { throw new Error('Connect first (Settings ⚙).'); };

/** The parts of a GitHub file link that the reader can open, or null. */
function readable(url) {
  const m = url.match(READ_LINK);
  if (!m || m[1].toLowerCase() !== CONFIG.owner.toLowerCase() || !TEXT_FILE.test(m[4])) return null;
  return { owner: m[1], repo: m[2], ref: m[3], path: decodeURIComponent(m[4]), hash: m[5] ? decodeURIComponent(m[5].slice(1)) : '' };
}

// ------------------------------------------------------------------ Markdown into elements

/** GitHub's heading anchors: lower case, punctuation dropped, spaces to dashes. */
function slug(text, used) {
  let s = text.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
  const base = s;
  for (let i = 1; used.has(s); i++) s = `${base}-${i}`;
  used.add(s);
  return s;
}

/** Inline Markdown: code, links, images (as links), bold, italics, bare links, <br>. */
function inline(text, ctx) {
  const frag = document.createDocumentFragment();
  const re = /`([^`]+)`|!?\[((?:[^\]\\]|\\.)*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*\*(.+?)\*\*|__(.+?)__|(?<![\w*])\*(?!\s)(.+?)\*(?!\w)|(?<![\w_])_(?!\s)(.+?)_(?!\w)|(https:\/\/[^\s)<>"]+)|<br\s*\/?>|<!--.*?-->/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) frag.append(text.slice(last, m.index));
    last = re.lastIndex;
    if (m[1] != null) frag.append(el('code', { text: m[1] }));
    else if (m[3] != null) frag.append(link(m[3], m[2], ctx));
    else if (m[4] != null || m[5] != null) { const b = el('strong'); b.append(inline(m[4] ?? m[5], ctx)); frag.append(b); }
    else if (m[6] != null || m[7] != null) { const i = el('em'); i.append(inline(m[6] ?? m[7], ctx)); frag.append(i); }
    else if (m[8] != null) {
      const url = m[8].replace(/[.,;:]+$/, '');
      frag.append(safeLink(url));
      last = m.index + url.length;
      re.lastIndex = last;
    } else if (m[0].startsWith('<br')) frag.append(el('br'));
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}

/** A link inside a document: an anchor in the same document, a file the reader opens, or a link out. */
function link(href, label, ctx) {
  const words = label.replace(/\\(.)/g, '$1') || href;
  if (href.startsWith('#')) {
    const a = el('a', { href: '#', class: 'in-doc' });
    a.append(inline(words, ctx));
    a.addEventListener('click', (ev) => { ev.preventDefault(); scrollToAnchor(decodeURIComponent(href.slice(1))); });
    return a;
  }
  let url = href;
  if (!/^[a-z]+:/i.test(href)) {
    if (!ctx || !ctx.base) return document.createTextNode(words);
    url = new URL(href, ctx.base).href;
  }
  const a = safeLink(url, ' ');
  if (a.nodeType !== 1) return document.createTextNode(words);
  a.textContent = '';
  a.append(inline(words, ctx));
  return a;
}

/** Block Markdown: headings, paragraphs, lists (nested), code blocks, tables, quotes, rules. */
function renderMarkdown(text, ctx = {}) {
  const root = el('div', { class: 'md' });
  const used = new Set();
  ctx.headings = [];
  const lines = text.replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n');
  let para = [];
  let lists = []; // open lists: { indent, node, li }
  const flush = () => {
    if (para.length) { const p = el('p'); p.append(inline(para.join(' '), ctx)); (lists.length ? lists[lists.length - 1].li : root).append(p); para = []; }
  };
  const closeLists = () => { flush(); lists = []; };
  const isTableSep = (s) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(s);
  const cells = (s) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(/^\s*(```|~~~)/);
    if (fence) {
      closeLists();
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) code.push(lines[i]);
      root.append(el('pre', {}, el('code', { text: code.join('\n') })));
      continue;
    }
    if (!line.trim()) { flush(); continue; }
    const h = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (h) {
      closeLists();
      const level = h[1].length;
      const plain = h[2].replace(/`|\*\*|__|\[([^\]]*)\]\([^)]*\)/g, '$1');
      const id = slug(plain, used);
      const node = el(`h${Math.min(6, level + 1)}`, { id: `md-${id}` });
      node.append(inline(h[2], ctx));
      root.append(node);
      ctx.headings.push({ level, text: plain, id });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { closeLists(); root.append(el('hr')); continue; }
    if (/^\s*\|/.test(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      closeLists();
      const table = el('table');
      const head = el('tr');
      for (const c of cells(line)) { const th = el('th'); th.append(inline(c, ctx)); head.append(th); }
      table.append(el('thead', {}, head));
      const body = el('tbody');
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]); i++) {
        const tr = el('tr');
        for (const c of cells(lines[i])) { const td = el('td'); td.append(inline(c, ctx)); tr.append(td); }
        body.append(tr);
      }
      i--;
      table.append(body);
      root.append(el('div', { class: 'table-wrap' }, table));
      continue;
    }
    if (/^\s*>/.test(line)) {
      closeLists();
      const quote = [];
      for (; i < lines.length && /^\s*>/.test(lines[i]); i++) quote.push(lines[i].replace(/^\s*>\s?/, ''));
      i--;
      const q = el('blockquote');
      q.append(renderMarkdown(quote.join('\n'), { ...ctx, headings: [] }));
      root.append(q);
      continue;
    }
    const item = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (item) {
      flush();
      const indent = item[1].replace(/\t/g, '  ').length;
      while (lists.length && indent < lists[lists.length - 1].indent) lists.pop();
      const top = lists[lists.length - 1];
      if (!top || indent > top.indent) {
        const ordered = /\d/.test(item[2]);
        const node = el(ordered ? 'ol' : 'ul');
        if (ordered && Number.parseInt(item[2], 10) !== 1) node.setAttribute('start', String(Number.parseInt(item[2], 10)));
        (top ? top.li : root).append(node);
        lists.push({ indent, node, li: null });
      }
      const cur = lists[lists.length - 1];
      cur.li = el('li');
      cur.li.append(inline(item[3], ctx));
      cur.node.append(cur.li);
      continue;
    }
    if (lists.length && /^\s+\S/.test(line) && !para.length) {
      // A list item that runs over several lines.
      lists[lists.length - 1].li.append(' ', inline(line.trim(), ctx));
      continue;
    }
    if (lists.length && !/^\s/.test(line)) closeLists();
    para.push(line.trim());
  }
  flush();
  return root;
}

// ------------------------------------------------------------------ the reader window

const Reader = { stack: [], current: null };

function scrollToAnchor(id) {
  const target = $('reader-body').querySelector(`[id="md-${CSS.escape(id.toLowerCase())}"]`);
  if (target) target.scrollIntoView({ block: 'start' });
}

/** Opens a GitHub file link in the reader ('new', 'push' from a link inside it, or 'back'). Returns false when the
 *  reader cannot show it. */
function openReader(url, how = 'new') {
  const f = readable(url);
  if (!f) return false;
  if (how === 'push' && Reader.current) Reader.stack.push(Reader.current);
  if (how === 'new') Reader.stack = [];
  Reader.current = url;
  const box = $('reader');
  const body = $('reader-body');
  $('reader-title').textContent = f.path.split('/').pop();
  $('reader-where').textContent = `${f.repo} · ${f.path}`;
  const gh = $('reader-github');
  gh.href = url;
  $('reader-back').hidden = !Reader.stack.length;
  body.replaceChildren(el('p', { class: 'empty', text: 'Opening…' }));
  if (box.hidden) {
    Reader.opener = document.activeElement;
    box.hidden = false;
    if (typeof backOpen === 'function') backOpen();
    document.body.classList.add('dlg-open');
  }
  $('reader-close').focus();
  const asked = url;
  readFile(f).then((text) => {
    if (Reader.current !== asked) return;
    const base = `https://github.com/${f.owner}/${f.repo}/blob/${f.ref}/${f.path}`;
    const ctx = { base };
    let doc;
    if (/\.md$/i.test(f.path)) doc = renderMarkdown(text, ctx);
    else doc = el('pre', { class: 'file' }, el('code', { text }));
    body.replaceChildren();
    const heads = (ctx.headings || []).filter((h) => h.level <= 3);
    if (heads.length > 5) {
      const toc = el('ol', { class: 'toc' });
      for (const h of heads) {
        const a = el('a', { href: '#', text: h.text });
        a.addEventListener('click', (ev) => { ev.preventDefault(); scrollToAnchor(h.id); });
        toc.append(el('li', { class: `l${h.level}` }, a));
      }
      body.append(el('details', { class: 'contents' }, el('summary', { text: `Contents (${heads.length})` }), toc));
    }
    body.append(doc);
    body.scrollTop = 0;
    if (f.hash) scrollToAnchor(f.hash);
  }).catch((err) => {
    if (Reader.current !== asked) return;
    body.replaceChildren(el('p', { class: 'error', text: err.message }),
      el('p', {}, 'You can still ', safeLink(url, 'open it on GitHub'), '.'));
  });
  return true;
}

function closeReader(byBack) {
  const box = $('reader');
  if (box.hidden) return false;
  if (byBack !== true && typeof backClose === 'function') backClose();
  box.hidden = true;
  Reader.stack = [];
  Reader.current = null;
  if ($('dlg').hidden) { document.body.classList.remove('dlg-open'); fitBackground(); }
  if (Reader.opener && document.contains(Reader.opener)) Reader.opener.focus();
  return true;
}

// Every link to a readable file opens here; a modified click (new tab) still goes to GitHub.
document.addEventListener('click', (ev) => {
  const a = ev.target.closest && ev.target.closest('a[href^="https://github.com/"]');
  if (!a || a.id === 'reader-github' || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
  if (openReader(a.href, $('reader').hidden ? 'new' : 'push')) ev.preventDefault();
});
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && closeReader()) ev.stopImmediatePropagation();
}, true);
document.addEventListener('DOMContentLoaded', () => {
  $('reader-close').addEventListener('click', closeReader);
  $('reader-back').addEventListener('click', () => {
    const prev = Reader.stack.pop();
    if (prev) openReader(prev, 'back');
  });
  $('reader').addEventListener('click', (ev) => { if (ev.target === $('reader')) closeReader(); });
});
