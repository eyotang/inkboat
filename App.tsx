import { mount, signal,  Text, View, Scroll, Storage } from "nsh"
import { Window } from "nsh/desktop"
import { Button, Input } from "nsh/base"
import { initial, decode, chapter, book, count, snapshot, replace } from "./library"

function Action(p:{label:string, run:()=>void}) {
  return <Button class="rounded-lg bg-[#245e55] px-3 py-2" onPress={()=>p.run()}><Text class="text-white">{p.label}</Text></Button>
}
function App(){
  const key="library.v1"
  const data=signal(initial()), status=signal("正在读取"), ready=signal(false)
  const query=signal(""), replacement=signal("")
  const b=()=>data().books[data().index]
  const c=()=>b().chapters[b().index]
  let revision=0
  Storage.getItem(key).then(raw=>{
    data.set(decode(raw))
    ready.set(true)
    status.set("本地写作")
  }).catch(()=>status.set("读取失败，已禁止写入"))
  function edit(change:()=>void){
    if(!ready()) return
    change()
    data.set({...data()})
    const id=++revision
    status.set("保存中")
    Storage.setItem(key,JSON.stringify(data())).then(()=>{
      if(id===revision) status.set("已保存")
    },()=>{if(id===revision) status.set("保存失败，请复制备份")})
  }
  const matches=()=>b().chapters.map((item,i)=>({item,i})).filter(({item})=>item.title.includes(query())||item.body.includes(query()))
  return <View class="flex-1 flex-row bg-[#faf9f5]">
    <View class="w-[230px] bg-[#e7eee9] p-4 gap-3">
      <Text class="text-xl font-bold text-[#245e55]">砚舟 InkBoat · 书架</Text>
      <Action label="新建作品" run={()=>edit(()=>{data().index=data().books.push(book(data().books.length+1))-1;query.set("")})}/>
      <Scroll class="flex-1"><Each of={data().books.map((item,i)=>({item,i}))}>{row=>
        <Button class="py-2" onPress={()=>edit(()=>{data().index=row().i;query.set("")})}><Text>{row().i===data().index?"● ":""}{row().item.name}</Text></Button>
      }</Each></Scroll>
      <Action label="新建章节" run={()=>edit(()=>{b().index=b().chapters.push(chapter(b().chapters.length+1))-1;query.set("")})}/>
      <Input placeholder="全书搜索" value={query()} onChange={e=>query.set(e.value)} />
      <Scroll class="flex-1"><Each of={matches()}>{row=>
        <Button class="py-2" onPress={()=>edit(()=>{b().index=row().i})}><Text>{row().i===b().index?"● ":""}{row().item.title}</Text></Button>
      }</Each></Scroll>
      <Text>作品设定</Text>
      <Input class="h-24 bg-white p-2" multiline placeholder="人物与大纲" value={b().notes} onChange={e=>edit(()=>{b().notes=e.value})}/>
    </View>
    <View class="flex-1 p-6 gap-4">
      <View class="flex-row items-center gap-3">
        <Input class="flex-1" placeholder="作品名" value={b().name} onChange={e=>edit(()=>{b().name=e.value})}/>
        <Text>{status()}</Text>
      </View>
      <Input class="text-xl font-bold" placeholder="章节名" value={c().title} onChange={e=>edit(()=>{c().title=e.value})}/>
      <Input class="flex-1 bg-white p-5 text-lg" multiline placeholder="开始写作" value={c().body} onChange={e=>edit(()=>{c().body=e.value})}/>
      <Text>本章 {count(c().body)} 字 · 全书 {b().chapters.reduce((n,x)=>n+count(x.body),0)} 字</Text>
      <View class="flex-row gap-2 items-center">
        <Input class="flex-1" placeholder="替换为" value={replacement()} onChange={e=>replacement.set(e.value)}/>
        <Action label="本章替换" run={()=>edit(()=>replace(c(),query(),replacement()))}/>
        <Action label="留存版本" run={()=>edit(()=>snapshot(c()))}/>
        <Action label="恢复上版" run={()=>edit(()=>{if(c().history.length)c().body=c().history.shift()!})}/>
      </View>
    </View>
  </View>
}
mount(()=><Window id="main">{App}</Window>)
