const { randomUUID } = require('crypto');

class ReplicaCluster {
  constructor() {
    this.nodes = [
      new ReplicaNode('primary'),
      new ReplicaNode('replica-a'),
      new ReplicaNode('replica-b'),
    ];
  }

  async syncSnapshot(snapshot) {
    const committedAt = new Date().toISOString();
    const tasks = this.nodes.map((node, index) => node.applySnapshot(snapshot, committedAt, index === 0 ? 20 : 100 + index * 50));
    const settled = await Promise.allSettled(tasks);
    const okCount = settled.filter((item) => item.status === 'fulfilled').length;
    const failed = settled
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => item.status === 'rejected')
      .map(({ index, item }) => ({ replica: this.nodes[index].name, error: item.reason.message }));
    if (okCount < 2) {
      const error = new Error('Replication quorum not reached');
      error.failed = failed;
      throw error;
    }
    this.lastSyncAt = committedAt;
    return {
      quorum: okCount,
      failed,
      lastSyncAt: committedAt,
    };
  }

  hydrate(replicaViews) {
    if (!Array.isArray(replicaViews) || replicaViews.length === 0) {
      return;
    }
    this.nodes = replicaViews.map((view) => ReplicaNode.fromView(view));
  }

  snapshot() {
    return this.nodes.map((node) => node.snapshot());
  }

  healthyCount() {
    return this.nodes.filter((node) => node.status === 'online').length;
  }

  clear() {
    this.nodes = [
      new ReplicaNode('primary'),
      new ReplicaNode('replica-a'),
      new ReplicaNode('replica-b'),
    ];
  }
}

class ReplicaNode {
  constructor(name) {
    this.id = randomUUID();
    this.name = name;
    this.status = 'online';
    this.lastSyncAt = null;
    this.lagMs = 0;
    this.products = [];
    this.orders = [];
    this.purchaseOrders = [];
    this.activities = [];
  }

  async applySnapshot(snapshot, committedAt, delayMs) {
    await wait(delayMs);
    this.products = clone(snapshot.products || []);
    this.orders = clone(snapshot.orders || []);
    this.purchaseOrders = clone(snapshot.purchaseOrders || []);
    this.activities = clone(snapshot.activities || []);
    this.lastSyncAt = committedAt;
    this.lagMs = delayMs;
    this.status = 'online';
    return this.snapshot();
  }

  snapshot() {
    return {
      id: this.id,
      name: this.name,
      status: this.status,
      lagMs: this.lagMs,
      lastSyncAt: this.lastSyncAt,
      products: this.products.length,
      orders: this.orders.length,
      purchaseOrders: this.purchaseOrders.length,
    };
  }

  static fromView(view) {
    const node = new ReplicaNode(view.name || 'replica');
    node.id = view.id || randomUUID();
    node.status = view.status || 'online';
    node.lastSyncAt = view.lastSyncAt || null;
    node.lagMs = view.lagMs || 0;
    node.products = new Array(view.products || 0);
    node.orders = new Array(view.orders || 0);
    node.purchaseOrders = new Array(view.purchaseOrders || 0);
    return node;
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = { ReplicaCluster };
