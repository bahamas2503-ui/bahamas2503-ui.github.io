import seed from './demo.json'
import type { Entry } from './types'
import type { Note } from './notes'
import type { Top } from './top-types'
import { ApiError } from './ui'

type Group = { id:string, name:string, entryIds:string[], filter:null | {
  year:number|null, type:string, genre:string, rating?:number, minRating?:boolean
}}
type Link = { id:string, owner:string, expiresAt:number, url:string, snapshot:object }
type Store = { entries:Entry[], notes:Note[], groups:Group[], tops:Top[], links:Link[] }
const key = 'archive-demo-v1:' + location.pathname
const uuid = () => crypto.randomUUID()
const fold = (s:string) => s.trim().toLowerCase().replaceAll('ё','е')
const deleted = new Map<string,Entry>()
function read(): Store {
  const saved = localStorage.getItem(key)
  if (saved) return JSON.parse(saved)
  return { entries: seed.map((e,i) => ({
    ...e, type:e.type as Entry['type'], id:'demo-'+i, updatedAt:1, thoughts:'',
    recommendation:'', noteCount:0, rating:null, activityDate:null
  })), notes:[], groups:[], tops:[], links:[] }
}

type Input = Partial<Entry & Top> & {
  query?:string, included?:boolean, filter?:Group['filter'], fields?:string[], noteId?:string,
  text?:string, date?:string, undo?:string
}
export function demo(path:string, data:Input, method:string):unknown {
  if (path === 'session') return { authenticated:sessionStorage.getItem(key)==='in' }
  if (path === 'login') return sessionStorage.setItem(key,'in')
  if (path === 'logout') return sessionStorage.removeItem(key)
  const db = read()
  const now = Date.now()
  db.links = db.links.filter(l => l.expiresAt > now)
  function save(result:unknown) {
    try { localStorage.setItem(key,JSON.stringify(db)) }
    catch { throw new ApiError(507,'Недостаточно места в браузере. Попробуйте уменьшить обложку.') }
    return result
  }
  const [kind,id,action,child] = path.split('/')
  const missing = ():never => { throw new ApiError(404,'Запись не найдена') }
  const get = (id:string) => db.entries.find(e => e.id===id) ?? missing()
  const query = fold(data.query || '')
  if (path==='catalog') return db.entries
  if (kind.startsWith('covers?')) {
    const params = new URLSearchParams(path.split('?')[1])
    return db.entries.filter(e => e.type===params.get('type') && e.cover && fold(e.title).includes(fold(params.get('title')||''))).map(e=>e.cover).slice(0,4)
  }
  if (kind==='diary') return db.notes.filter(n => db.entries.some(e=>e.id===n.entryId)
    && fold(n.text+' '+get(n.entryId).title).includes(query)).sort((a,b)=>(b.date||'').localeCompare(a.date||''))
  if (kind==='search') return db.entries.flatMap(e => {
    const note = db.notes.find(n=>n.entryId===e.id && fold(n.text).includes(query))
    const fields = ['title','creator','description','recommendation','thoughts'] as const
    const values = {...e, thoughts:note?.text||''}
    const field = fields.find(f=>fold(values[f]).includes(query))
    return field ? [{id:e.id,field,rank:fields.indexOf(field),snippet:values[field],noteId:field==='thoughts'?note?.id:undefined}] : []
  })
  if (kind==='public') {
    const link = db.links.find(l=>l.id===id) ?? missing()
    return {...link.snapshot,now,expiresAt:link.expiresAt}
  }
  if (kind==='shares' || (action==='shares' && method==='DELETE')) {
    db.links=db.links.filter(l=>l.id!==(child||id))
    return save({})
  }
  if (action==='shares') {
    if (method==='GET') return db.links.filter(l=>l.owner===id)
    const include = (e:Entry,comment?:string) => {
      const values = {...e,comment,thoughts:db.notes.find(n=>n.entryId===e.id && n.id===data.noteId)?.text}
      const extra = Object.entries(values).filter(([k])=>data.fields?.includes(k))
      return {title:e.title,cover:e.cover,...Object.fromEntries(extra)}
    }
    const top = db.tops.find(t=>t.id===id)
    const snapshot = top ? {top:{name:top.name,intro:top.intro,items:top.items.map(i=>include(get(i.entryId),i.comment))}} : {entry:include(get(id))}
    const token = uuid()
    const link = {id:token,owner:id,snapshot,expiresAt:now+86400000,url:location.pathname+'#s/'+token}
    db.links.push(link)
    return save(link)
  }
  if (kind==='collections') {
    if (!id && method==='GET') return db.groups
    if (method==='DELETE') { db.groups=db.groups.filter(g=>g.id!==id); return save({}) }
    if (!id) {
      const group = {name:data.name!,id:uuid(),filter:data.filter??null,entryIds:[]}
      db.groups.unshift(group)
      return save(group)
    }
    const group = db.groups.find(g=>g.id===id) ?? missing()
    group.entryIds=group.entryIds.filter(i=>i!==child)
    if(data.included) group.entryIds.push(child)
    return save(group)
  }
  if (kind==='tops') {
    if (method==='GET') return db.tops
    db.tops=db.tops.filter(t=>t.id!==id)
    if(method==='DELETE') return save({})
    const top={id:id||uuid(),name:data.name!,intro:data.intro||'',items:data.items!,limit:data.limit!,updatedAt:now}
    db.tops.unshift(top)
    return save(top)
  }
  if (kind!=='entries') return missing()
  if (action==='restore') {
    const original=deleted.get(data.undo!) ?? missing()
    db.entries.unshift(original)
    deleted.delete(data.undo!)
    return save(original)
  }
  const entry = id ? get(id) : {...data,id:uuid(),updatedAt:now} as Entry
  if (action==='collection-count') return {count:db.groups.filter(g=>{
    const f=g.filter
    return !f ? g.entryIds.includes(id) : (!f.type||f.type===entry.type) && (!f.year||f.year===entry.year)
      && (!f.genre||entry.genres.includes(f.genre)) && (f.rating==null||(f.minRating?(entry.rating||0)>=f.rating:(entry.rating||0)===f.rating))
  }).length}
  const notes=()=>db.notes.filter(n=>n.entryId===entry.id)
  if (method==='GET') return action==='notes'?notes():entry
  if (id && data.updatedAt!=null && entry.updatedAt!==data.updatedAt) throw new ApiError(409,'Карточка изменилась. Обновите страницу.')
  entry.updatedAt=now
  if (method==='DELETE' && !action) {
    const undo=uuid()
    deleted.set(undo,entry)
    db.entries=db.entries.filter(e=>e.id!==id)
    for (const t of db.tops) t.items=t.items.filter(i=>i.entryId!==id)
    return save({undo})
  }
  if (!id) db.entries.unshift(entry)
  if (action==='rating') entry.rating=data.rating!
  else if (!action) Object.assign(entry,data,{updatedAt:now})
  const first=notes().at(-1)
  const noteId=(action==='notes'?data.id:first?.id)||uuid()
  if (action==='notes' && method==='DELETE') db.notes=db.notes.filter(n=>n.id!==child)
  else if (action==='notes'||(!action && data.thoughts)) {
    const note=db.notes.find(n=>n.id===noteId)
    const text=action==='notes'?data.text!:data.thoughts!
    if(note) Object.assign(note,{text,date:data.date??note.date})
    else db.notes.unshift({id:noteId,entryId:entry.id,text,date:data.date||new Date().toLocaleDateString('sv-SE'),createdAt:now})
  }
  entry.noteCount=notes().length
  entry.thoughts=notes().at(-1)?.text||''
  return save(action==='notes'?{entry,id:noteId}:entry)
}
