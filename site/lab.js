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
 */

import { PAIRS, clears, load } from './pairs/index.mjs';
import { FINDINGS, find } from './tools/catalogue.mjs';

const $ = (id) => document.getElementById(id);
const pairsEl = $('pairs');
const runButton = $('run');

const sameSet = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));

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
  li.innerHTML = `
    <div class="pair-head">
      <span class="num">${pair.id}</span>
      <h3></h3>
      <span class="state" data-state="idle">Not run</span>
    </div>
    <div class="sides">
      <section class="side naive" aria-label="Naive implementation">
        <h4>Naive</h4>
        <p class="verdict">Waiting</p>
        <ul class="chips"></ul>
        <a class="src" href="https://github.com/BuildWithAbdullah/ai-integration-patterns/blob/main/pairs/${pair.dir}/naive.mjs">naive.mjs</a>
      </section>
      <section class="side fixed" aria-label="Fixed implementation">
        <h4>Fixed</h4>
        <p class="verdict">Waiting</p>
        <ul class="chips"></ul>
        <a class="src" href="https://github.com/BuildWithAbdullah/ai-integration-patterns/blob/main/pairs/${pair.dir}/fixed.mjs">fixed.mjs</a>
      </section>
    </div>
    <p class="timing"></p>`;
  li.querySelector('h3').textContent = pair.title;
  pairsEl.append(li);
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
    summary.textContent = `src/${module}.mjs refuses ${list.length} ${list.length === 1 ? 'thing' : 'things'}`;
    const ul = document.createElement('ul');
    for (const f of list) ul.append(chip(f.id, 'neutral'));
    details.append(summary, ul);
    host.append(details);
  }
}

const totals = { run: 0, naive: 0, fixed: 0, residual: 0 };

function updateStats() {
  $('s-run').textContent = `${totals.run} of ${PAIRS.length}`;
  $('s-naive').textContent = String(totals.naive);
  $('s-fixed').textContent = String(totals.fixed);
  $('s-res').textContent = String(totals.residual);
}

async function runPair(pair) {
  const el = $(`pair-${pair.id}`);
  const state = el.querySelector('.state');
  state.dataset.state = 'running';
  state.textContent = 'Running';
  const started = performance.now();

  const { naive, fixed, probe } = await load(pair);
  const onNaive = await probe(naive);
  const onFixed = await probe(fixed);
  const ms = Math.round(performance.now() - started);

  const expectNaive = new Set(pair.fails);
  const expectFixed = new Set(pair.residual);
  const agrees = sameSet(onNaive, expectNaive) && sameSet(onFixed, expectFixed);
  const cleared = clears(pair);

  const naiveSide = el.querySelector('.naive');
  naiveSide.querySelector('.verdict').textContent = `Fails: ${onNaive.size} observed`;
  for (const id of onNaive) naiveSide.querySelector('.chips').append(chip(id, id.startsWith('residual.') ? 'amber' : 'red'));

  const fixedSide = el.querySelector('.fixed');
  fixedSide.querySelector('.verdict').textContent = onFixed.size === 0
    ? `Passes: ${cleared.length} cleared`
    : `Passes: ${cleared.length} cleared, ${onFixed.size} known ${onFixed.size === 1 ? 'limit remains' : 'limits remain'}`;
  for (const id of cleared) fixedSide.querySelector('.chips').append(chip(id, 'green'));
  for (const id of onFixed) fixedSide.querySelector('.chips').append(chip(id, 'amber'));

  state.dataset.state = agrees ? 'pass' : 'fail';
  state.textContent = agrees ? 'Matches its declaration' : 'Disagrees with its declaration';
  el.querySelector('.timing').textContent = `Probe ran against both sides in ${ms} ms.`;

  totals.run += 1;
  totals.naive += [...onNaive].filter((id) => id.startsWith('prevented.')).length;
  totals.fixed += cleared.filter((id) => id.startsWith('prevented.')).length;
  totals.residual += onFixed.size;
  updateStats();
}

async function runAll() {
  runButton.disabled = true;
  runButton.textContent = 'Running';
  Object.assign(totals, { run: 0, naive: 0, fixed: 0, residual: 0 });
  pairsEl.textContent = '';
  PAIRS.forEach(renderPair);
  updateStats();
  for (const pair of PAIRS) {
    try {
      await runPair(pair);
    } catch (error) {
      const state = $(`pair-${pair.id}`).querySelector('.state');
      state.dataset.state = 'fail';
      state.textContent = `Error: ${error.message}`;
    }
  }
  runButton.disabled = false;
  runButton.textContent = 'Run all ten again';
}

PAIRS.forEach(renderPair);
renderRejected();
runButton.addEventListener('click', runAll);
if (new URLSearchParams(location.search).has('run')) runAll();
