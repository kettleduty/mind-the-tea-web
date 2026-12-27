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
