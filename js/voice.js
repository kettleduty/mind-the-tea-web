// Reads the dares aloud and calls the next player, in the phone's own voice.

export class Voice {
  constructor(synth = globalThis.speechSynthesis) {
    this.synth = synth ?? null;
    this.on = true;
    this.until = 0;
  }

  // Speaking now, as far as anyone can tell: Safari does not always say when a
  // line has ended, so none lasts longer than it possibly could.
  get talking() {
    return performance.now() < this.until;
  }

  // Safari lets a page speak only after a tap has made it speak once. A silent
  // line is enough. Call this straight from the tap.
  wake() {
    if (!this.on || !this.synth) return;
    const nothing = new SpeechSynthesisUtterance(' ');
    nothing.volume = 0;
    this.synth.speak(nothing);
  }

  // The newest line wins, because the game has moved on.
  say(words) {
    if (!this.on || !this.synth || !words) return;
    const busy = this.synth.speaking || this.synth.pending;
    this.stop();
    // Safari can lose a line that comes straight after one is cut off.
    this.wait = setTimeout(() => {
      if (this.synth.paused) this.synth.resume();
      this.line = new SpeechSynthesisUtterance(words);
      this.line.lang = 'en-GB';
      const better = this.bestVoice();
      if (better) this.line.voice = better;
      this.until = performance.now() + 1500 + 90 * words.length;
      this.line.onend = () => { this.until = 0; };
      this.synth.speak(this.line);
    }, busy ? 90 : 0);
  }

  stop() {
    clearTimeout(this.wait);
    if (this.line) this.line.onend = null;
    this.until = 0;
    this.synth?.cancel();
  }

  // A better British voice, if the owner of the phone has downloaded one.
  // Otherwise the phone picks its usual one.
  bestVoice() {
    const british = this.synth.getVoices().filter((v) => v.lang.replace('_', '-') === 'en-GB');
    return british.find((v) => /premium/i.test(v.name + v.voiceURI))
      ?? british.find((v) => /enhanced/i.test(v.name + v.voiceURI));
  }
}

export const millilitres = (ml) => `${ml} ${ml === 1 ? 'millilitre' : 'millilitres'}`;
