import './top-share.css'
import { loadDetails } from './details'
import { coverUrl } from './covers'
import { guestOrigin } from './sharing'
import { prose } from './typography'
import { api, ApiError, el, errorText, escape, icon, page } from './ui'
import type { Top, TopField, TopSnapshot } from './top-types'
import type { CatalogEntry } from './types'

const labels: Record<TopField, string> = {
  creator: 'Автор или режиссёр', year: 'Год', rating: 'Оценка',
  comment: 'Почему здесь', description: 'Описание'
}
const rank = (index: number) => String(index + 1).padStart(2, '0')
type Link = { id: string, expiresAt: number, url?: string }

function publication(top: TopSnapshot, cover: (index: number) => string) {
  return `<article class="top-publication">
    <header><span>Топ / ${top.items.length}</span><h1>${prose(top.name)}</h1><p>${prose(top.intro)}</p></header>
    ${top.items.map((item, index) => {
      const byline = [item.creator, item.year].filter(Boolean).join(' · ')
      return `<section>
        <b>${rank(index)}</b>
        ${item.cover ? `<img loading="lazy" src="${escape(cover(index))}" alt="">` : ''}
        <div><h2>${prose(item.title)}</h2>
          ${byline ? `<div class="top-byline">${prose(byline)}</div>` : ''}
          ${item.rating ? `<strong aria-label="Оценка ${item.rating} из 10">${icon('star')} ${item.rating}</strong>` : ''}
        </div>
        ${item.comment ? `<p>${prose(item.comment)}</p>` : ''}
        ${item.description ? `<details><summary>Описание ${icon('plus')}</summary><p>${prose(item.description)}</p></details>` : ''}
      </section>`
    }).join('')}
  </article>`
}

export function guestTop(top: TopSnapshot, token: string) {
  document.title = top.name + ' — Культурный архив'
  page.innerHTML = publication(top, index => String(top.items[index].cover))
}

