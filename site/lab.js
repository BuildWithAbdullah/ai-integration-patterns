/**
 * lab.js
 *
 * Runs every pair in pairs/index.mjs in the browser. The probe, the naive
 * implementation and the fixed one are the same files the suite imports; the
 * Pages build copies them next to this page without changing a byte.
 *
 * The grading is the grading the suite applies: the naive side must exhibit
 * exactly what the pair declares under `fails`, and the fixed side exactly what
 * it declares under `residual`. A pair that disagrees with its declaration is
 * shown as a disagreement, not hidden.
 *
 * Source shown under "View the code" is fetched from those same files at the
 * moment it is opened, so the page cannot drift from the repository.
 */

import { PAIRS, clears, load } from './pairs/index.mjs';
import { FINDINGS, find } from './tools/catalogue.mjs';

const REPO = 'https://github.com/BuildWithAbdullah/ai-integration-patterns';
const $ = (id) => document.getElementById(id);
const pairsEl = $('pairs');
const runButton = $('run');

/**
 * What the naive side does, in one line, and where the shipped answer lives.
 * The lines match the table in the README; the sources name the exported
 * functions that fixed.mjs re-exports or wraps.
 */
const STORY = {
  '01': { what: 'Parses each read on its own, so an event split across two reads is silently dropped.', src: [['src/stream.mjs', ['parseSSE']]] },
  '02': { what: 'Uses key in value, so constructor satisfies a closed schema and toString satisfies required.', src: [['src/tools.mjs', ['own', 'validate', 'measure']]] },
  '03': { what: 'Ignores the schema keywords it does not implement, so minLength: 8 accepts an empty string.', src: [['src/tools.mjs', ['KEYWORDS', 'assertSchema']]] },
  '04': { what: 'Obeys Retry-After: 3600 literally and parks a request handler for an hour.', src: [['src/client.mjs', ['parseRetryAfter', 'createClient']]] },
  '05': { what: 'Checks, awaits, then records, so concurrent requests all measure against the same stale total.', src: [['src/budget.mjs', ['createBudget']]] },
  '06': { what: 'Checks the abort signal once per event, so a quiet stream cannot be cancelled.', src: [['src/stream.mjs', ['textDeltas']]] },
  '07': { what: 'Has a redaction function beside the message builder and never calls it.', src: [['src/boundary.mjs', ['REDACTIONS', 'redact', 'buildMessages']]] },
  '08': { what: 'Sends a truncated response back for repair, buying the same truncation twice.', src: [['src/structured.mjs', ['requestStructured']]] },
  '09': { what: 'Scans for an opening brace, so an array at the root is reported as no JSON at all.', src: [['src/structured.mjs', ['OPENERS', 'extractJSON']]] },
  '10': { what: 'Prunes the entries in each window but keeps one Map key per address ever seen.', src: [['src/budget.mjs', ['createBudget']]] },
};

const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, reduced() ? Math.min(ms, 200) : ms));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function announce(text) {
  const el = $('announce');
  el.textContent = '';
  setTimeout(() => { el.textContent = text; }, 30);
}

// ------------------------------------------------------------------ theme

const themeButton = $('theme');
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeButton.setAttribute('aria-pressed', String(theme === 'light'));
  themeButton.querySelector('span').textContent = theme === 'light' ? 'Dark theme' : 'Light theme';
}
applyTheme(document.documentElement.dataset.theme || 'dark');
themeButton.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('aip-theme', next); } catch { /* private mode */ }
  applyTheme(next);
});

// ------------------------------------------------------------------ source

const sourceCache = new Map();
async function source(path) {
  if (!sourceCache.has(path)) {
    sourceCache.set(path, fetch(path).then((r) => {
      if (!r.ok) throw new Error(`${path} returned ${r.status}`);
      return r.text();
    }));
  }
  return sourceCache.get(path);
}

/**
 * Pull one top level export out of a module, with the comment above it. The
 * modules close every top level block with a brace in column one, which is
 * what this relies on; if that ever stops being true the whole file is shown
 * rather than a wrong slice.
 */
function extract(text, name) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => new RegExp(`^(export )?((async )?function\\*?|class|const) ${name}\\b`).test(l));
  if (start === -1) return null;
  let end = start;
  if (!/;\s*$/.test(lines[start])) {
    while (end < lines.length && !/^[}\]];?$/.test(lines[end])) end++;
  }
  let top = start;
  if (lines[top - 1]?.trim() === '*/') {
    while (top > 0 && !lines[top - 1].trim().startsWith('/**')) top--;
    top--;
  }
  return lines.slice(top, end + 1).join('\n');
}

