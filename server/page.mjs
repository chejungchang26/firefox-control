// Functions that run inside the page. They are sent as source text, so each one must be self-contained.
// They run in a private sandbox: the page cannot see or change `globalThis.refs`.

/** Describe the visible page as text, giving every interactive element a ref. */
export function snapshotPage(nextRef, selector) {
  const refs = (globalThis.refs ??= new Map());
  const ids = (globalThis.ids ??= new WeakMap());
  const lines = [];
  const created = [];
  let buf = '';
  let prefix = '';
  const clean = (s) => (s ?? '').replace(/\s+/g, ' ').trim();
  const cut = (s, n = 200) => ((s = clean(s)), s.length > n ? s.slice(0, n) + '…' : s);
  const flush = () => {
    const text = clean(buf);
    if (text) {
      lines.push(prefix + text);
      prefix = '';
    }
    buf = '';
  };
  const ROLES = /^(button|link|checkbox|radio|switch|tab|menuitem|menuitemcheckbox|menuitemradio|option|combobox|textbox|searchbox|slider|spinbutton|treeitem)$/;
  const kind = (el) => {
    const tag = el.localName;
    const role = el.getAttribute('role');
    if (role && ROLES.test(role)) return role;
    if (tag === 'a' && el.hasAttribute('href')) return 'link';
    if (tag === 'button' || tag === 'summary') return 'button';
    if (tag === 'select') return 'select';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'input') {
      if (el.type === 'hidden') return null;
      if (/^(button|submit|reset|image)$/.test(el.type)) return 'button';
      return /^(checkbox|radio|file|range|color|date|time|number|password|datetime-local|month|week)$/.test(el.type) ? el.type : 'textbox';
    }
    if (el.isContentEditable && !el.parentElement?.isContentEditable) return 'textbox';
    if (el.hasAttribute('onclick') || (el.hasAttribute('tabindex') && el.tabIndex >= 0)) return 'clickable';
    if (el.getAttribute('draggable') === 'true') return 'draggable';
    return null;
  };
  const name = (el) => {
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const text = by.split(/\s+/).map((id) => el.getRootNode().getElementById?.(id)?.textContent ?? '').join(' ');
      if (clean(text)) return cut(text);
    }
    if (clean(el.getAttribute('aria-label'))) return cut(el.getAttribute('aria-label'));
    if (el.labels?.length) return cut([...el.labels].map((l) => l.innerText).join(' '));
    if (el.localName === 'input' && /^(button|submit|reset)$/.test(el.type)) return cut(el.value || el.type);
    if (!/^(input|select|textarea)$/.test(el.localName) && !el.isContentEditable && clean(el.innerText)) return cut(el.innerText);
    return cut(el.getAttribute('placeholder') || el.title || el.alt || el.querySelector?.('img[alt], svg title')?.alt || el.querySelector?.('svg title')?.textContent || el.getAttribute('name') || '');
  };
  const refOf = (el) => {
    let id = ids.get(el);
    if (!id) {
      id = `e${nextRef++}`;
      ids.set(el, id);
      refs.set(id, new WeakRef(el));
      created.push(id);
    }
    return id;
  };
  const describe = (el, k) => {
    let line = `[${refOf(el)}] ${k} ${JSON.stringify(name(el))}`;
    if (k === 'password') line += el.value ? ' (filled)' : '';
    else if (el.localName === 'select') {
      line += ` value=${JSON.stringify([...el.selectedOptions].map((o) => clean(o.text)).join(', '))}`;
      const options = [...el.options].map((o) => clean(o.text));
      line += ` options=${JSON.stringify(options.slice(0, 30))}${options.length > 30 ? ` (+${options.length - 30} more)` : ''}`;
    } else if (k === 'file') line += el.files.length ? ` files=${JSON.stringify([...el.files].map((f) => f.name))}` : '';
    else if (/^(input|textarea)$/.test(el.localName) && !/^(button|checkbox|radio)$/.test(k) && el.value) line += ` value=${JSON.stringify(cut(el.value))}`;
    else if (el.isContentEditable && clean(el.innerText)) line += ` value=${JSON.stringify(cut(el.innerText))}`;
    if (k === 'link') line += ` -> ${el.getAttribute('href')?.slice(0, 200) ?? ''}`;
    const state = [];
    if (el.checked || el.getAttribute('aria-checked') === 'true') state.push('checked');
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') state.push('disabled');
    if (el.required) state.push('required');
    if (el.getAttribute('aria-expanded')) state.push(el.getAttribute('aria-expanded') === 'true' ? 'expanded' : 'collapsed');
    if (el.getAttribute('aria-selected') === 'true') state.push('selected');
    if (el.getRootNode().activeElement === el && el !== document.body) state.push('focused');
    return state.length ? `${line} (${state.join(', ')})` : line;
  };
  const children = (node) => {
    if (node.localName === 'slot') {
      const assigned = node.assignedNodes();
      if (assigned.length) return assigned;
    }
    return (node.openOrClosedShadowRoot ?? node.shadowRoot ?? node).childNodes;
  };
  const walk = (node, hidden) => {
    if (node.nodeType === 3) {
      if (!hidden) buf += node.data;
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.localName;
    if (/^(script|style|noscript|template|head|iframe|frame|object)$/.test(tag)) return;
    const style = getComputedStyle(node);
    if (style.display !== 'contents' && !node.checkVisibility()) return;
    hidden = style.visibility !== 'visible';
    if (tag === 'br') return void (buf += '\n');
    const k = hidden ? null : kind(node);
    if (k) {
      flush();
      lines.push(prefix + describe(node, k));
      prefix = '';
      if (k !== 'clickable' && k !== 'draggable' && k !== 'treeitem') return;
    }
    if (tag === 'svg' || tag === 'canvas' || tag === 'select') return;
    if (tag === 'img') {
      if (!hidden && clean(node.alt)) buf += ` [image: ${cut(node.alt)}] `;
      return;
    }
    if (tag === 'td' || tag === 'th') {
      for (const c of children(node)) walk(c, hidden);
      buf += ' | ';
      return;
    }
    const block = !/^(inline|contents)/.test(style.display);
    if (block) flush();
    const saved = prefix;
    if (/^h[1-6]$/.test(tag)) prefix = '#'.repeat(+tag[1]) + ' ';
    else if (tag === 'li') prefix = '- ';
    // A clickable or draggable container already printed its text as its name.
    if ((k === 'clickable' || k === 'draggable') && !node.querySelector('a, button, input, select, textarea, [role], [tabindex], [onclick], [draggable=true]')) return void (prefix = saved);
    for (const c of children(node)) walk(c, hidden);
    if (block) flush();
    if (/^(h[1-6]|li)$/.test(tag)) prefix = '';
  };
  const root = selector ? document.querySelector(selector) : (document.body ?? document.documentElement);
  if (!root) return { error: `No element matches ${selector}` };
  walk(root, false);
  flush();
  for (const [id, ref] of refs) if (!ref.deref()?.isConnected) refs.delete(id);
  const s = document.scrollingElement;
  return {
    text: lines.join('\n'),
    created,
    nextRef,
    scroll: s ? { y: Math.round(scrollY), max: Math.max(0, s.scrollHeight - innerHeight) } : null,
  };
}

