document.fonts.load('400 48px "Great Vibes"', 'Анна').catch(() => {});
document.fonts.load('500 16px Manrope', 'Открыть').catch(() => {});

const main = document.querySelector('main');
const film = document.querySelector('.film');
const video = document.querySelector('video');
const skip = document.querySelector('#skip');
const envelope = document.querySelector('#envelope');
const sound = document.querySelector('#sound');
const music = document.querySelector('audio');
const pages = [...document.querySelectorAll('section')];
const back = document.querySelector('#back');
const next = document.querySelector('#next');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let current = 0;
let moving = false;

function updateSound() {
  sound.setAttribute('aria-pressed', String(!music.paused));
  sound.title = music.paused ? 'Включить музыку' : 'Выключить музыку';
}

music.addEventListener('play', updateSound);
music.addEventListener('pause', updateSound);
sound.addEventListener('click', () => {
  if (music.paused) music.play().catch(updateSound);
  else music.pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) music.pause();
});

function arrive(element, transform, delay, duration = 550) {
  if (!reducedMotion.matches) writeByHand(element, delay);
  return element.animate([
    { opacity: 0, transform },
    { opacity: 1, transform: 'none' }
  ], {
    delay, duration, fill: 'backwards',
    easing: 'cubic-bezier(.22,.72,.26,1)'
  });
}

function animatePage(page, phase, direction = 1, delay = 0) {
  const leaving = phase === 'exit';
  const effects = [];

  function part(target, start, duration, lift, exitStart, exitDuration, drift, scale = 1) {
    const element = typeof target === 'string' ? page.querySelector(target) : target;
    if (!leaving) {
      const initial = 'translateY(' + lift * direction + 'px) scale(' + scale + ')';
      effects.push(arrive(element, initial, delay + start, duration));
      return;
    }
    const end = 'translateY(' + -drift * direction + 'px)';
    effects.push(element.animate([
      { offset: 1, opacity: 0, transform: end }
    ], {
      delay: exitStart, duration: exitDuration, fill: 'forwards',
      easing: 'cubic-bezier(.36,.08,.28,1)'
    }));
  }

  if (page === pages[0]) {
    part('.label:not(.city)', 0, 490, 10, 0, 240, 14);
    part('h1 span:first-child', 40, 350, 0, 30, 345, 8);
    part('.join', 235, 510, 0, 75, 265, 0);
    part('h1 span:last-child', 180, 445, 0, 60, 365, 6);
    part('.date', 445, 675, 24, 110, 340, 23);
    part('.city', 540, 510, 14, 150, 320, 17);
  } else if (page.matches('.greeting')) {
    part('.portrait', 0, 880, 22, 75, 395, 14, .94);
    part('.portrait img', 85, 710, 0, 0, 315, 0);
    part('h2', 145, 365, 0, 40, 320, 0);
    part('p', 285, 690, 32, 0, 380, 28);
  } else if (page.querySelector('.medallion')) {
    part('h2', 0, 385, 0, 0, 275, 6);
    part('.medallion', 55, 780, 0, 125, 320, 0, .92);
    part('.medallion span:first-child', 125, 440, 9, 0, 260, 10);
    part('time', 175, 530, 0, 75, 325, 0);
    part('time + span', 245, 475, 15, 60, 245, 12);
    part('.year', 305, 580, 11, 95, 250, 9);
    part('p', 360, 630, 26, 105, 350, 21);
  } else if (page.querySelector('.estate')) {
    part('.label', 0, 460, 12, 0, 240, 10);
    part('.estate', 65, 760, 25, 115, 370, 9);
    part('.estate img', 165, 650, 16, 0, 320, 16);
    part('h2', 190, 335, 0, 65, 300, 0);
    part('.address span:first-child', 330, 540, 18, 0, 295, 15);
    part('.address span:last-child', 415, 620, 22, 55, 330, 18);
  } else if (page.querySelector('.schedule')) {
    part('h2', 0, 410, 0, 0, 315, 5);
    part('.schedule', 75, 725, 0, 165, 320, 0, .97);
    page.querySelectorAll('dt').forEach((time, row) => {
      const start = 140 + row * 95;
      part(time, start, 375 + row * 25, 13, row * 45, 205, 9);
      part(time.nextElementSibling, start + 40, 500 + row * 30, 19, row * 45 + 25, 235, 13);
    });
    part('p', 515, 565, 22, 165, 300, 22);
  } else {
    part('.monogram', 0, 700, 0, 50, 390, 0, .94);
    part('.monogram span:first-child', 35, 345, 0, 0, 240, 0);
    part('.monogram span:last-child', 220, 445, 0, 35, 275, 0);
    part('h2', 105, 375, 0, 60, 355, 4);
    part(':scope > p', 240, 535, 16, 40, 250, 11);
    part('.actions button:first-child', 265, 610, 28, 70, 315, 19);
    part('.actions button:last-child', 360, 525, 21, 100, 335, 16);
    part('small', 445, 395, 8, 70, 245, 8);
    part('.album', 480, 570, 13, 0, 390, 20);
    part('#photos', 570, 455, 8, 0, 230, 9);
  }
  return effects;
}

function showPaper(animate) {
  main.hidden = false;
  main.inert = true;
  envelope.hidden = true;
  if (animate) animatePage(pages[0], 'enter');
}

