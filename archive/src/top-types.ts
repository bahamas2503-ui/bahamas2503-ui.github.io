export type Top = {
  id: string
  name: string
  intro: string
  limit: number
  items: { entryId: string, comment: string }[]
  updatedAt: number
}

export type TopField = 'creator' | 'year' | 'rating' | 'comment' | 'description'
export type TopSnapshot = {
  name: string
  intro: string
  items: {
    title: string
    cover: boolean
    creator?: string
    year?: number
    rating?: number
    comment?: string
    description?: string
  }[]
}
