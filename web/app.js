// ─── Constants ────────────────────────────────────────────────────────────────
const STAMP_TEXT = {
  contradiction: 'CONTRADICTION',
  partial:       'EVOLVED',
  aligned:       'CONSISTENT',
};

const VIBE_STAMP = {
  likely_accepted: ['LIKELY MERGED', 'merged'],
  needs_rework:    ['NEEDS REWORK',  'rework'],
  likely_rejected: ['DEAD ON ARRIVAL','dead'],
};

const DEMO_USER = 'sample-dev';

// ─── Tab switching ─────────────────────────────────────────────────────────────
const tabs = {
  audit: document.getElementById('panel-audit'),
  align: document.getElementById('panel-align'),
};

for (const key of ['audit', 'align']) {
  document.getElementById(`tab-${key}`).addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
    document.getElementById(`tab-${key}`).classList.add('active');
    Object.values(tabs).forEach((p) => p.classList.add('hidden'));
    tabs[key].classList.remove('hidden');
  });
}

// ─── Loading Overlay ──────────────────────────────────────────────────────────
const overlay     = document.getElementById('loading-overlay');
const loadingLabel = document.getElementById('loading-label');
const loadingSteps = document.getElementById('loading-steps');

let stepIndex = 0;
let stepTimer = null;

function showLoading(label = 'Thinking…', steps = []) {
  loadingLabel.textContent = label;
  loadingSteps.textContent = '';
  stepIndex = 0;
  clearInterval(stepTimer);

  if (steps.length) {
    function showNextStep() {
      if (stepIndex < steps.length) {
        loadingSteps.textContent = steps[stepIndex];
        stepIndex++;
      }
    }
    showNextStep();
    stepTimer = setInterval(showNextStep, 2200);
  }

  overlay.classList.remove('hidden');
}

function hideLoading() {
  clearInterval(stepTimer);
  overlay.classList.add('hidden');
}

