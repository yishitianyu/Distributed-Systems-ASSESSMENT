const { randomUUID } = require('crypto');

class TaskScheduler {
  constructor() {
    this.tasks = [];
  }

  enqueue(task) {
    const entry = {
      id: `TASK-${randomUUID().slice(0, 8).toUpperCase()}`,
      kind: task.kind,
      label: task.label,
      priority: Number.isFinite(task.priority) ? task.priority : 5,
      payload: task.payload || {},
      createdAt: new Date().toISOString(),
    };
    this.tasks.push(entry);
    this.sortQueue();
    return entry;
  }

  dequeue() {
    return this.tasks.shift() || null;
  }

  findTask(predicate) {
    return this.tasks.find(predicate);
  }

  sortQueue() {
    this.tasks.sort((a, b) => {
      if (b.priority !== a.priority) {
        return b.priority - a.priority;
      }
      return a.createdAt.localeCompare(b.createdAt);
    });
  }

  snapshot() {
    return this.tasks.map((task) => ({ ...task }));
  }

  hydrate(tasks) {
    this.tasks = Array.isArray(tasks) ? tasks.map((task) => ({ ...task })) : [];
    this.sortQueue();
  }

  clear() {
    this.tasks = [];
  }

  queueLength() {
    return this.tasks.length;
  }
}

module.exports = { TaskScheduler };
