// Runs inside the page. Lists anything that overlaps, is cut off, or sits too
// close to the edge of the screen, where hands grip and corners are round.

export const layoutFaults = () => {
  const stage = document.getElementById('stage');
  const faults = new Set();
  const shown = (e) => {
    const style = getComputedStyle(e);
    return style.visibility !== 'hidden' && e.getClientRects().length > 0 && !e.closest('[hidden]');
  };
  const name = (e) => `${e.className || e.tagName} "${e.textContent.trim().slice(0, 24)}"`;

  // Words that stick out of the box they are in: a card, a button, a panel.
  const drawn = (e) => {
    const { backgroundColor, borderTopWidth } = getComputedStyle(e);
    return !/, 0\)$|transparent/.test(backgroundColor) || parseFloat(borderTopWidth) > 0;
  };
  const holder = (e) => {
    let box = e;
    while (box && box !== document.body && !drawn(box)) box = box.parentElement;
    return box === document.body ? null : box;
  };
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (words.nextNode()) {
    const e = words.currentNode.parentElement;
    if (!words.currentNode.data.trim() || e.closest('script, noscript, template, option, .slops, [data-at="printing"]') || !shown(e)) continue;
    const box = holder(e);
    if (!box) continue;
    const range = document.createRange();
    range.selectNodeContents(words.currentNode);
    const inside = range.getBoundingClientRect();
    const outside = box.getBoundingClientRect();
    const list = e.closest('.scroll');
    const scrolls = list && (list === box || !list.contains(box));
    if (inside.left < outside.left - 0.5 || inside.right > outside.right + 0.5
      || (!scrolls && (inside.top < outside.top - 1 || inside.bottom > outside.bottom + 1))) {
      faults.add(`${name(e)} sticks out of its box`);
    }
  }

  // Buttons side by side should be the same height.
  const buttons = [...document.querySelectorAll('button')].filter(shown);
  buttons.forEach((a, i) => {
    const b = buttons[i + 1];
    if (!b || a.parentElement !== b.parentElement) return;
    const one = a.getBoundingClientRect();
    const two = b.getBoundingClientRect();
    if (two.left >= one.right - 1 && (Math.abs(one.top - two.top) > 1 || Math.abs(one.bottom - two.bottom) > 1)) {
      faults.add(`${name(a)} and ${name(b)} are not level`);
    }
  });

  // A finger, or VoiceOver, on the middle of a control has to land on it.
  for (const e of document.querySelectorAll('button, input, select, textarea')) {
    if (!shown(e) || e.disabled) continue;
    const box = e.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (y < 0 || y > innerHeight - 1 || e.contains(hit) || hit?.closest('label')?.contains(e)) continue;
    // Something that stays put, such as the button at the bottom, may lie over a list.
    const over = hit?.closest('.ready, dialog, .play, .panel') ?? (document.querySelector('dialog[open]') && hit);
    if (over && !over.contains(e)) continue;
    const list = e.closest('.scroll')?.getBoundingClientRect();
    if (list && (y < list.top + 3 || y > list.bottom - 3)) continue;
    faults.add(`the middle of ${e.getAttribute('aria-label') ?? name(e)} is ${hit ? name(hit) : 'nothing'}`);
  }

  // The message box should leave a gap round it.
  const note = document.querySelector('dialog[open]')?.getBoundingClientRect();
  if (note && (note.left < 12 || note.right > innerWidth - 12)) faults.add('the message touches the side of the screen');

  if (stage.hidden) {
    const wide = document.documentElement.scrollWidth;
    if (wide > screen.width) faults.add(`the page is ${wide} wide on a screen of ${screen.width}`);
    const page = [...document.querySelectorAll('.page')].find((p) => !p.hidden);
    for (const e of page.querySelectorAll('h1, p, button, input, label, li, b, span')) {
      const box = e.getBoundingClientRect();
      if (shown(e) && (box.left < -1 || box.right > screen.width + 1)) faults.add(`${name(e)} runs off the side`);
    }
    return [...faults];
  }

  // The words themselves, not the empty box round them.
  const boxOf = (e) => {
    if (!e.matches('p')) return e.getBoundingClientRect();
    const words = document.createRange();
    words.selectNodeContents(e);
    const { left, right, top, bottom } = words.getBoundingClientRect();
    // The title font leaves a gap above and below its letters.
    const spare = e.matches('.passto, .next, .big, .count, .remark') ? parseFloat(getComputedStyle(e).fontSize) * 0.14 : 0;
    return { left, right, top: top + spare, bottom: bottom - spare };
  };
  const PARTS = ['strip', 'dare', 'remark', 'hold', 'spilled', 'big', 'spirit', 'count', 'passto', 'next', 'pad', 'here', 'loss', 'still', 'sheet'];
  const parts = [...document.querySelectorAll(PARTS.map((part) => `#play .${part}`).join())].filter(shown);
  const edge = (side) => parseFloat(stage.style.getPropertyValue(`--safe-${side}`)) || 0;
  parts.forEach((a, i) => {
    const one = boxOf(a);
    if (one.right <= one.left) return;
    if (one.left < 16 || one.right > innerWidth - 16
      || one.top < Math.max(16, edge('top')) || one.bottom > innerHeight - Math.max(14, edge('bottom'))) {
      faults.add(`${name(a)} is too near an edge`);
    }
    for (const b of parts.slice(i + 1)) {
      if (a.contains(b) || b.contains(a)) continue;
      const two = boxOf(b);
      const across = Math.min(one.right, two.right) - Math.max(one.left, two.left);
      const down = Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top);
      if (across > 1 && down > 2) faults.add(`${name(a)} overlaps ${name(b)}`);
    }
  });
  for (const e of document.querySelectorAll('#play .dare, #play .dare p, #play .hold span, #play .sheet, #play .sheet *')) {
    if (shown(e) && e.scrollWidth > e.clientWidth + 1) faults.add(`${name(e)} is cut off`);
  }
  return [...faults];
};