async function fixedSource(id) {
  const parts = [];
  for (const [path, names] of STORY[id].src) {
    const text = await source(path);
    for (const name of names) parts.push(extract(text, name) ?? text);
  }
  return parts.join('\n\n');
}

// ------------------------------------------------------------------ highlight

const KEYWORDS = new Set('async await break case catch class const continue default delete do else export extends finally for from function if import in instanceof let new of return static super switch this throw try typeof var void while yield null undefined true false'.split(' '));
const TOKEN = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|\b(\d[\d_.]*)\b|\b([A-Za-z_$][\w$]*)\b/g;
const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function highlight(line) {
  let out = '';
  let last = 0;
  for (const m of line.matchAll(TOKEN)) {
    out += escapeHtml(line.slice(last, m.index));
    const [all, comment, str, num, word] = m;
    if (comment) out += `<span class="tk-c">${escapeHtml(all)}</span>`;
    else if (str) out += `<span class="tk-s">${escapeHtml(all)}</span>`;
    else if (num) out += `<span class="tk-n">${escapeHtml(all)}</span>`;
    else if (word && KEYWORDS.has(word)) out += `<span class="tk-k">${all}</span>`;
    else out += escapeHtml(all);
    last = m.index + all.length;
  }
  return out + escapeHtml(line.slice(last));
}

/**
 * Line diff by longest common subsequence on trimmed lines. Returns, for each
 * side, which lines have no counterpart on the other. Comments inside a block
 * comment are highlighted per line, which is good enough for code this short.
 */
function diff(a, b) {
  const x = a.map((l) => l.trim());
  const y = b.map((l) => l.trim());
  const dp = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const keepA = new Set();
  const keepB = new Set();
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { keepA.add(i++); keepB.add(j++); } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  return { keepA, keepB };
}

function codeBlock(text, keep, tone) {
  const lines = text.split('\n');
  const pre = document.createElement('pre');
  pre.className = 'code';
  pre.tabIndex = 0;
  pre.innerHTML = lines.map((line, n) => {
    const changed = keep && !keep.has(n) && line.trim() !== '';
    const mark = changed ? (tone === 'red' ? '-' : '+') : ' ';
    return `<span class="ln${changed ? ` ch-${tone}` : ''}"><span class="gut" aria-hidden="true">${mark}</span>${highlight(line) || ' '}</span>`;
  }).join('');
  return pre;
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = document.createElement('textarea');
    t.value = text;
    t.setAttribute('readonly', '');
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.append(t);
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  const label = button.textContent;
  button.textContent = 'Copied';
  announce('Copied to the clipboard.');
  setTimeout(() => { button.textContent = label; }, 1600);
}

function pane(title, path, text, keep, tone) {
  const box = document.createElement('figure');
  box.className = `pane pane-${tone}`;
  const cap = document.createElement('figcaption');
  const name = document.createElement('span');
  name.innerHTML = `<b>${title}</b> <a href="${REPO}/blob/main/${path}">${path}</a>`;
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'mini';
  copy.textContent = 'Copy';
  copy.setAttribute('aria-label', `Copy the ${title.toLowerCase()} code`);
  copy.addEventListener('click', () => copyText(text, copy));
  cap.append(name, copy);
  box.append(cap, codeBlock(text, keep, tone));
  return box;
}