// ─── Server health check ──────────────────────────────────────────────────────
async function checkHealth() {
  const dot = document.getElementById('server-status');
  try {
    const res = await fetch('/api/health', { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      dot.classList.add('online');
      dot.title = 'Server online';
    } else {
      dot.classList.add('offline');
      dot.title = 'Server error';
    }
  } catch {
    dot.classList.add('offline');
    dot.title = 'Server offline';
  }
}
checkHealth();

// ─── Demo banner dismiss ──────────────────────────────────────────────────────
document.getElementById('demo-dismiss').addEventListener('click', () => {
  document.getElementById('demo-banner').style.display = 'none';
});

// ─── Score ring animation ─────────────────────────────────────────────────────
function animateScore(pct) {
  const ring = document.getElementById('score-ring-fill');
  const circumference = 2 * Math.PI * 42; // r=42
  const offset = circumference - (pct / 100) * circumference;
  // Color the ring based on score
  const color = pct >= 60 ? '#ff4d5e' : pct >= 30 ? '#ffb14d' : '#3ddc84';
  ring.style.stroke = color;
  ring.style.strokeDasharray = circumference;
  ring.style.strokeDashoffset = circumference; // start at 0
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      ring.style.strokeDashoffset = offset;
    });
  });

  const scoreEl = document.getElementById('score-value');
  scoreEl.style.color = color;

  // Count up animation
  let current = 0;
  const target = pct;
  const duration = 1200;
  const start = performance.now();
  function step(now) {
    const elapsed = now - start;
    const progress = Math.min(elapsed / duration, 1);
    const ease = 1 - Math.pow(1 - progress, 3);
    current = Math.round(ease * target);
    scoreEl.textContent = `${current}%`;
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ─── Render audit report ──────────────────────────────────────────────────────
function renderReport(report, isDemo = false) {
  const cardsEl = document.getElementById('cards');
  cardsEl.innerHTML = '';

  // Hide states
  document.getElementById('empty-state').classList.add('hidden');
  document.getElementById('error-state').classList.add('hidden');

  if (!report || report.topicsJudged === 0) {
    document.getElementById('score-box').classList.add('hidden');
    const user = report?.username ?? document.getElementById('audit-user').value.trim();
    document.getElementById('empty-state').classList.remove('hidden');
    document.getElementById('empty-cmd').textContent =
      `hypocrisy ingest --file data/sample-events.json --user ${user}`;
    return;
  }

  // Score box
  const scoreBox = document.getElementById('score-box');
  scoreBox.classList.remove('hidden');
  const pct = Math.round(report.hypocrisyScore * 100);
  animateScore(pct);
  document.getElementById('score-username').textContent = `@${report.username}`;
  document.getElementById('score-meta').textContent =
    `${report.topicsJudged} topics judged · ${new Date(report.generatedAt).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}`;

  // Cards
  const tpl = document.getElementById('card-template');
  for (const { pair, verdict } of report.cards) {
    const node = tpl.content.cloneNode(true);

    node.querySelector('.topic').textContent = pair.topic;

    // Sides
    const [earlierEl, laterEl] = node.querySelectorAll('.side');
    fillSide(earlierEl, pair.earlier);
    fillSide(laterEl, pair.later);

    // Stamp
    const stamp = node.querySelector('.stamp');
    stamp.textContent = STAMP_TEXT[verdict.verdict] ?? verdict.verdict.toUpperCase();
    stamp.classList.add(verdict.verdict);

    // Quip
    const quipEl = node.querySelector('.quip');
    if (verdict.quip) {
      quipEl.textContent = `"${verdict.quip}"`;
    } else {
      quipEl.remove();
    }

    // Copy text button
    node.querySelector('.btn-copy-text').addEventListener('click', function () {
      const text =
        `${STAMP_TEXT[verdict.verdict]} on "${pair.topic}"\n` +
        `Earlier (${pair.earlier.timestamp.slice(0, 10)}): ${pair.earlier.content}\n` +
        `Later   (${pair.later.timestamp.slice(0, 10)}): ${pair.later.content}\n` +
        (verdict.quip ? `\n"${verdict.quip}"` : '');
      navigator.clipboard.writeText(text).then(() => {
        this.textContent = '✔ Copied!';
        setTimeout(() => { this.innerHTML = '<span>📋</span> Copy'; }, 1800);
      });
    });

    // PNG export button — captured later after DOM insert
    const exportBtn = node.querySelector('.btn-export-png');

    cardsEl.appendChild(node);

    // Wire up export now that the article is in the DOM
    const article = cardsEl.lastElementChild;
    exportBtn.addEventListener('click', () => exportCardPng(article, pair.topic));
  }

  if (!isDemo) {
    document.getElementById('demo-banner').style.display = 'none';
  } else {
    // Populate banner count from actual API data — no hardcoded numbers.
    const contradictions = report.cards.filter((c) => c.verdict.verdict === 'contradiction').length;
    const bannerCount = document.getElementById('demo-banner-count');
    if (bannerCount) {
      bannerCount.textContent =
        `caught contradicting themselves on ${report.topicsJudged} topic${report.topicsJudged !== 1 ? 's' : ''} (${contradictions} contradiction${contradictions !== 1 ? 's' : ''})`;
    }
  }
}

function fillSide(el, statement) {
  el.querySelector('.when').textContent = statement.timestamp.slice(0, 10);
  el.querySelector('blockquote').textContent = `\u201c${statement.content}\u201d`;
  const a = el.querySelector('.source-link');
  if (statement.link) {
    a.href = statement.link;
  } else {
    a.remove();
  }
}

// ─── PNG Export ───────────────────────────────────────────────────────────────
async function exportCardPng(cardEl, topic) {
  const btn = cardEl.querySelector('.btn-export-png');
  const origHTML = btn.innerHTML;
  btn.textContent = '⏳ Rendering…';
  btn.disabled = true;

  // Temporarily hide action buttons during capture so they don't appear in PNG
  const actions = cardEl.querySelector('.card-actions');
  actions.style.visibility = 'hidden';
  cardEl.classList.add('exporting');

  try {
    const canvas = await html2canvas(cardEl, {
      backgroundColor: '#14141f',
      scale: 2,             // 2× for retina-quality PNG
      useCORS: true,
      logging: false,
      width:  cardEl.offsetWidth,
      height: cardEl.offsetHeight,
    });

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `hypocrisy-${topic.replace(/[^a-z0-9]/gi, '-').toLowerCase()}.png`;
      a.click();
      URL.revokeObjectURL(url);
    }, 'image/png');

    btn.innerHTML = '✔ Saved!';
    setTimeout(() => { btn.innerHTML = origHTML; btn.disabled = false; }, 2000);
  } catch (err) {
    console.error('PNG export failed', err);
    btn.innerHTML = '✖ Failed';
    setTimeout(() => { btn.innerHTML = origHTML; btn.disabled = false; }, 2000);
  } finally {
    actions.style.visibility = '';
    cardEl.classList.remove('exporting');
  }
}

