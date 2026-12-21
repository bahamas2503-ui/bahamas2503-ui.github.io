import './calendar.css'
import { formatDay, isDay, today } from './dates'
import { el, icon } from './ui'

const months = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь']
// Keep civil date arithmetic independent of local clock changes, including skipped days.
const utc = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day))
const lastDay = (year: number, month: number) => utc(year, month + 1, 0).getUTCDate()

type Markers = (date: string) => { labels: string[], dots: string }

export function mountDatePicker(body: HTMLElement, initial: string, onSelect: (date: string) => void, markers?: Markers) {
  // Archive navigation updates its daily list immediately. In a form, browsing
  // dates only moves the cursor until the user explicitly picks a day.
  const inline = !markers
  let selected = isDay(initial) ? initial : ''
  let day = selected || today()
  body.innerHTML = `<div class="calendar-nav">
    <button type="button" id="calendar-month" aria-controls="calendar-months" aria-expanded="false"></button>
    <input id="calendar-year" inputmode="numeric" maxlength="4" aria-label="Год" autocomplete="off">
    <button type="button" id="${inline ? 'today-date' : 'calendar-today'}" class="under calendar-today">Сегодня</button>
    <button type="button" id="calendar-prev" aria-label="Предыдущий месяц">${icon('back')}</button>
    <button type="button" id="calendar-next" aria-label="Следующий месяц">${icon('back')}</button>
  </div>
  <div id="calendar-dates">
    <div class="calendar-week" aria-hidden="true">${'Пн Вт Ср Чт Пт Сб Вс'.split(' ').map(d => `<span>${d}</span>`).join('')}</div>
    <div id="calendar-days" role="group" aria-label="Дни месяца, выбор стрелками"></div>
  </div>
  <div id="calendar-months" role="group" aria-label="Месяцы, выбор стрелками" hidden>
    ${months.map((name, i) => `<button type="button" data-month="${i+1}">${name}</button>`).join('')}
  </div>`
  const month = el<HTMLButtonElement>('#calendar-month', body)
  const dates = el('#calendar-dates', body)
  const picker = el('#calendar-months', body)
  const options = [...picker.querySelectorAll('button')]
  const year = el<HTMLInputElement>('#calendar-year', body)
  const prev = el<HTMLButtonElement>('#calendar-prev', body)
  const next = el<HTMLButtonElement>('#calendar-next', body)
  const days = el('#calendar-days', body)

  function render(focus = false) {
    const [y, m] = day.split('-').map(Number)
    month.textContent = months[m - 1]
    month.setAttribute('aria-label', 'Месяц, ' + month.textContent)
    options.forEach((option, i) => {
      option.setAttribute('aria-pressed', String(m === i + 1))
      option.tabIndex = m === i + 1 ? 0 : -1
    })
    year.value = String(y)
    prev.disabled = y === 1000 && m === 1
    next.disabled = y === 9999 && m === 12
    const current = today()
    const offset = (utc(y, m, 1).getUTCDay() + 6) % 7
    days.replaceChildren()
    const count = lastDay(y, m)
    for (let d = 1; d <= count; d++) {
      const key = day.slice(0, 8) + String(d).padStart(2, '0')
      const marks = markers?.(key)
      const button = document.createElement('button')
      if (d === 1) button.style.gridColumnStart = String(1 + offset)
      button.dataset.day = key
      button.tabIndex = key === day ? 0 : -1
      button.setAttribute('aria-pressed', String(key === selected))
      if (key === current) button.setAttribute('aria-current', 'date')
      button.setAttribute('aria-label', [formatDay(key), ...(marks?.labels ?? [])].join(', '))
      button.innerHTML = `${d}${marks ? `<span>${marks.dots}</span>` : ''}`
      button.type = 'button'
      button.onclick = () => select(key, true, true)
      days.append(button)
    }

    if (focus) el('[tabindex="0"]', days).focus()
  }

  function select(key: string, focus = false, commit = !inline) {
    if (!isDay(key)) return
    day = key
    if (commit) {
      selected = key
      onSelect(key)
    }
    render(focus)
  }

  const currentMonth = () => Number(day.slice(5, 7))
  function setMonth(m: number, y = Number(day.slice(0, 4)), focus = false) {
    const d = Math.min(Number(day.slice(8)), lastDay(y, m))
    select(utc(y, m, d).toISOString().slice(0, 10), focus)
  }
  function showMonths(open: boolean) {
    dates.hidden = open
    picker.hidden = !open
    month.setAttribute('aria-expanded', String(open))
    if (open) {
      options.forEach(option => { option.tabIndex = option.matches('[aria-pressed=true]') ? 0 : -1 })
      el('[aria-pressed=true]', picker).focus()
    } else {
      month.focus()
    }
  }
  month.onclick = () => showMonths(!!picker.hidden)
  options.forEach((option, i) => {
    option.onclick = () => {
      setMonth(i + 1)
      showMonths(false)
    }
  })
  picker.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const index = options.indexOf(event.target as HTMLButtonElement)
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, Home: -index, End: 11 - index }
    if (!Object.hasOwn(steps, event.key)) return
    event.preventDefault()
    const target = options[index + steps[event.key]]
    if (!target) return
    options[index].tabIndex = -1
    target.tabIndex = 0
    target.focus()
  }
  prev.onclick = () => setMonth(currentMonth() - 1)
  next.onclick = () => setMonth(currentMonth() + 1)
  year.onfocus = () => year.select()
  // Finish updating before a pointer press on a day can blur the year field.
  function updateYear() {
    if (year.value !== day.slice(0, 4) && /^[1-9]\d{3}$/.test(year.value)) setMonth(currentMonth(), Number(year.value))
  }
  year.oninput = updateYear
  year.onchange = () => {
    updateYear()
    year.value = day.slice(0, 4)
  }
  year.onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault()
      year.blur()
    }
  }
  days.onkeydown = event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const [y, m, d] = day.split('-').map(Number)
    const weekday = (utc(y, m, d).getUTCDay() + 6) % 7
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday }
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault()
      setMonth(m + (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1), y, true)
    } else if (Object.hasOwn(steps, event.key)) {
      event.preventDefault()
      select(utc(y, m, d + steps[event.key]).toISOString().slice(0, 10), true)
    }
  }
  const todayButton = el('.calendar-today', body)
  todayButton.onclick = () => {
    if (!picker.hidden) showMonths(false)
    select(today(), false, true)
  }
  body.onkeydown = event => {
    if (event.key === 'Escape' && !picker.hidden) {
      event.preventDefault()
      showMonths(false)
    }
  }
  render()
  return () => {
    selected = ''
    if (!picker.hidden) showMonths(false)
    onSelect('')
    render()
    todayButton.focus()
  }
}
