// Minimal WebDriver BiDi client on top of Node's built-in WebSocket.
import { EventEmitter } from 'node:events';

export class BidiError extends Error {
  constructor(code, message) {
    super(`${code}: ${message}`);
    this.code = code;
  }
}

export class Bidi extends EventEmitter {
  #ws;
  #id = 0;
  #pending = new Map();

  static async connect(url, timeout = 10_000) {
    const bidi = new Bidi();
    const ws = (bidi.#ws = new WebSocket(url));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error(`Timed out connecting to ${url}`));
      }, timeout);
      ws.onopen = () => (clearTimeout(timer), resolve());
      ws.onerror = (e) => (clearTimeout(timer), reject(new Error(`Cannot connect to ${url}: ${e.message || 'connection failed'}`)));
    });
    ws.onerror = () => {};
    ws.onmessage = (e) => bidi.#receive(JSON.parse(e.data));
    ws.onclose = () => {
      for (const p of bidi.#pending.values()) p.reject(new Error('Firefox was closed.'));
      bidi.#pending.clear();
      bidi.emit('disconnected');
    };
    return bidi;
  }

  #receive(msg) {
    if (msg.type === 'event') return this.emit(msg.method, msg.params);
    const p = this.#pending.get(msg.id);
    if (!p) return;
    this.#pending.delete(msg.id);
    if (msg.type === 'success') p.resolve(msg.result);
    else p.reject(new BidiError(msg.error, msg.message));
  }

  send(method, params = {}, timeout = 30_000) {
    if (this.#ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Firefox was closed.'));
    const id = ++this.#id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new BidiError('timeout', `${method} did not finish within ${timeout / 1000}s`));
      }, timeout);
      this.#pending.set(id, {
        resolve: (v) => (clearTimeout(timer), resolve(v)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.#ws.close();
  }
}

// Turn a plain value into a BiDi script argument.
export function toLocal(v) {
  if (v === undefined) return { type: 'undefined' };
  if (v === null) return { type: 'null' };
  if (Array.isArray(v)) return { type: 'array', value: v.map(toLocal) };
  if (typeof v === 'object') {
    if (v.sharedId) return { sharedId: v.sharedId };
    return { type: 'object', value: Object.entries(v).map(([k, x]) => [k, toLocal(x)]) };
  }
  return { type: typeof v, value: v };
}

// Turn a BiDi remote value into something JSON can show.
export function fromRemote(r) {
  switch (r.type) {
    case 'undefined': return undefined;
    case 'null': return null;
    case 'string': case 'boolean': case 'date': case 'number': return r.value;
    case 'bigint': return `${r.value}n`;
    case 'array': case 'set': case 'nodelist': case 'htmlcollection':
      return r.value ? r.value.map(fromRemote) : `[${r.type}]`;
    case 'object': case 'map':
      return r.value
        ? Object.fromEntries(r.value.map(([k, v]) => [typeof k === 'string' ? k : JSON.stringify(fromRemote(k)), fromRemote(v)]))
        : `[${r.type}]`;
    case 'regexp': return `/${r.value.pattern}/${r.value.flags ?? ''}`;
    case 'node': return `[node ${r.value?.localName ?? r.value?.nodeType ?? ''}]`;
    default: return `[${r.type}]`;
  }
}
