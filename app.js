(() => {
  'use strict';
  const entry = document.querySelector('#entry');
  const portfolio = document.querySelector('#portfolio');
  const receipt = document.querySelector('#receipt');
  const printButton = document.querySelector('#print-button');
  const works = document.querySelector('#works');
  const title = document.querySelector('#portfolio-title');
  const details = [...receipt.querySelectorAll('details[id]')];
  const sections = new Map([title, works, document.querySelector('#contacts'), ...details]
    .map(section => ['#' + section.id, section]));
  const status = document.querySelector('#status');
  const toggles = [...document.querySelectorAll('.sound-toggle')];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const feedback = document.querySelector('#print-feedback');
  const sfx = feedback.querySelector('.print-sfx');
  const showAll = document.querySelector('#show-all');
  const printHint = document.querySelector('#print-hint');
  const initialHint = printHint.textContent;
  let feedbackTimer;
  let sfxAnimation;
  const viewport = document.querySelector('#tape-viewport');
  let restoreFocus = false;
  let completeAfterStep = false;
  let sound = false;
  let stage = 'start';
  let audioContext;
  let source;
  let introTimer;
  let audioRun = 0;
  let stepFrame = null;
  let queuedDirection = 0;
  let lastStepTime = -Infinity;
  let wheelDelta = 0;
  let lastWheelTime = 0;
  let touchY = null;
  let touchX = null;

  try { sound = localStorage.getItem('portfolio-print-sound') === 'on'; } catch {}

  function setStage(value) {
    stage = value;
    document.body.dataset.stage = value;
    if (value === 'printing' || value === 'feeding') feedback.hidden = reducedMotion.matches;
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

  function updateViewport() {
    viewport.style.setProperty('--feedback-height', `${feedback.hidden ? 0 : feedback.offsetHeight}px`);
  }
  new ResizeObserver(updateViewport).observe(feedback);

  function hideFeedback() {
    sfxAnimation?.cancel();
    feedback.hidden = true;
    updateViewport();
  }

  function showEffect(text) {
    if (reducedMotion.matches) return;
    sfx.textContent = text;
    sfxAnimation?.cancel();
    sfxAnimation = sfx.animate([
      { opacity: 0, transform: 'translateY(5px) rotate(-5deg)' },
      { opacity: 1, transform: 'translateY(0) rotate(-5deg)', offset: .15 },
      { opacity: 1, offset: .55 },
      { opacity: 0, transform: 'translateY(-8px) rotate(-3deg)' }
    ], { duration: text === 'ДЗИНЬ!' ? 1500 : 650, fill: 'forwards' });
  }

  function interruptStep() {
    if (completeAfterStep) releaseScroll(true);
    else stopStep();
  }

  showAll.addEventListener('click', () => {
    if (!isStepped() || completeAfterStep) return;
    restoreFocus = document.activeElement === showAll;
    finishIntro();
    if (!isStepped()) return;
    stopStep();
    completeAfterStep = true;
    showAll.disabled = true;
    step(1);
  });

  function stopStep() {
    if (stepFrame !== null) cancelAnimationFrame(stepFrame);
    stepFrame = null;
    queuedDirection = 0;
    lastStepTime = -Infinity;
    wheelDelta = 0;
    stopSound();
  }

  function resetPrinting() {
    clearTimeout(introTimer);
    clearTimeout(feedbackTimer);
    completeAfterStep = false;
    restoreFocus = false;
    stopStep();
    hideFeedback();
    feedback.classList.remove('is-complete');
    printHint.textContent = initialHint;
    showAll.hidden = false;
    showAll.disabled = false;
  }

  function releaseScroll(completed = false) {
    const wasActive = stage === 'printing' || stage === 'feeding';
    const focusTitle = restoreFocus || document.activeElement === showAll;
    resetPrinting();
    setStage('viewing');
    if (focusTitle) title.focus({ preventScroll: true });
    if (completed && wasActive && !reducedMotion.matches) {
      feedback.hidden = false;
      feedback.classList.add('is-complete');
      printHint.textContent = 'Готово — дальше свободная прокрутка';
      showAll.hidden = true;
      showEffect('ДЗИНЬ!');
      feedbackTimer = setTimeout(hideFeedback, 1600);
      if (sound) void playCompletionSound();
    }
    updateViewport();
    status.textContent = 'Лента открыта полностью. Доступна обычная прокрутка.';
  }

  function checkEnd() {
    if (stage !== 'feeding' || stepFrame !== null) return;
    if (receipt.getBoundingClientRect().bottom <= viewport.getBoundingClientRect().bottom - 8) releaseScroll(true);
  }

  function step(direction) {
    if (stage === 'printing' || stepFrame !== null) {
      queuedDirection = direction;
      return;
    }
    if (stage !== 'feeding' || reducedMotion.matches) return;
    const from = viewport.scrollTop;
    const started = performance.now();
    // A queued step starts about 165 ms after the previous one.
    const rapid = Math.max(0, 1 - (started - lastStepTime) / 400);
    lastStepTime = started;
    const amount = Math.round(window.innerHeight * Math.min(.36, .21 + .25 * rapid));
    const max = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    const to = Math.max(0, Math.min(max, from + direction * amount));
    if (Math.abs(to - from) < 1) { if (completeAfterStep) releaseScroll(true); else checkEnd(); return; }
    let lastTick = 0;
    showEffect('Бжжж-бжж…');
    if (sound) void playPrintSound(.16);
    const advance = (now) => {
      const tick = Math.min(3, Math.floor((now - started) / 55));
      if (tick !== lastTick) {
        viewport.scrollTo({ top: from + (to - from) * tick / 3, behavior: 'instant' });
        lastTick = tick;
      }
      if (tick < 3) {
        stepFrame = requestAnimationFrame(advance);
        return;
      }
      stepFrame = null;
      stopSound();
      if (completeAfterStep) { releaseScroll(true); return; }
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

  printButton.addEventListener('click', (event) => {
    if (stage !== 'start') return;
    rememberSection(title);
    printButton.disabled = true;
    portfolio.style.setProperty('--tape-start', reducedMotion.matches ? '110px' : `${Math.round(window.innerHeight / 2)}px`);
    entry.hidden = true;
    portfolio.hidden = false;
    setStage('printing');
    updateViewport();
    viewport.scrollTo({ top: 0, behavior: 'instant' });
    if (event.detail === 0 && !reducedMotion.matches) showAll.focus({ preventScroll: true });
    else title.focus({ preventScroll: true });
    if (reducedMotion.matches) { releaseScroll(); return; }
    showEffect('Бжжж-бжж…');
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
  window.addEventListener('touchcancel', () => { touchY = null; touchX = null; interruptStep(); }, { passive: true });

  document.addEventListener('keydown', (event) => {
    if (!isStepped() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (event.key === ' ' && event.target.closest('button, summary, a')) return;
    if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End', ' '].includes(event.key)) {
      // Keep the browser's native distance and default keyboard action.
      releaseScroll();
      if (!viewport.contains(document.activeElement)) viewport.focus({ preventScroll: true });
    }
  });

  function rememberSection(target, { detailsChanged = false } = {}) {
    if (!target) return;
    const hash = '#' + target.id;
    const open = details.filter(detail => detail.open).map(detail => detail.id);
    if (hash === location.hash && !detailsChanged) history.replaceState({ open }, '');
    else history.pushState({ open }, '', hash);
  }

  function focusSection(target) {
    const control = target.querySelector(':scope > summary') || target;
    control.focus({ preventScroll: true });
    // The title sits below the Telegram link at the top of the paper.
    const anchor = target === title ? receipt : target;
    anchor.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  function showSection(target) {
    entry.hidden = true;
    portfolio.hidden = false;
    setStage('viewing');
    if (target instanceof HTMLDetailsElement) target.open = true;
    focusSection(target);
  }

  function restoreLocation() {
    resetPrinting();
    portfolio.style.removeProperty('--tape-start');
    status.textContent = '';
    const target = sections.get(location.hash);
    const open = history.state?.open || [];
    for (const detail of details) detail.open = Boolean(target && open.includes(detail.id));
    if (target) {
      showSection(target);
      rememberSection(target);
    } else {
      const returning = stage !== 'start';
      portfolio.hidden = true;
      entry.hidden = false;
      printButton.disabled = false;
      setStage('start');
      if (returning) printButton.focus();
    }
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    const target = sections.get(link?.hash);
    if (!target) return;
    event.preventDefault();
    if (isStepped()) releaseScroll(true);
    showSection(target);
    rememberSection(target);
  });
  viewport.addEventListener('scroll', checkEnd, { passive: true });
  window.addEventListener('resize', () => { interruptStep(); updateViewport(); checkEnd(); }, { passive: true });
  for (const detail of details) {
    detail.addEventListener('toggle', () => {
      // Restoring an entry also dispatches asynchronous native toggle events.
      if (stage === 'start' || detail.open === history.state?.open?.includes(detail.id)) return;
      const isCase = detail.classList.contains('case');
      if (isStepped() && detail.open && isCase) releaseScroll(true);
      else checkEnd();
      let target = detail;
      if (!detail.open) {
        target = sections.get(location.hash);
        if (target === detail) target = isCase ? works : title;
      }
      rememberSection(target, { detailsChanged: true });
    });
  }
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches && stage !== 'start') releaseScroll();
  });
  window.addEventListener('pagehide', () => { finishIntro(); interruptStep(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) interruptStep();
  });

  syncSound();
  history.scrollRestoration = 'manual';
  restoreLocation();
  window.addEventListener('popstate', restoreLocation);
  window.addEventListener('hashchange', (event) => {
    if (event.newURL !== location.href) return;
    if (!history.state) return restoreLocation();
    // Native fragment scrolling can override the position and focus set by popstate.
    const target = sections.get(location.hash);
    if (target && stage === 'viewing') focusSection(target);
  });
  // Native fragment navigation can blur the summary or scroll past Telegram.
  const initialSection = sections.get(location.hash);
  if (initialSection) {
    const pending = new AbortController();
    const cancel = () => pending.abort();
    for (const event of ['pointerdown', 'keydown', 'wheel', 'click', 'hashchange']) {
      window.addEventListener(event, cancel, { passive: true, signal: pending.signal });
    }
    window.addEventListener('load', () => requestAnimationFrame(() => {
      if (pending.signal.aborted) return;
      cancel();
      if (stage !== 'viewing' || sections.get(location.hash) !== initialSection) return;
      if (document.activeElement === document.body || document.activeElement === initialSection) {
        focusSection(initialSection);
      }
    }), { once: true, signal: pending.signal });
  }
})();
