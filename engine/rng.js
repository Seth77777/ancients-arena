// ============================================================
// RNG À GRAINE — mulberry32
// État = un seul entier 32 bits : clonage et sérialisation triviaux, et une partie est
// rejouable à l'identique à partir de (graine, liste d'actions).
// ============================================================

export class Rng {
  /** @param {number} seed entier 32 bits */
  constructor(seed = 0) {
    this.state = seed >>> 0;
  }

  /** Flottant uniforme dans [0, 1) — remplaçant direct de Math.random(). */
  next() {
    let t = (this.state = (this.state + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Entier uniforme dans [0, n). */
  int(n) {
    return Math.floor(this.next() * n);
  }

  clone() {
    const r = new Rng(0);
    r.state = this.state;
    return r;
  }
}
