// Makes words fit the space there is.

let pen;
const measure = (words, font) => {
  pen ??= document.createElement('canvas').getContext('2d');
  pen.font = font;
  return pen.measureText(words).width;
};
const widthOf = (words, font) => measure(words, `100px ${font}`) / 100;

// Makes a name as large as the space allows. "Two Sugars" may go over two lines;
// a long single name shrinks instead. `one` and `two` are the largest sizes
// allowed on one line and on two.
export function fitName(element, name, { width, one, two }) {
  const font = getComputedStyle(element).fontFamily;
  const words = name.split(' ');
  let size = Math.min(one, width / widthOf(name, font));
  let lines = [name];
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    const fits = Math.min(two, width / Math.max(...pair.map((line) => widthOf(line, font))));
    if (fits > size) {
      size = fits;
      lines = pair;
    }
  }
  element.style.fontSize = `${Math.floor(size)}px`;
  element.replaceChildren(...lines.flatMap((line, i) => (i ? [document.createElement('br'), line] : [line])));
}

// Makes the name in a box smaller if it would not fit, but never under 16, because
// an iPhone zooms in on anything smaller when it is tapped.
export function fitBox(box) {
  box.style.fontSize = '';
  const { fontFamily, fontWeight, fontSize, paddingLeft, paddingRight } = getComputedStyle(box);
  // Not clientWidth: Chrome leaves the padding out of it for a box to type in.
  const room = box.offsetWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - 1;
  if (room <= 0) return;
  let size = parseFloat(fontSize);
  while (size > 16 && measure(box.value, `${fontWeight} ${size}px ${fontFamily}`) > room) size = Math.max(16, size - 0.5);
  box.style.fontSize = `${size}px`;
}

// Makes words smaller only if the longest one would not fit on a line.
export function keepWhole(element) {
  element.style.fontSize = '';
  const over = element.scrollWidth / element.clientWidth;
  if (over > 1) element.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(element).fontSize) / over)}px`;
}
