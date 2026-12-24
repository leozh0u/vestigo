import { readings, seeded } from "./field.js";

// Leave open space around the headline and controls. The globe masks the
// middle of the right-hand lines as it crosses them.
const SLOTS = [
  { top: "13%", left: "5%", size: 0.74, alpha: 0.34, speed: 42 },
  { top: "22%", left: "66%", size: 0.62, alpha: 0.28, speed: 58 },
  { top: "20%", left: "22%", size: 0.61, alpha: 0.28, speed: 36 },
  { top: "56%", left: "74%", size: 0.68, alpha: 0.3, speed: 50 },
  { top: "72%", left: "19%", size: 0.52, alpha: 0.22, speed: 64 },
  { top: "6%", left: "40%", size: 0.58, alpha: 0.2, speed: 46 },
  { top: "61%", left: "36%", size: 0.6, alpha: 0.26, speed: 54 },
  { top: "44%", left: "78%", size: 0.54, alpha: 0.22, speed: 40 },
  { top: "65%", left: "6%", size: 0.69, alpha: 0.34, speed: 48 },
];

const HOLD = 2600; // how long a finished line rests before it is removed
const ERASE = 18; // milliseconds per character deleted; faster than typing

class Line {
  constructor(host, slot, active, rand) {
    this.slot = slot;
    this.active = active;
    this.rand = rand;
    this.el = document.createElement("span");
    this.el.className = "typed";
    this.el.style.setProperty("--row", slot.top);
    Object.assign(this.el.style, {
      left: slot.left,
      fontSize: `${slot.size}rem`,
      opacity: String(slot.alpha),
    });
    host.append(this.el);
    this.timer = setTimeout(() => this.write(), rand() * 1800);
  }

  write() {
    const available = readings.filter((line) => !this.active.has(line));
    this.active.delete(this.text);
    this.text = available[Math.floor(this.rand() * available.length)];
    this.active.add(this.text);
    this.i = 0;
    this.tick();
  }

  tick() {
    if (this.stopped) return;
    this.i += 1;
    this.el.textContent = this.text.slice(0, this.i);
    if (this.i < this.text.length) {
      // Jittered, because a constant interval reads as a machine printing and
      // a varying one reads as something being worked out.
      const jitter = this.slot.speed * (0.6 + this.rand() * 0.9);
      this.timer = setTimeout(() => this.tick(), jitter);
    } else {
      this.timer = setTimeout(() => this.erase(), HOLD + this.rand() * 2000);
    }
  }

  erase() {
    if (this.stopped) return;
    this.i -= 2;
    this.el.textContent = this.text.slice(0, Math.max(0, this.i));
    this.timer =
      this.i > 0
        ? setTimeout(() => this.erase(), ERASE)
        : setTimeout(() => this.write(), 400 + this.rand() * 1600);
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }
}

export function mountTyping() {
  // Anyone who has asked for less motion gets the painted tiles and nothing
  // that moves. Typing is the most insistent thing on the page.
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return [];
  const host = document.querySelector(".field-typed");
  if (!host) return [];

  const rand = seeded(20260905);
  const active = new Set();
  return SLOTS.map((slot) => new Line(host, slot, active, rand));
}