export function shareTop(source: Top, entries: CatalogEntry[]) {
  // Rating writes can update catalogue objects in place while the dialog is open.
  const top = structuredClone(source)
  const catalogue = new Map(entries.map(entry => [entry.id, entry]))
  const works = top.items.flatMap(item => {
    const entry = catalogue.get(item.entryId)
    return entry ? [{ ...entry }] : []
  })
  const versions = works.map(work => work.updatedAt)
  const blocked = !top.items.length ? 'Добавьте произведения в топ, чтобы создать ссылку или постер.'
    : works.length !== top.items.length ? 'Не все карточки доступны. Обновите страницу перед публикацией.' : ''
  const path = `tops/${encodeURIComponent(top.id)}/shares`
  const origin = guestOrigin()
  const local = true
  const dialog = document.createElement('dialog')
  dialog.className = 'top-share'
  dialog.setAttribute('aria-labelledby', 'top-share-title')
  dialog.innerHTML = `<div class="share-layout side-panel">
    <header class="panel-head"><h1 id="top-share-title">Поделиться</h1>
      <button class="under top-switch" aria-controls="top-sample" aria-expanded="false">Предпросмотр</button>
      <button class="panel-close" aria-label="Закрыть" autofocus>${icon('close')}</button>
    </header>
    <div id="top-sample" role="region" aria-label="Предпросмотр для получателя" tabindex="0"></div>
    <div class="panel-scroll">
      <b>${prose(top.name)}</b>
      <p class="share-hint">Название, вступление и все позиции с обложками видны всегда. Личные мысли и даты из дневника останутся в архиве.</p>
      <div class="options">${Object.entries(labels).map(([field, label], index) =>
        `<label class="panel-section"><span class="panel-index" aria-hidden="true">${rank(index)}</span>
        ${label}<input class="panel-switch" type="checkbox" value="${field}" ${field === 'description' ? '' : 'checked'}></label>`
      ).join('')}</div>
      <details class="top-png"><summary>Постер PNG ${icon('plus')}</summary>
        <p class="share-hint">Выберите позиции для постера. По ссылке будет доступен весь топ.</p>
        ${works.map((work, index) => `<label>${rank(index)} <span>${prose(work.title)}</span><input class="panel-switch" type="checkbox" checked></label>`).join('')}
        <button class="under">Скачать постер PNG</button><p role="status"></p>
      </details>
      <div class="top-links"></div>
    </div>
    <footer class="panel-foot">
      <p class="share-hint">${local ? 'Ссылка откроется только в этом браузере.' : 'Любой, у кого есть ссылка, увидит эту версию топа.'} Срок действия — 24 часа.</p>
      <p role="alert"></p>
      <div class="top-result" hidden><p role="status"></p><input readonly aria-label="Ссылка"></div>
      <button class="primary">${icon('copy')} Создать ссылку и скопировать</button>
    </footer>
  </div>`
  document.body.append(dialog)
  const close = () => dialog.close()
  el('.panel-close', dialog).onclick = close
  window.addEventListener('popstate', close)
  dialog.onclose = () => {
    window.removeEventListener('popstate', close)
    dialog.remove()
  }
  dialog.showModal()

  const layout = el('.share-layout', dialog)
  const sample = el('#top-sample', dialog)
  const toggle = el('.top-switch', dialog)
  toggle.onclick = () => {
    const show = layout.classList.toggle('show-preview')
    toggle.setAttribute('aria-expanded', String(show))
    toggle.textContent = show ? 'К настройкам' : 'Предпросмотр'
    if (show) sample.focus()
  }
  const options = el('.options', dialog)
  const fields = () => [...options.querySelectorAll<HTMLInputElement>('input:checked')].map(input => input.value as TopField)
  const submit = el<HTMLButtonElement>('.primary', dialog)
  const error = el('[role=alert]', dialog)
  const result = el('.top-result', dialog)
  const address = el<HTMLInputElement>('input', result)
  address.onclick = () => address.select()
  const createLabel = submit.innerHTML
  let current: Link | undefined
  let descriptions: string[] | undefined
  let revision = 0
  async function update() {
    const request = ++revision
    current = undefined
    result.hidden = true
    address.value = ''
    error.textContent = ''
    const selected = fields()
    submit.innerHTML = createLabel
    submit.disabled = true
    if (selected.includes('description') && !descriptions) {
      sample.textContent = 'Загрузка описаний…'
      try {
        descriptions = await Promise.all(works.map(async work => (await loadDetails(work)).description))
      } catch (reason) {
        if (request !== revision) return
        sample.textContent = ''
        error.textContent = errorText(reason)
        submit.textContent = 'Повторить загрузку'
        submit.disabled = false
        submit.onclick = update
        return
      }
    }
    if (request !== revision) return
    const items = works.map((work, i) => ({
      title: work.title, cover: !!work.cover,
      creator: selected.includes('creator') ? work.creator : undefined,
      year: selected.includes('year') ? work.year ?? undefined : undefined,
      rating: selected.includes('rating') ? work.rating ?? undefined : undefined,
      comment: selected.includes('comment') ? top.items[i].comment : undefined,
      description: selected.includes('description') ? descriptions?.[i] : undefined
    }))
    sample.innerHTML = publication({ name: top.name, intro: top.intro, items }, i => coverUrl(works[i].cover, 720))
    submit.disabled = !items.length
    submit.onclick = create
  }
  if (blocked) {
    el('.panel-scroll .share-hint', dialog).textContent = blocked
    el('.panel-foot .share-hint', dialog).hidden = true
    toggle.hidden = options.hidden = el('.top-png', dialog).hidden = true
    submit.disabled = true
    el<HTMLButtonElement>('.top-png button', dialog).disabled = true
    sample.innerHTML = `<article class="top-publication"><header><h1>${prose(top.name)}</h1></header></article>`
  } else {
    options.onchange = update
    void update()
  }

  const links = el('.top-links', dialog)
  let listVersion = 0
  async function refresh() {
    const request = ++listVersion
    try {
      const active = await api<Link[]>(path)
      if (request !== listVersion) return
      links.textContent = active.length ? 'Активные ссылки' : ''
      for (const link of active) {
        const row = document.createElement('div')
        const date = new Date(link.expiresAt).toLocaleString('ru-RU')
        row.innerHTML = `<span>До ${date}</span><button class="under">Отключить</button>`
        const revoke = el<HTMLButtonElement>('button', row)
        revoke.onclick = async () => {
          revoke.disabled = true
          try {
            await api(path + '/' + encodeURIComponent(link.id), {}, 'DELETE')
            if (current?.id === link.id) void update()
            row.remove()
            if (!links.children.length) links.textContent = 'Все ссылки отключены'
            void refresh()
          } catch (reason) {
            error.textContent = errorText(reason)
            revoke.disabled = false
          }
        }
        links.append(row)
      }
    } catch (reason) {
      if (request !== listVersion) return
      links.innerHTML = '<button class="under">Повторить загрузку ссылок</button>'
      el('button', links).onclick = refresh
      error.textContent = errorText(reason)
    }
  }
  void refresh()

  async function create() {
    submit.disabled = true
    options.inert = true
    error.textContent = ''
    try {
      if (!current) {
        current = await api<Link & { url: string }>(path, {
          fields: fields(), updatedAt: top.updatedAt, versions
        })
        if (!dialog.open || !dialog.isConnected) return
        void refresh()
        result.hidden = false
        address.value = new URL(current.url!, origin).href
        submit.innerHTML = icon('copy') + ' Скопировать ещё раз'
      }
      const status = el('[role=status]', result)
      try {
        await navigator.clipboard.writeText(address.value)
        status.textContent = 'Ссылка скопирована'
      } catch {
        status.textContent = 'Скопируйте адрес вручную'
        address.select()
      }
    } catch (reason) {
      error.textContent = reason instanceof ApiError && reason.status === 409
        ? 'Ссылка не создана. Обновите страницу и проверьте предпросмотр заново.'
        : errorText(reason)
      void refresh()
    } finally {
      submit.disabled = false
      options.inert = false
    }
  }

  const png = el('.top-png', dialog)
  const download = el<HTMLButtonElement>('button', png)
  const status = el('[role=status]', png)
  const positions = [...png.querySelectorAll('input')]
  png.onchange = () => {
    status.textContent = ''
    download.disabled = !positions.some(input => input.checked)
  }
  download.onclick = async () => {
    download.disabled = true
    positions.forEach(input => input.disabled = true)
    status.textContent = 'Создаём постер…'
    try {
      const indices = works.map((_, i) => i).filter(i => positions[i].checked)
      const blob = await posterPNG(top.name, works, indices, fields())
      if (!dialog.open) return
      const link = document.createElement('a')
      link.download = top.name + '.png'
      link.href = URL.createObjectURL(blob)
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      status.textContent = 'Постер готов'
    } catch {
      status.textContent = 'Не удалось создать постер. Проверьте обложки и попробуйте ещё раз.'
    } finally {
      positions.forEach(input => input.disabled = false)
      download.disabled = false
    }
  }
}

