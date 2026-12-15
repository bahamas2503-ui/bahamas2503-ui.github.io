document.fonts.load('400 48px "Great Vibes"', 'Анна').catch(() => {});
document.fonts.load('500 16px Manrope', 'Открыть').catch(() => {});

const main = document.querySelector('main');
const film = document.querySelector('.film');
const video = document.querySelector('video');
const closing = document.querySelector('#closing');
const review = document.querySelector('#review');
const skip = document.querySelector('#skip');
const envelope = document.querySelector('#envelope');
const sound = document.querySelector('#sound');
const music = document.querySelector('audio');
const pages = [...document.querySelectorAll('section')];
const back = document.querySelector('#back');
const next = document.querySelector('#next');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const finale = pages.indexOf(document.querySelector('.finale'));
const album = pages.indexOf(document.querySelector('.album'));
const actions = [...document.querySelectorAll('.actions button')];
const photos = document.querySelector('#photos');
const reminder = document.querySelector('#reminder');
// Set the public album URL after the wedding to open directly on the photo cover.
const galleryUrl = '';
let photoCover = false;
let musicEnabled = true;
let current = 0;
let moving = false;

let audioContext;
let musicGain;
let volumeFrame;

function prepareAudio() {
  // Hosted playback uses a gain node so the fade also works on iOS.
  // Local file previews use element volume to avoid cross-origin audio silence.
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context || location.protocol === 'file:') return;
  if (!audioContext) {
    try {
      audioContext = new Context();
      const gain = audioContext.createGain();
      gain.connect(audioContext.destination);
      audioContext.createMediaElementSource(music).connect(gain);
      musicGain = gain.gain;
    } catch {
      audioContext?.close();
      audioContext = null;
      return;
    }
  }
  if (audioContext.state !== 'running') audioContext.resume().catch(updateSound);
}

function fadeMusic(target, duration) {
  cancelAnimationFrame(volumeFrame);
  if (musicGain) {
    const now = audioContext.currentTime;
    const level = musicGain.value;
    musicGain.cancelScheduledValues(now);
    musicGain.setValueAtTime(level, now);
    musicGain.linearRampToValueAtTime(target, now + duration / 1000);
    return;
  }
  const level = music.volume;
  const start = performance.now();
  function step() {
    const progress = Math.min(1, (performance.now() - start) / duration);
    music.volume = level + (target - level) * progress;
    if (progress < 1) volumeFrame = requestAnimationFrame(step);
  }
  volumeFrame = requestAnimationFrame(step);
}

function startMusic() {
  prepareAudio();
  fadeMusic(1, 650);
  music.play().catch(updateSound);
}

function updateSound() {
  sound.setAttribute('aria-pressed', String(!music.paused));
  sound.title = music.paused ? 'Включить музыку' : 'Выключить музыку';
}

music.addEventListener('play', updateSound);
music.addEventListener('pause', updateSound);
sound.addEventListener('click', () => {
  musicEnabled = music.paused;
  if (musicEnabled) startMusic();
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
  } else if (page.matches('.greeting, .album')) {
    part('.portrait', 0, 880, 22, 75, 395, 14, .94);
    part('.portrait img', 85, 710, 0, 0, 315, 0);
    part('h2', 145, 365, 0, 40, 320, 0);
    part('p', 285, 690, 32, 0, 380, 28);
    if (page === pages[album]) part('#photos', 490, 570, 18, 60, 315, 14);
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
  }
  return effects;
}

