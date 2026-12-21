const fold = text => text.toLowerCase().replaceAll('ё', 'е')

export function createCatalog(db) {
  const sql = query => db.prepare(query)
  db.exec(`
    CREATE INDEX IF NOT EXISTS entry_order ON entries(updated);
    CREATE TABLE IF NOT EXISTS catalog (
      key INTEGER PRIMARY KEY, id TEXT UNIQUE, updated INTEGER, position INTEGER, json TEXT
    );
    CREATE INDEX IF NOT EXISTS catalog_order ON catalog(updated,position);
  `)
  // Keep the same normalized columns on SQLite builds without the trigram tokenizer.
  if (!sql("SELECT 1 FROM sqlite_schema WHERE name='search_text'").get()) {
    try {
      db.exec(`CREATE VIRTUAL TABLE search_text USING fts5(title,creator,thoughts,recommendation,description,
        tokenize='trigram case_sensitive 1')`)
    } catch (error) {
      if (!/no such (module|tokenizer)/.test(error.message)) throw error
      db.exec('CREATE TABLE search_text(title,creator,thoughts,recommendation,description)')
    }
  }
  const indexed = sql("SELECT sql FROM sqlite_schema WHERE name='search_text'").get().sql.includes('VIRTUAL')
  // An older writer can invalidate a projection too. Fill missing rows on reopen.
  for (const action of ['UPDATE', 'DELETE']) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS invalidate_${action} AFTER ${action} ON entries BEGIN
      DELETE FROM search_text WHERE rowid=(SELECT key FROM catalog WHERE id=old.id);
      DELETE FROM catalog WHERE id=old.id;
    END`)
  }
  const summary = sql(`INSERT INTO catalog(id,updated,position,json)
    SELECT id,updated,rowid,? FROM entries WHERE id=?`)
  const insert = sql(`INSERT INTO search_text(rowid,title,creator,thoughts,recommendation,description)
    VALUES(?,?,?,?,?,?)`)
  function add(entry) {
    const { thoughts, notes = [], thoughtOrder, thoughtCreatedAt, recommendation, description, ...compact } = entry
    const diaryText = [thoughts, ...notes.map(note => note.text)].join('\n')
    const { lastInsertRowid } = summary.run(JSON.stringify(compact), entry.id)
    insert.run(lastInsertRowid, ...[entry.title, entry.creator, diaryText, recommendation, description]
      .map(value => fold(value ?? '')))
  }
  db.exec('BEGIN IMMEDIATE')
  try {
    const missing = sql('SELECT json FROM entries e WHERE NOT EXISTS (SELECT 1 FROM catalog WHERE id=e.id)')
    for (const row of missing.iterate()) add(JSON.parse(row.json))
    db.exec('COMMIT')
  } finally {
    if (db.isTransaction) db.exec('ROLLBACK')
  }

  // Title and creator already travel with the catalog. Only read the original
  // private text for hits that actually require a snippet.
  const source = sql('SELECT json FROM entries WHERE id=?')
  function search(query) {
    const term = fold(query.trim())
    if (!term) return []
    // Bound the phrase length for FTS. Always verify the entire literal in each field,
    // including one- and two-character queries which have no trigram.
    const prefix = Array.from(term.slice(0, 100)).slice(0, 32)
    const match = indexed && prefix.length >= 3
    const args = match ? ['"' + prefix.join('').replaceAll('"', '""') + '"'] : []
    const rows = sql(`SELECT c.id, CASE
      WHEN title=$term THEN 0
      WHEN instr(title,$term)=1 THEN 2
      WHEN instr(title,$term)>0 THEN 4
      WHEN instr(creator,$term)>0 THEN 6
      ELSE 8 END AS rank
      FROM search_text JOIN catalog c ON c.key=search_text.rowid
      WHERE ${match ? 'search_text MATCH ? AND' : ''}
        (instr(title,$term) OR instr(creator,$term) OR instr(thoughts,$term)
          OR instr(recommendation,$term) OR instr(description,$term))
      ORDER BY updated DESC,position DESC`).all({ $term: term }, ...args)
    const results = []
    for (const { id, rank } of rows) {
      if (rank < 8) {
        results.push({ id, rank, field: rank === 6 ? 'creator' : 'title' })
        continue
      }
      const entry = JSON.parse(source.get(id).json)
      // The index joins notes with newlines. Never excerpt across notes.
      const fields = [
        ['thoughts', entry.thoughts, 'initial'],
        ...(entry.notes ?? []).map(note => ['thoughts', note.text, note.id]),
        ['recommendation', entry.recommendation],
        ['description', entry.description]
      ]
      for (const [field, text, noteId] of fields) {
        if (!text) continue
        const index = fold(text).indexOf(term)
        if (index < 0) continue
        let start = Math.max(0, index - 14)
        let end = Math.min(text.length, index + 90)
        if (/^[\uDC00-\uDFFF]$/.test(text[start])) start--
        if (/^[\uDC00-\uDFFF]$/.test(text[end])) end++
        const snippet = (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '')
        results.push({ id, rank, field, snippet, ...(noteId ? { noteId } : {}) })
        break
      }
    }
    return results
  }
  return { add, search, list: () => sql('SELECT json FROM catalog ORDER BY updated DESC,position DESC').all() }
}
