import { api, el, errorText, escape, go, icon } from './ui'
import { prose } from './typography'
import { coverUrl } from './covers'
import { editTop } from './top-editor'
import type { Top } from './top-types'
import type { CatalogEntry } from './types'

export function openTop(id: string) {
  go('top/' + id, location.hash.startsWith('#top/'))
}

export function selectionTabs(panel: HTMLDialogElement, entries: CatalogEntry[], startOnTops: boolean) {
  const collections = el('.collection-body', panel)
  const tabs = document.createElement('div')
  tabs.className = 'gallery-mode selection-tabs'
  tabs.setAttribute('role', 'group')
  tabs.setAttribute('aria-label', 'Раздел подборок')
  tabs.innerHTML = '<button data-mode="collections">Коллекции</button><button data-mode="tops">Топы</button>'
  const tops = document.createElement('div')
  tops.className = 'panel-body'
  tops.hidden = true
  collections.before(tabs)
  panel.append(tops)

  async function load() {
    tops.innerHTML = `<div class="panel-scroll">
      <div id="saved-tops" aria-live="polite">Загрузка…</div>
    </div>
    <footer class="panel-foot">
      <button class="primary" id="create-top">${icon('plus')}Создать топ</button>
    </footer>`
    el('#create-top', tops).onclick = () => {
      panel.close()
      editTop(entries, top => openTop(top.id))
    }
    const list = el('#saved-tops', tops)
    try {
      const items = await api<Top[]>('tops')
      if (!panel.open) return
      list.textContent = ''
      if (!items.length) {
        list.innerHTML = `<h2>Пока нет топов</h2><p>${prose('Создайте топ с нуля или откройте коллекцию и нажмите «Составить топ».')}</p>`
        return
      }
      const catalog = new Map(entries.map(e => [e.id, e]))
      for (const top of items) {
        const row = document.createElement('button')
        row.className = 'saved-top'
        const images = top.items.slice(0, 3).map(i => catalog.get(i.entryId)?.cover)
        row.innerHTML = `<span class="top-thumbs" aria-hidden="true">${images.map(src => src
          ? `<img alt="" loading="lazy" src="${escape(coverUrl(src,120))}">` : '<i></i>').join('') || '<i></i>'}</span>
          <span>${prose(top.name)}<small>${top.items.length} из ${top.limit}</small></span>${icon('next')}`
        row.onclick = () => {
          panel.close()
          openTop(top.id)
        }
        list.append(row)
      }
    } catch (reason) {
      list.textContent = errorText(reason)
      const retry = document.createElement('button')
      retry.className = 'under'
      retry.textContent = 'Повторить'
      retry.onclick = load
      list.append(retry)
    }
  }
  function select(showTops: boolean) {
    collections.hidden = showTops
    tops.hidden = !showTops
    tabs.querySelectorAll('button').forEach(button =>
      button.setAttribute('aria-pressed', String((button.dataset.mode === 'tops') === showTops)))
    if (showTops && !tops.childElementCount) void load()
  }
  el('[data-mode=collections]', tabs).onclick = () => select(false)
  el('[data-mode=tops]', tabs).onclick = () => select(true)
  select(startOnTops)
}
