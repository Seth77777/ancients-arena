// ============================================================
// EFFETS SONORES — synthétisés (Web Audio), aucun fichier nécessaire
// ============================================================
// SFX.play('ban' | 'pick' | 'whoosh' | 'phase' | 'tick' | 'hero' | 'round' | 'victory')
// Le volume suit le réglage du bouton son (window.Music.settings : volume + coupure).
(() => {
  let ctx = null;
  let noiseBuf = null;

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      // 1 s de bruit blanc réutilisable
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }
  // débloquer le contexte audio dès la 1re interaction
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, () => audio(), { capture: true, once: true }));

  const level = () => {
    const s = window.Music && window.Music.settings;
    if (!s) return 0.5;
    return s.muted ? 0 : s.volume;
  };

  // Enveloppe : montée rapide puis décroissance exponentielle
  function env(g, t, peak, attack, decay) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }
  function osc(ac, out, type, f0, f1, t, dur, peak, attack = 0.005) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, peak, attack, dur);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + attack + dur + 0.05);
  }
  function noise(ac, out, t, dur, peak, filterType, f0, f1, q = 1, attack = 0.005) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true;
    f.type = filterType; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, peak, attack, dur);
    s.connect(f).connect(g).connect(out);
    s.start(t); s.stop(t + attack + dur + 0.05);
  }

  const SOUNDS = {
    // Bannissement : coup sourd + entaille métallique
    ban(ac, out, t) {
      osc(ac, out, 'sine', 140, 38, t, 0.45, 0.9);
      osc(ac, out, 'triangle', 90, 45, t, 0.25, 0.35);
      noise(ac, out, t, 0.22, 0.55, 'bandpass', 3200, 900, 1.2);
      noise(ac, out, t, 0.5, 0.25, 'lowpass', 400, 120, 0.7);
    },
    // Sélection : carillon lumineux (deux notes)
    pick(ac, out, t) {
      [[880, 0], [1318.5, 0.07], [1760, 0.14]].forEach(([f, dt]) => {
        osc(ac, out, 'sine', f, f, t + dt, 0.9, 0.28, 0.004);
        osc(ac, out, 'triangle', f * 2, f * 2, t + dt, 0.35, 0.06, 0.004);
      });
    },
    // Changement de tour : souffle qui balaie
    whoosh(ac, out, t) {
      noise(ac, out, t, 0.42, 0.35, 'bandpass', 260, 2400, 1.6, 0.12);
    },
    // Changement de phase : gong grave
    phase(ac, out, t) {
      [[65, 0.7], [131, 0.35], [197, 0.18], [263, 0.12], [349, 0.06]].forEach(([f, a]) =>
        osc(ac, out, 'sine', f, f * 0.985, t, 2.6, a, 0.01));
      noise(ac, out, t, 0.6, 0.18, 'lowpass', 900, 150, 0.8, 0.01);
    },
    // Survol : petit tic discret
    tick(ac, out, t) {
      osc(ac, out, 'square', 2200, 1800, t, 0.025, 0.05, 0.001);
    },
    // En jeu — changement de héros : double carillon court + léger souffle
    hero(ac, out, t) {
      [[659.3, 0], [987.8, 0.09]].forEach(([f, dt]) => {
        osc(ac, out, 'sine', f, f, t + dt, 0.55, 0.22, 0.004);
        osc(ac, out, 'triangle', f * 2, f * 2, t + dt, 0.18, 0.04, 0.004);
      });
      noise(ac, out, t, 0.25, 0.08, 'bandpass', 1800, 4200, 1.4, 0.04);
    },
    // En jeu — nouveau tour : appel de cor (2 notes) + coup de tambour
    round(ac, out, t) {
      const horn = (f, start, dur, peak) => {
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass'; lp.Q.value = 2;
        lp.frequency.setValueAtTime(500, t + start);
        lp.frequency.linearRampToValueAtTime(1600, t + start + 0.12);
        lp.frequency.exponentialRampToValueAtTime(700, t + start + dur);
        lp.connect(out);
        osc(ac, lp, 'sawtooth', f * 0.985, f, t + start, dur, peak, 0.05);
        osc(ac, lp, 'sawtooth', f * 1.004, f * 1.004, t + start, dur, peak * 0.6, 0.05);
      };
      horn(146.8, 0, 0.32, 0.2);       // ré
      horn(220, 0.3, 0.75, 0.24);      // la (quinte)
      osc(ac, out, 'sine', 110, 42, t, 0.4, 0.7);       // tambour
      noise(ac, out, t, 0.18, 0.25, 'lowpass', 600, 150, 0.8);
    },
    // Fin de partie : fanfare montante (do-mi-sol-do) + accord tenu + cymbale
    victory(ac, out, t) {
      const brass = (f, start, dur, peak) => {
        const lp = ac.createBiquadFilter();
        lp.type = 'lowpass'; lp.Q.value = 1.5;
        lp.frequency.setValueAtTime(700, t + start);
        lp.frequency.linearRampToValueAtTime(2400, t + start + 0.1);
        lp.frequency.exponentialRampToValueAtTime(900, t + start + dur);
        lp.connect(out);
        osc(ac, lp, 'sawtooth', f, f, t + start, dur, peak, 0.03);
        osc(ac, lp, 'sawtooth', f * 1.005, f * 1.005, t + start, dur, peak * 0.5, 0.03);
      };
      brass(261.6, 0,    0.16, 0.14);
      brass(329.6, 0.15, 0.16, 0.14);
      brass(392,   0.3,  0.16, 0.15);
      [523.3, 659.3, 784].forEach(f => brass(f, 0.45, 1.5, 0.1));
      osc(ac, out, 'sine', 98, 40, t + 0.45, 0.6, 0.6);                       // timbale
      noise(ac, out, t + 0.45, 1.4, 0.12, 'highpass', 5000, 7000, 0.6, 0.01); // cymbale
    },
  };

  let lastTick = 0;
  function play(name) {
    const vol = level();
    if (vol <= 0 || !SOUNDS[name]) return;
    if (name === 'tick') {             // anti-crépitement au survol rapide
      const now = performance.now();
      if (now - lastTick < 60) return;
      lastTick = now;
    }
    const ac = audio();
    if (!ac || ac.state !== 'running') return;
    const out = ac.createGain();
    out.gain.value = vol * 0.9;
    out.connect(ac.destination);
    SOUNDS[name](ac, out, ac.currentTime + 0.005);
    setTimeout(() => out.disconnect(), 3500);
  }

  window.SFX = { play };
})();
