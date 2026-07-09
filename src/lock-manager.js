const { randomUUID } = require('crypto');

class LockManager {
  constructor() {
    this.locks = new Map();
  }

  acquire(resourceId, owner, ttlMs = 4000) {
    this.cleanup();
    const current = this.locks.get(resourceId);
    if (current && current.expiresAt > Date.now() && current.owner !== owner) {
      return {
        ok: false,
        lock: this.toView(resourceId, current),
      };
    }
    const token = randomUUID();
    const lock = {
      owner,
      token,
      resourceId,
      acquiredAt: new Date().toISOString(),
      expiresAt: Date.now() + ttlMs,
    };
    this.locks.set(resourceId, lock);
    return {
      ok: true,
      token,
      lock: this.toView(resourceId, lock),
    };
  }

  release(resourceId, owner, token) {
    const current = this.locks.get(resourceId);
    if (!current) {
      return false;
    }
    if (current.owner !== owner || current.token !== token) {
      return false;
    }
    this.locks.delete(resourceId);
    return true;
  }

  cleanup() {
    const now = Date.now();
    for (const [resourceId, lock] of this.locks.entries()) {
      if (lock.expiresAt <= now) {
        this.locks.delete(resourceId);
      }
    }
  }

  hydrate(lockViews) {
    this.locks.clear();
    for (const item of lockViews) {
      this.locks.set(item.resourceId, {
        owner: item.owner,
        token: item.token,
        resourceId: item.resourceId,
        acquiredAt: item.acquiredAt,
        expiresAt: item.expiresAt,
      });
    }
  }

  snapshot() {
    this.cleanup();
    return [...this.locks.entries()].map(([resourceId, lock]) => this.toView(resourceId, lock));
  }

  clear() {
    this.locks.clear();
  }

  toView(resourceId, lock) {
    return {
      resourceId,
      owner: lock.owner,
      token: lock.token,
      acquiredAt: lock.acquiredAt,
      expiresAt: lock.expiresAt,
    };
  }
}

module.exports = { LockManager };
