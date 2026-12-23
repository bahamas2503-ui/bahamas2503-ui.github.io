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
  const feedMs = 400;
  const pauseMs = 260;
  const secondFeed = feedMs + pauseMs;
  const bellStart = secondFeed + feedMs + pauseMs;
  const tugMs = 140;
  const releaseMs = bellStart + tugMs + 60;
  const settleMs = 300;
  const printDuration = releaseMs + settleMs;
  let feed;
  let stage;
  let sound = false;
  const track = new Audio('assets/print.wav?v=2');
  const bell = new Audio('assets/bell.wav?v=2');
  track.preload = bell.preload = 'auto';
  let pendingPrint = 0;

  try { sound = localStorage.getItem('portfolio-print-sound') === 'on'; } catch {}

  const syncPortrait = initPortrait();

  // Marks use the portrait's 180 × 216 drawing grid. Each key is
  // [video frame, x, y, angle, horizontal scale] at 24 fps.
  function initSketches(video) {
    const ink = video.nextElementSibling;
    if (!ink?.matches('.portrait-ink')) return;
    const poses = [];
    function part(name, keys) {
      const element = ink.querySelector('[data-mark="' + name + '"]');
      const transforms = [];
      for (let k = 1; k < keys.length; k++) {
        const a = keys[k - 1], b = keys[k];
        for (let f = a[0]; f <= b[0]; f++) {
          const mix = (i, defaultValue = 0) => {
            const t = (f - a[0]) / (b[0] - a[0]);
            return (a[i] ?? defaultValue) * (1 - t) + (b[i] ?? defaultValue) * t;
          };
          transforms[f] = 'translate(' + mix(1) + ' ' + mix(2) + ') rotate(' + mix(3) + ') scale(' + mix(4, 1) + ' 1)';
        }
      }
      return { element, transforms };
    }

    // Hold each drawing for two frames, with a little pen movement.
    const strokes = ['rotate(-.55 90 76)', 'translate(.4 -.45)', 'rotate(.4 90 76)', 'translate(-.3 .25)'];
    function sketch(name, from, to, ...parts) {
      const layer = ink.querySelector('[data-sketch="' + name + '"]');
      for (let frame = from; frame <= to; frame += 2) {
        const pose = { layer, stroke: strokes[(frame / 2) % strokes.length], parts, frame };
        poses[frame] = poses[frame + 1] = pose;
      }
    }

    sketch('mask', 0, 17, part('cowl', [[0,0,0],[9,-1,0],[17,-4,0]]));
    sketch('ribbon', 18, 45,
      part('band', [[18,-4,0],[30,-5,0],[45,-4,-2]]),
      part('eyes', [[18,82,81],[24,75,81,0,.94],[30,65,81,0,.86],[36,56,81,0,.85],[42,49,81,0,.87],[45,47,81,0,.86]]),
      part('far-eye', [[18,0,0],[24,0,0,0,.97],[30,-1,0,0,.78],[34,-3,0,0,.43],[36,0,0,0,0],[45,0,0,0,0]]),
      part('knot', [[18,-10,10,-4],[24,-1,-6,2],[30,-11,11,-4],[38,-1,-7,2],[45,-10,8,-4]]));
    sketch('crown', 46, 65, part('crown', [[46,105,6,7],[56,104,7,0],[65,97,8,-4]]));
    sketch('angel', 66, 89, part('halo', [[66,94,5,2],[72,90,3],[80,83,5,-1],[89,79,3,2,.95]]));
    sketch('party', 90, 113,
      part('hat', [[90,72,5,-4],[102,67,3,-1],[113,65,2,-7]]),
      part('nose', [[90,150,108],[96,152,112],[102,149,112],[108,141,112],[113,129,114]]));
    sketch('spectacles', 114, 133,
      part('glasses', [[114,122,82,0,.83],[120,111,82,0,.94],[126,101,82],[133,95,82]]),
      part('whiskers', [[114,124,122,0,.76],[120,112,123,0,.95],[126,98,124],[133,92,124]]));
    sketch('mask', 134, 144, part('cowl', [[134,1,0],[144,0,0]]));

    let last, handle;
    function draw(time) {
      const pose = poses[Math.min(144, Math.round(time * 24))];
      if (!pose || pose === last) return;
      if (last?.layer !== pose.layer) {
        last?.layer.classList.remove('active');
        pose.layer.classList.add('active');
      }
      pose.layer.setAttribute('transform', pose.stroke);
      for (const mark of pose.parts) {
        mark.element.setAttribute('transform', mark.transforms[pose.frame]);
      }
      last = pose;
    }
    const useVideoClock = !!video.requestVideoFrameCallback;
    function nextFrame(_, metadata) {
      if (video.paused) return;
      draw(metadata ? metadata.mediaTime : video.currentTime);
      handle = useVideoClock ? video.requestVideoFrameCallback(nextFrame) : requestAnimationFrame(nextFrame);
    }
    function stop() {
      if (handle == null) return;
      if (useVideoClock) video.cancelVideoFrameCallback(handle);
      else cancelAnimationFrame(handle);
      handle = null;
    }
    video.addEventListener('playing', () => { stop(); nextFrame(); });
    video.addEventListener('pause', stop);
    video.addEventListener('seeked', () => draw(video.currentTime));
    video.addEventListener('error', stop);
  }

  function initPortrait() {
    const video = document.querySelector('.portrait video');
    if (!video.canPlayType('video/mp4') || !window.IntersectionObserver) return () => {};

    initSketches(video);
    video.muted = true;
    let visible = false;

    function sync() {
      if (stage !== 'viewing' || !visible || document.hidden || reducedMotion.matches || video.error) {
        video.pause();
        video.classList.remove('has-frame');
        return;
      }
      if (!video.paused) return;
      video.play().catch(() => {
        if (video.paused) video.classList.remove('has-frame');
      });
    }

    video.addEventListener('playing', () => {
      if (!video.paused) video.classList.add('has-frame');
    });
    video.addEventListener('error', sync);
    const observer = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].intersectionRatio >= .25;
      sync();
    }, { threshold: .25 });
    observer.observe(video);
    reducedMotion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pagehide', () => video.pause());
    window.addEventListener('pageshow', sync);
    return sync;
  }

  function setStage(value) {
    stage = value;
    document.body.dataset.stage = value;
    entry.hidden = stage !== 'start';
    portfolio.hidden = stage === 'start';
    syncPortrait();
  }

  function syncSound() {
    for (const toggle of toggles) {
      toggle.setAttribute('aria-checked', String(sound));
      toggle.querySelector('[data-sound-label]').textContent = sound ? 'вкл' : 'выкл';
    }
  }

  function stopSound() {
    cancelAnimationFrame(pendingPrint);
    pendingPrint = 0;
    for (const clip of [track, bell]) {
      clip.pause();
      if (clip.currentTime) clip.currentTime = 0;
    }
  }

  // The media playhead drives both feeds, the pauses and the final tug.
  // Never run an independent animation ahead of a stalled audio stream.
  function playPrint() {
    let last = 0;
    let advanced = performance.now();
    let failed = false;
    track.play().catch(() => { failed = true; });
    function tick() {
      const ms = track.currentTime * 1000;
      const now = performance.now();
      if (ms > last) {
        advanced = now;
        last = ms;
      }
      if (failed || track.error || now - advanced > 1800) {
        stopSound();
        if (stage === 'start') showPrint(true);
        else feed.play();
        return;
      }
      if (ms > 0) {
        if (stage === 'start') {
          showPrint(true);
          feed.pause();
        }
        feed.currentTime = Math.min(printDuration, ms);
        if (ms >= printDuration) {
          pendingPrint = 0;
          feed.finish();
          return;
        }
      }
      pendingPrint = requestAnimationFrame(tick);
    }
    pendingPrint = requestAnimationFrame(tick);
  }

  function finishPrint() {
    if (stage !== 'printing') return;
    setStage('viewing');
    status.textContent = 'Портфолио открыто.';
  }

  function stopEffects() {
    if (feed) {
      feed.onfinish = null;
      feed.cancel();
      feed = null;
    }
    stopSound();
    finishPrint();
  }

  function printPortfolio(event) {
    if (stage !== 'start' || pendingPrint) return;
    const animate = event.detail > 0 && !reducedMotion.matches && !!receipt.animate && !document.hidden;
    stopSound();
    if (sound && animate) return playPrint();
    if (sound && !document.hidden) bell.play().catch(() => {});
    showPrint(animate);
  }

  function showPrint(animate) {
    rememberSection(title);
    setStage('printing');
    focusSection(title);
    if (!animate) {
      finishPrint();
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
    feed = receipt.animate(positions.map(([time, y, easing = 'linear']) => ({
      offset: time / printDuration,
      transform: `translateY(${y}px)`,
      easing
    })), { duration: printDuration, fill: 'backwards' });
    feed.onfinish = finishPrint;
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
      if (!sound) {
        const waiting = pendingPrint;
        stopSound();
        if (waiting && stage === 'start') showPrint(true);
        else if (waiting) feed.play();
      }
    });
  }

  // A held touch shows the colour preview without consuming the link's tap.
  for (const preview of receipt.querySelectorAll('.preview')) {
    preview.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.pointerType !== 'touch') return;
      preview.setPointerCapture(event.pointerId);
      preview.classList.add('touching');
    });
    preview.addEventListener('lostpointercapture', () => preview.classList.remove('touching'));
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
