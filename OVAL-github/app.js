const arrow = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 16h23M17 5l11 11-11 11"/></svg>';
const imageIcon = '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 4h24v24H4zM4 23l8-9 6 6 4-4 6 7"/><circle cx="22" cy="10" r="2"/></svg>';
const main = document.querySelector('#main');
const header = document.querySelector('#header');
const menu = document.querySelector('#menu');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
const stages = [
  {name:'Знакомство и замер', description:'Обсуждаем, как вы живёте: где работаете, отдыхаете и собираетесь всей семьёй. Выясняем, чего не хватает дома сейчас. Делаем замеры и определяем задачи проекта с учётом бюджета.', alt:'Помещение до ремонта: лазерный уровень, рулетка и стремянка', min:150,max:250},
  {name:'Концепция интерьера', description:'Предлагаем планировку, подбираем цвета, материалы и освещение. Показываем, как будет выглядеть интерьер. Обсуждаем варианты и дорабатываем тот, который вам подходит.', alt:'Образцы тканей, палитры и ноутбук с концепцией интерьера', min:1000,max:1500},
  {name:'Рабочая документация', description:'Готовим чертежи по согласованному проекту: планировку, расстановку мебели, освещение и детали отделки. Проверяем, чтобы решения не противоречили друг другу и строители могли по ним работать.', alt:'Планшет с рабочими чертежами рядом со строительными материалами', min:800,max:1200},
  {name:'Сопровождение реализации', description:'Во время ремонта отвечаем на вопросы строителей, уточняем детали и помогаем подобрать замену материалам, если она нужна. Заранее договариваемся, какие задачи берём на себя.', alt:'Комната на этапе реализации: мебель в защитной плёнке и коробки', min:500,max:900},
  {name:'Готовый интерьер', description:'В готовом доме есть место вашим привычкам и любимым вещам. Можно удобно работать, отдыхать и принимать гостей. Мы помогаем пройти весь путь до этого результата или подключаемся на отдельных этапах.', alt:'Готовый интерьер с диваном, оливковым креслом и комнатными растениями'}
];
const shortStageDescriptions = [
 'Знакомимся с вами, изучаем пространство и обсуждаем бюджет. Уточняем, что вам нужно для удобной жизни дома.',
 'Продумываем планировку, материалы и свет. Показываем варианты и дорабатываем выбранный вместе с вами.',
 'Готовим чертежи планировки, освещения и отделки. Помогаем строителям точно воплотить согласованную идею.',
 'Отвечаем на вопросы во время ремонта, уточняем детали и подбираем замены. Помогаем сохранить замысел проекта.',
 'Дом, в котором удобно жить. Поможем пройти весь путь от идеи до ремонта или подключимся на отдельных этапах.'
];
const projects = [
  {slug:'tihiy-svet',name:'Тихий свет',type:'Квартира',area:68,tone:'#d7d1c5',ink:'#555347',toneName:'Песок',inkName:'Графит',services:[0,1,2],brief:'Одна гостиная для работы днём и встреч с друзьями по вечерам.',task:'Разместить рабочий стол и шкафы так, чтобы они не заслоняли окно.',solution:'Для хранения предусмотрели встроенные шкафы. В отделке использовали светлое дерево. У рабочего стола свет ярче, чем у дивана.'},
  {slug:'dom-sredi-dereviev',name:'Дом среди деревьев',type:'Загородный дом',area:142,tone:'#b6bcaa',ink:'#414a3a',toneName:'Шалфей',inkName:'Хвоя',services:[0,1,2,3],brief:'Дом с видом на сад для семьи, которая часто принимает гостей.',task:'Собрать семью и гостей за одним столом, сохранив тишину в спальнях.',solution:'Объединили кухню, столовую и гостиную. В отделке повторили цвета сада. В каждой комнате оставили место для хранения.'},
  {slug:'gorodskaya-pauza',name:'Городская пауза',type:'Квартира',area:46,tone:'#c3b2a3',ink:'#594b40',toneName:'Глина',inkName:'Табак',services:[1,2],brief:'На 46 м² рабочую зону отделили от гостиной цветом.',task:'Найти место для работы и отдыха без перегородок.',solution:'Подобрали компактную мебель и встроенные шкафы. Для каждой зоны выбрали свой цветовой акцент, а стены оставили светлыми.'},
  {slug:'teplyy-kontur',name:'Тёплый контур',type:'Квартира',area:82,tone:'#c3c4be',ink:'#50534a',toneName:'Туман',inkName:'Сланец',services:[0,1,2,3],brief:'Гостиную спланировали вокруг любимой мебели хозяев.',task:'Соединить кухню с гостиной и сохранить отдельное место для работы.',solution:'Кухню и гостиную объединили. Для стен выбрали спокойные оттенки, а свет направили так, чтобы был виден рисунок дерева.'}
];
const quietLightPhotos = [
 {id:4740484,title:'Общая зона',alt:'Светлая гостиная с кожаным диваном, гамаком и растениями у окна'},
 {id:4740485,title:'Свет и зелень',alt:'Мягкий дневной свет в гостиной с растениями и плетёными фактурами'},
 {id:4740496,title:'Кресло в гостиной',alt:'Кожаное кресло рядом с комнатными растениями в светлой гостиной'},
 {id:4740493,title:'Тихая спальня',alt:'Спальня со светлым текстилем и тёплым тканым декором над кроватью'},
 {id:4740580,title:'Утренний свет',alt:'Спальня с большим окном и мягким естественным светом'},
 {id:4740582,title:'Повседневные детали',alt:'Светлый текстиль, ноутбук и чашка на кровати рядом с растением'}
];
projects[0].photos = quietLightPhotos;
projects[1].photos = [
 {id:16747776,title:'Гостиная с видом на лес',alt:'Тёплая деревянная гостиная с большим окном на лес',width:1600,height:1067},
 {id:13945431,title:'Янтарное дерево',alt:'Общая зона деревянного дома с панорамными окнами',width:1600,height:2400},
 {id:38782158,title:'Свет сквозь кроны',alt:'Высокие окна деревянного дома с видом на деревья',width:1600,height:2400},
 {id:36764008,title:'Дом и сад',alt:'Тёплое дерево потолка и широкие окна в зелёный сад',width:1600,height:1065}
].map(photo=>({...photo,folder:'dom-sredi-dereviev'}));
projects[2].photos = [{"id": 7046007, "title": "Компактное пространство", "alt": "Светлая квартира с деревянной перегородкой и обеденной зоной", "folder": "gorodskaya-pauza", "width": 1600, "height": 1068}, {"id": 30386994, "title": "Кухня и дерево", "alt": "Компактная кухня с деревянной столешницей и тёплой подсветкой", "folder": "gorodskaya-pauza", "width": 1600, "height": 2400}, {"id": 14332931, "title": "Уголок у кресла", "alt": "Бежевое кресло и столик с чашкой и растениями", "folder": "gorodskaya-pauza", "width": 1600, "height": 2400}, {"id": 33679009, "title": "Мягкий вечерний свет", "alt": "Диван с тёмными подушками и тёплым торшером", "folder": "gorodskaya-pauza", "width": 1600, "height": 2400}, {"id": 40080721, "title": "Спокойная спальня", "alt": "Спальня в медовых оттенках с настольным светильником", "folder": "gorodskaya-pauza", "width": 1600, "height": 2400}, {"id": 35967875, "title": "Янтарный акцент", "alt": "Небольшой светильник с янтарным светом на столике", "folder": "gorodskaya-pauza", "width": 1600, "height": 2000}];
projects[3].photos = [{"id": 8987431, "title": "Чистые линии", "alt": "Светлая общая зона с деревянным столом и мягким диваном", "folder": "teplyy-kontur", "width": 1600, "height": 2397}, {"id": 2829026, "title": "Тёплая фактура", "alt": "Гостиная с деревянным потолком, растениями и кожаным креслом", "folder": "teplyy-kontur", "width": 1600, "height": 2400}, {"id": 32990198, "title": "Свет и характер", "alt": "Тёплый настольный светильник, книги и декоративные детали", "folder": "teplyy-kontur", "width": 1600, "height": 2133}, {"id": 7746472, "title": "Дерево в пространстве", "alt": "Общая зона с деревянными колоннами и паркетом", "folder": "teplyy-kontur", "width": 1600, "height": 1068}];
function projectPhoto(photo, cover=false){
 return `<img class="project-photo" src="./assets/projects/${photo.folder||'tihiy-svet'}/${photo.id}-1600.webp" srcset="./assets/projects/${photo.folder||'tihiy-svet'}/${photo.id}-800.webp 800w, ./assets/projects/${photo.folder||'tihiy-svet'}/${photo.id}-1600.webp 1600w" sizes="${cover?'100vw':'(max-width:600px) 85vw, 50vw'}" alt="${photo.alt}" width="${photo.width||(photo.id===4740484||photo.id===4740485?1600:1068)}" height="${photo.height||(photo.id===4740484||photo.id===4740485?1068:1600)}" loading="${cover?'eager':'lazy'}" decoding="async" ${cover?'fetchpriority="high"':''}>`;
}
const reviews = [
 ['Помогли понять, с чего начать, и выбрать нужные этапы под наш бюджет.','О начале работы'],
 ['Нам помогли собрать разрозненные идеи в цельный интерьер.','О концепции интерьера'],
 ['Чертежи и пояснения помогли увидеть проект целиком.','О проектировании'],
 ['Для нас было важно сохранить первоначальную идею в процессе ремонта.','О сопровождении']
];
const textButton = (text,href,extra='') => `<a class="text-button ${extra}" href="${href}"><span>${text}</span><span class="arrow-box">${arrow}</span></a>`;
const allLink = (text,href) => `<a class="all-link" href="${href}"><span>${text}</span><span class="arrow-box">${arrow}</span></a>`;
function picture(index,cls='',loading='lazy'){
  return `<img class="${cls}" src="./assets/stage-${index+1}-1920.webp" srcset="./assets/stage-${index+1}-960.webp 960w, ./assets/stage-${index+1}-1920.webp 1920w" sizes="100vw" alt="${stages[index].alt}" width="1920" height="1080" loading="${loading}" ${index===0?'fetchpriority="high"':''}>`;
}
function placeholder(project,title=project.name,caption='Место для фотографии проекта'){
  return `<div class="placeholder" style="--tone:${project.tone};--placeholder-ink:${project.ink}" role="img" aria-label="${caption}: ${title}"><span class="placeholder-frame" aria-hidden="true"></span><div class="placeholder-center">${imageIcon}<span class="placeholder-title">${title}</span><span class="micro">${caption}</span></div><span class="placeholder-corner">OVAL · ${project.area} м²</span></div>`;
}
const money=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0});
function estimate(area,services){
 const total=key=>services.reduce((sum,i)=>sum+stages[i][key],0)*area;
 const min=total('min'),max=total('max');
 return {min,max,price:`${money.format(min)}–${money.format(max)} ₽`};
}
const projectNote='Проекты и цены приведены для примера. В стоимость входят только услуги студии.';
function projectCard(project){
  return `<a class="project-card" href="#/portfolio/${project.slug}"><div class="project-card-inner"><div class="project-media">${project.photos?projectPhoto(project.photos[0]):placeholder(project)}</div><div class="project-name"><h3>${project.name}</h3><span class="arrow-box">${arrow}</span></div><div class="project-meta"><span>${project.type} · ${project.area} м²</span><span class="project-price">${estimate(project.area,project.services).price}</span></div></div></a>`;
}
function footer(){
 return `<footer class="site-footer full-footer"><a class="footer-logo" href="#/" data-home>OVAL</a><div class="footer-columns"><div><h3>Контакты</h3><p>+7 (000) 000-00-00</p><a href="mailto:hello@oval.example">hello@oval.example</a><p>Москва, ул. Примерная, 10</p><span class="footer-note">Условные контакты</span></div><nav aria-label="Разделы сайта"><h3>Студия</h3><a href="#/#process">Как мы работаем</a><a href="#/portfolio">Портфолио</a><a href="#/#reviews">Отзывы</a><a href="#/#contact">Обсудить проект</a></nav><nav aria-label="Юридическая информация"><h3>Документы</h3><a href="#/privacy">Конфиденциальность</a><a href="#/terms">Условия и оферта</a><a href="#/details">Реквизиты</a><span class="footer-note">Образцы документов</span></nav></div><div class="footer-bottom"><span>© OVAL 2026</span><span>Демоверсия сайта</span><a href="#/" data-home>В начало ${arrow}</a></div></footer>`;
}
function legalPage(route){
 const pages={
 '/privacy':['Конфиденциальность','Демонстрационная форма работает только в вашем браузере.','Контактные данные не отправляются на сервер и не сохраняются после перезагрузки.','Пока вкладка открыта, можно вернуться к расчёту и продолжить заполнение формы. Для проверки используйте вымышленные контакты.'],
 '/terms':['Условия и оферта','Проекты, отзывы, тарифы и расчёты на этом прототипе приведены для демонстрации.','Отправка формы не заключает договор, оплатить услуги на сайте нельзя.','Условия договора, порядок оплаты и приёмки работ в макете не указаны.'],
 '/details':['Реквизиты студии','Демонстрационный исполнитель: ИП Примерова Анна Олеговна.','ИНН: 000000000000. ОГРНИП: 000000000000000.','Адрес: Москва, ул. Примерная, 10.','Данные вымышлены, включая адрес hello@oval.example']};
 const page=pages[route];return `<article class="legal-page"><a class="back-link" href="#/">${arrow} На главную</a><h1>${page[0]}</h1><p class="legal-notice">Образец документа для демонстрационной версии сайта</p>${page.slice(1).map(text=>`<p>${text}</p>`).join('')}</article>${footer()}`;
}
function inquiry(){
 return `<div class="contact-form"><div id="form-content"><form id="inquiry-form" novalidate><div class="form-scroll">
 <p class="inquiry-project" hidden></p><input type="hidden" name="referenceProject"><div class="form-steps"><button type="button" data-step-label="1" aria-current="step">1/2 Расчёт</button><button type="button" data-step-label="2">2/2 Контакты</button><button type="button" id="help-choice">Без расчёта ${arrow}</button></div><p class="form-lead">Укажите площадь и выберите этапы. Если нужна помощь с выбором, переходите сразу к контактам.</p>
 <div class="calculator" id="calculator"><fieldset class="property-options"><legend>Тип пространства</legend><div>${['Квартира','Дом','Коммерческая'].map((type,i)=>`<label><input type="radio" name="propertyType" value="${type}" ${i===0?'checked':''}><span>${type}</span></label>`).join('')}</div></fieldset>
 <label class="field area-field" for="area">Площадь, м²<input id="area" name="area" inputmode="decimal" placeholder="Например, 60" aria-describedby="area-error"><span class="error-message" id="area-error"></span></label>
 <fieldset class="stage-options"><legend>Какие этапы работы вам нужны?</legend>${stages.slice(0,4).map((stage,i)=>`<label class="check-row"><input type="checkbox" name="stage" value="${i}"><span>${stage.name}</span></label>`).join('')}</fieldset>
 </div>
 <div class="contact-fields" hidden><div class="request-summary"><div aria-live="polite"><p class="summary-property"></p><p class="summary-services"></p><p class="summary-price"></p></div><button type="button" class="edit-calculation">Изменить расчёт</button></div><label class="field" for="client-name">Как к вам обращаться<input id="client-name" name="name" placeholder="Ваше имя" maxlength="80" autocomplete="name" required aria-describedby="name-error"><span class="error-message" id="name-error"></span></label><label class="field" for="phone">Телефон<input id="phone" name="phone" type="tel" autocomplete="tel" placeholder="+7 (___) ___-__-__" required maxlength="30" aria-describedby="phone-error"><span class="error-message" id="phone-error"></span></label><label class="field" for="comment">О проекте <span class="muted">Необязательно</span><textarea id="comment" name="comment" rows="2" maxlength="2000" placeholder="Каким вы представляете пространство?"></textarea></label><p id="form-hint">Данные не отправляются. <a href="#/privacy">Конфиденциальность</a></p></div>
 </div><div class="calculation-result"> <div class="estimate"><span class="estimate-label">Стоимость услуг студии</span><output id="estimate" class="empty" aria-live="polite">Укажите площадь и этапы</output><div class="cost-scale" aria-hidden="true"><span></span></div><div class="range-labels"><span id="budget-min">30 000 ₽</span><span id="budget-max">450 000 ₽</span></div></div>
 <p class="estimate-note">Тарифы условные. Ремонт, мебель и материалы в расчёт не входят.</p></div><div class="form-actions"><button type="button" id="previous-step" disabled><span class="back-arrow">${arrow}</span><span class="previous-label">Назад</span></button><button type="button" id="next-step">К контактам ${arrow}</button><button class="submit-button" type="submit" hidden>Отправить заявку ${arrow}</button></div>
 </form></div><div id="form-success" class="success-message" hidden tabindex="-1" role="status"><h3>Форма заполнена</h3><p>Заявки из прототипа не отправляются.</p><button id="back-to-form" class="text-button" type="button">Вернуться к форме</button></div></div>`;
}
function contact(withFooter=true){
 return `<section class="contact-wrap inline-inquiry" id="contact"><div class="inquiry-intro"><h2>Сколько стоит ваш проект?</h2><p>Укажите площадь и выберите этапы. Если нужна помощь с выбором, переходите сразу к контактам.</p></div><div class="inline-form-mount"></div></section>${withFooter?footer():''}`;
}
function stageCount(i){
 return i===4?'ЖК «Сити Парк» · 142 м² · 5 этапов':`0${i+1}/05 · СТУДИЯ ИНТЕРЬЕРА OVAL`;
}
const stageSamples=[
 ['Обмерный план','До ремонта'],
 ['Мудборд','Фактуры'],
 ['Планировка','Развёртка'],
 ['Монтаж','Подбор отделки'],
 ['Гостиная','Столовая']
];
function stageExamples(i){
 return `<div class="stage-examples">${stageSamples[i].map((label,j)=>`<button type="button" aria-haspopup="dialog" class="stage-example"><img src="./assets/stages/${i+1}-${j+1}.jpg" alt="" decoding="async" fetchpriority="low"><span>${label}</span></button>`).join('')}</div>`;
}
const coverViews=[
 ['hero-room-angle-1.jpg','Вид на окна до ремонта'],
 ['hero-room-angle-2.jpg','Вид от окон до ремонта'],
 ['video/continuous-5.webp','Готовая гостиная']
];
function coverStrip(){
 return `<div class="hero-project-strip">
  <div class="cover-fact"><span>142 м²</span>Площадь квартиры</div>
  <button class="cover-fact cover-process" type="button"><span>5 этапов ${arrow}</span>От бетона до мебели</button>
  <div class="cover-project" role="group" aria-label="Ракурсы квартиры">
   <button class="cover-photo" type="button" aria-haspopup="dialog" aria-label="Увеличить фото">
    ${coverViews.map(([src,alt],i)=>`<img loading="lazy" src="./assets/${src}" alt="${alt}" aria-hidden="${i!==0}">`).join('')}
   </button>
   <div class="cover-info">
    <p>ЖК «Сити Парк»</p>
    <p>Москва, 2025<br>Пример проекта</p>
    <div class="cover-select">${coverViews.map(([,alt],i)=>`<button type="button" aria-label="${alt}" aria-pressed="${i===0}"></button>`).join('')}</div>
   </div>
  </div>
 </div>`;
}
function initCoverViews(root){
 const photo=root.querySelector('.cover-photo');
 const controls=root.querySelectorAll('.cover-select button');
 const views=photo.querySelectorAll('img');
 function select(index){
  controls.forEach((button,i)=>{
   button.setAttribute('aria-pressed',String(i===index));
   views[i].setAttribute('aria-hidden',String(i!==index));
  });
  photo.setAttribute('aria-label',`Увеличить фото «${views[index].alt}»`);
 }
 controls.forEach((button,i)=>button.addEventListener('click',()=>select(i)));
 select(0);
}
function home(){
 return `<section class="hero" id="process" aria-label="Пять этапов создания интерьера">
 <div class="hero-stage">
  <div class="hero-pictures"><img class="hero-still" src="./assets/video/continuous-start.webp" alt="Превращение пустой комнаты в готовый интерьер" fetchpriority="high"><div class="hero-media"></div></div><div class="hero-shade"></div>
  <div class="hero-intro hero-panel" data-screen="0">
   <div class="hero-title-group">
    <p class="hero-specialty">Дизайн интерьеров квартир и домов</p>
    <h1 class="hero-title"><a class="cover-word" href="#/" data-home>OVAL</a><span>От бетона</span> <span>до мебели</span></h1>
    <a class="hero-cta" href="#/portfolio"><span class="micro">Смотреть портфолио</span>${arrow}</a>
   </div>
   <button class="hero-start" type="button">5 этапов создания интерьера ${arrow}</button>
   ${coverStrip()}
  </div>
  ${stages.map((s,i)=>`<article class="hero-panel process-panel" data-screen="${i+1}" aria-hidden="true" inert><div class="stage-caption"><span class="stage-count">${stageCount(i)}</span><h2 class="stage-name">${s.name}</h2><p class="stage-description"><span class="stage-description-full">${s.description}</span><span class="stage-description-short">${shortStageDescriptions[i]}</span></p>${textButton("Смотреть портфолио","#/portfolio","stage-portfolio")}</div>${stageExamples(i)}</article>`).join('')}
  <p class="hero-media-status" role="status"></p><div class="hero-bottom-prompt"><span class="scroll-note">Посмотри, как мы работаем с пространством ${arrow}</span><a class="hero-about scroll-note" href="#/#about">Давайте познакомимся ${arrow}</a></div>
  <div class="stage-dots" aria-label="Выбрать этап"><div class="stage-rail-track" aria-hidden="true"><span class="stage-rail-thumb"></span></div>${['Коробка','Знакомство<br>и замер','Концепция<br>интерьера','Рабочая<br>документация','Сопровождение<br>реализации','Готовый<br>интерьер'].map((name,i)=>`<button class="stage-dot" data-stage="${i}" style="--stage-index:${i}" aria-label="0${i} ${name.replace('<br>',' ')} ${i*20}%"><span class="stage-dot-number">0${i}</span><span class="stage-dot-name">${name}</span><span class="stage-dot-percent">${i*20}%</span></button>`).join('')}</div>
  <div class="hero-cursor-cue" aria-hidden="true"><span class="cue-arrow cue-arrow-up">${arrow}</span><span>ЛИСТАЙТЕ</span><span class="cue-arrow">${arrow}</span></div>
 </div>
 <div class="reduced-stages">${stages.map((s,i)=>`<article class="reduced-stage"><img src="./assets/video/continuous-${i+1}.webp" alt="${s.alt}" loading="lazy"><div><span class="micro">${stageCount(i)}</span><h2>${s.name}</h2><p>${s.description}</p>${stageExamples(i)}${i===4?textButton("Давайте познакомимся","#/#about"):""}</div></article>`).join('')}</div></section>
 <dialog class="example-viewer" aria-labelledby="example-caption"><img alt=""><p id="example-caption"></p><form method="dialog"><button type="submit" aria-label="Закрыть" autofocus>×</button></form></dialog>
 <section class="section about-section" id="about" aria-labelledby="about-title"><div class="about-grid"><div class="about-wordmark">OVAL</div><div class="about-copy"><h2 id="about-title">Дизайн квартир и домов. Весь проект или отдельные этапы на выбор</h2></div></div></section>
 <section class="section projects-section" id="projects" aria-labelledby="projects-title"><div class="section-heading"><h2 id="projects-title">Наши проекты</h2>${allLink('Все проекты','#/portfolio')}</div><p class="projects-note">${projectNote}</p><div class="project-grid">${projects.map(projectCard).join('')}</div></section>
 ${servicesSection()}${reviewsSection()}${contact()}`;
}
function portfolio(){
 return `<div class="catalog-page"><div class="page-heading"><h1>Наши проекты</h1><p>${projectNote}</p></div><div class="project-grid">${projects.map(projectCard).join('')}</div></div>${contact()}`;
}
function projectPalette(project){
 const colors = [
  [project.toneName, project.tone], [project.inkName, project.ink],
  ['Мел', '#e6dfd2'], ['Орех', '#95755d']
 ];
 const finishes = [['Дуб','oak'], ['Керамогранит','stone'], ['Лён','linen']];
 return `<div class="project-samples" role="group" aria-label="Примеры цветов и материалов">
  <div class="sample-tones">${colors.map(([name,color])=>`<figure>
    <div class="palette-sample" style="--sample-color:${color}" aria-hidden="true"></div>
    <figcaption>${name}</figcaption></figure>`).join('')}</div>
  <div class="sample-finishes">${finishes.map(([name,texture])=>`<figure>
    <div class="palette-sample texture-${texture}" aria-hidden="true"></div>
    <figcaption>${name}</figcaption></figure>`).join('')}</div>
 </div>`;
}
function projectPage(project){
 const others=projects.filter(p=>p!==project).slice(0,3);
 const gallery=project.photos?project.photos.slice(1).map(photo=>photo.title):['Общая зона','Материалы и детали','Место для отдыха','Свет и настроение','Планировка'];
 const demoPrice=estimate(project.area,project.services).price;
 const results=['Обмерный план, задачи по комнатам и ориентир по бюджету.','План расстановки мебели, образцы отделки и визуализации.','Планы отделки, схемы освещения и розеток, чертежи для строителей.','Ответы строителям, уточнения к чертежам и подбор замен для материалов.'];
 return `<article class="project-page"><a href="#/portfolio" class="back-link">${arrow} Вернуться к проектам</a>
 <section class="case-passport" aria-labelledby="case-title"><div><h1 id="case-title" class="project-heading">${project.name}</h1><p>${project.type} · ${project.area} м²</p></div><div class="case-price-summary"><span>Стоимость дизайн-проекта</span><strong>${demoPrice}</strong><p>Условные тарифы, без ремонта и мебели</p><div class="case-actions"><button class="text-button" data-inquiry><span>Рассчитать свой проект</span><span class="arrow-box">${arrow}</span></button><a href="#/portfolio/${project.slug}#scope">Что входит в расчёт ${arrow}</a></div></div></section>
 <div class="detail-cover">${project.photos?projectPhoto(project.photos[0],true):placeholder(project)}${project.photos?`<div class="photo-credit"><p>Это концепция. Фотографии иллюстрируют идею проекта.</p><details class="photo-sources"><summary>Источники фотографий</summary><ul>${project.photos.map((photo,i)=>`<li><a href="https://www.pexels.com/photo/${photo.id}/" target="_blank" rel="noopener noreferrer">${i+1}. ${photo.title} · Pexels</a></li>`).join("")}</ul></details></div>`:''}</div>
 <section class="detail-intro" aria-labelledby="project-idea-title"><div class="project-description"><div class="project-idea"><div class="idea-label"><h2 id="project-idea-title">Идея проекта</h2><p class="idea-mood">${project.type} · ${project.area} м²</p></div><p class="project-brief">${project.brief}</p></div><div class="case-story ${project.photos?'has-photo':''}">${project.photos?`<figure class="case-story-image">${projectPhoto(project.photos[2])}</figure>`:''}<div class="case-story-copy"><div class="description-point"><h3>Задача</h3><p>${project.task}</p></div><div class="description-point"><h3>Решение</h3><p>${project.solution}</p></div>${projectPalette(project)}</div></div></div></section>
 <section class="case-scope" id="scope" aria-labelledby="scope-title"><div><h2 id="scope-title">Что входит в расчёт</h2><p>Стоимость этапов для ${project.area} м²</p></div><div class="case-deliverables">${project.services.map((i,n)=>`<div><span class="deliverable-number" aria-hidden="true">0${n+1}</span><h3>${stages[i].name}</h3><p>${results[i]}</p><span class="stage-price">${estimate(project.area,[i]).price}</span></div>`).join('')}</div><div class="case-budget"><div><h3>Услуги студии</h3><p class="case-amount">${demoPrice}</p><p>В калькуляторе можно изменить площадь и выбрать этапы.</p><button class="text-button" data-inquiry><span>Рассчитать свой проект</span><span class="arrow-box">${arrow}</span></button></div><div><h3>Отдельные расходы</h3><p>Ремонт, мебель и материалы в эту сумму не входят.</p></div><div><h3>Сроки</h3><p>Сроки проектирования и ремонта в примере не указаны.</p></div></div></section>
  <section class="gallery-section" aria-label="Галерея проекта"><div class="gallery-heading"><h2>Проект в деталях</h2><div class="gallery-controls"><span id="gallery-count" aria-live="polite">01 / ${String(gallery.length).padStart(2,"0")}</span><button class="icon-button previous" aria-label="Предыдущие изображения" disabled>${arrow}</button><button class="icon-button next" aria-label="Следующие изображения">${arrow}</button></div></div><div class="gallery-track" tabindex="0" aria-label="Фотографии проекта, прокручиваемая галерея">${gallery.map((title,i)=>`<figure class="gallery-item">${project.photos?projectPhoto(project.photos[i+1]):placeholder({...project,tone:i%2?'#dedcd3':project.tone},title,'Изображение будет здесь')}<figcaption>0${i+1} · ${title}</figcaption></figure>`).join('')}</div></section>

 </article>
 ${contact(false)}
 ${others.length?`<section class="other-projects compact-projects" aria-labelledby="other-projects-title"><div class="compact-projects-heading"><h2 id="other-projects-title">Другие проекты</h2>${allLink('Все проекты','#/portfolio')}</div><div class="compact-projects-list">${others.map(p=>`<a class="compact-project-link" href="#/portfolio/${p.slug}"><span class="compact-project-preview">${projectPhoto(p.photos?.[0]||quietLightPhotos[projects.indexOf(p)])}</span><span class="compact-project-copy"><span class="compact-project-name">${p.name}</span><span class="compact-project-meta">${p.type} · ${p.area} м²</span></span><span class="arrow-box">${arrow}</span></a>`).join('')}</div></section>`:''}${footer()}`;
}
let cleanup = [];
let currentRoute = null;
let currentHash = '';
let navigating = 0;
const scrollPositions = new Map();
let heroState = null;
let lastScroll = 0;
let scrollTick = false;
function parseLocation(){
 const hash=location.hash.slice(1)||'/';
 if(!hash.startsWith('/')) return {route:'/',anchor:hash};
 const [route,anchor='']=hash.split('#');
 return {route:route.replace(/\/$/,'')||'/',anchor};
}
function scrollToAnchor(anchor){
 const element=document.getElementById(anchor==='top'?'main':anchor);
 if(element) element.scrollIntoView({behavior:motionPreference.matches?'instant':'smooth',block:'start'});
}
let headerIdleTimer;
let headerOffset=0;
function updateHeader(){
 const y=window.scrollY,delta=y-lastScroll;
 const overHero=currentRoute==='/'&&heroState&&y<heroState.root.offsetHeight-80;
 header.classList.toggle('on-hero',Boolean(overHero));
 const atIntro=heroState&&Math.abs(heroState.root.getBoundingClientRect().bottom)<=1;
 if(motionPreference.matches||atIntro||overHero&&y<=heroState.root.offsetTop+1){clearTimeout(headerIdleTimer);headerOffset=0;header.classList.remove('is-scrolling');}
 else if(Math.abs(delta)>.2){
  clearTimeout(headerIdleTimer);header.classList.add('is-scrolling');
  headerOffset=Math.min(header.offsetHeight+8,headerOffset+Math.abs(delta)*.8);
  headerIdleTimer=setTimeout(()=>{headerOffset=0;header.classList.remove('is-scrolling');header.style.transform='translateY(0)';},850);
 }
 header.style.transform=`translateY(${-headerOffset}px)`;
 lastScroll=y;
}
header.addEventListener('focusin',()=>{clearTimeout(headerIdleTimer);headerOffset=0;header.classList.remove('is-scrolling');header.style.transform='translateY(0)';});
function updateHero(){heroState?.sync();}
window.addEventListener('scroll',()=>{
 if(scrollTick)return;
 scrollTick=true;requestAnimationFrame(()=>{updateHeader();updateHero();scrollTick=false;});
},{passive:true});
function initHero(){
 const root=document.querySelector('.hero');
 if(!root){heroState=null;return;}
 initCoverViews(root);
 heroState=createVideoHero(root);const instance=heroState;cleanup.push(()=>instance.destroy());
}
function initHeroCursor(){
 const hero=document.querySelector('.hero'),cue=hero?.querySelector('.hero-cursor-cue');
 if(!cue)return;
 const surface=hero.querySelector('.hero-stage'),fine=matchMedia('(hover:hover) and (pointer:fine)');
 const controller=new AbortController(),signal=controller.signal;
 let frame=0,x=0,y=0,hasPointer=false;
 function hide(){cue.classList.remove('is-visible');}
 function paint(){
  frame=0;
  if(!hasPointer||!fine.matches||motionPreference.matches||document.querySelector("dialog[open]")){hide();return;}
  const rect=surface.getBoundingClientRect(),under=document.elementFromPoint(x,y);
  if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom||!under||under.closest('a,button,input,textarea,select,dialog')||under.closest('#header')){hide();return;}
  const left=Math.max(16,Math.min(x+8,innerWidth-cue.offsetWidth-16));
  const top=Math.max(16,Math.min(y+8,innerHeight-cue.offsetHeight-16));
  cue.style.transform=`translate3d(${left}px,${top}px,0)`;
  cue.classList.add('is-visible');
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(paint);}
 document.addEventListener('pointermove',event=>{
  if(event.pointerType==='touch'){hasPointer=false;hide();return;}
  hasPointer=true;x=event.clientX;y=event.clientY;schedule();
 },{passive:true,signal});
 document.addEventListener('pointerout',event=>{if(!event.relatedTarget){hasPointer=false;hide();}},{signal});
 document.addEventListener('keydown',()=>{hasPointer=false;hide();},{signal});
 window.addEventListener('blur',()=>{hasPointer=false;hide();},{signal});
 window.addEventListener('scroll',schedule,{passive:true,signal});
 window.addEventListener('resize',schedule,{passive:true,signal});
 fine.addEventListener('change',schedule,{signal});
 const dialogObserver=new MutationObserver(schedule);dialogObserver.observe(menu,{attributes:true,attributeFilter:['open']});
 cleanup.push(()=>{controller.abort();dialogObserver.disconnect();cancelAnimationFrame(frame);hide();});
}
function typeset(root){
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 const shortWord=/(^|[\s(«])([вксуоиа]|во|на|по|из|от|до|не|за|для|без|при|под|над|со|об|ко|через|между|перед|про|из-за|из-под|но|или|№|§) (?=\S)/giu;
 for(let node=walk.nextNode();node;node=walk.nextNode()){
  const parent=node.parentElement;
  if(parent.closest('script,style,input,textarea'))continue;
  let text=node.data.replace(shortWord,'$1$2\u00a0').replace(/(\d) (м²|₽|°[CС])/gu,'$1\u00a0$2');
  // Keep short endings together without locking long phrases on narrow screens.
  if(parent.matches('p,blockquote,li,h1.project-heading,h2') && parent.childNodes.length===1){
   text=text.replace(/(^| )([^ ]+) ([^ ]+)$/u,(match,gap,left,right)=>
    left.length+right.length<=16 ? gap+left+'\u00a0'+right : match);
  }
  node.data=text;
 }
}
const deliverables=[
 ['Обмерный план помещения','Список задач для каждой комнаты','Ориентир по бюджету'],
 ['Планировка с расстановкой мебели','Палитра цветов и образцы материалов','Визуализации интерьера'],
 ['Планы отделки стен и полов','Схемы освещения и розеток','Чертежи деталей для строителей'],
 ['Ответы на вопросы строителей','Уточнения к чертежам по ходу ремонта','Варианты замены материалов']
];
function servicesSection(){
 const services=stages.slice(0,deliverables.length);
 return `<section class="section services-section" id="services" aria-labelledby="services-title">
 <h2 id="services-title">Что входит в проект</h2>
 <div class="services-tabs" role="tablist" aria-labelledby="services-title">${services.map((stage,i)=>`<button role="tab" id="service-tab-${i}" aria-controls="service-panel-${i}" aria-selected="${i===0}" tabindex="${i?-1:0}"><span aria-hidden="true">0${i+1}</span>${stage.name}</button>`).join('')}</div>
 ${services.map((stage,i)=>`<div class="service-panel" role="tabpanel" id="service-panel-${i}" aria-labelledby="service-tab-${i}" ${i?'hidden':''}>
 <div class="service-media">${picture(i)}</div>
 <div class="service-copy"><h3>Что вы получите</h3><ul>${deliverables[i].map(item=>`<li>${item}</li>`).join('')}</ul>
 <p class="service-price">${estimate(1,[i]).price} за м²</p><p class="service-note">Условный тариф</p>
 <button class="text-button" data-service="${i}"><span>Рассчитать стоимость</span><span class="arrow-box">${arrow}</span></button></div></div>`).join('')}</section>`;
}
function reviewsSection(){
 return `<section class="section reviews-section" id="reviews" aria-labelledby="reviews-title"><h2 id="reviews-title">Отзывы о работе студии</h2>
 <div class="review-story"><div class="review-copy"><div class="review-content" aria-live="polite" aria-atomic="true"></div>
 <div class="review-controls"><span class="review-count"></span><button class="icon-button previous" aria-label="Предыдущий отзыв">${arrow}</button><button class="icon-button next" aria-label="Следующий отзыв">${arrow}</button></div></div><div class="review-media"></div></div></section>`;
}
function onSwipe(element,move){
 let start;
 element.addEventListener('touchstart',event=>{start=event.touches.length===1?event.touches[0]:null;},{passive:true});
 element.addEventListener('touchcancel',()=>{start=null;});
 element.addEventListener('touchend',event=>{
  if(!start)return;
  const end=event.changedTouches[0],dx=end.clientX-start.clientX,dy=end.clientY-start.clientY;
  start=null;
  if(Math.abs(dx)>48&&Math.abs(dx)>1.5*Math.abs(dy))move(-Math.sign(dx));
 });
}
function initServices(){
 const section=document.querySelector('#services');if(!section)return;
 const tabs=[...section.querySelectorAll('[role=tab]')],panels=section.querySelectorAll('.service-panel');
 let current=0;
 function select(index,focus){
  current=(index+tabs.length)%tabs.length;
  tabs.forEach((tab,i)=>{
   tab.tabIndex=i===current?0:-1;
   tab.setAttribute('aria-selected',i===current);
   panels[i].hidden=i!==current;
  });
  const active=tabs[current];
  if(focus)active.focus({preventScroll:true});
  if(active.parentElement.scrollWidth>active.parentElement.clientWidth)active.scrollIntoView({block:'nearest',inline:'nearest'});
 }
 tabs.forEach((tab,i)=>{
  tab.addEventListener('click',()=>select(i,true));
  tab.addEventListener('keydown',event=>{
   const index={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:tabs.length-1}[event.key];
   if(index===undefined)return;
   event.preventDefault();select(index,true);
  });
  panels[i].querySelector('[data-service]').addEventListener('click',()=>{
   document.querySelector('#inquiry-form').dispatchEvent(new CustomEvent('servicechoice',{detail:i}));
   heroState?.cancel();
   scrollToAnchor('contact');
  });
  onSwipe(panels[i],direction=>select(current+direction,false));
 });
}
function initReviews(){
 const story=document.querySelector('.review-story');if(!story)return;
 const content=story.querySelector('.review-content'),media=story.querySelector('.review-media');
 let index=0;
 function show(delta){
  index=(index+delta+reviews.length)%reviews.length;
  const [quote,label]=reviews[index],project=projects[index];
  story.dataset.project=project.slug;
  story.style.setProperty('--review-tone',project.tone);
  content.innerHTML=`<p class="review-label">${label} · Пример отзыва</p><blockquote>«${quote}»</blockquote>${allLink(project.name,'#/portfolio/'+project.slug)}`;
  typeset(content);
  media.innerHTML=projectPhoto(project.photos[1]);
  story.querySelector('.review-count').textContent=`0${index+1} / 0${reviews.length}`;
  if(delta&&!motionPreference.matches)[content,media].forEach(el=>el.animate([{opacity:.4,transform:`translateX(${delta*8}px)`},{opacity:1,transform:'none'}],{duration:240,easing:'ease-out'}));
 }
 story.querySelector('.previous').addEventListener('click',()=>show(-1));
 story.querySelector('.next').addEventListener('click',()=>show(1));
 story.querySelector('.review-controls').addEventListener('keydown',event=>{
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
  event.preventDefault();show(event.key==='ArrowLeft'?-1:1);
 });
 onSwipe(story,show);
 show(0);
}
function initFooter(){
 const footer=document.querySelector('.full-footer');if(!footer)return;
 const observer=new IntersectionObserver(entries=>entries.forEach(entry=>footer.classList.toggle('gradient-visible',entry.isIntersecting)),{threshold:.5});
 observer.observe(footer.querySelector('.footer-bottom'));cleanup.push(()=>observer.disconnect());
}
function initReveal(){
 if(motionPreference.matches)return;
 document.documentElement.classList.add('js-motion');
 const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target);}}),{threshold:.08,rootMargin:'0px 0px -20px 0px'});
 document.querySelectorAll('.reveal').forEach(el=>observer.observe(el));cleanup.push(()=>observer.disconnect());
}
function initCaseMotion(){
 const page=document.querySelector('.project-page');if(!page)return;
 const animations=new Set();
 const ease=getComputedStyle(document.documentElement).getPropertyValue('--ease').trim();
 function cancel(){animations.forEach(a=>a.cancel());animations.clear();}
 function entrance(element){
  if(keyboardNavigation||motionPreference.matches)return;
  const frames=[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}];
  const animation=element.animate(frames,{duration:250,easing:ease});
  animations.add(animation);animation.finished.then(()=>animations.delete(animation)).catch(()=>{});
 }
 const observer=new IntersectionObserver(entries=>entries.forEach(entry=>{
  if(!entry.isIntersecting)return;
  observer.unobserve(entry.target);entrance(entry.target);
 }),{threshold:.08});
 page.querySelectorAll('.project-idea,.case-story-copy,.case-scope>div:first-child,.case-deliverables,.case-budget,.gallery-heading').forEach(element=>observer.observe(element));
 document.addEventListener('keydown',cancel,true);
 motionPreference.addEventListener('change',cancel);
 cleanup.push(()=>{observer.disconnect();cancel();document.removeEventListener('keydown',cancel,true);motionPreference.removeEventListener('change',cancel);});
}
const wideInquiry=matchMedia('(min-width:900px)');
function placeSummary(){
 const form=document.querySelector('#inquiry-form');
 const intro=form.closest('.inline-inquiry')?.querySelector('.inquiry-intro');
 const summary=document.querySelector('.request-summary');
 const focused=document.activeElement;
 const restoreFocus=summary.contains(focused);
 if(intro){
  const contacts=form.dataset.step==='2';
  intro.querySelector('h2').textContent=contacts?'Обсудим ваш проект':'Сколько стоит ваш проект?';
  intro.querySelector(':scope > p').hidden=contacts;
 }
 if(intro&&wideInquiry.matches&&form.dataset.step==='2'&&!document.querySelector('#form-content').hidden)intro.append(summary);
 else form.querySelector('.contact-fields').prepend(summary);
 if(restoreFocus)focused.focus();
}
wideInquiry.addEventListener('change',placeSummary);
function initForm(){
 const form=document.querySelector('#inquiry-form');if(!form||form.dataset.ready)return;form.dataset.ready='true';
 const area=form.querySelector('#area'),name=form.querySelector('#client-name'),phone=form.querySelector('#phone'),output=form.querySelector('#estimate');
 const summary=form.querySelector('.request-summary');
 function areaValue(){return Number(area.value.trim().replace(',','.'));}
 function areaValid(){return !area.value.trim()||(/^\d+(?:[.,]\d)?$/.test(area.value.trim())&&areaValue()>=1&&areaValue()<=10000);}
 function setError(input,id,message){form.querySelector(`#${id}`).textContent=message;input.setAttribute('aria-invalid',message?'true':'false');}
 function recalculate(){
  const selected=[...form.querySelectorAll('[name="stage"]:checked')].map(el=>Number(el.value));
  const valid=areaValid();setError(area,'area-error',valid?'':'Введите площадь от 1 до 10 000 м², не больше одного знака после запятой.');
  if(!valid||!area.value.trim()||!selected.length){output.textContent='Для расчёта нужны площадь и этапы';output.classList.add('empty');form.querySelector('.cost-scale').style.setProperty('--from','0%');form.querySelector('.cost-scale').style.setProperty('--to','0%');return;}
  const {min,max,price}=estimate(areaValue(),selected);
  output.textContent=price;output.classList.remove('empty');
  const floor=Math.min(30000,Math.floor(min/10000)*10000),ceiling=Math.max(450000,Math.ceil(max/10000)*10000);
  const scale=form.querySelector('.cost-scale');scale.style.setProperty('--from',((min-floor)/(ceiling-floor)*100)+'%');scale.style.setProperty('--to',((max-floor)/(ceiling-floor)*100)+'%');
  form.querySelector('#budget-min').textContent=money.format(floor)+' ₽';form.querySelector('#budget-max').textContent=money.format(ceiling)+' ₽';
 }
 area.addEventListener('input',recalculate);form.querySelectorAll('[name="stage"]').forEach(el=>el.addEventListener('change',recalculate));
 const calculator=form.querySelector('.calculator'),fields=form.querySelector('.contact-fields');
 let calculationSkipped=false;
 function step(number,skip=false,focus=true,direct=false){
  form.toggleAttribute('data-direct',direct);
  form.querySelector('.previous-label').textContent=direct?'К расчёту':'Назад';
  calculationSkipped=number===2&&skip;
  form.querySelector('.form-lead').hidden=number===2;
  form.querySelector('.calculation-result').hidden=number===2;
  calculator.hidden=number===2;fields.hidden=number===1;form.dataset.step=number;document.querySelector('#previous-step').disabled=number===1;document.querySelector('#next-step').hidden=number===2;form.querySelector('[type=submit]').hidden=number===1;document.querySelector('#help-choice').hidden=number===2;
  form.querySelectorAll('[data-step-label]').forEach(label=>{if(Number(label.dataset.stepLabel)===number)label.setAttribute('aria-current','step');else label.removeAttribute('aria-current');});
  const selected=[...form.querySelectorAll('[name="stage"]:checked')].map(el=>stages[Number(el.value)].name);
  summary.querySelector('.summary-property').textContent=skip?'Без расчёта':[form.querySelector('[name="propertyType"]:checked').value,!skip&&area.value.trim()&&areaValid()?`${area.value.trim()} м²`:''].filter(Boolean).join(' · ');
  summary.querySelector('.summary-services').textContent=skip?'Поможем определить площадь и состав работ.':selected.length?selected.join(' · '):'Нужные этапы выберем вместе.';
  summary.querySelector('.summary-price').textContent=skip||output.classList.contains('empty')?'Стоимость уточним при обсуждении проекта.':output.textContent;
  placeSummary();

  form.querySelector('.form-scroll').scrollTo({top:0,behavior:'instant'});
  if(focus){
   const target=number===2?name:area;
   target.focus();
   if(menu.contains(form))target.scrollIntoView({block:'nearest',behavior:'instant'});
  }
 }
 form.querySelector('[data-step-label="1"]').addEventListener('click',()=>step(1));
 function continueToContacts(){
  if(form.dataset.step==='2')return;
  recalculate();
  if(!areaValid()){area.focus();return;}
  step(2);
 }
 form.querySelector('[data-step-label="2"]').addEventListener('click',continueToContacts);
 document.querySelector('#next-step').addEventListener('click',continueToContacts);
 document.querySelector('#help-choice').addEventListener('click',()=>step(2,true));
 form.querySelector('.edit-calculation').addEventListener('click',()=>step(1));
 document.querySelector('#previous-step').addEventListener('click',()=>step(1));
 form.addEventListener('projectcontext',event=>{
  const project=event.detail;
  if(form.dataset.project===(project?.slug||''))return;
  form.dataset.project=project?.slug||'';
  area.value=project?.area??'';
  form.elements.propertyType.value=project?.type==='Загородный дом'?'Дом':'Квартира';
  form.querySelectorAll('[name=stage]').forEach(input=>{input.checked=project?.services.includes(Number(input.value))??false;});
  setError(name,'name-error','');setError(phone,'phone-error','');
  recalculate();
  const context=form.querySelector('.inquiry-project');context.hidden=!project;
  context.textContent=project?`По проекту «${project.name}»`:'';
  form.elements.referenceProject.value=project?.name||'';

  document.querySelector('#form-success').hidden=true;document.querySelector('#form-content').hidden=false;
  step(1,false,false);
 });
 form.addEventListener('servicechoice',event=>{
  form.querySelectorAll('[name=stage]').forEach(input=>{input.checked=Number(input.value)===event.detail;});
  document.querySelector('#form-success').hidden=true;document.querySelector('#form-content').hidden=false;
  recalculate();step(1,false,false);area.focus({preventScroll:true});
 });
 form.addEventListener('drawerstep',event=>{
  document.querySelector('#form-success').hidden=true;document.querySelector('#form-content').hidden=false;
  recalculate();
  const direct=event.detail===2;
  step(event.detail,direct,false,direct);
 });
 form.addEventListener('returninline',()=>{
  if(form.hasAttribute('data-direct')&&!document.querySelector('#form-content').hidden)step(1,false,false);
 });
 name.addEventListener('input',()=>setError(name,'name-error',''));phone.addEventListener('input',()=>setError(phone,'phone-error',''));
 form.addEventListener('submit',event=>{
  event.preventDefault();
  if(form.dataset.step!=='2'){continueToContacts();return;}
  let firstError=null;
  if(!calculationSkipped&&!areaValid()){step(1);recalculate();firstError=area;}
  const nameError=!name.value.trim()?'Напишите, как к вам обращаться.':'';setError(name,'name-error',nameError);if(nameError&&!firstError)firstError=name;
  const digits=phone.value.replace(/\D/g,'');const phoneError=digits.length<7||digits.length>15||!/^\+?[\d\s()-]+$/.test(phone.value.trim())?'Введите телефон: от 7 до 15 цифр, можно с кодом страны.':'';setError(phone,'phone-error',phoneError);if(phoneError&&!firstError)firstError=phone;
  if(firstError){firstError.focus();return;}
  document.querySelector('#form-content').hidden=true;const success=document.querySelector('#form-success');success.hidden=false;placeSummary();success.focus({preventScroll:true});success.scrollIntoView({behavior:motionPreference.matches?'instant':'smooth',block:'center'});
 });
 document.querySelector('#back-to-form').addEventListener('click',()=>{
  document.querySelector('#form-success').hidden=true;
  document.querySelector('#form-content').hidden=false;
  if(!menu.contains(form)&&form.hasAttribute('data-direct'))step(2,true,false);
  placeSummary();name.focus();
 });
}
function initGallery(){
 const track=document.querySelector('.gallery-track');if(!track)return;
 const prev=document.querySelector('.gallery-controls .previous'),next=document.querySelector('.gallery-controls .next'),count=document.querySelector('#gallery-count');
 const items=[...track.children];
 const offset=item=>item.offsetLeft-items[0].offsetLeft;
 const format=n=>String(n).padStart(2,'0');
 function update(){
  prev.disabled=track.scrollLeft<5;next.disabled=track.scrollLeft>=track.scrollWidth-track.clientWidth-5;
  // Count full frames only. The sliver of the next slide on phones is a hint.
  const stride=items.length>1?offset(items[1]):track.clientWidth;
  if(!stride)return;
  const visible=Math.min(items.length,1+Math.floor((track.clientWidth-items[0].offsetWidth+1)/stride));
  const first=Math.max(1,Math.min(items.length-visible+1,1+Math.round(track.scrollLeft/stride)));
  const last=first+visible-1;
  const range=visible>1?`${format(first)}–${format(last)}`:format(first);
  const label=`${range} / ${format(items.length)}`;
  if(count.textContent!==label)count.textContent=label;
 }
 function move(direction){const step=items.length>1?offset(items[1]):track.clientWidth;track.scrollBy({left:direction*step,behavior:motionPreference.matches||keyboardNavigation?'instant':'smooth'});}
 prev.addEventListener('click',()=>move(-1));next.addEventListener('click',()=>move(1));track.addEventListener('scroll',update,{passive:true});track.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();move(e.key==='ArrowRight'?1:-1);}});
 window.addEventListener('resize',update);cleanup.push(()=>window.removeEventListener('resize',update));update();
}
function initPalette(){
 const section=document.querySelector('.project-palette');if(!section)return;
 const preview=section.querySelector('.palette-preview');
 const finePointer=matchMedia('(hover:hover) and (pointer:fine)');
 const controller=new AbortController(),signal=controller.signal;
 let frame=0,active=null,x=0,y=0,scrollBlocked=false;
 function hide(){active=null;preview.classList.remove('is-visible');cancelAnimationFrame(frame);frame=0;}
 function position(){
  frame=0;
  const width=preview.offsetWidth,height=preview.offsetHeight,pad=16;
  const left=x+24+width>innerWidth-pad?x-width-24:x+24;
  preview.style.transform=`translate3d(${Math.max(pad,Math.min(left,innerWidth-width-pad))}px,${Math.max(pad,Math.min(y-height*.35,innerHeight-height-pad))}px,0)`;
 }
 section.querySelectorAll('.palette-row').forEach(button=>{
  const sample=document.getElementById(button.getAttribute('aria-controls'));
  function show(event){
   if(!finePointer.matches||event.pointerType==='touch'||button.getAttribute('aria-expanded')==='true')return;
   if(scrollBlocked){if(event.type!=='pointermove'||(event.clientX===x&&event.clientY===y))return;scrollBlocked=false;}
   if(active!==button){preview.innerHTML=sample.innerHTML;active=button;}
   x=event.clientX;y=event.clientY;
   if(!frame)frame=requestAnimationFrame(position);
   preview.classList.add('is-visible');
  }
  button.addEventListener('pointerenter',show,{signal});
  button.addEventListener('pointermove',show,{signal});
  button.addEventListener('pointerleave',hide,{signal});
  button.addEventListener('click',()=>{
   const open=button.getAttribute('aria-expanded')!=='true';hide();
   section.querySelectorAll('.palette-row').forEach(other=>{other.setAttribute('aria-expanded','false');const panel=document.getElementById(other.getAttribute('aria-controls'));panel.getAnimations().forEach(a=>a.cancel());panel.hidden=true;});
   button.setAttribute('aria-expanded',String(open));sample.hidden=!open;
   if(open&&!keyboardNavigation)sample.animate([{opacity:0},{opacity:1}],{duration:200,easing:getComputedStyle(document.documentElement).getPropertyValue('--ease').trim()});
  },{signal});
 });
 section.querySelectorAll('.palette-group').forEach(group=>group.addEventListener('toggle',()=>{
  hide();
  if(!group.open)group.querySelectorAll('.palette-row').forEach(button=>{
   button.setAttribute('aria-expanded','false');
   const sample=document.getElementById(button.getAttribute('aria-controls'));
   sample.getAnimations().forEach(a=>a.cancel());sample.hidden=true;
  });
 },{signal}));
 section.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  hide();const open=section.querySelector('[aria-expanded="true"]');
  if(open){open.setAttribute('aria-expanded','false');document.getElementById(open.getAttribute('aria-controls')).hidden=true;open.focus({preventScroll:true});}
 },{signal});
 window.addEventListener('scroll',()=>{scrollBlocked=true;hide();},{passive:true,signal});
 window.addEventListener('resize',hide,{signal});
 window.addEventListener('blur',hide,{signal});
 document.addEventListener('keydown',hide,{signal});
 finePointer.addEventListener('change',hide,{signal});
 cleanup.push(()=>{hide();controller.abort();});
}
const legalRoutes=['/privacy','/terms','/details'];
function setInquiryContext(route){
 const project=projects.find(p=>route===`/portfolio/${p.slug}`);
 document.querySelector('#inquiry-form').dispatchEvent(new CustomEvent('projectcontext',{detail:project||null}));
}
async function render(){
 const {route,anchor}=parseLocation();
 if(route===currentRoute){
  if(anchor&&heroState){if(anchor==='process'||anchor==='top')heroState.reset();else heroState.cancel();heroState.bypassUntil=performance.now()+1200;}currentHash=location.hash;if(anchor)scrollToAnchor(anchor);else window.scrollTo({top:0,behavior:'instant'});return;}
 const token=++navigating;
 const hadRoute=currentRoute!==null;
 if(hadRoute)scrollPositions.set(currentRoute,window.scrollY);
 if(menu.open)menu.close();
 const veil=document.querySelector('#page-transition');
 veil.getAnimations().forEach(animation=>animation.cancel());veil.style.opacity='0';
 cleanup.forEach(fn=>fn());cleanup=[];heroState=null;
 menu.querySelector('.inquiry-mount').append(document.querySelector('.contact-form'));placeSummary();
 currentRoute=route;currentHash=location.hash;
 if(route==='/'){main.innerHTML=home();document.title='OVAL · пространство для вашей жизни';}
 else if(legalRoutes.includes(route)){main.innerHTML=legalPage(route);document.title='OVAL: информация';}
 else if(route==='/portfolio'){main.innerHTML=portfolio();document.title='Наши проекты · OVAL';}
 else {const project=projects.find(p=>route===`/portfolio/${p.slug}`);if(project){main.innerHTML=projectPage(project);document.title=`${project.name} · OVAL`;}else{main.innerHTML=`<section class="not-found"><h1>Проект не найден</h1><p>Возможно, адрес изменился. Другие истории ждут вас в портфолио.</p>${textButton('Вернуться к проектам','#/portfolio')}</section>${footer()}`;document.title='Проект не найден · OVAL';}}
 window.scrollTo({top:anchor?0:(scrollPositions.get(route)||0),behavior:'instant'});
 placeInquiry();typeset(main);initHero();initHeroCursor();initReveal();initServices();initReviews();initFooter();initForm();
 // Reading a legal page leaves the current draft intact until a new inquiry starts.
 if(!legalRoutes.includes(route))setInquiryContext(route);
 initGallery();initPalette();initCaseMotion();clearTimeout(headerIdleTimer);headerOffset=0;header.classList.remove('is-hidden','is-scrolling');lastScroll=window.scrollY;updateHeader();
 if(hadRoute){main.focus({preventScroll:true});main.classList.remove('page-enter');main.getAnimations().forEach(animation=>animation.cancel());if(!keyboardNavigation&&!motionPreference.matches)main.animate([{opacity:.65},{opacity:1}],{duration:200,easing:'ease-out'});}
 if(anchor){requestAnimationFrame(()=>{const target=document.getElementById(anchor);if(target)target.scrollIntoView({behavior:'instant',block:'start'});updateHero();updateHeader();});}

}
menu.querySelector('.inquiry-mount').innerHTML=inquiry();initForm();
function placeInquiry(){const mount=document.querySelector('.inline-form-mount');if(mount&&!menu.open){
  const contact=document.querySelector('.contact-form');
  mount.append(contact);
  contact.querySelector('form').dispatchEvent(new Event('returninline'));
 }
 placeSummary();
}
let keyboardNavigation=false,drawerAnimation=null,drawerRevision=0;
document.addEventListener('keydown',event=>{
 if(event.key==='Tab')document.documentElement.classList.add('tab-navigation');
 keyboardNavigation=true;document.documentElement.classList.add('keyboard-input');},true);