function playOpening() {
  return new Promise(resolve => {
    let frame;
    let finished = false;
    let lastTime = video.currentTime;
    let lastAdvance = performance.now();
    const watchdog = setInterval(() => {
      const now = performance.now();
      if (document.hidden || video.currentTime > lastTime) {
        lastTime = video.currentTime;
        lastAdvance = now;
        skip.hidden = true;
        return;
      }
      const stalled = now - lastAdvance;
      if (stalled >= 2000) skip.hidden = false;
      if (stalled >= 30000) finish();
    }, 500);
    function followPaper() {
      if (video.currentTime >= 2.64) showPaper(true);
      else frame = requestAnimationFrame(followPaper);
    }
    function finish() {
      if (finished) return;
      finished = true;
      clearInterval(watchdog);
      skip.hidden = true;
      skip.removeEventListener('click', finish);
      cancelAnimationFrame(frame);
      video.removeEventListener('ended', finish);
      video.removeEventListener('error', finish);
      video.pause();
      if (!video.ended) film.hidden = true;
      if (main.hidden) showPaper(true);
      resolve();
    }
    skip.addEventListener('click', finish);
    video.addEventListener('ended', finish);
    video.addEventListener('error', finish);
    video.playbackRate = 1.18;
    frame = requestAnimationFrame(followPaper);
    video.play().catch(finish);
  });
}

function unlockNavigation(start) {
  const remaining = 300 - (performance.now() - start);
  if (remaining > 0) setTimeout(() => { moving = false; }, remaining);
  else moving = false;
}

async function openEnvelope(pointerInput) {
  if (moving || !main.hidden) return;
  const start = performance.now();
  moving = true;
  envelope.classList.add('opening');
  music.play().catch(updateSound);
  next.hidden = true;
  const animate = pointerInput && !reducedMotion.matches;
  if (animate) {
    await playOpening();
  } else {
    film.hidden = true;
    showPaper(false);
    if (pointerInput) arrive(main, 'none', 0, 130);
  }
  main.inert = false;
  next.hidden = sound.hidden = false;
  if (animate) {
    arrive(next, 'translateY(12px)', 0, 280);
    arrive(sound, 'scale(.92)', 50, 230);
  }
  next.focus({ preventScroll: true });
  unlockNavigation(start);
}

let swipe = null;
let suppressTap = false;

function cancelSwipe() {
  if (!swipe) return;
  if (swipe.preview) video.currentTime = 0;
  envelope.classList.remove('lifting');
  swipe = null;
  suppressTap = true;
}

envelope.addEventListener('pointerdown', event => {
  if (moving) return;
  if (!event.isPrimary) return cancelSwipe();
  suppressTap = false;
  if (event.pointerType !== 'touch') return;
  swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, preview: false };
  envelope.setPointerCapture(event.pointerId);
});

function upwardDistance(event) {
  const dx = Math.abs(event.clientX - swipe.x);
  const dy = swipe.y - event.clientY;
  if (Math.max(dx, Math.abs(dy)) > 10) suppressTap = true;
  return dy > dx * 1.25 ? dy : 0;
}

envelope.addEventListener('pointermove', event => {
  if (swipe?.id !== event.pointerId) return;
  const lift = upwardDistance(event);
  envelope.classList.toggle('lifting', lift > 10);
  if (reducedMotion.matches || video.readyState < 1 || video.seeking) return;
  if (lift <= 10 && !swipe.preview) return;
  // Only scrub the flap. The paper reveal starts after release.
  video.currentTime = lift <= 10 ? 0 : Math.min(1.06, .25 + lift / 160);
  swipe.preview = true;
});

envelope.addEventListener('pointerup', event => {
  if (swipe?.id !== event.pointerId) return;
  if (upwardDistance(event) >= 44) {
    swipe = null;
    openEnvelope(true);
  } else if (suppressTap) {
    cancelSwipe();
  } else {
    swipe = null;
  }
});

for (const type of ['pointercancel', 'lostpointercapture']) {
  envelope.addEventListener(type, event => {
    if (swipe?.id === event.pointerId) cancelSwipe();
  });
}

envelope.addEventListener('click', event => {
  if (!event.detail || !suppressTap) openEnvelope(event.detail > 0);
});

async function turn(direction, animate) {
  const target = current + direction;
  if (moving || !pages[target]) return;
  moving = true;
  const start = performance.now();
  const outgoing = pages[current];
  const incoming = pages[target];
  outgoing.inert = true;
  incoming.hidden = false;
  incoming.inert = true;
  if (animate) {
    const reduce = reducedMotion.matches;
    const exits = reduce
      ? [outgoing.animate([{opacity: 1}, {opacity: 0}], {duration: 115, fill: 'forwards'})]
      : animatePage(outgoing, 'exit', direction);
    if (reduce) arrive(incoming, 'none', 115, 140);
    else animatePage(incoming, 'enter', direction, incoming.matches('.greeting') ? 175 : 235);
    await Promise.all(exits.map(effect => effect.finished));
    outgoing.hidden = true;
    outgoing.getAnimations({subtree: true}).forEach(effect => effect.cancel());
  } else {
    outgoing.hidden = true;
  }
  current = target;
  incoming.inert = false;
  back.disabled = current === 0;
  next.disabled = current === pages.length - 1;
  if (next.disabled) incoming.querySelector('button').focus({ preventScroll: true });
  if (back.disabled) next.focus({ preventScroll: true });
  unlockNavigation(start);
}

back.addEventListener('click', event => turn(-1, event.detail));
next.addEventListener('click', event => turn(1, event.detail));

for (const button of document.querySelectorAll('.actions button')) {
  button.addEventListener('click', event => {
    button.textContent = button.dataset.response;
    button.setAttribute('aria-disabled', 'true');
    if (event.detail) arrive(button, reducedMotion.matches ? 'none' : 'scale(.97)', 0, 230);
  }, { once: true });
}
