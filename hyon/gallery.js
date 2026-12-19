(() => {
  const visual = document.getElementById('p-img');
  function configure(product) {
    visual.dataset.detail = 'false';
    visual.onpointerdown = visual.onpointercancel = visual.onpointerup = null;
    if (product.cat !== 'urb') return;
    const texture = visual.querySelector('.pack').cloneNode(false);
    texture.classList.add('texture', 'alternate');
    texture.setAttribute('aria-label', 'Текстура пасты крупным планом');
    const choices = document.createElement('div');
    choices.className = 'views';
    choices.setAttribute('role','group');
    choices.setAttribute('aria-label','Вид продукта');
    const pack = visual.querySelector('.pack');
    function change(detail) {
      visual.dataset.detail = String(detail);
      pack.setAttribute('aria-hidden', String(detail));
      texture.setAttribute('aria-hidden', String(!detail));
      Array.from(choices.children).forEach((el,i) => el.setAttribute('aria-pressed',String(i===Number(detail))));
    }
    ['Упаковка', 'Текстура'].forEach((name, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = name;
      button.addEventListener('click', () => change(i===1));
      choices.append(button);
    });
    let start;
    visual.onpointerdown = e => {
      if (!e.isPrimary || e.pointerType==='mouse' || e.target.closest('button')) return;
      visual.setPointerCapture(e.pointerId);
      start = e.clientX;
    };
    visual.onpointercancel = () => {start = null};
    visual.onpointerup = e => {
      if (start == null || !e.isPrimary) return;
      if (Math.abs(e.clientX-start)>36) change(e.clientX<start);
      start = null;
    };
    visual.append(texture,choices);
    change(false);
  }
  document.addEventListener('hyon:product', event => configure(event.detail));
  if (visual.querySelector('.pack')) configure(byId(state.currentProduct));
})();