function showPaper(animate) {
  main.hidden = false;
  main.inert = true;
  envelope.hidden = true;
  review.hidden = true;
  if (animate) animatePage(pages[current], 'enter');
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

function updateNavigation() {
  const inAlbum = current === album;
  const atEnd = current === finale;
  back.disabled = current === 0;
  back.setAttribute('aria-label', inAlbum ? 'Закрыть альбом' : 'Назад');
  next.disabled = atEnd && !photoCover;
  next.classList.toggle('wide', inAlbum || atEnd);
  next.querySelector('span').textContent = inAlbum ? 'К приглашению' : atEnd ? 'К фото' : 'Далее';
}

function prepareClosing() {
  if (closing.hasAttribute('src') || reducedMotion.matches) return;
  closing.preload = 'auto';
  closing.src = 'assets/closing.mp4';
}

async function openEnvelope(pointerInput, target = photoCover ? album : 0) {
  if (moving || !main.hidden) return;
  const start = performance.now();
  moving = true;
  envelope.classList.add('opening');
  if (musicEnabled) startMusic();
  pages[current].hidden = true;
  current = target;
  pages[current].hidden = false;
  pages[current].inert = false;
  if (current === album) prepareClosing();
  updateNavigation();
  back.hidden = next.hidden = true;
  const animate = pointerInput && !reducedMotion.matches;
  if (animate) {
    await playOpening();
  } else {
    film.hidden = true;
    showPaper(false);
    if (pointerInput) arrive(main, 'none', 0, 130);
  }
  main.inert = false;
  back.hidden = next.hidden = sound.hidden = false;
  if (animate) {
    arrive(next, 'translateY(12px)', 0, 280);
    if (!back.disabled) arrive(back, 'translateY(8px)', 0, 280);
    arrive(sound, 'scale(.92)', 50, 230);
  }
  next.focus({ preventScroll: true });
  unlockNavigation(start);
}

function setPhotoCover() {
  photoCover = true;
  envelope.setAttribute('aria-label', 'Смотреть фото');
  envelope.setAttribute('aria-describedby', 'reminder');
  envelope.querySelector('.prompt').textContent = 'Смотреть фото';
  reminder.hidden = review.hidden = false;
  envelope.classList.add('photo-cover');
}

if (galleryUrl) {
  photos.href = galleryUrl;
  photos.removeAttribute('aria-disabled');
  reminder.innerHTML = 'Свадебные фотографии<br>уже в&nbsp;альбоме.';
  pages[album].querySelector('p').innerHTML = 'Спасибо, что разделили<br>этот день с&nbsp;нами!';
  setPhotoCover();
}

const closingRate = 1.5;

function playClosing() {
  // Keep the paper visible until the reversed clip starts. Rewind behind it.
  return new Promise(resolve => {
    let timeout = setTimeout(finish, 2000);
    function start() {
      closing.style.opacity = '1';
      if (!music.paused) fadeMusic(0, closing.duration * 1000 / closingRate - 100);
      film.hidden = false;
      video.currentTime = 0;
      clearTimeout(timeout);
      timeout = setTimeout(finish, 5000);
    }
    function finish() {
      clearTimeout(timeout);
      closing.removeEventListener('playing', start);
      closing.removeEventListener('ended', finish);
      closing.removeEventListener('error', finish);
      closing.pause();
      resolve();
    }
    closing.addEventListener('playing', start, {once: true});
    closing.addEventListener('ended', finish);
    closing.addEventListener('error', finish);
    closing.currentTime = 0;
    closing.playbackRate = closingRate;
    closing.play().catch(finish);
  });
}

async function closeEnvelope(pointerInput, confirm = false) {
  if (moving || main.hidden) return;
  moving = true;
  main.inert = true;
  sound.inert = true;
  const animate = pointerInput && !reducedMotion.matches;
  if (confirm) await new Promise(resolve => setTimeout(resolve, 950));
  if (animate) {
    const effects = animatePage(pages[current], 'exit', -1);
    for (const control of [sound, back, next]) {
      effects.push(control.animate([{opacity: 1}, {opacity: 0}], {duration: 240, fill: 'forwards'}));
    }
    await Promise.all(effects.map(effect => effect.finished));
  }
  main.hidden = sound.hidden = true;
  main.getAnimations({subtree: true}).forEach(effect => effect.cancel());
  sound.getAnimations().forEach(effect => effect.cancel());
  if (animate && closing.hasAttribute('src') && !closing.error) await playClosing();
  // If the movie was skipped or interrupted, finish the fade before pausing.
  if (!music.paused && (musicGain?.value ?? music.volume) > .01) {
    fadeMusic(0, 650);
    await new Promise(resolve => setTimeout(resolve, 680));
  }
  music.pause();
  if (video.currentTime > 0) video.currentTime = 0;
  film.hidden = false;
  // The video can end between paints. Start all fades on a fresh timeline tick.
  if (animate) await new Promise(requestAnimationFrame);
  // Blend the held last frame into the pre-positioned opening frame.
  if (animate && closing.style.opacity === '1') {
    closing.animate([{opacity: 1}, {opacity: 0}], {duration: 380, easing: 'ease-in-out'});
  }
  closing.style.opacity = '0';
  sound.inert = false;
  setPhotoCover();
  envelope.classList.remove('opening', 'lifting');
  envelope.hidden = false;
  if (animate) {
    // Let the flap settle before fading in the shading and the controls.
    const settle = 190;
    envelope.animate([{opacity: 0}, {opacity: 1}], {
      delay: settle, duration: 540, easing: 'ease-in-out', fill: 'backwards'
    });
    arrive(reminder, 'translateY(8px)', settle, 560);
    arrive(envelope.querySelector('.prompt'), 'translateY(8px)', settle + 150, 460);
    arrive(review, 'none', settle + 330, 370);
  }
  envelope.focus({preventScroll: true});
  moving = false;
}

review.addEventListener('click', event => openEnvelope(event.detail > 0, 0));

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
  const target = current === album ? 0 : current + direction;
  if (moving || !pages[target]) return;
  moving = true;
  const start = performance.now();
  const outgoing = pages[current];
  const incoming = pages[target];
  if (target === finale || target === album) prepareClosing();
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
  updateNavigation();
  if (next.disabled) incoming.querySelector('button').focus({ preventScroll: true });
  if (back.disabled) next.focus({ preventScroll: true });
  unlockNavigation(start);
}

back.addEventListener('click', event => {
  if (current === album) closeEnvelope(event.detail > 0);
  else turn(-1, event.detail);
});
next.addEventListener('click', event => turn(1, event.detail));

for (const button of actions) {
  button.addEventListener('click', event => {
    if (moving || button.hasAttribute('aria-disabled')) return;
    button.textContent = button.dataset.response;
    button.setAttribute('aria-disabled', 'true');
    if (event.detail) arrive(button, reducedMotion.matches ? 'none' : 'scale(.97)', 0, 230);
    if (actions.every(action => action.hasAttribute('aria-disabled'))) {
      closeEnvelope(event.detail > 0, true);
    }
  });
}
