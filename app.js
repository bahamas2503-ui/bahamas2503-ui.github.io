(() => {
  'use strict';
  const entry = document.querySelector('#entry');
  const portfolio = document.querySelector('#portfolio');
  const receipt = document.querySelector('#receipt');
  const printButton = document.querySelector('#print-button');
  const works = document.querySelector('#works');
  const title = document.querySelector('#portfolio-title');
  const sections = new Map(
    [...receipt.querySelectorAll('#portfolio-title, #services, #works, .case[id], #contacts')]
      .map(section => ['#' + section.id, section])
  );
  const services = [...receipt.querySelectorAll('#services details')];
  const disclosures = new Map();
  for (const section of sections.values()) {
    if (section.matches('.case')) disclosures.set(section, section.querySelector('details'));
  }
  const status = document.querySelector('#status');
  const toggles = [...document.querySelectorAll('.sound-toggle')];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const feedback = document.querySelector('#print-feedback');
  const feedMs = 400;
  const pauseMs = 260;
  const secondFeed = feedMs + pauseMs;
  const bellStart = secondFeed + feedMs + pauseMs;
  const bellMs = 1300;
  const tugMs = 140;
  const releaseMs = bellStart + tugMs + 60;
  const settleMs = 300;
  const printDuration = releaseMs + settleMs;
  let printAnimations = [];
  let stage;
  let sound = false;
  let audioContext;
  let source;
  let audioRun = 0;

  try { sound = localStorage.getItem('portfolio-print-sound') === 'on'; } catch {}

  function setStage(value) {
    stage = value;
    document.body.dataset.stage = value;
    entry.hidden = stage !== 'start';
    portfolio.hidden = stage === 'start';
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

  function renderMotor(samples, sampleRate) {
    let motorPhase = 0;
    let paperNoise = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / sampleRate;
      const remaining = (samples.length - i) / sampleRate;
      const envelope = Math.min(1, t / .008, remaining / .018);
      const speed = 155 + 55 * Math.min(1, t / .03);
      motorPhase += 2 * Math.PI * speed / sampleRate;
      const motor = Math.sin(motorPhase) * .055 + Math.sin(motorPhase * 3) * .018;
      const noise = Math.random() * 2 - 1;
      paperNoise = paperNoise * .68 + noise * .32;
      const teeth = Math.exp(-((t * 95) % 1) * 15) * noise * .085;
      const startClick = Math.exp(-t * 500) * noise * .15;
      const stopClick = remaining < .01 ? Math.exp((remaining - .01) * 600) * noise * .09 : 0;
      samples[i] = envelope * (motor + paperNoise * .07 + teeth) + startClick + stopClick;
    }
  }

  function renderBell(samples, sampleRate) {
    let slideNoise = 0;
    for (let i = 0; i < samples.length; i++) {
      const t = i / sampleRate;
      const phase = 2 * Math.PI * t;
      const bell = Math.sin(phase * 1370) * .14 * Math.exp(-4.6 * t)
        + Math.sin(phase * 2760) * .06 * Math.exp(-7 * t)
        + Math.sin(phase * 3620) * .035 * Math.exp(-11 * t);
      const noise = Math.random() * 2 - 1;
      slideNoise = slideNoise * .76 + noise * .24;
      const latch = Math.exp(-t * 105) * (noise * .2 + Math.sin(phase * 240) * .12);
      const slide = Math.min(1, t / .015) * Math.exp(-t * 16) * slideNoise * .26;
      const fade = Math.min(1, t / .0015, (samples.length - i) / (sampleRate * .02));
      samples[i] = (bell + latch + slide) * fade;
    }
  }

  async function playSound(feed) {
    stopSound();
    if (!sound || document.hidden) return;
    const run = audioRun;
    const bellDeadline = performance.now() + bellMs;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      audioContext ??= new AudioContext();
      await audioContext.resume();
      if (run !== audioRun || document.hidden) return;
      if (feed && (stage !== 'printing' || feed.playState === 'finished')) return;
      if (!feed && performance.now() >= bellDeadline) return;
      const rate = audioContext.sampleRate;
      const sample = ms => Math.round(rate * ms / 1000);
      const ringAt = feed ? bellStart : 0;
      const buffer = audioContext.createBuffer(1, sample(ringAt + bellMs), rate);
      const samples = buffer.getChannelData(0);
      if (feed) {
        renderMotor(samples.subarray(0, sample(feedMs)), rate);
        renderMotor(samples.subarray(sample(secondFeed), sample(secondFeed + feedMs)), rate);
      }
      renderBell(samples.subarray(sample(ringAt)), rate);
      const elapsedMs = feed && !feed.pending ? feed.currentTime : 0;
      if (elapsedMs == null || elapsedMs >= printDuration) return;
      const node = audioContext.createBufferSource();
      node.buffer = buffer;
      node.connect(audioContext.destination);
      source = node;
      node.onended = () => {
        node.disconnect();
        if (source === node) source = null;
      };
      node.start(0, elapsedMs / 1000);
    } catch {
      if (run === audioRun) stopSound();
    }
  }

  function animateCaption(element, delay, duration) {
    return element.animate([
      { opacity: 0, transform: 'translateY(5px) rotate(-5deg)' },
      { opacity: 1, transform: 'translateY(0) rotate(-5deg)', offset: Math.min(.12, 50 / duration) },
      { opacity: 1, offset: .68 },
      { opacity: 0, transform: 'translateY(-8px) rotate(-3deg)' }
    ], { delay, duration });
  }

  function finishPrint() {
    if (stage !== 'printing') return;
    setStage('viewing');
    status.textContent = 'Портфолио открыто.';
  }

  function stopEffects() {
    for (const animation of printAnimations) {
      animation.onfinish = null;
      animation.cancel();
    }
    printAnimations = [];
    feedback.hidden = true;
    stopSound();
    finishPrint();
  }

  function printPortfolio() {
    if (stage !== 'start') return;
    rememberSection(title);
    setStage('printing');
    focusSection(title);
    if (reducedMotion.matches || !receipt.animate || document.hidden) {
      finishPrint();
      void playSound();
      return;
    }

    const top = receipt.getBoundingClientRect().top;
    const start = window.innerHeight - top + 6;
    const halfway = Math.round(window.innerHeight / 2 - top);
    const tug = Math.min(34, Math.round(window.innerHeight * .045));
    const drive = 'cubic-bezier(.16, .04, .84, .99)';
    const positions = [
      [0, start, drive],
      [feedMs, halfway],
      [secondFeed, halfway, drive],
      [secondFeed + feedMs, 0],
      [bellStart, 0, 'cubic-bezier(.18, .8, .3, 1)'],
      [bellStart + tugMs, -tug],
      [releaseMs, -tug, 'cubic-bezier(.45, 0, .28, 1)'],
      [printDuration, 0]
    ];
    const feed = receipt.animate(positions.map(([time, y, easing = 'linear']) => ({
      offset: time / printDuration,
      transform: `translateY(${y}px)`,
      easing
    })), printDuration);
    feedback.hidden = false;
    const [first, second, bell] = feedback.children;
    const firstCaption = animateCaption(first, 0, feedMs);
    const secondCaption = animateCaption(second, secondFeed, feedMs);
    const bellCaption = animateCaption(bell, bellStart, bellMs);
    printAnimations = [feed, firstCaption, secondCaption, bellCaption];
    feed.onfinish = finishPrint;
    bellCaption.onfinish = () => {
      feedback.hidden = true;
      printAnimations = [];
    };
    void playSound(feed);
  }

  function rememberSection(target, replace = false) {
    const hash = '#' + target.id;
    const open = [];
    for (const [section, detail] of disclosures) {
      if (detail.open) open.push(section.id);
    }
    const state = { open, services: services.map(detail => detail.open) };
    if (replace) history.replaceState(state, '', hash);
    else history.pushState(state, '', hash);
  }

  function focusSection(target, behavior = 'instant') {
    const control = disclosures.get(target)?.querySelector('summary') || target;
    control.focus({ preventScroll: true });
    const anchor = target === title ? receipt : target;
    anchor.scrollIntoView({ block: 'start', behavior });
  }

  function showSection(target, behavior = 'instant') {
    setStage('viewing');
    const detail = disclosures.get(target);
    if (detail) detail.open = true;
    rememberSection(target, location.hash === '#' + target.id);
    focusSection(target, behavior);
  }

  function restoreLocation() {
    stopEffects();
    status.textContent = '';
    const target = sections.get(location.hash);
    const open = history.state?.open || [];
    services.forEach((detail, index) => {
      detail.open = Boolean(target && history.state?.services?.[index]);
    });
    for (const [section, detail] of disclosures) {
      detail.open = Boolean(target && open.includes(section.id));
    }
    if (target) {
      showSection(target);
    } else {
      const returning = stage === 'viewing';
      setStage('start');
      if (returning) printButton.focus();
    }
  }

  for (const toggle of toggles) {
    toggle.addEventListener('click', () => {
      sound = !sound;
      syncSound();
      try { localStorage.setItem('portfolio-print-sound', sound ? 'on' : 'off'); } catch {}
      if (!sound) stopSound();
    });
  }

  printButton.addEventListener('click', printPortfolio);
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href^="#"]');
    const target = sections.get(link?.hash);
    if (!target) return;
    event.preventDefault();
    stopEffects();
    const smooth = link.matches('.availability') && event.detail > 0 && !reducedMotion.matches;
    showSection(target, smooth ? 'smooth' : 'instant');
  });

  // Services share one anchor. Save their state without adding history entries.
  services.forEach((detail, index) => {
    detail.addEventListener('toggle', () => {
      if (stage === 'start' || detail.open === history.state?.services?.[index]) return;
      history.replaceState({ ...history.state, services: services.map(row => row.open) }, '');
    });
  });

  for (const [section, detail] of disclosures) {
    detail.addEventListener('toggle', () => {
      // Opening details during history restoration also fires asynchronous toggle events.
      if (stage === 'start' || detail.open === history.state?.open?.includes(section.id)) return;
      const current = sections.get(location.hash);
      if (detail.open) rememberSection(section);
      else rememberSection(current === section ? works : current || works);
    });
  }

  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) stopEffects();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopEffects();
  });
  window.addEventListener('pagehide', stopEffects);

  syncSound();
  history.scrollRestoration = 'manual';
  restoreLocation();
  window.addEventListener('popstate', restoreLocation);
  window.addEventListener('hashchange', event => {
    if (event.newURL !== location.href) return;
    if (!history.state) return restoreLocation();
    const target = sections.get(location.hash);
    if (target) focusSection(target);
  });

  // Native fragment scrolling on load can override the position and focus set above.
  const initialSection = sections.get(location.hash);
  if (initialSection) {
    const pending = new AbortController();
    const cancel = () => pending.abort();
    for (const event of ['pointerdown', 'keydown', 'click', 'hashchange']) {
      window.addEventListener(event, cancel, { signal: pending.signal });
    }
    window.addEventListener('load', () => requestAnimationFrame(() => {
      if (pending.signal.aborted) return;
      cancel();
      if (sections.get(location.hash) === initialSection) focusSection(initialSection);
    }), { once: true, signal: pending.signal });
  }
})();
