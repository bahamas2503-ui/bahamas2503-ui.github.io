export type Entry = {
  id:string
  title:string
  type:'book'|'film'|'series'|'play'|'other'
  creator:string
  description:string
  thoughts:string
  noteCount?:number
  recommendation:string
  year:number|null
  activityDate:string|null
  genres:string[]
  rating:number|null
  cover:string
  updatedAt:number
}

export type CatalogEntry = Omit<Entry, 'description' | 'thoughts' | 'recommendation'>