document.addEventListener('pointerdown',()=>{keyboardNavigation=false;document.documentElement.classList.remove('keyboard-input','tab-navigation');},true);
function animateDrawer(open){
 const revision=++drawerRevision;
 const from=drawerAnimation?getComputedStyle(menu).transform:(open?'translateX(100%)':'translateX(0)');
 drawerAnimation?.cancel();
 if(motionPreference.matches||keyboardNavigation){if(!open)menu.close();return;}
 drawerAnimation=menu.animate([{transform:from},{transform:open?'translateX(0)':'translateX(100%)'}],{duration:open?350:220,easing:'cubic-bezier(.22,1,.36,1)',fill:'forwards'});
 drawerAnimation.finished.then(()=>{if(revision!==drawerRevision)return;if(!open)menu.close();drawerAnimation.cancel();drawerAnimation=null;}).catch(()=>{});
}
function openInquiry(step=2){
 const close=menu.querySelector('.close-menu');
 menu.classList.remove('navigation-only');
 menu.setAttribute('aria-label','Обсудить проект');
 close.setAttribute('aria-label','Закрыть заявку');
 menu.querySelector('.inquiry-mount').append(document.querySelector('.contact-form'));
 if(legalRoutes.includes(currentRoute))setInquiryContext(currentRoute);
 document.querySelector('#inquiry-form').dispatchEvent(new CustomEvent('drawerstep',{detail:step}));
 if(!menu.open)menu.showModal();
 close.focus({preventScroll:true});
 animateDrawer(true);
}
function closeInquiry(){animateDrawer(false);}
menu.addEventListener('cancel',event=>{event.preventDefault();closeInquiry();});
menu.addEventListener('close',()=>{drawerRevision++;drawerAnimation?.cancel();drawerAnimation=null;placeInquiry();});
const mobileMenuQuery=matchMedia('(max-width:767px)');
const socials=header.querySelector('.header-socials');
function labelMenu(){
 const toggle=header.querySelector('.menu-toggle');
 toggle.setAttribute('aria-label',mobileMenuQuery.matches?'Меню':'Обсудить проект');
 if(mobileMenuQuery.matches)menu.querySelector('.mobile-drawer-nav').append(socials);
 else toggle.before(socials);
}
labelMenu();mobileMenuQuery.addEventListener('change',()=>{labelMenu();if(menu.open&&menu.classList.contains('navigation-only')&&!mobileMenuQuery.matches)menu.close();});
document.querySelector('.menu-toggle').addEventListener('click',()=>{
 if(!mobileMenuQuery.matches){openInquiry();return;}
 menu.classList.add('navigation-only');menu.setAttribute('aria-label','Навигация');menu.querySelector('.close-menu').setAttribute('aria-label','Закрыть меню');
 if(!menu.open)menu.showModal();animateDrawer(true);
});
document.addEventListener('click',event=>{
 const trigger=event.target.closest('[data-inquiry],a[href="#/#contact"],a[href="#/#calculator"]');
 if(!trigger)return;event.preventDefault();event.stopImmediatePropagation();openInquiry(trigger.matches('[data-inquiry],a[href="#/#calculator"]')?1:2);
},true);
document.querySelector('.close-menu').addEventListener('click',closeInquiry);
menu.addEventListener('click',event=>{if(event.target===menu){const r=menu.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right)closeInquiry();}});
document.addEventListener('click',event=>{
 const link=event.target.closest('a');if(!link)return;
 if(link.matches('.brand,[data-home]')||link.getAttribute('href')==='#/#process'){
  event.preventDefault();if(menu.open)menu.close();scrollPositions.set('/',0);
  if(currentRoute==='/'){heroState?.reset();window.scrollTo({top:0,behavior:'instant'});history.replaceState(null,'','#/');currentHash='#/';updateHeader();}
  else location.hash='/#process';return;
 }
 if(heroState){
  const destination=link.getAttribute('href');
  if(link.hasAttribute('data-top')||destination==='#/'||destination==='#/#process')heroState.reset();else heroState.cancel();
  heroState.bypassUntil=performance.now()+1200;
 }
 if(link.hasAttribute('data-top')){event.preventDefault();window.scrollTo({top:0,behavior:motionPreference.matches?'instant':'smooth'});return;}
 if(link.getAttribute('href')===location.hash){event.preventDefault();const {anchor}=parseLocation();if(anchor)scrollToAnchor(anchor);else window.scrollTo({top:0,behavior:motionPreference.matches?'instant':'smooth'});}
 if(menu.open&&link.closest('dialog'))menu.close();
});
function startApp(){
 document.documentElement.classList.toggle('js-motion',!motionPreference.matches);
 window.addEventListener('hashchange',render);
 motionPreference.addEventListener('change',()=>{
  document.documentElement.classList.toggle('js-motion',!motionPreference.matches);
  const position=window.scrollY;
  currentRoute=null;
  render().then(()=>window.scrollTo({top:position,behavior:'instant'}));
 });
 render();
}
if('scrollRestoration' in history)history.scrollRestoration='manual';
// Safari can execute deferred local scripts before stylesheets are ready.
// Do not measure the film, section offsets or gallery in the unstyled layout.
if(document.readyState==='complete'||[...document.querySelectorAll('link[rel="stylesheet"]')].every(link=>link.sheet))startApp();
else window.addEventListener('load',startApp,{once:true});

const socialNotice=document.querySelector('#social-notice');
document.querySelectorAll('.header-social').forEach(button=>button.addEventListener('click',()=>socialNotice.showModal()));
socialNotice.addEventListener('click',event=>{if(event.target!==socialNotice)return;const r=socialNotice.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)socialNotice.close();});

document.addEventListener('click',event=>{
 if(event.target.matches('.example-viewer'))return event.target.close();
 const sample=event.target.closest('.stage-example,.cover-photo');
 if(!sample)return;
 const viewer=document.querySelector('.example-viewer');
 const image=sample.querySelector('img:not([aria-hidden="true"])');
 viewer.querySelector('img').src=image.src;
 viewer.querySelector('p').textContent=sample.matches('.cover-photo')?image.alt:sample.textContent;
 viewer.showModal();
});
