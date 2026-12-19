export const chapter = (n:number) => ({title:'第'+n+'章',body:'',history:[] as string[]})
export const book = (n:number) => ({name:'作品 '+n,notes:'',chapters:[chapter(1)],index:0})
export const initial = () => ({books:[book(1)],index:0})
export type Library = ReturnType<typeof initial>
export function decode(raw:string|null|undefined): Library {
  if (raw == null) return initial()
  const data: Library = JSON.parse(raw)
  if (!Array.isArray(data.books) || !data.books[data.index]) throw Error('作品索引异常')
  for (const b of data.books) {
    if (typeof b.name !== 'string' || typeof b.notes !== 'string' ||
        !Array.isArray(b.chapters) || !b.chapters[b.index]) throw Error('章节索引异常')
    for (const c of b.chapters) {
      if (typeof c.title !== 'string' || typeof c.body !== 'string' ||
          !Array.isArray(c.history) || c.history.some(x=>typeof x !== 'string')) throw Error('正文异常')
    }
  }
  return data
}
export const count = (text:string) => Array.from(text.replace(/\s/g,'')).length
export function snapshot(c:ReturnType<typeof chapter>) {
  if (c.history[0] !== c.body) c.history = [c.body,...c.history].slice(0,10)
}
export function replace(c:ReturnType<typeof chapter>, find:string, value:string) {
  if (!find || !c.body.includes(find)) return
  snapshot(c)
  c.body = c.body.split(find).join(value)
}