/** Give the first element that matches a selector a ref, as a snapshot does. */
export function refForSelector(nextRef, selector) {
  const el = document.querySelector(selector);
  if (!el) return { error: `No element matches ${selector}` };
  const refs = (globalThis.refs ??= new Map());
  const ids = (globalThis.ids ??= new WeakMap());
  const id = ids.get(el) ?? `e${nextRef}`;
  ids.set(el, id);
  refs.set(id, new WeakRef(el));
  return { id };
}

/** Look up a ref and get it ready for an action. */
export function prepareElement(ref, mode, force) {
  const el = globalThis.refs?.get(ref)?.deref();
  if (!el?.isConnected) return { error: `Element ${ref} is no longer on the page. Take a new snapshot.` };
  if (mode === 'raw') return { el };
  if (el.disabled) return { error: `Element ${ref} is disabled.` };
  el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  if (mode === 'pointer') {
    const r = el.getClientRects()[0];
    if (!r || !r.width || !r.height) return { error: `Element ${ref} has no visible size.` };
    const x = (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2;
    const y = (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2;
    const hit = el.getRootNode().elementFromPoint(x, y);
    let ok = false;
    for (let n = hit; n; n = n.assignedSlot ?? n.parentNode ?? n.host) if (n === el || n.control === el) ok = true;
    if (!ok && !force) {
      const what = hit ? `<${hit.localName}${hit.id ? ` id="${hit.id}"` : ''}> "${(hit.innerText ?? '').trim().slice(0, 60)}"` : 'nothing (it is outside the viewport)';
      return { error: `Element ${ref} is covered by ${what}. Close what covers it, or pass force: true.` };
    }
  }
  return { el };
}

/** Focus a field and select its content. Returns "set" when the value was assigned directly. */
/** Bring both ends of a drag into view. Returns the end point relative to the middle of the viewport, as the mouse needs it. */
export function prepareDrag(from, to, dx, dy) {
  const middle = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const inView = (p) => p.x >= 0 && p.y >= 0 && p.x < innerWidth && p.y < innerHeight;
  const ends = () => {
    const end = middle(to);
    return [middle(from), { x: end.x + dx, y: end.y + dy }];
  };
  if (!ends().every(inView)) {
    for (const el of [from, to]) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
  const [start, end] = ends();
  return { visible: inView(start) && inView(end), x: Math.round(end.x), y: Math.round(end.y) };
}

/**
 * HTML drag and drop. Firefox starts it from a simulated mouse but never drops, so send the events ourselves.
 * Called while the mouse button is down on the element. Returns what happened, or null if the element is not draggable.
 */
export async function dragAndDrop(from, x, y) {
  const up = (n) => n.assignedSlot ?? n.parentNode ?? n.host;
  let source = from;
  while (source && !source.draggable) source = up(source);
  if (!source) return null;
  // The button is released later. A real drag has no click at the end, so the page must not see one.
  for (const type of ['pointerup', 'mouseup', 'click']) {
    const swallow = (e) => (e.stopImmediatePropagation(), e.preventDefault());
    addEventListener(type, swallow, { capture: true, once: true });
    setTimeout(() => removeEventListener(type, swallow, true), 1000);
  }
  const dataTransfer = new DataTransfer();
  dataTransfer.effectAllowed = 'all';
  const link = source.href || source.currentSrc;
  if (typeof link === 'string' && link) for (const type of ['text/uri-list', 'text/plain']) dataTransfer.setData(type, link);
  const at = (px, py) => {
    let el = document.elementFromPoint(px, py);
    while (el?.shadowRoot?.elementFromPoint(px, py) && el.shadowRoot.elementFromPoint(px, py) !== el) el = el.shadowRoot.elementFromPoint(px, py);
    return el;
  };
  const fire = (el, type, px, py, cancelable = true) =>
    !el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable, composed: true, dataTransfer, clientX: px, clientY: py, screenX: px, screenY: py, view: window }));
  const frame = () => new Promise((r) => setTimeout(r, 20));
  const r = from.getBoundingClientRect();
  const x0 = r.left + r.width / 2;
  const y0 = r.top + r.height / 2;
  if (fire(source, 'dragstart', x0, y0)) return 'cancelled';
  await frame(); // pages often change the dragged element right after dragstart
  let over = null;
  let accepted = false;
  for (let i = 1; i <= 12; i++) {
    const t = Math.min(1, i / 10); // stay on the target for the last steps
    const px = x0 + (x - x0) * t;
    const py = y0 + (y - y0) * t;
    fire(source, 'drag', px, py);
    const el = at(px, py);
    if (el !== over) {
      if (el) fire(el, 'dragenter', px, py);
      if (over) fire(over, 'dragleave', px, py, false);
      over = el;
    }
    accepted = !!el && fire(el, 'dragover', px, py);
    await frame();
  }
  if (accepted) fire(over, 'drop', x, y);
  else if (over) fire(over, 'dragleave', x, y, false);
  if (!accepted) dataTransfer.dropEffect = 'none';
  fire(source, 'dragend', x, y, false);
  return accepted ? 'dropped' : 'refused';
}

