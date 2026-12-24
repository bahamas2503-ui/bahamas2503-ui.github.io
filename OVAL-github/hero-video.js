function createVideoHero(root) {
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const stage=root.querySelector('.hero-stage'),media=root.querySelector('.hero-media');
 const panels=[...root.querySelectorAll('.hero-panel')],captions=panels.map(p=>p.querySelector('.stage-caption')||p);
 const samples=panels.map(panel=>panel.querySelectorAll('.stage-example'));
 // Each introductory item exits through its own stationary clipping window.
 const introItems=[root.querySelector('.hero-specialty'),...root.querySelectorAll('.hero-title>span'),
  root.querySelector('.hero-cta'),root.querySelector('.hero-project-strip')];
 introItems.forEach(item=>{
  const mask=document.createElement('span');
  mask.className='hero-exit-mask';
  if(item.matches('.hero-cta'))mask.classList.add('hero-cta-mask');
  if(item.matches('.hero-project-strip'))mask.classList.add('cover-strip-mask');
  item.before(mask);
  mask.append(item);
 });
 const dots=[...root.querySelectorAll('.stage-dot')],dotsWrap=root.querySelector('.stage-dots');
 const startButtons=root.querySelectorAll('.hero-start,.cover-process');
 const prompt=root.querySelector('.hero-bottom-prompt'),about=root.querySelector('.hero-about');
 media.setAttribute('aria-hidden','true');
 const h={root,height:stage.offsetHeight,screen:0,animating:false,bypassUntil:0};
 // The film is the first section under a fixed header. A transient layout
 // offset during Safari startup must never become its scroll destination.
 const start=0;
 let unit=1,progress=0,raf=0,disposed=false,transition=null,landing=null;
 const aboutSection=document.getElementById('about');
 // All six video positions share one viewport. The introduction follows it
 // in normal flow, with no synthetic scroll track or translated sections.
 function measureAbout(){
  aboutTop=window.scrollY+aboutSection.getBoundingClientRect().top;
  return aboutTop;
 }
 let checkUntil=0,settleTimer=0;
 let aboutTop=0,previousY=window.scrollY,nativeUpUntil=0;
 let lastWheel=-Infinity,lastDirection=0,touchY=null,touchConsumed=false,measured=false;
 const video=document.createElement('video');
 video.className='hero-frame';video.muted=true;video.defaultMuted=true;video.playsInline=true;
 video.setAttribute('muted','');video.setAttribute('playsinline','');video.preload='auto';
 video.disablePictureInPicture=true;video.poster='./assets/video/continuous-start.webp';
 // Seconds 0–5 are the forward journey and 5–10 are the same shots in reverse.
 function show(value,seek=true){
  progress=value;
  if(seek&&Math.abs(video.currentTime-value)>1/120&&Math.abs(10-video.currentTime-value)>1/120)
   video.currentTime=value;
  render(value);
  root.dataset.videoTime=video.currentTime.toFixed(3);
 }
 video.addEventListener('error',()=>{root.querySelector('.hero-media-status').textContent='Не удалось загрузить видео. Портфолио и остальные разделы доступны ниже.';});
 if(!motionPreference.matches){media.replaceChildren(video);video.src='./assets/video/hero-playback.mp4';}
 function render(value){
  const nearest=Math.round(value);
  for(let i=0;i<panels.length;i++){
   const distance=i-value,abs=Math.abs(distance),offset=Math.sign(distance)*Math.max(0,(abs-.075)/.925);
   const visible=abs<.5;
   if(i===0&&value>=.95&&panels[i].style.visibility==='hidden')continue;
   if(i>0&&!visible&&panels[i].style.visibility==='hidden')continue;
   if(i===0){
    // Dissolve the cover into the first shot on the same clock as the titles.
    const fade=clamp(value/.52,0,1);
    panels[i].style.setProperty('--cover-opacity',String(1-fade*fade*(3-2*fade)));
    captions[i].style.transform='none';panels[i].style.opacity='1';
    panels[i].style.visibility=value<.95?'visible':'hidden';
    introItems.forEach((item,index)=>{const t=clamp((value-.025-index*.035)/.55,0,1),e=t*t*(3-2*t);item.style.transform=`translate3d(0,${-105*e}%,0)`;});
   }else{
    captions[i].style.transform=`translate3d(0,${offset*Math.min(360,h.height*.45)}px,0)`;
    // Slide each sample and its label through a fixed window in scroll order.
    // Finish hiding the outgoing pair before the next pair can enter.
    for(let j=0;j<samples[i].length;j++){
      const item=samples[i][j],edge=.48-j*.06;
      const t=clamp((abs-.01)/(edge-.01),0,1);
      const reveal=1-t*t*(3-2*t);
      item.style.transform=`translate3d(0,${Math.sign(distance)*(1-reveal)*100}%,0)`;
      item.style.opacity=String(reveal);
      item.inert=reveal<.5;
    }
    panels[i].style.opacity=String(clamp((.5-abs)/.22,0,1));panels[i].style.visibility=visible?'visible':'hidden';
   }
   panels[i].inert=!(visible&&nearest===i);panels[i].setAttribute('aria-hidden',String(panels[i].inert));
  }
  const final=value>4.925;prompt.classList.toggle('is-final',final);about.inert=!final;about.tabIndex=final?0:-1;about.setAttribute('aria-hidden',String(!final));
  prompt.querySelector('.scroll-note').setAttribute('aria-hidden',String(final));
  dotsWrap.classList.add('is-shown');dotsWrap.inert=false;
  const railWindow=clamp(value-1,0,3);
  dotsWrap.style.setProperty('--rail-window',String(railWindow));
  dotsWrap.style.setProperty('--rail-active',String(value-railWindow));
  dotsWrap.dataset.intro=String(nearest===0);
  dots.forEach((dot,i)=>{const active=nearest===i,position=i-railWindow;const opacity=clamp(Math.min(position+1,3-position),0,1);dot.style.opacity=String(opacity);dot.inert=opacity<.5;dot.tabIndex=opacity<.5?-1:0;dot.classList.toggle('active',active);if(active)dot.setAttribute('aria-current','step');else dot.removeAttribute('aria-current');});
  h.screen=nearest;root.dataset.progress=value.toFixed(4);root.dataset.screen=String(nearest);
 }
 function wake(){if(!raf)raf=requestAnimationFrame(tick);}
 function clearExitCheck(){
  checkUntil=0;
  clearTimeout(settleTimer);
 }
 function stop(){
  clearExitCheck();
  transition=null;landing=null;nativeUpUntil=0;lastWheel=-Infinity;video.pause();
  cancelAnimationFrame(raf);raf=0;h.animating=false;root.dataset.phase='idle';
 }
 function finish(move,now){
  transition=null;
  video.pause();
  progress=clamp(move.destination,0,5);
  show(progress);
  const end=move.destination===6;
  if(move.page)move.to=end?measureAbout():start;
  if(end){
   holdAbout(now);
   // After automatic alignment, an upward correction belongs to the title,
   // not to the previous slide. Downward reading stays available.
   if(move.realign)landing.reverseUntil=now+1000;
   if(move.from<aboutTop)checkUntil=now+2000;
  }
  previousY=move.to;
  if(move.page)window.scrollTo({top:move.to,behavior:'instant'});
  h.animating=false;root.dataset.phase='idle';
  if(move.queued&&!end)h.go(move.destination+move.queued);
 }
 function tick(now){
  raf=0;
  const move=transition;
  if(disposed||!move)return;
  const elapsed=now-move.started;
  if(move.page){
   const t=clamp(elapsed/move.duration,0,1);
   if(t>=1)return finish(move,now);
   const eased=t*(1+t-t*t);
   window.scrollTo({top:move.from+(move.to-move.from)*eased,behavior:'instant'});
  }else{
   // Follow the media clock. A rejected play or stalled decoder must never trap the visitor.
   const played=clamp((video.currentTime-move.begin)/move.span,0,1);
   if(played>move.played){
    move.played=played;
    move.lastFrame=now;
   }
   if(!move.fallback&&(video.error||elapsed>move.duration+350||now-move.lastFrame>250)){
    move.fallback=true;video.pause();
   }
   const t=move.fallback?clamp(elapsed/move.duration,0,1):played;
   if(t>=1-1/(120*move.span))return finish(move,now);
   show(move.origin+(move.destination-move.origin)*t,move.fallback);
  }
  wake();
 }
 h.cancel=stop;
 h.reset=()=>{stop();previousY=start;progress=0;show(0);window.scrollTo({top:start,behavior:'instant'});};
 h.go=(n,realign=false)=>{
  if(motionPreference.matches||disposed)return;
  clearExitCheck();
  const destination=clamp(n,0,6),from=window.scrollY;
  const page=destination===6||(destination===5&&from>start+1);
  const to=destination===6?measureAbout():start;
  if(page&&progress!==5)show(5);
  if(!page&&Math.abs(from-start)>1)window.scrollTo({top:start,behavior:'instant'});
  const origin=progress,span=Math.abs(destination-origin),direction=Math.sign(page?to-from:destination-origin);
  video.pause();landing=null;
  const begin=direction<0?10-origin:origin;
  const duration=page?clamp(900*Math.abs(to-from)/unit,200,900):1000*clamp(span,.25,1.35);
  const started=performance.now();
  const move=transition={page,realign,origin,begin,span,destination,direction,from,to,duration,started,lastFrame:started,played:0};
  if(!direction||(!page&&span<.02))return finish(move,move.started);
  h.animating=true;root.dataset.phase='transitioning';
  if(!page){
   if(Math.abs(video.currentTime-begin)>1/120)video.currentTime=begin;
   video.playbackRate=clamp(span*1000/duration,.5,4);
   video.play().catch(()=>{if(transition===move)move.fallback=true;});
  }
  wake();
 };
 function available(){return !disposed&&!motionPreference.matches&&performance.now()>h.bypassUntil&&!document.querySelector('dialog[open]');}
 function within(){return window.scrollY>=start-1&&window.scrollY<=start+1;}
 function atExit(){return window.scrollY>start+1&&window.scrollY<=aboutTop+1;}
 const wheelPause=280,landingLimit=1500;
 function holdAbout(now,fromTouch=false){
  // Let the gesture that brought the heading into view finish at the heading.
  nativeUpUntil=0;
  landing={until:now+(fromTouch?landingLimit:420),limit:now+landingLimit};
 }
 function holding(now){
  return landing&&now<landing.limit&&(now<landing.until||now-lastWheel<=wheelPause);
 }
 // One correction per exit. A late native scroll can outlast the wheel guard.
 // Measure the resting header height even while the header is translated offscreen.
 function checkExitPosition(now,y){
  if(!checkUntil)return;
  if(now>checkUntil||y<aboutTop-1){clearExitCheck();return;}
  clearTimeout(settleTimer);
  if(y<=aboutTop+1)return;
  checkUntil=Math.max(checkUntil,now+320);
  settleTimer=setTimeout(()=>{
   clearExitCheck();
   if(!available()||transition||window.scrollY<=aboutTop)return;
   const headerHeight=document.getElementById('header').offsetHeight;
   const title=aboutSection.querySelector('.about-grid').getBoundingClientRect();
   if(title.top<headerHeight&&title.bottom>0)h.go(6,true);
  },320);
 }
 h.sync=()=>{
  if(disposed||motionPreference.matches)return;
  const y=window.scrollY;
  if(transition){
   // WebKit can deliver non-cancelable momentum even after a handled wheel event.
   if(!transition.page&&Math.abs(y-start)>1)
    window.scrollTo({top:start,behavior:'instant'});
   return;
  }
  const now=performance.now();
  // Native touch momentum may cross the boundary without a cancelable wheel event.
  if(now<nativeUpUntil&&previousY>aboutTop+1&&y<=aboutTop+1&&available()){
   // A new touchstart releases this immediately, even during a long fling.
   holdAbout(now,lastWheel===-Infinity);
  }
  if(landing&&now<landing.limit)measureAbout();
  if(holding(now)&&Math.abs(y-aboutTop)>1){
   previousY=aboutTop;
   window.scrollTo({top:aboutTop,behavior:'instant'});return;
  }
  checkExitPosition(now,y);
  previousY=y;
  // Arriving from a link or the scrollbar should reveal the finished room
  // on the way back. The logo and process links explicitly reset the film.
  if(y>=aboutTop-1&&progress!==5&&performance.now()>h.bypassUntil)show(5);
 };
 function step(direction){
  if(transition){
   if(transition.page){
    // Reversing an exit is allowed. A return from the projects stops at the introduction.
    if(transition.direction!==direction&&transition.from<=aboutTop+1)h.go(direction<0?5:6);
    return;
   }
   if(direction!==transition.direction)h.go(transition.destination+direction);
   else if(performance.now()-transition.started>transition.duration*.55)
    transition.queued=direction;
   return;
  }
  if(atExit()){h.go(direction<0?5:6);return;}
  h.go(Math.round(progress)+direction);
 }
 function wheel(event){
  const dy=event.deltaY;
  if(!dy||event.ctrlKey||Math.abs(event.deltaX)>Math.abs(dy)||!available())return;
  const now=performance.now(),direction=Math.sign(dy);
  const held=holding(now)||(direction<0&&now<landing?.reverseUntil);
  const fresh=now-lastWheel>150||direction!==lastDirection;
  lastWheel=now;lastDirection=direction;nativeUpUntil=0;
  if(held){event.preventDefault();return;}
  landing=null;
  if(!transition){
   const y=window.scrollY;
   if(y>start+1)measureAbout();
   if(y>aboutTop+1){
    if(direction<0)nativeUpUntil=now+180;
    const pixels=dy*(event.deltaMode===1?16:event.deltaMode===2?unit:1);
    // A gesture begun in the portfolio may return to the title, never through it.
    if(direction<0&&(y+pixels<=aboutTop+1||y<aboutTop+aboutSection.offsetHeight)){
     event.preventDefault();
     h.go(6);
    }
    return;
   }
   if((y>=aboutTop-1&&direction>0)||(y<=start+1&&progress===0&&direction<0))return;
  }
  event.preventDefault();
  if(fresh)step(direction);
 }
 function key(event){
  if(!available()||event.target.closest('input,textarea,select,[contenteditable]'))return;
  if(event.key===' '&&event.target.closest('a,button'))return;
  const direction=['ArrowDown','PageDown',' '].includes(event.key)?(event.shiftKey?-1:1):['ArrowUp','PageUp'].includes(event.key)?-1:0;
  if(direction&&!transition){clearExitCheck();landing=null;nativeUpUntil=0;}
  if(!direction||!transition&&(!within()&&!(atExit()&&direction<0)||window.scrollY<=start+1&&progress===0&&direction<0))return;
  event.preventDefault();if(!event.repeat)step(direction);
 }
 function touchStart(event){
  clearExitCheck();
  touchConsumed=false;
  landing=null;nativeUpUntil=0;lastWheel=-Infinity;
  touchY=available()&&(within()||atExit()||transition)&&event.touches.length===1?event.touches[0].clientY:null;
 }
 function touchMove(event){
  if(touchY===null&&window.scrollY>aboutTop+1&&event.touches.length===1)nativeUpUntil=performance.now()+800;
  if(touchY===null||!available())return;
  if(event.touches.length!==1){touchY=null;return;}
  if(touchConsumed){event.preventDefault();return;}
  const delta=touchY-event.touches[0].clientY;
  if(!transition&&(window.scrollY<=start+1&&progress===0&&delta<0||window.scrollY>=aboutTop-1&&delta>0)){touchY=null;return;}
  event.preventDefault();
  if(Math.abs(delta)>24){step(Math.sign(delta));touchConsumed=true;}
 }
 function touchEnd(){touchY=null;touchConsumed=false;}
 window.addEventListener('wheel',wheel,{passive:false});
 window.addEventListener('keydown',key);
 window.addEventListener('touchstart',touchStart,{passive:true});
 window.addEventListener('touchmove',touchMove,{passive:false});
 window.addEventListener('touchend',touchEnd);
 window.addEventListener('touchcancel',touchEnd);
 function resize(){
  const screen=transition?.destination;
  const atTitle=measured&&Math.abs(window.scrollY-aboutTop)<=1;
  if(transition&&stage.offsetHeight!==unit)stop();
  h.height=unit=stage.offsetHeight;
  measureAbout();
  if(!motionPreference.matches&&!transition){
   if(screen!==undefined)show(clamp(screen,0,5));
   if(screen!==undefined||atTitle)window.scrollTo({top:(screen===6||screen===undefined)?aboutTop:start,behavior:'instant'});
  }
  previousY=window.scrollY;
  measured=true;h.sync();
 }
 startButtons.forEach(button=>button.addEventListener('click',()=>{
  if(motionPreference.matches){
   const first=root.querySelector('.reduced-stage');
   // The full-bleed still already has space for the fixed header.
   window.scrollTo({top:window.scrollY+first.getBoundingClientRect().top,behavior:'instant'});
   first.tabIndex=-1;first.focus({preventScroll:true});
  }else if(!transition)h.go(1);
 }));
 dots.forEach((dot,i)=>dot.addEventListener('click',()=>h.go(i)));
 window.addEventListener('resize',resize);
 h.destroy=()=>{clearExitCheck();disposed=true;window.removeEventListener('wheel',wheel);window.removeEventListener('keydown',key);window.removeEventListener('touchstart',touchStart);window.removeEventListener('touchmove',touchMove);window.removeEventListener('touchend',touchEnd);window.removeEventListener('touchcancel',touchEnd);cancelAnimationFrame(raf);video.pause();video.removeAttribute('src');video.load();media.replaceChildren();window.removeEventListener('resize',resize);};
 resize();show(progress);root.classList.add('ready');return h;
}
