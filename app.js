(() => {
  'use strict';
  const entry = document.querySelector('#entry');
  const portfolio = document.querySelector('#portfolio');
  const receipt = document.querySelector('#receipt');
  const printButton = document.querySelector('#print-button');
  const title = document.querySelector('#portfolio-title');
  const status = document.querySelector('#status');
  const toggles = [...document.querySelectorAll('.sound-toggle')];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let sound = false;
  let stage = 'start';
  let audioContext;
  let source;
  let introTimer;
  let audioRun = 0;
  let stepFrame = null;
  let queuedDirection = 0;
  let wheelDelta = 0;
  let lastWheelTime = 0;
  let touchY = null;
  let touchX = null;

  try { sound = localStorage.getItem('portfolio-print-sound') === 'on'; } catch {}

  function setStage(value) {
    stage = value;
    document.body.dataset.stage = value;
  }

  function syncSound() {
    for (const toggle of toggles) {
      toggle.setAttribute('aria-checked', String(sound));
      toggle.querySelector('[data-sound-label]').textContent = sound ? 'вкл.' : 'выкл.';
    }
  }

  function stopSound() {
    audioRun++;
    if (source) {
      try { source.stop(); } catch {}
      source.disconnect();
      source = null;
    }
  }

  async function playPrintSound(duration) {
    stopSound();
    const run = audioRun;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext || !sound || reducedMotion.matches) return;
      audioContext ??= new AudioContext();
      await audioContext.resume();
      if (run !== audioRun || !sound || !['printing', 'feeding'].includes(stage) || reducedMotion.matches) return;
      const buffer = audioContext.createBuffer(1, Math.ceil(audioContext.sampleRate * duration), audioContext.sampleRate);
      const samples = buffer.getChannelData(0);
      let motorPhase = 0;
      let paperNoise = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / audioContext.sampleRate;
        const cycle = t % .17;
        const active = cycle < .135;
        const attack = Math.min(1, cycle / .008);
        const release = Math.min(1, Math.max(0, (.14 - cycle) / .018));
        const envelope = active ? attack * release : 0;
        const endFade = Math.min(1, (duration - t) / .012);
        const speed = 155 + 55 * Math.min(1, cycle / .03);
        motorPhase += 2 * Math.PI * speed / audioContext.sampleRate;
        const motor = Math.sin(motorPhase) * .055 + Math.sin(motorPhase * 3) * .018;
        const noise = Math.random() * 2 - 1;
        paperNoise = paperNoise * .68 + noise * .32;
        const teeth = Math.exp(-((t * 95) % 1) * 15) * noise * .085;
        const startClick = Math.exp(-cycle * 500) * noise * .15;
        const stopClick = cycle > .128 ? Math.exp(-(cycle - .128) * 600) * noise * .09 : 0;
        samples[i] = (envelope * (motor + paperNoise * .07 + teeth) + startClick + stopClick) * endFade;
      }
      const node = audioContext.createBufferSource();
      const filter = audioContext.createBiquadFilter();
      node.buffer = buffer;
      filter.type = 'lowpass';
      filter.frequency.value = 4600;
      filter.Q.value = .5;
      node.connect(filter);
      filter.connect(audioContext.destination);
      source = node;
      node.onended = () => {
        node.disconnect();
        filter.disconnect();
        if (source === node) source = null;
      };
      node.start();
    } catch { stopSound(); }
  }

  // Cash drawer release: latch, spring-driven slide, and end stop.
  async function playCompletionSound() {
    stopSound();
    const run = audioRun;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext || !sound || reducedMotion.matches || document.hidden) return;
      audioContext ??= new AudioContext();
      await audioContext.resume();
      if (run !== audioRun || !sound || reducedMotion.matches || document.hidden || stage !== 'viewing') return;
      const duration = .62;
      const buffer = audioContext.createBuffer(1, Math.ceil(audioContext.sampleRate * duration), audioContext.sampleRate);
      const samples = buffer.getChannelData(0);
      let slideNoise = 0;
      for (let i = 0; i < samples.length; i++) {
        const t = i / audioContext.sampleRate;
        const noise = Math.random() * 2 - 1;
        slideNoise = slideNoise * .76 + noise * .24;
        const latch = Math.exp(-t * 95) * (noise * .20 + Math.sin(2 * Math.PI * 1850 * t) * .08);
        const slideTime = Math.max(0, t - .035);
        const slideEnvelope = t > .035 && t < .43
          ? Math.min(1, slideTime / .025) * Math.min(1, (.43 - t) / .06) : 0;
        const rattle = Math.pow(Math.max(0, Math.sin(2 * Math.PI * (38 * t - 15 * t * t))), 10);
        const slide = slideEnvelope * (slideNoise * .24 + rattle * noise * .09);
        const hitTime = t - .43;
        const stop = hitTime >= 0 ? Math.exp(-hitTime * 38) * (
          Math.sin(2 * Math.PI * 170 * hitTime) * .18 +
          Math.sin(2 * Math.PI * 730 * hitTime) * .055 + noise * .065
        ) : 0;
        const fade = Math.min(1, t / .0015, (duration - t) / .02);
        samples[i] = (latch + slide + stop) * fade;
      }
      const node = audioContext.createBufferSource();
      node.buffer = buffer;
      node.connect(audioContext.destination);
      source = node;
      node.onended = () => {
        node.disconnect();
        if (source === node) source = null;
      };
      node.start();
    } catch { stopSound(); }
  }

  function stopStep() {
    if (stepFrame !== null) cancelAnimationFrame(stepFrame);
    stepFrame = null;
    queuedDirection = 0;
    wheelDelta = 0;
    stopSound();
  }

  function releaseScroll(completed = false) {
    clearTimeout(introTimer);
    stopStep();
    setStage('viewing');
    status.textContent = 'Лента открыта полностью. Доступна обычная прокрутка.';
    if (completed && sound) void playCompletionSound();
  }

  function checkEnd() {
    if (stage !== 'feeding' || stepFrame !== null) return;
    if (receipt.getBoundingClientRect().bottom <= window.innerHeight - 8) releaseScroll(true);
  }

  function step(direction) {
    if (stage === 'printing' || stepFrame !== null) {
      queuedDirection = direction;
      return;
    }
    if (stage !== 'feeding' || reducedMotion.matches) return;
    const from = window.scrollY;
    const amount = Math.round(Math.min(128, Math.max(80, window.innerHeight * .14)));
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const to = Math.max(0, Math.min(max, from + direction * amount));
    if (Math.abs(to - from) < 1) { checkEnd(); return; }
    const started = performance.now();
    let lastTick = 0;
    if (sound) void playPrintSound(.16);
    const advance = (now) => {
      const tick = Math.min(3, Math.floor((now - started) / 55));
      if (tick !== lastTick) {
        window.scrollTo({ top: from + (to - from) * tick / 3, behavior: 'instant' });
        lastTick = tick;
      }
      if (tick < 3) {
        stepFrame = requestAnimationFrame(advance);
        return;
      }
      stepFrame = null;
      stopSound();
      checkEnd();
      const next = queuedDirection;
      queuedDirection = 0;
      if (next && stage === 'feeding') step(next);
    };
    stepFrame = requestAnimationFrame(advance);
  }

  function finishIntro() {
    clearTimeout(introTimer);
    if (stage !== 'printing') return;
    stopSound();
    if (reducedMotion.matches) { releaseScroll(); return; }
    setStage('feeding');
    status.textContent = 'Лента открыта. Прокрутите вниз, чтобы продолжить печать.';
    const direction = queuedDirection;
    queuedDirection = 0;
    checkEnd();
    if (direction) step(direction);
  }

  function isStepped() {
    return !reducedMotion.matches && (stage === 'feeding' || stage === 'printing');
  }

  for (const toggle of toggles) {
    toggle.addEventListener('click', () => {
      sound = !sound;
      syncSound();
      try { localStorage.setItem('portfolio-print-sound', sound ? 'on' : 'off'); } catch {}
      if (!sound) stopSound();
    });
  }

  printButton.addEventListener('click', () => {
    if (stage !== 'start') return;
    printButton.disabled = true;
    portfolio.style.setProperty('--tape-start', reducedMotion.matches ? '110px' : `${Math.round(window.innerHeight / 2)}px`);
    entry.hidden = true;
    portfolio.hidden = false;
    setStage('printing');
    window.scrollTo({ top: 0, behavior: 'instant' });
    title.focus({ preventScroll: true });
    if (reducedMotion.matches) { releaseScroll(); return; }
    if (sound) void playPrintSound(1.02);
    introTimer = window.setTimeout(finishIntro, 1050);
  });

  window.addEventListener('wheel', (event) => {
    if (!isStepped() || event.ctrlKey || event.metaKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (!event.deltaY) return;
    event.preventDefault();
    const now = performance.now();
    if (now - lastWheelTime > 180 || Math.sign(event.deltaY) !== Math.sign(wheelDelta)) wheelDelta = 0;
    lastWheelTime = now;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    wheelDelta += event.deltaY * unit;
    if (Math.abs(wheelDelta) >= 18) {
      step(Math.sign(wheelDelta));
      wheelDelta = 0;
    }
  }, { passive: false });

  window.addEventListener('touchstart', (event) => {
    touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
    touchX = event.touches.length === 1 ? event.touches[0].clientX : null;
  }, { passive: true });
  window.addEventListener('touchmove', (event) => {
    if (!isStepped() || touchY === null || event.touches.length !== 1) return;
    const delta = touchY - event.touches[0].clientY;
    const horizontal = touchX - event.touches[0].clientX;
    if (Math.abs(horizontal) > Math.abs(delta)) return;
    event.preventDefault();
    if (Math.abs(delta) >= 22) {
      touchY = event.touches[0].clientY;
      touchX = event.touches[0].clientX;
      step(Math.sign(delta));
    }
  }, { passive: false });
  window.addEventListener('touchend', () => { touchY = null; touchX = null; }, { passive: true });
  window.addEventListener('touchcancel', () => { touchY = null; touchX = null; stopStep(); }, { passive: true });

  document.addEventListener('keydown', (event) => {
    if (!isStepped() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (event.key === ' ' && event.target.closest('button, summary, a')) return;
    const directions = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1, ' ': event.shiftKey ? -1 : 1 };
    if (event.key in directions) {
      event.preventDefault();
      step(directions[event.key]);
    } else if (event.key === 'End') {
      event.preventDefault();
      releaseScroll(true);
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
    } else if (event.key === 'Home') {
      stopStep();
    }
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('a[href^="#"]')) stopStep();
  });
  window.addEventListener('scroll', checkEnd, { passive: true });
  window.addEventListener('resize', () => { stopStep(); checkEnd(); }, { passive: true });
  for (const detail of document.querySelectorAll('details')) detail.addEventListener('toggle', checkEnd);
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && stage !== 'start') releaseScroll();
  });
  window.addEventListener('pagehide', () => { finishIntro(); stopStep(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopStep();
  });

  syncSound();
  entry.hidden = false;
  portfolio.hidden = true;
  setStage('start');
})();