async function posterPNG(name: string, works: CatalogEntry[], indices: number[], fields: TopField[]) {
  // Bound memory for mobile canvas even at 30 positions.
  const columns = indices.length <= 4 ? Math.min(indices.length, 2) : 3
  const size = columns === 1 ? 680 : columns === 2 ? 440 : 320
  const gutter = 36
  const row = size * 1.5 + 150
  const canvas = document.createElement('canvas')
  canvas.width = (size + gutter) * columns + gutter
  canvas.height = 220 + Math.ceil(indices.length / columns) * row
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'black'
  ctx.font = 'bold 18px Helvetica, Arial'
  ctx.fillText('КУЛЬТУРНЫЙ АРХИВ', gutter, 48)

  function lines(text: string, x: number, y: number, width: number, height: number, count: number) {
    const chars = Array.from(text.replace(/\s+/g, ' ').trim())
    while (chars.length && count-- > 0) {
      let n = 1
      while (n < chars.length && ctx.measureText(chars.slice(0, n + 1).join('')).width <= width) n++
      if (n < chars.length) {
        const space = chars.lastIndexOf(' ', n)
        if (space > 0) n = space
      }
      const line = chars.splice(0, n).join('').trim()
      if (chars[0] === ' ') chars.shift()
      ctx.fillText(line + (!count && chars.length ? '…' : ''), x, y, width)
      y += height
    }
  }
  ctx.font = 'bold 52px Helvetica, Arial'
  lines(name.toUpperCase(), gutter, 115, canvas.width - 2 * gutter, 56, 2)
  for (const [position, index] of indices.entries()) {
    const work = works[index]
    const x = gutter + position % columns * (size + gutter)
    const y = 220 + Math.floor(position / columns) * row
    const h = size * 1.5
    ctx.fillStyle = '#f8f7f5'
    ctx.fillRect(x, y, size, h)
    if (work.cover) {
      const image = new Image()
      image.src = coverUrl(work.cover, 720)
      await image.decode()
      const scale = Math.min(size / image.naturalWidth, h / image.naturalHeight)
      const w = image.naturalWidth * scale
      const height = image.naturalHeight * scale
      ctx.drawImage(image, x + (size - w) / 2, y + (h - height) / 2, w, height)
    } else {
      ctx.fillStyle = '#ccc'
      ctx.font = `bold ${size * .72}px Helvetica, Arial`
      ctx.fillText(rank(index), x + size * .1, y + size, size * .8)
    }
    ctx.fillStyle = 'black'
    ctx.fillRect(x, y + h + 14, size, 2)
    ctx.font = 'bold 36px Helvetica, Arial'
    ctx.fillText(rank(index), x, y + h + 56)
    ctx.font = 'bold 22px Helvetica, Arial'
    lines(work.title.toUpperCase(), x + 54, y + h + 45, size - 54, 25, 2)
    ctx.font = '18px Helvetica, Arial'
    const byline = [fields.includes('creator') && work.creator, fields.includes('year') && work.year].filter(Boolean)
    lines(byline.join(' · '), x + 54, y + h + 98, size - 54, 21, 1)
    if (fields.includes('rating') && work.rating) ctx.fillText(work.rating + '/10', x, y + h + 98)
  }
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    canvas.width = 0
    if (blob) resolve(blob)
    else reject(new Error('PNG'))
  }, 'image/png'))
}
