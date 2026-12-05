'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Tiny JSON store with atomic writes. Used for the window state and the
 * renderer workspace document so a crash mid-write never corrupts the file.
 */
class JsonStore {
  constructor(filePath, defaults = {}) {
    this.filePath = filePath;
    this.defaults = defaults;
    this.data = null;
  }

  read() {
    if (this.data) return this.data;
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      this.data = parsed && typeof parsed === 'object' ? parsed : structuredClone(this.defaults);
    } catch {
      this.data = structuredClone(this.defaults);
    }
    return this.data;
  }

  write(next) {
    this.data = next;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }
}

module.exports = { JsonStore };
