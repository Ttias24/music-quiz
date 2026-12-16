// Update the page in place instead of rebuilding it: elements that stay keep running their animations
// (the spinning record, a card that just flipped), images don't reload, and nothing blinks when a vote,
// an emoji or the countdown changes a number.
window.NDMorph = (() => {
  'use strict';
  // Which old element a new one should become: same tag, same id / data-key, same first class.
  const sig = n => n.nodeType === 1
    ? n.nodeName + '#' + (n.id || n.getAttribute('data-key') || '') + '.' + ((n.getAttribute('class') || '').trim().split(/\s+/)[0] || '')
    : n.nodeType === 3 ? '#text' : n.nodeType === 8 ? '#comment' : '#other';

  function attrs(a, b) {
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
    for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    const tag = a.nodeName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (a.type === 'checkbox' || a.type === 'radio') a.checked = b.hasAttribute('checked');
      if (document.activeElement !== a) {
        if (tag === 'TEXTAREA') a.value = b.textContent;
        else if (tag === 'INPUT' && a.type !== 'checkbox' && a.type !== 'radio') a.value = b.getAttribute('value') || '';
      }
    }
  }
  function node(a, b) {
    if (a.nodeType === 3 || a.nodeType === 8) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
    if (a.hasAttribute('data-own')) return;   // an element that draws itself (the character builder): leave it alone
    attrs(a, b);
    if (a.nodeName === 'TEXTAREA') return;
    kids(a, b);
    if (a.nodeName === 'SELECT') { const want = [...b.options].findIndex(o => o.hasAttribute('selected')); if (want >= 0 && document.activeElement !== a) a.selectedIndex = want; }
  }
  function kids(a, b) {
    const want = [...b.childNodes];
    let cur = a.firstChild;
    for (const y of want) {
      const s = sig(y);
      let x = cur;
      while (x && sig(x) !== s) x = x.nextSibling;   // look ahead: the old nodes in between were taken away
      if (x) {
        while (cur && cur !== x) { const nx = cur.nextSibling; cur.remove(); cur = nx; }
        node(x, y); cur = x.nextSibling;
      } else a.insertBefore(y, cur);   // a new node
    }
    while (cur) { const nx = cur.nextSibling; cur.remove(); cur = nx; }
  }
  function morph(el, html) {
    const t = document.createElement(el.nodeName === 'BODY' ? 'div' : el.nodeName);
    t.innerHTML = html;
    kids(el, t);
  }
  return { morph };
})();
