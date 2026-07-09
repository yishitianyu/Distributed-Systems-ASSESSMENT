const { promises: fs } = require('fs');
const path = require('path');

class MutexManager {
  constructor() {
    this.locks = new Map();
  }

  tryAcquire(resourceId, ownerId) {
    if (this.locks.has(resourceId)) {
      return false;
    }
    this.locks.set(resourceId, {
      resourceId,
      ownerId,
      acquiredAt: new Date().toISOString(),
    });
    return true;
  }

  release(resourceId, ownerId = null) {
    const current = this.locks.get(resourceId);
    if (!current) return false;
    if (ownerId && current.ownerId !== ownerId) return false;
    this.locks.delete(resourceId);
    return true;
  }

  snapshot() {
    return [...this.locks.values()].map((lock) => ({ ...lock }));
  }

  clear() {
    this.locks.clear();
  }
}

class ProductMutexSystem {
  constructor({ dataFile }) {
    this.dataFile = dataFile;
    this.mutex = new MutexManager();
    this.products = [];
    this.workers = [];
    this.jobs = [];
    this.activities = [];
    this.jobSequence = 0;
  }

  async initialize() {
    await this.loadState();
    if (!this.products.length) {
      await this.reset();
    }
  }

  async loadState() {
    try {
      const raw = await fs.readFile(this.dataFile, 'utf8');
      const state = JSON.parse(raw);
      this.applyState(state);
      this.log('system', 'State loaded from disk.');
    } catch (error) {
      if (error.code !== 'ENOENT') {
        this.log('system', `State load skipped: ${error.message}`);
      }
    }
  }

  applyState(state = {}) {
    this.products = Array.isArray(state.products) ? state.products : [];
    this.workers = Array.isArray(state.workers) ? state.workers : [];
    this.jobs = Array.isArray(state.jobs) ? state.jobs : [];
    this.activities = Array.isArray(state.activities) ? state.activities : [];
    this.jobSequence = Number.isFinite(state.jobSequence) ? state.jobSequence : this.jobs.length;

    this.mutex.clear();
    for (const lock of Array.isArray(state.locks) ? state.locks : []) {
      if (lock && lock.resourceId && lock.ownerId) {
        this.mutex.locks.set(lock.resourceId, {
          resourceId: lock.resourceId,
          ownerId: lock.ownerId,
          acquiredAt: lock.acquiredAt || new Date().toISOString(),
        });
      }
    }
  }

  async persist() {
    const state = {
      products: this.products,
      workers: this.workers,
      jobs: this.jobs,
      activities: this.activities,
      locks: this.mutex.snapshot(),
      jobSequence: this.jobSequence,
    };
    await fs.mkdir(path.dirname(this.dataFile), { recursive: true });
    await fs.writeFile(this.dataFile, JSON.stringify(state, null, 2));
  }

  async reset() {
    this.products = this.createProducts();
    this.workers = this.createWorkers();
    this.jobs = [];
    this.activities = [];
    this.jobSequence = 0;
    this.mutex.clear();
    this.log('system', 'Demo state has been reset.');
    await this.persist();
    return this.snapshot();
  }

  createProducts() {
    return [
      { id: 'P1', name: 'Classic Tea', stock: 42, threshold: 18 },
      { id: 'P2', name: 'Office Pen Pack', stock: 58, threshold: 22 },
      { id: 'P3', name: 'Notebook A5', stock: 31, threshold: 15 },
      { id: 'P4', name: 'Cable Organizer', stock: 24, threshold: 10 },
      { id: 'P5', name: 'Water Bottle', stock: 36, threshold: 14 },
      { id: 'P6', name: 'Snack Pack', stock: 27, threshold: 12 },
    ];
  }

  createWorkers() {
    return [
      { id: 'W1', name: 'Worker 1', status: 'idle', productId: null, jobId: null },
      { id: 'W2', name: 'Worker 2', status: 'idle', productId: null, jobId: null },
      { id: 'W3', name: 'Worker 3', status: 'idle', productId: null, jobId: null },
    ];
  }

  snapshot() {
    return {
      products: this.products.map((product) => ({ ...product })),
      workers: this.workers.map((worker) => ({ ...worker })),
      jobs: this.jobs.map((job) => ({ ...job })),
      activities: this.activities.map((item) => ({ ...item })),
      locks: this.mutex.snapshot(),
      summary: this.getSummary(),
    };
  }

  getSummary() {
    const waitingJobs = this.jobs.filter((job) => job.status === 'waiting');
    const runningJobs = this.jobs.filter((job) => job.status === 'running');
    return {
      totalProducts: this.products.length,
      totalStock: this.products.reduce((sum, product) => sum + product.stock, 0),
      activeJobs: waitingJobs.length + runningJobs.length,
      waitingJobs: waitingJobs.length,
      lockedResources: this.mutex.snapshot().length,
      activeWorkers: this.workers.filter((worker) => worker.status === 'busy').length,
    };
  }

  log(source, message) {
    this.activities.unshift({
      source,
      message,
      timestamp: new Date().toISOString(),
    });
    this.activities = this.activities.slice(0, 60);
  }

