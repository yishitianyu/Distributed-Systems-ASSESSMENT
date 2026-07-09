const $ = (selector) => document.querySelector(selector);
const API_BASE_URL = window.__API_BASE_URL__ || 'http://127.0.0.1:3000';

const summaryEl = $('#summary');
const productListEl = $('#productList');
const historyEl = $('#history');
const noticeEl = $('#notice');
const form = $('#actionForm');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  await callApi('/api/action', {
    method: 'POST',
    body: JSON.stringify({
      productId: data.get('productId'),
      action: data.get('action'),
      quantity: Number(data.get('quantity')),
    }),
  });
});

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
  showNotice(payload.message || 'Request submitted.', false);
  await refresh(payload.snapshot || null);
  return payload;
}

async function refresh(forced = null) {
  const snapshot = forced || await fetch(`${API_BASE_URL}/api/state`).then((res) => res.json());
  render(snapshot);
}

function render(snapshot) {
  renderSummary(snapshot.summary || {});
  renderProducts(snapshot.products || []);
  renderHistory(snapshot.activities || [], snapshot.jobs || []);
  renderSelector(snapshot.products || []);
}

function renderSummary(summary) {
  const cards = [
    ['Products', summary.totalProducts],
    ['Total Stock', summary.totalStock],
    ['Active Jobs', summary.activeJobs],
    ['Waiting Jobs', summary.waitingJobs],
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

function renderProducts(products) {
  productListEl.innerHTML = products
    .map((product) => `
      <div class="item">
        <strong>${escapeHtml(product.name)}</strong>
        <div class="meta">ID: ${escapeHtml(product.id)}</div>
        <div class="meta">Stock: ${product.stock} | Threshold: ${product.threshold}</div>
      </div>
    `)
    .join('');
}

function renderHistory(activities, jobs) {
  const latestJobs = [...(jobs || [])]
    .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))
    .slice(0, 4);
  const latestLogs = (activities || []).slice(0, 6);
  const items = [
    ...latestJobs.map((job) => ({
      title: `Job ${job.jobId}`,
      meta: `${job.action} ${job.quantity} on ${job.productName}`,
    })),
    ...latestLogs.map((log) => ({
      title: log.source,
      meta: log.message,
    })),
  ];

  historyEl.innerHTML = items.length
    ? items
        .map((item) => `
          <div class="item">
            <strong>${escapeHtml(item.title)}</strong>
            <div class="meta">${escapeHtml(item.meta)}</div>
          </div>
        `)
        .join('')
    : '<div class="item">No request activity yet.</div>';
}

function renderSelector(products) {
  const select = form.querySelector('select[name="productId"]');
  if (!select) return;
  const options = products
    .map((product) => `<option value="${product.id}">${escapeHtml(product.name)}</option>`)
    .join('');
  select.innerHTML = options;
  if (products[0]) {
    select.value = products[0].id;
  }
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