// ─── Audit tab ────────────────────────────────────────────────────────────────
async function loadAudit(username, isDemo = false) {
  const cardsEl = document.getElementById('cards');
  cardsEl.innerHTML = '';
  document.getElementById('score-box').classList.add('hidden');
  document.getElementById('empty-state').classList.add('hidden');
  document.getElementById('error-state').classList.add('hidden');

  showLoading(
    isDemo ? 'Loading demo…' : `Auditing @${username}…`,
    [
      '🔍 Fetching memories from Supermemory…',
      '🤖 Running LLM contradiction analysis…',
      '📊 Ranking findings by confidence…',
    ]
  );

  try {
    const res = await fetch(`/api/audit/${username}`);
    const data = await res.json();

    if (!res.ok) {
      hideLoading();
      // Show error state with hint
      document.getElementById('error-state').classList.remove('hidden');
      document.getElementById('error-body').textContent =
        data.hint ?? data.error ?? 'Unexpected error';
      if (data.cli_command) {
        const empty = document.getElementById('empty-state');
        empty.classList.remove('hidden');
        document.getElementById('empty-cmd').textContent = data.cli_command;
      }
      return;
    }

    hideLoading();
    renderReport(data, isDemo);
  } catch (err) {
    hideLoading();
    document.getElementById('error-state').classList.remove('hidden');
    document.getElementById('error-body').textContent =
      'Could not reach the server. Make sure it is running: npm run serve';
  }
}

// Audit form submit
document.getElementById('audit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const user = document.getElementById('audit-user').value.trim();
  if (user) await loadAudit(user, false);
});

// ─── Pre-loaded demo on page load ─────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  // Small delay so the page paints first
  setTimeout(() => loadAudit(DEMO_USER, true), 300);
});

// ─── Vibe Check tab ───────────────────────────────────────────────────────────
document.getElementById('vibe-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const issueUrl  = document.getElementById('issue-url').value.trim();
  const proposal  = document.getElementById('proposal').value.trim();
  const resultEl  = document.getElementById('vibe-result');
  const emptyEl   = document.getElementById('vibe-empty');

  resultEl.classList.add('hidden');
  emptyEl.classList.add('hidden');

  showLoading('Checking vibes…', [
    '🐙 Fetching GitHub issue context…',
    '🔎 Searching Supermemory for precedents…',
    '🤖 Running LLM alignment analysis…',
  ]);

  let v;
  try {
    const res = await fetch('/api/vibe-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ issue_url: issueUrl, proposed_solution: proposal }),
    });
    v = await res.json();
    hideLoading();

    if (v.error) {
      document.getElementById('error-state').classList.remove('hidden');
      document.getElementById('error-body').textContent = v.error;
      return;
    }
  } catch (err) {
    hideLoading();
    document.getElementById('error-state').classList.remove('hidden');
    document.getElementById('error-body').textContent =
      'Network error. Make sure the server is running: npm run serve';
    return;
  }

  resultEl.classList.remove('hidden');

  // Gauge
  const pct = Math.round(v.alignment_score * 100);
  document.getElementById('gauge-fill').style.width = `${pct}%`;
  document.getElementById('gauge-pct').textContent  = `${pct}%`;

  // Stamp
  const [text, cls] = VIBE_STAMP[v.predicted_verdict] ?? ['UNKNOWN', 'rework'];
  const stamp = document.getElementById('vibe-stamp');
  stamp.textContent = text;
  stamp.className   = `stamp ${cls}`;

  // Low confidence badge
  const lowConf = document.getElementById('low-confidence');
  lowConf.classList.toggle('hidden', !(v.evidence_count < 2 || v.engine === 'heuristic_fallback'));

  // If no evidence, also show the empty state hint
  if (v.evidence_count < 2) {
    emptyEl.classList.remove('hidden');
    const match = issueUrl.match(/github\.com\/([^/]+\/[^/]+)\//);
    const repo  = match ? match[1] : '<owner/repo>';
    document.getElementById('vibe-empty-cmd').textContent =
      `hypocrisy ingest --github ${repo}`;
  }

  // Reasoning
  const ul = document.getElementById('vibe-reasoning');
  ul.innerHTML = '';
  for (const r of v.reasoning) {
    const li = document.createElement('li');
    li.textContent = r.point;
    if (r.precedent_link) {
      const a = document.createElement('a');
      a.href = r.precedent_link;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = '↗ precedent';
      li.appendChild(document.createTextNode(' '));
      li.appendChild(a);
    }
    ul.appendChild(li);
  }

  // Suggestion
  const alt = document.getElementById('vibe-alt');
  if (v.alternative_suggestion) {
    alt.classList.remove('hidden');
    alt.textContent = `💡 ${v.alternative_suggestion}`;
  } else {
    alt.classList.add('hidden');
  }
});

// ─── Global helper for inline onclick copy buttons ────────────────────────────
window.copyCmd = function (btn) {
  const code = btn.previousElementSibling?.textContent ?? '';
  navigator.clipboard.writeText(code).then(() => {
    const orig = btn.textContent;
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = orig; }, 1800);
  });
};