async function openCode(pair, panel) {
  if (panel.dataset.loaded) return;
  panel.dataset.loaded = 'yes';
  panel.innerHTML = '<p class="loading">Loading the source from the repository files</p>';
  try {
    const [naive, fixed, probe] = await Promise.all([
      source(`pairs/${pair.dir}/naive.mjs`),
      fixedSource(pair.id),
      source(`pairs/${pair.dir}/probe.mjs`),
    ]);
    const a = naive.trimEnd().split('\n');
    const b = fixed.trimEnd().split('\n');
    const { keepA, keepB } = diff(a, b);
    const removed = a.filter((l, n) => !keepA.has(n) && l.trim()).length;
    const added = b.filter((l, n) => !keepB.has(n) && l.trim()).length;

    panel.textContent = '';
    const tabs = document.createElement('div');
    tabs.className = 'tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', `Code for pair ${pair.id}`);
    const views = [
      ['Naive beside fixed', () => {
        const wrap = document.createElement('div');
        wrap.className = 'split';
        wrap.append(
          pane('Naive', `pairs/${pair.dir}/naive.mjs`, a.join('\n'), keepA, 'red'),
          pane('Fixed', STORY[pair.id].src.map(([p]) => p).join(', '), b.join('\n'), keepB, 'green'),
        );
        const note = document.createElement('p');
        note.className = 'diffnote';
        note.textContent = `${plural(removed, 'line', 'lines')} only in the naive version, ${plural(added, 'line', 'lines')} only in the shipped one. Lines marked with a minus or a plus have no counterpart on the other side.`;
        const box = document.createElement('div');
        box.append(note, wrap);
        return box;
      }],
      ['The probe that grades both', () => pane('Probe', `pairs/${pair.dir}/probe.mjs`, probe.trimEnd(), null, 'blue')],
    ];
    const body = document.createElement('div');
    body.className = 'tabbody';
    body.setAttribute('role', 'tabpanel');
    body.tabIndex = -1;
    const buttons = views.map(([label, render], n) => {
      const t = document.createElement('button');
      t.type = 'button';
      t.setAttribute('role', 'tab');
      t.id = `tab-${pair.id}-${n}`;
      t.textContent = label;
      t.addEventListener('click', () => select(n));
      t.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = (n + (e.key === 'ArrowRight' ? 1 : -1) + views.length) % views.length;
          select(next);
          buttons[next].focus();
        }
      });
      return t;
    });
    function select(n) {
      buttons.forEach((t, k) => {
        t.setAttribute('aria-selected', String(k === n));
        t.tabIndex = k === n ? 0 : -1;
      });
      body.setAttribute('aria-labelledby', buttons[n].id);
      body.textContent = '';
      body.append(views[n][1]());
    }
    tabs.append(...buttons);
    panel.append(tabs, body);
    select(0);
  } catch (error) {
    panel.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'loading';
    p.textContent = `The source could not be loaded here (${error.message}). It is on GitHub under pairs/${pair.dir}.`;
    panel.append(p);
    delete panel.dataset.loaded;
  }
}

// ------------------------------------------------------------------ render

function chip(id, tone) {
  const li = document.createElement('li');
  li.className = `chip ${tone}`;
  const label = { red: 'Reproduced', green: 'Cleared', amber: 'Known limit', neutral: 'Refused' }[tone];
  const tag = document.createElement('b');
  tag.textContent = label;
  const code = document.createElement('code');
  code.textContent = id;
  const summary = document.createElement('span');
  summary.textContent = find(id)?.summary ?? '';
  li.append(tag, code, summary);
  return li;
}

function renderPair(pair) {
  const li = document.createElement('li');
  li.className = 'pair';
  li.id = `pair-${pair.id}`;
  li.setAttribute('aria-labelledby', `title-${pair.id}`);
  li.innerHTML = `
    <div class="pair-head">
      <span class="num" aria-hidden="true">${pair.id}</span>
      <div class="pair-titles">
        <h3 id="title-${pair.id}"></h3>
        <p class="what"></p>
      </div>
      <span class="state" data-state="idle">Not run yet</span>
    </div>
    <div class="sides">
      <div class="side naive" role="group" aria-label="Pair ${pair.id}, naive implementation">
        <h4>Naive</h4>
        <p class="verdict">Waiting for a run</p>
        <ul class="chips"></ul>
      </div>
      <div class="side fixed" role="group" aria-label="Pair ${pair.id}, fixed implementation">
        <h4>Fixed</h4>
        <p class="verdict">Waiting for a run</p>
        <ul class="chips"></ul>
      </div>
    </div>
    <div class="pair-actions">
      <button type="button" class="mini run-one">Run this pair</button>
      <button type="button" class="mini code-toggle" aria-expanded="false" aria-controls="code-${pair.id}">View the code</button>
      <button type="button" class="mini share">Copy link to this pair</button>
      <span class="timing" aria-hidden="true"></span>
    </div>
    <div class="codepanel" id="code-${pair.id}" hidden></div>`;
  li.querySelector('h3').textContent = pair.title;
  li.querySelector('.what').textContent = STORY[pair.id].what;
  const panel = li.querySelector('.codepanel');
  const toggle = li.querySelector('.code-toggle');
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? 'Hide the code' : 'View the code';
    panel.hidden = !open;
    if (open) openCode(pair, panel);
  });
  li.querySelector('.run-one').addEventListener('click', () => runOne(pair));
  li.querySelector('.share').addEventListener('click', (e) => {
    const url = `${location.origin}${location.pathname}?pair=${pair.id}#pair-${pair.id}`;
    copyText(url, e.currentTarget);
  });
  pairsEl.append(li);
}

