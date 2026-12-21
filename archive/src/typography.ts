// Display only. The spaces, paragraph breaks and search offsets stay intact.
export function escape(text = '') {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

const leading = /^[«„“"(]?(?:в|во|к|ко|с|со|у|о|об|обо|от|ото|до|за|из|из-за|из-под|на|над|по|под|при|про|для|без|через|перед|между|и|а|но|или|да|не|ни|что|как|я|мы|вы|он|она|это|№|§|чтобы|даже)$/iu
const trailing = /^(?:же|ли|бы|б|г\.|год[ау]?|лет|час(?:а|ов)?|минут[ы]?|секунд[ы]?|МБ|·|—)[.,!?]?$/iu

// Keep short prepositions with their object, particles with the previous word,
// and a short final pair together. Never join across a manual line break.
export function prose(text = '', match = -1, length = 0) {
  if (length <= 0 || match + length > text.length) match = -1
  const matchEnd = match < 0 ? -1 : match + length
  // A highlighted phrase can contain several groups or be inside one.
  // Never split it into separate marks, even when it crosses a group boundary.
  function fragment(start: number, end: number) {
    const open = match >= start && match < end
    const close = matchEnd > start && matchEnd <= end
    const before = open ? escape(text.slice(start, match)) + '<mark>' : ''
    const after = close ? '</mark>' + escape(text.slice(matchEnd, end)) : ''
    return before + escape(text.slice(open ? match : start, close ? matchEnd : end)) + after
  }

  let output = ''
  let cursor = 0
  let start = 0
  let last = ''
  let end = 0
  function group() {
    if (end - start <= last.length) return
    if (match < start && matchEnd > start && matchEnd <= end) return
    if (match >= start && match < end && matchEnd > end) return
    output += fragment(cursor, start) + '<span class="keep">' + fragment(start, end) + '</span>'
    cursor = end
  }

  for (const word of text.matchAll(/\S+/gu)) {
    const next = word.index!
    const stop = next + word[0].length
    const final = stop === text.length || /[\r\n]/.test(text[stop])
    const together = next - end === 1 && text[end] === ' ' && (
      leading.test(last) || trailing.test(word[0]) ||
      (/^\d+$/.test(last) && /^[а-яё]/iu.test(word[0])) || (final && stop - start <= 20)
    )
    if (!together || stop - start > 32) {
      group()
      start = next
    }
    last = word[0]
    end = stop
  }
  group()
  return output + fragment(cursor, text.length)
}
