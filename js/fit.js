// Makes a name as large as the space allows. "Two Sugars" may go over two lines;
// a long single name shrinks instead.

let pen;
const widthOf = (words, font) => {
  pen ??= document.createElement('canvas').getContext('2d');
  pen.font = `100px ${font}`;
  return pen.measureText(words).width / 100;
};

// `one` and `two` are the largest sizes allowed on one line and on two.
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

// Makes words smaller only if the longest one would not fit on a line.
export function keepWhole(element) {
  element.style.fontSize = '';
  const over = element.scrollWidth / element.clientWidth;
  if (over > 1) element.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(element).fontSize) / over)}px`;
}
