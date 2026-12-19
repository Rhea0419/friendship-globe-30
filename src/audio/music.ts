const PHRASE = [74, 78, 81, 86, 81, 78, 76, 74, 73, 76, 81, 85, 83, 81, 78, 74];

function midiToFreq(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export class AmbientScore {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: number | null = null;
  private step = 0;
  private playing = false;

  get isPlaying(): boolean {
    return this.playing;
  }

  async start(): Promise<void> {
    if (!this.context) this.build();
    if (!this.context || !this.master) return;
    await this.context.resume();
    this.master.gain.cancelScheduledValues(this.context.currentTime);
    this.master.gain.setTargetAtTime(0.16, this.context.currentTime, 0.4);
    if (this.playing) return;
    this.playing = true;
    this.schedule();
  }

  stop(): void {
    this.playing = false;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(0.0001, this.context.currentTime, 0.25);
    }
  }

  private build(): void {
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = 0.0001;
    const delay = context.createDelay();
    delay.delayTime.value = 0.42;
    const feedback = context.createGain();
    feedback.gain.value = 0.28;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    master.connect(context.destination);
    master.connect(delay);
    delay.connect(feedback);
    feedback.connect(delay);
    delay.connect(filter);
    filter.connect(context.destination);

    const padGain = context.createGain();
    padGain.gain.value = 0.035;
    const padFilter = context.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 520;
    padGain.connect(padFilter);
    padFilter.connect(master);
    [50, 57, 62].forEach((midi, index) => {
      const osc = context.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = midiToFreq(midi);
      osc.detune.value = index === 1 ? -6 : 4;
      osc.connect(padGain);
      osc.start();
    });

    this.context = context;
    this.master = master;
  }

  private schedule(): void {
    if (!this.playing || !this.context || !this.master) return;
    this.playNote(PHRASE[this.step % PHRASE.length], this.context.currentTime);
    this.step += 1;
    this.timer = window.setTimeout(() => this.schedule(), 780);
  }

  private playNote(midi: number, time: number): void {
    if (!this.context || !this.master) return;
    const osc = this.context.createOscillator();
    const overtone = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = 'sine';
    overtone.type = 'sine';
    osc.frequency.value = midiToFreq(midi);
    overtone.frequency.value = midiToFreq(midi) * 2.01;
    const overtoneGain = this.context.createGain();
    overtoneGain.gain.value = 0.18;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(0.22, time + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 1.7);
    osc.connect(gain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(gain);
    gain.connect(this.master);
    osc.start(time);
    overtone.start(time);
    osc.stop(time + 1.8);
    overtone.stop(time + 1.8);
  }
}