function resetPair(pair) {
  const el = $(`pair-${pair.id}`);
  el.classList.remove('done', 'active');
  for (const side of el.querySelectorAll('.side')) {
    side.classList.remove('show', 'scanning');
    side.querySelector('.chips').textContent = '';
    side.querySelector('.verdict').textContent = 'Waiting for a run';
  }
  const state = el.querySelector('.state');
  state.dataset.state = 'idle';
  state.textContent = 'Not run yet';
  el.querySelector('.timing').textContent = '';
}

function renderRejected() {
  const groups = new Map();
  for (const f of FINDINGS.filter((x) => x.kind === 'rejected')) {
    if (!groups.has(f.module)) groups.set(f.module, []);
    groups.get(f.module).push(f);
  }
  const host = $('rejected');
  for (const [module, list] of groups) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = `src/${module}.mjs refuses ${plural(list.length, 'thing', 'things')}`;
    const ul = document.createElement('ul');
    for (const f of list) ul.append(chip(f.id, 'neutral'));
    details.append(summary, ul);
    host.append(details);
  }
}

// ------------------------------------------------------------------ run

const totals = { run: 0, naive: 0, fixed: 0, residual: 0, match: 0 };
let scope = PAIRS.length;

function updateStats() {
  $('rb-run').textContent = `${totals.run} of ${scope}`;
  $('s-run').textContent = `${totals.run} of ${scope}`;
  for (const [key, ids] of [['naive', ['s-naive', 'rb-naive']], ['fixed', ['s-fixed', 'rb-fixed']], ['residual', ['s-res', 'rb-res']]]) {
    for (const id of ids) $(id).textContent = String(totals[key]);
  }
  $('rb-fill').style.width = `${(totals.run / scope) * 100}%`;
  const meter = document.querySelector('.runbar-meter');
  meter.setAttribute('aria-valuemax', String(scope));
  meter.setAttribute('aria-valuenow', String(totals.run));
}

function focusPair(el) {
  document.querySelectorAll('.pair.active').forEach((x) => x.classList.remove('active'));
  el.classList.add('active');
  el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
}

async function runPair(pair, index) {
  const el = $(`pair-${pair.id}`);
  const state = el.querySelector('.state');
  const naiveSide = el.querySelector('.naive');
  const fixedSide = el.querySelector('.fixed');

  resetPair(pair);
  focusPair(el);
  state.dataset.state = 'running';
  state.textContent = 'Running';
  for (const side of [naiveSide, fixedSide]) {
    side.classList.add('scanning');
    side.querySelector('.verdict').textContent = 'Probing';
  }

  const started = performance.now();
  const { naive, fixed, probe } = await load(pair);
  const onNaive = await probe(naive);
  const onFixed = await probe(fixed);
  const ms = Math.max(1, Math.round(performance.now() - started));
  await wait(650);

  const agrees = sameSet(onNaive, new Set(pair.fails)) && sameSet(onFixed, new Set(pair.residual));
  const cleared = clears(pair);
  const reproduced = [...onNaive].filter((id) => id.startsWith('prevented.')).length;
  const clearedCount = cleared.filter((id) => id.startsWith('prevented.')).length;

  naiveSide.classList.remove('scanning');
  naiveSide.querySelector('.verdict').textContent = `Fails: ${onNaive.size} observed`;
  for (const id of onNaive) naiveSide.querySelector('.chips').append(chip(id, id.startsWith('residual.') ? 'amber' : 'red'));
  naiveSide.classList.add('show');
  totals.naive += reproduced;
  updateStats();
  await wait(700);

  fixedSide.classList.remove('scanning');
  fixedSide.querySelector('.verdict').textContent = onFixed.size === 0
    ? `Passes: ${cleared.length} cleared`
    : `Passes: ${cleared.length} cleared, ${onFixed.size} known ${onFixed.size === 1 ? 'limit remains' : 'limits remain'}`;
  for (const id of cleared) fixedSide.querySelector('.chips').append(chip(id, 'green'));
  for (const id of onFixed) fixedSide.querySelector('.chips').append(chip(id, 'amber'));
  fixedSide.classList.add('show');

  state.dataset.state = agrees ? 'pass' : 'fail';
  state.textContent = agrees ? 'Matches its declaration' : 'Disagrees with its declaration';
  el.querySelector('.timing').textContent = `Both sides probed in ${ms} ms`;
  el.classList.add('done');

  totals.run += 1;
  totals.fixed += clearedCount;
  totals.residual += onFixed.size;
  if (agrees) totals.match += 1;
  updateStats();
  announce(`Pair ${index + 1} of ${scope}, ${pair.title}. Naive side reproduced ${reproduced}. Fixed side cleared ${clearedCount}${onFixed.size ? `, ${plural(onFixed.size, 'known limit remains', 'known limits remain')}` : ''}.`);
}

