// Tab switching --------------------------------------------------------------
const tabs = { audit: document.getElementById('panel-audit'), align: document.getElementById('panel-align') };
for (const key of ['audit', 'align']) {
  document.getElementById(`tab-${key}`).addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.getElementById(`tab-${key}`).classList.add('active');
    Object.values(tabs).forEach((p) => p.classList.add('hidden'));
    tabs[key].classList.remove('hidden');
  });
}

// Audit tab -------------------------------------------------------------------
const STAMP_TEXT = { contradiction: 'CONTRADICTION', partial: 'EVOLVED', aligned: 'CONSISTENT' };

document.getElementById('audit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const user = document.getElementById('audit-user').value.trim();
  const cardsEl = document.getElementById('cards');
  const loadingEl = document.getElementById('audit-loading');
  
  cardsEl.innerHTML = '';
  document.getElementById('score-box').classList.add('hidden');
  loadingEl.classList.remove('hidden');

  try {
    const postRes = await fetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: user })
    });
    if (!postRes.ok) throw new Error(await postRes.text());
  } catch (err) {
    loadingEl.classList.add('hidden');
    const p = document.createElement('p');
    p.className = 'quip';
    p.textContent = `Failed to scrape and audit "${user}".`;
    cardsEl.appendChild(p);
    return;
  }

  loadingEl.classList.add('hidden');

  let report;
  try {
    const res = await fetch(`/out/audit-${user}.json`);
    if (!res.ok) throw new Error();
    report = await res.json();
  } catch {
    const p = document.createElement('p');
    p.className = 'quip';
    p.textContent = `No audit found for "${user}". Run: npx hypocrisy audit ${user}`;
    cardsEl.appendChild(p);
    return;
  }

  document.getElementById('score-box').classList.remove('hidden');
  document.getElementById('score-value').textContent = `${Math.round(report.hypocrisyScore * 100)}%`;
  document.getElementById('score-meta').textContent =
    `@${report.username} - ${report.topicsJudged} topics judged - ${new Date(report.generatedAt).toLocaleString()}`;

  const tpl = document.getElementById('card-template');
  for (const { pair, verdict } of report.cards) {
    const node = tpl.content.cloneNode(true);
    node.querySelector('.topic').textContent = pair.topic;
    const [earlierEl, laterEl] = node.querySelectorAll('.side');
    fillSide(earlierEl, pair.earlier);
    fillSide(laterEl, pair.later);
    const stamp = node.querySelector('.stamp');
    stamp.textContent = STAMP_TEXT[verdict.verdict];
    stamp.classList.add(verdict.verdict);
    node.querySelector('.quip').textContent = verdict.quip || '';
    node.querySelector('.share').addEventListener('click', () => {
      navigator.clipboard.writeText(
        `${STAMP_TEXT[verdict.verdict]} on "${pair.topic}"\nEarlier (${pair.earlier.timestamp}): ${pair.earlier.content}\nLater (${pair.later.timestamp}): ${pair.later.content}\n${verdict.quip}`,
      );
    });
    cardsEl.appendChild(node);
  }
});

function fillSide(el, statement) {
  el.querySelector('.when').textContent = statement.timestamp.slice(0, 10);
  el.querySelector('blockquote').textContent = `\u201c${statement.content}\u201d`;
  const a = el.querySelector('a');
  if (statement.link) a.href = statement.link;
  else a.remove();
}

// Alignment tab ----------------------------------------------------------------
const VIBE_STAMP = {
  likely_accepted: ['LIKELY MERGED', 'merged'],
  needs_rework: ['NEEDS REWORK', 'rework'],
  likely_rejected: ['DEAD ON ARRIVAL', 'dead'],
};

document.getElementById('vibe-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const loadingEl = document.getElementById('align-loading');
  document.getElementById('vibe-result').classList.add('hidden');
  loadingEl.classList.remove('hidden');

  const res = await fetch('/api/vibe-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      issue_url: document.getElementById('issue-url').value.trim(),
      proposed_solution: document.getElementById('proposal').value.trim(),
    }),
  });
  
  loadingEl.classList.add('hidden');
  
  const v = await res.json();
  if (v.error) {
    alert(v.error);
    return;
  }

  document.getElementById('vibe-result').classList.remove('hidden');
  const pct = Math.round(v.alignment_score * 100);
  document.getElementById('gauge-fill').style.width = `${pct}%`;
  document.getElementById('gauge-pct').textContent = `${pct}%`;

  const [text, cls] = VIBE_STAMP[v.predicted_verdict];
  const stamp = document.getElementById('vibe-stamp');
  stamp.textContent = text;
  stamp.className = `stamp ${cls}`;

  document
    .getElementById('low-confidence')
    .classList.toggle('hidden', !(v.evidence_count < 2 || v.engine === 'heuristic_fallback'));

  const ul = document.getElementById('vibe-reasoning');
  ul.innerHTML = '';
  for (const r of v.reasoning) {
    const li = document.createElement('li');
    li.textContent = r.point + ' ';
    if (r.precedent_link) {
      const a = document.createElement('a');
      a.href = r.precedent_link;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = 'precedent';
      li.appendChild(a);
    }
    ul.appendChild(li);
  }

  const alt = document.getElementById('vibe-alt');
  alt.classList.toggle('hidden', !v.alternative_suggestion);
  alt.textContent = v.alternative_suggestion;
});
