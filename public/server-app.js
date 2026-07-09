const $ = (selector) => document.querySelector(selector);
const API_BASE_URL = window.__API_BASE_URL__ || 'http://127.0.0.1:3000';

const summaryEl = $('#summary');
const shelfEl = $('#shelf');
const mutexBoardEl = $('#mutexBoard');
const queueBoardEl = $('#queueBoard');
const logsEl = $('#logs');
const workersEl = $('#workers');
const noticeEl = $('#notice');
const refreshBtn = $('#refreshBtn');
const resetBtn = $('#resetBtn');
const demoBtn = $('#demoBtn');

refreshBtn.addEventListener('click', () => refresh());
resetBtn.addEventListener('click', () => callApi('/api/reset', { method: 'POST' }));
demoBtn.addEventListener('click', () => callApi('/api/lock-demo', { method: 'POST' }));

async function callApi(url, options = {}) {
  const response = await fetch(`${API_BASE_URL}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const payload = await response.json();
  if (!response.ok) {
    showNotice(payload.error || 'Request failed.', true);
    throw new Error(payload.error || 'Request failed');
  }
  showNotice(payload.message || 'Updated successfully.', false);
  await refresh(payload.snapshot || null);
  return payload;
}

async function refresh(forced = null) {
  const snapshot = forced || await fetch(`${API_BASE_URL}/api/state`).then((res) => res.json());
  render(snapshot);
}

function render(snapshot) {
  renderSummary(snapshot.summary || {});
  renderShelf(snapshot.products || [], snapshot.jobs || [], snapshot.locks || []);
  renderWorkers(snapshot.workers || []);
  renderMutex(snapshot.products || [], snapshot.jobs || [], snapshot.locks || []);
  renderQueues(snapshot.jobs || []);
  renderLogs(snapshot.activities || []);
}

function renderSummary(summary) {
  const cards = [
    ['Products', summary.totalProducts],
    ['Total Stock', summary.totalStock],
    ['Active Jobs', summary.activeJobs],
    ['Waiting Jobs', summary.waitingJobs],
    ['Locked Products', summary.lockedResources],
    ['Idle Workers', Math.max(0, 3 - (summary.activeWorkers || 0))],
  ];
  summaryEl.innerHTML = cards
    .map(([label, value]) => `
      <article class="card metric">
        <div class="label">${label}</div>
        <div class="value">${value ?? 0}</div>
      </article>
    `)
    .join('');
}

function renderShelf(products, jobs, locks) {
  const lockMap = new Map((locks || []).map((lock) => [lock.resourceId, lock]));
  const jobMap = new Map();
  for (const job of jobs || []) {
    const list = jobMap.get(job.productId) || [];
    list.push(job);
    jobMap.set(job.productId, list);
  }

  shelfEl.innerHTML = products
    .map((product) => {
      const lock = lockMap.get(product.id);
      const queue = sortByArrival(jobMap.get(product.id) || []);
      const waitingJobs = queue.filter((job) => job.status === 'waiting');
      const activeJob = queue.find((job) => job.status !== 'waiting') || null;
      const state = lock ? 'locked' : waitingJobs.length ? 'waiting' : 'free';
      const progress = activeJob ? activeJob.progress || 0 : 0;
      const stateLabel = state === 'locked' ? 'LOCKED' : state === 'waiting' ? 'WAITING' : 'FREE';
      return `
        <div class="product-card ${state}">
          <div class="status-strip ${state}">${stateLabel}</div>
          <div class="product-head">
            <div>
              <h3>${escapeHtml(product.name)}</h3>
              <div class="product-id">${escapeHtml(product.id)}</div>
            </div>
            <span class="pill ${state === 'locked' ? 'pill-red' : state === 'waiting' ? 'pill-amber' : 'pill-green'}">
              ${stateLabel}
            </span>
          </div>
          <div class="product-stock">${product.stock} units</div>
          <div class="product-threshold">Threshold: ${product.threshold}</div>
          <div class="product-bar"><div class="product-fill" style="width:${Math.max(10, Math.min(100, product.stock * 2))}%"></div></div>
          <div class="product-meta">
            <span>${lock ? `Held by ${escapeHtml(lock.ownerId || lock.owner || 'unknown')}` : 'No active lock'}</span>
            <span>Waiting: ${waitingJobs.length}</span>
          </div>
          <div class="job-progress">
            <div class="job-progress-bar" style="width:${progress}%"></div>
          </div>
          <div class="queue-preview">
            ${waitingJobs.length ? `Queue order: ${waitingJobs.map((job) => escapeHtml(job.jobId)).join(' -> ')}` : 'No waiting jobs'}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderWorkers(workers) {
  workersEl.innerHTML = workers
    .map((worker) => `
      <div class="item worker-item">
        <strong>${escapeHtml(worker.name)}</strong>
        <div class="meta">Status: ${escapeHtml(worker.status)}</div>
        <div class="meta">Product: ${escapeHtml(worker.productId || '-')}</div>
      </div>
    `)
    .join('');
}

function renderMutex(products, jobs, locks) {
  const lockMap = new Map((locks || []).map((lock) => [lock.resourceId, lock]));
  const queueMap = new Map();
  for (const job of jobs || []) {
    const list = queueMap.get(job.productId) || [];
    list.push(job);
    queueMap.set(job.productId, list);
  }

  mutexBoardEl.innerHTML = products
    .map((product) => {
      const lock = lockMap.get(product.id);
      const queue = sortByArrival(queueMap.get(product.id) || []);
      const waiting = queue.filter((job) => job.status === 'waiting');
      const state = lock ? 'LOCKED' : waiting.length ? 'WAITING' : 'FREE';
      const pill = lock ? 'pill-red' : state === 'WAITING' ? 'pill-amber' : 'pill-green';
      return `
        <div class="item mutex-item">
          <div class="mutex-head">
            <strong>${escapeHtml(product.name)}</strong>
            <span class="pill ${pill}">${state}</span>
          </div>
          <div class="meta">${lock ? `Owner: ${escapeHtml(lock.ownerId || lock.owner || 'unknown')}` : 'No active lock'}</div>
          <div class="meta">Waiting count: ${waiting.length}</div>
        </div>
      `;
    })
    .join('');
}

function renderQueues(jobs) {
  const waiting = sortByArrival((jobs || []).filter((job) => job.status === 'waiting'));
  if (!waiting.length) {
    queueBoardEl.innerHTML = '<div class="item">There are no waiting jobs right now.</div>';
    return;
  }

  queueBoardEl.innerHTML = waiting
    .map((job) => `
      <div class="item">
        <strong>${escapeHtml(job.productName)}</strong>
        <div class="meta">${escapeHtml(job.action)} x ${job.quantity} units</div>
        <div class="meta">Request: ${escapeHtml(job.jobId)}</div>
      </div>
    `)
    .join('');
}

function renderLogs(logs) {
  logsEl.innerHTML = (logs || [])
    .slice(0, 20)
    .map((log) => `
      <div class="item log">
        <strong>${escapeHtml(log.source)}</strong>
        <div class="meta">${escapeHtml(log.message)}</div>
      </div>
    `)
    .join('');
}

function sortByArrival(jobs) {
  return [...jobs].sort((a, b) => {
    const aTime = Date.parse(a.createdAt || 0);
    const bTime = Date.parse(b.createdAt || 0);
    if (aTime !== bTime) {
      return aTime - bTime;
    }
    return String(a.jobId || '').localeCompare(String(b.jobId || ''));
  });
}

function showNotice(message, isError) {
  noticeEl.textContent = message;
  noticeEl.className = isError ? 'notice danger' : 'notice';
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

refresh().catch((error) => showNotice(error.message, true));
setInterval(() => refresh().catch(() => {}), 500);