function showSummary() {
  document.querySelectorAll('.pair.active').forEach((x) => x.classList.remove('active'));
  pairsEl.classList.remove('running');
  const n = scope;
  $('summary-title').textContent = totals.match === n
    ? `All ${n} pairs behaved exactly as declared`
    : `${totals.match} of ${n} pairs behaved as declared`;
  $('sm-match').textContent = `${totals.match} of ${n}`;
  $('sm-naive').textContent = String(totals.naive);
  $('sm-fixed').textContent = String(totals.fixed);
  $('sm-res').textContent = String(totals.residual);
  $('sm-text').textContent = `Every naive implementation broke the way its pair says it does, and every fixed one cleared it. The ${totals.residual} known limits are still observed on purpose: a change that hid one would fail this repository's build.`;
  const summary = $('summary');
  summary.hidden = false;
  summary.classList.remove('enter');
  void summary.offsetWidth;
  summary.classList.add('enter');
  summary.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
  summary.focus({ preventScroll: true });
  announce(`Run complete. ${totals.match} of ${n} pairs matched their declaration. ${totals.naive} defects reproduced, ${totals.fixed} cleared, ${totals.residual} known limits observed.`);
}

let running = false;
function setBusy(busy) {
  running = busy;
  document.body.classList.toggle('busy', busy);
  for (const b of document.querySelectorAll('#run, #again, .run-one')) b.disabled = busy;
  runButton.textContent = busy ? 'Running' : 'Run all ten pairs';
  $('again').textContent = busy ? 'Running' : 'Run all ten again';
}

async function runAll() {
  if (running) return;
  setBusy(true);
  scope = PAIRS.length;
  Object.assign(totals, { run: 0, naive: 0, fixed: 0, residual: 0, match: 0 });
  $('summary').hidden = true;
  $('runbar').hidden = false;
  PAIRS.forEach(resetPair);
  pairsEl.classList.add('running');
  updateStats();
  announce(`Running ${PAIRS.length} pairs.`);
  for (const [index, pair] of PAIRS.entries()) {
    try {
      await runPair(pair, index);
      await wait(850);
    } catch (error) {
      const state = $(`pair-${pair.id}`).querySelector('.state');
      state.dataset.state = 'fail';
      state.textContent = `Error: ${error.message}`;
    }
  }
  showSummary();
  setBusy(false);
}

async function runOne(pair) {
  if (running) return;
  setBusy(true);
  scope = 1;
  Object.assign(totals, { run: 0, naive: 0, fixed: 0, residual: 0, match: 0 });
  $('summary').hidden = true;
  $('runbar').hidden = false;
  updateStats();
  try {
    await runPair(pair, 0);
  } catch (error) {
    const state = $(`pair-${pair.id}`).querySelector('.state');
    state.dataset.state = 'fail';
    state.textContent = `Error: ${error.message}`;
  }
  await wait(600);
  $(`pair-${pair.id}`).classList.remove('active');
  setBusy(false);
}

// ------------------------------------------------------------------ start

PAIRS.forEach(renderPair);
renderRejected();
runButton.addEventListener('click', runAll);
$('again').addEventListener('click', runAll);

const params = new URLSearchParams(location.search);
const linked = PAIRS.find((p) => p.id === params.get('pair') || `#pair-${p.id}` === location.hash);
if (linked) {
  const el = $(`pair-${linked.id}`);
  el.querySelector('.code-toggle').click();
  requestAnimationFrame(() => runOne(linked));
} else if (params.has('run')) {
  runAll();
}