  async startAction(payload = {}) {
    const { productId, action, quantity } = payload;
    const product = this.products.find((item) => item.id === productId);
    if (!product) {
      throw this.makeError(`Unknown product: ${productId}`, 400, 'INVALID_PRODUCT');
    }
    if (!['restock', 'sell'].includes(action)) {
      throw this.makeError('Action must be restock or sell.', 400, 'INVALID_ACTION');
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw this.makeError('Quantity must be a positive number.', 400, 'INVALID_QUANTITY');
    }

    const job = this.createJob(product, action, quantity);
    const started = this.tryStartJob(job);
    if (!started) {
      job.status = 'waiting';
      this.jobs.unshift(job);
      this.log('queue', `${product.name} is locked or all workers are busy. The request joined the waiting queue.`);
      await this.persist();
      return {
        message: `${product.name} is waiting in the queue.`,
        job: this.clone(job),
        snapshot: this.snapshot(),
      };
    }

    this.jobs.unshift(job);
    await this.persist();
    return {
      message: `${product.name} started ${action === 'restock' ? 'restocking' : 'selling'}.`,
      job: this.clone(job),
      snapshot: this.snapshot(),
    };
  }

  createJob(product, action, quantity) {
    this.jobSequence += 1;
    return {
      jobId: `JOB-${String(this.jobSequence).padStart(4, '0')}`,
      productId: product.id,
      productName: product.name,
      action,
      quantity,
      status: 'pending',
      createdAt: new Date().toISOString(),
      startedAt: null,
      finishedAt: null,
      progress: 0,
      workerId: null,
      ticksRemaining: 4,
    };
  }

  tryStartJob(job) {
    const worker = this.workers.find((item) => item.status === 'idle');
    if (!worker) {
      return false;
    }
    if (!this.mutex.tryAcquire(job.productId, job.jobId)) {
      return false;
    }

    worker.status = 'busy';
    worker.productId = job.productId;
    worker.jobId = job.jobId;

    job.status = 'running';
    job.startedAt = new Date().toISOString();
    job.workerId = worker.id;
    job.progress = 10;
    job.ticksRemaining = 4;
    this.log(worker.name, `${job.productName} is now ${job.action === 'restock' ? 'being restocked' : 'being sold'}.`);
    return true;
  }

  async tick() {
    const runningJobs = this.jobs.filter((job) => job.status === 'running');
    if (!runningJobs.length) {
      await this.promoteWaitingJobs();
      await this.persist();
      return;
    }

    for (const job of runningJobs) {
      job.ticksRemaining = Math.max(0, (job.ticksRemaining || 0) - 1);
      job.progress = Math.min(95, job.progress + 20);
      if (job.ticksRemaining === 0) {
        this.completeJob(job);
      }
    }

    await this.promoteWaitingJobs();
    await this.persist();
  }

  completeJob(job) {
    const product = this.products.find((item) => item.id === job.productId);
    const worker = this.workers.find((item) => item.id === job.workerId);
    if (!product || !worker) return;

    if (job.action === 'restock') {
      product.stock += job.quantity;
    } else {
      product.stock = Math.max(0, product.stock - job.quantity);
    }

    job.status = 'completed';
    job.progress = 100;
    job.finishedAt = new Date().toISOString();
    this.log('system', `${job.productName} finished ${job.action}.`);

    worker.status = 'idle';
    worker.productId = null;
    worker.jobId = null;
    this.mutex.release(job.productId, job.jobId);
  }

  async promoteWaitingJobs() {
    const waitingJobs = this.jobs
      .filter((job) => job.status === 'waiting')
      .sort((a, b) => {
        const aTime = Date.parse(a.createdAt || 0);
        const bTime = Date.parse(b.createdAt || 0);
        if (aTime !== bTime) return aTime - bTime;
        return String(a.jobId || '').localeCompare(String(b.jobId || ''));
      });

    for (const job of waitingJobs) {
      const worker = this.workers.find((item) => item.status === 'idle');
      if (!worker) break;
      if (!this.mutex.tryAcquire(job.productId, job.jobId)) continue;

      worker.status = 'busy';
      worker.productId = job.productId;
      worker.jobId = job.jobId;

      job.status = 'running';
      job.startedAt = new Date().toISOString();
      job.workerId = worker.id;
      job.progress = 10;
      job.ticksRemaining = 4;
      this.log(worker.name, `${job.productName} moved from waiting to running.`);
    }
  }

  async startLockDemo() {
    const tasks = [
      this.startAction({ productId: 'P1', action: 'restock', quantity: 6 }),
      this.startAction({ productId: 'P1', action: 'sell', quantity: 2 }),
      this.startAction({ productId: 'P3', action: 'restock', quantity: 4 }),
    ];
    const results = await Promise.allSettled(tasks);
    await this.persist();
    return {
      message: 'Concurrent lock demo started.',
      results: results.map((result) => (result.status === 'fulfilled' ? result.value : { error: result.reason.message })),
      snapshot: this.snapshot(),
    };
  }

  clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  makeError(message, statusCode, code) {
    const error = new Error(message);
    error.statusCode = statusCode;
    error.code = code;
    return error;
  }
}

module.exports = {
  ProductMutexSystem,
  MutexManager,
};