export function prepareTyping(el, text, clear) {
  // Keystrokes in these fields depend on the locale, so assign the value instead.
  if (el.localName === 'input' && /^(date|time|datetime-local|month|week|range|color)$/.test(el.type)) {
    el.focus();
    el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return el.value.toLowerCase() === text.toLowerCase() ? 'set' : `rejected:${el.type}`;
  }
  const field = /^(input|textarea)$/.test(el.localName);
  if (!field && !el.isContentEditable) return 'not-editable';
  if (el.readOnly) return 'not-editable';
  el.focus();
  if (field) {
    if (clear) el.select();
    else try { el.setSelectionRange(el.value.length, el.value.length); } catch { /* number and email fields have no caret API */ }
    return el.value ? 'has-content' : 'empty';
  }
  const range = document.createRange();
  range.selectNodeContents(el);
  if (!clear) range.collapse(false);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  return el.textContent ? 'has-content' : 'empty';
}

export function selectOptions(el, wanted) {
  if (el.localName !== 'select') return { error: 'That element is not a <select>. Click it and pick the option instead.' };
  const options = [...el.options];
  const found = [];
  for (const w of wanted) {
    const o = options.find((x) => x.value === w) ?? options.find((x) => x.text.trim() === w.trim());
    if (!o) return { error: `No option "${w}". Options: ${options.map((x) => x.text.trim()).slice(0, 50).join(', ')}` };
    if (o.disabled) return { error: `Option "${w}" is disabled.` };
    found.push(o);
  }
  if (!el.multiple && found.length > 1) return { error: 'This <select> takes one option.' };
  if (el.multiple) for (const o of options) o.selected = found.includes(o);
  else el.selectedIndex = options.indexOf(found[0]);
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return { selected: found.map((o) => o.text.trim()) };
}

export function scrollPage(el, dx, dy) {
  const target = el ?? document.scrollingElement;
  target.scrollBy({ left: dx, top: dy, behavior: 'instant' });
  return { top: Math.round(target.scrollTop), max: target.scrollHeight - target.clientHeight };
}

export function pageHasText(text) {
  return (document.body?.innerText ?? '').includes(text);
}
