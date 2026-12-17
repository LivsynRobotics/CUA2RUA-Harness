// Exercise the real web UI with a recording bridge, never a real mouse or keyboard.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const dir=process.argv[2]||__dirname+'/src'
const read=file=>fs.readFileSync(dir+'/'+file,'utf8')
const html=read('index.html')
assert.doesNotMatch(html,/确认操作|id="proposal"/)
function element(){
  return {value:'',hidden:false,style:{},classList:{toggle(){},add(){},remove(){}},
    querySelector:element,querySelectorAll:()=>[],setAttribute(){},append(){},remove(){},replaceChildren(){},
    getBoundingClientRect:()=>({bottom:72}),getContext:()=>({}),click(){this.onclick()}}
}
const elements=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],element()]))
const document={body:element(),getElementById:id=>elements[id],createElement:element,
  querySelector:element,querySelectorAll:()=>[]}
const messages=[]
let pendingTimer=null
const schedule=(f,ms)=>{assert.equal(ms,230);pendingTimer=f;return f}
const clear=f=>{if(f===pendingTimer)pendingTimer=null}
let layout
elements.compactText.getBoundingClientRect=()=>({bottom:110})
elements.skip.getBoundingClientRect=()=>({left:320})
const window={webkit:{messageHandlers:{bridge:{postMessage:m=>messages.push(m)}}}}
vm.runInNewContext(read('ui.js'),{window,document,innerWidth:394,innerHeight:211,
  ResizeObserver:class{constructor(f){layout=f}observe(){}},requestAnimationFrame(){},clearTimeout:clear,setTimeout:schedule})
const emit=(event,data={})=>window.receive({event,...data})
const count=()=>messages.filter(m=>m.op==='perform').length
const start=()=>{elements.prompt.value='给这个视频点赞';elements.send.click()}
const step=action=>emit('done',{action})
const like={action:'click',x:626,y:450,reason:'点击视频简介区的点赞按钮（大拇指图标，当前10.7万）',confirm:true}
start();step(like);assert.equal(count(),0)
emit('access',{ok:true});emit('watching')
start();step(like);assert.equal(count(),1)
emit('acted',{ok:true});step({...like,x:625});assert.equal(count(),1)
for(const action of ['click','doubleClick','scrollUp','scrollDown','type','key']){
  const before=count()
  start()
  step({action,x:42,y:93,confirm:true,text:action==='key'?'return':'测试',reason:'提交或发送'})
  assert.equal(count(),before+1,action)
  assert.equal(elements.control.disabled,false)
  emit('acted',{ok:true})
  assert.equal(messages.at(-1).op,'send')
  const speaks=messages.filter(m=>m.op==='speak').length
  emit('delta',{text:'已完成'});emit('done')
  assert.equal(elements.snippet.textContent,'✓ 给这个视频点赞')
  assert.equal(messages.filter(m=>m.op==='speak').length,speaks)
}
start();step({action:'click',x:-1,y:900});assert.equal(count(),7)
start();step(like);elements.control.click();assert.equal(messages.at(-1).op,'cancel')
emit('acted',{ok:true});assert.equal(messages.at(-1).op,'cancel')
start();step(like);assert.equal(count(),8)
if(process.argv[3]){
  const rows=fs.readFileSync(process.argv[3],'utf8').trim().split('\n').map(JSON.parse)
  const action=rows.find(r=>r.event==='done').action
  assert.equal(action.action,'click')
  assert.ok(Math.abs(action.x-700)<100&&Math.abs(action.y-750)<84)
  emit('access',{ok:true});emit('watching');start();step(action)
  assert.equal(count(),9)
}
console.log('PASS: six action types, legacy confirm flag, duplicate like, control off, invalid input, stop and late response')

// Playback controls are tested separately from task cancellation and permanent mute.
if(process.argv[3])elements.mic.click()
const reply=()=>{emit('delta',{text:'本条播报'});emit('done');assert.equal(messages.at(-1).op,'speak')}
start();reply()
assert.equal(elements.skip.hidden,false)
layout()
assert.equal(messages.at(-1).rects.at(-1)[2],316)
elements.skip.click()
assert.equal(elements.skip.hidden,true)
assert.equal(messages.at(-1).op,'mute')
assert.equal(pendingTimer,null)
assert.equal(elements.sound.title,'关闭朗读')
assert.equal(elements.status.textContent,process.argv[3]?'自动执行':'看屏中')
layout()
assert.equal(messages.at(-1).rects.at(-1)[2],394)
elements.live.click();elements.mic.click()
assert.equal(messages.at(-1).op,'listen')
emit('listening');emit('transcript',{text:'第一问'})
assert.equal(messages.at(-1).history.at(-1).text,'本条播报')
reply()
assert.equal(elements.skipFull.hidden,false)
const offset=messages.length
elements.skipFull.click();elements.skipFull.click()
emit('spoken')
assert.equal(elements.skipFull.hidden,true)
const tick=pendingTimer;pendingTimer=null;tick()
assert.deepEqual(messages.slice(offset).map(m=>m.op),['mute','listen'])
assert.equal(messages.at(-1).live,true)
emit('listening');emit('transcript',{text:'第二问'});reply()
elements.skip.click();elements.mic.click()
assert.equal(pendingTimer,null)
assert.equal(messages.at(-1).op,'cancel')
console.log('PASS: skip in both layouts, drag exclusion, one live resume, retained transcript, subsequent speech and stop')

emit('access',{ok:true});emit('watching')
const speechCount=()=>messages.filter(m=>m.op==='speak').length
const beforeQuiet=speechCount()
start();emit('delta',{text:'我先来看看。'})
assert.equal(elements.snippet.textContent,'给这个视频点赞')
step(like);emit('acted',{ok:true})
assert.ok(messages.at(-1).history.at(-1).text.includes(like.reason))
emit('delta',{text:'我已经点过赞了。现在页面显示点赞图标。'});emit('done')
assert.equal(speechCount(),beforeQuiet)
assert.doesNotMatch(elements.snippet.textContent,/页面显示/)
start()
assert.ok(messages.at(-1).history.at(-1).text.includes(like.reason))
assert.ok(messages.at(-1).history.at(-1).text.includes('现在页面显示点赞图标'))
assert.ok(!messages.at(-1).history.some(m=>m.text.includes('根据最新画面')))
emit('delta',{text:'答'});emit('delta',{text:'：十万。'})
assert.equal(elements.skip.hidden,false)
assert.equal(elements.snippet.textContent,'十万。')
elements.skip.click()
assert.equal(messages.at(-1).op,'cancel')
emit('done');assert.equal(speechCount(),beforeQuiet)
start();emit('delta',{text:'未完成：未找到目标按钮。请重试。'});emit('done')
assert.equal(messages.at(-1).text,'未找到目标按钮。')
emit('spoken')
start();step(like);emit('acted',{ok:true});emit('delta',{text:'答：查到 3 项。'});emit('done')
assert.equal(messages.at(-1).text,'查到 3 项。')
emit('spoken')
elements.mic.click();emit('listening');emit('transcript',{text:'打开计算器'})
const offsetQuiet=messages.length
emit('done',{local:true,success:true})
assert.equal(messages.length,offsetQuiet)
const again=pendingTimer;pendingTimer=null;again()
assert.equal(messages.at(-1).op,'listen')
emit('listening');emit('transcript',{text:'下一个问题'})
emit('delta',{text:'答：跳过我'});elements.skipFull.click()
assert.equal(messages.at(-1).op,'cancel')
assert.equal(typeof pendingTimer,'function')
elements.mic.click()
emit('config',{config:{quietActions:false}})
start();step(like);emit('acted',{ok:true});emit('delta',{text:'操作完成。'});emit('done')
assert.equal(messages.at(-1).text,'操作完成。')
console.log('PASS: quiet local and multi-step actions, streamed skip, question, failure, live loop, opt out')

// One command, many sequential tool results. No real desktop input is sent.
emit('spoken')
emit('config',{config:{quietActions:true}})
const runSteps=(goal,n)=>{
  const initial=count()
  elements.prompt.value=goal
  elements.send.click()
  const previous=messages.at(-1).history
  for(let i=1;i<=n;i++){
    const action={action:'scrollDown',x:400,y:500,reason:'浏览第 '+i+' 页'}
    step(action)
    assert.equal(messages.at(-1).op,'perform')
    assert.equal(elements.status.textContent,'执行第 '+i+' 步')
    if(i===7)step(action) // stale duplicate tool result before the native callback
    emit('acted',{ok:true})
    const next=messages.at(-1)
    assert.equal(next.op,'send')
    assert.equal(next.control,true)
    assert.equal(next.screen,true)
    assert.equal(elements.status.textContent,'核验第 '+i+' 步')
    assert.ok(next.text.startsWith('第 '+i+' 步已执行'))
    assert.equal(next.history.length,previous.length+2)
    assert.equal(next.history.at(-2).text,goal)
    const trace=next.history.at(-1).text
    assert.ok(trace.includes(action.reason))
    assert.ok(trace.includes('浏览第 1 页'))
    if(i===n)assert.equal(trace.split('\n').length,n)
    assert.equal(elements.control.disabled,false)
  }
  assert.equal(count(),initial+n)
}
runSteps('向下翻页，直到找到结尾',1000)
emit('delta',{text:'已完成'});emit('done')
assert.equal(elements.status.textContent,'自动执行')
assert.equal(elements.snippet.textContent,'✓ 向下翻页，直到找到结尾')
runSteps('持续向下浏览',12)
elements.mic.click()
assert.equal(messages.at(-1).op,'cancel')
const stopped=messages.length
emit('acted',{ok:true});step(like)
assert.equal(messages.length,stopped)
runSteps('另一轮操作',9)
step({action:'click',x:412,y:412,reason:'下一页'})
elements.control.click()
emit('acted',{ok:true})
assert.equal(messages.at(-1).op,'cancel')
assert.equal(elements.status.textContent,'看屏中')
start()
const prior=messages.at(-1).history
assert.ok(prior.some(m=>m.text.includes('浏览第 536 页')&&m.text.includes('浏览第 1000 页')))
assert.ok(prior.some(m=>m.text.includes('浏览第 12 页')&&m.text.includes('本轮已停止')))
console.log('PASS: 1000 steps under one instruction, archived steps, completion and manual stops')

elements.fresh.click()
assert.equal(messages.at(-1).op,'cancel')
elements.sound.click()
for(let i=0;i<100;i++){
  elements.prompt.value='问题'+i
  elements.send.click()
  const context=messages.at(-1).history
  assert.equal(context.length,2*i)
  for(let j=0;j<i;j++){
    assert.equal(context[j*2].text,'问题'+j)
    assert.equal(context[j*2+1].text,'回答'+j)
  }
  emit('delta',{text:'回答'+i});emit('done')
}
start();emit('error',{local:true,text:'模型上下文已满'})
assert.equal(elements.alert.hidden,false)
start()
assert.equal(messages.at(-1).history[0].text,'问题0')
assert.equal(messages.at(-1).history[199].text,'回答99')
elements.mic.click()
emit('access',{ok:true});emit('watching')
runSteps('清空时取消',8)
elements.prompt.value='新草稿'
elements.fresh.click()
assert.equal(messages.at(-1).op,'cancel')
const cleared=messages.length
emit('delta',{text:'迟到的文字'});step(like);emit('acted',{ok:true});emit('transcript',{text:'迟到的语音'})
assert.equal(messages.length,cleared)
assert.equal(elements.prompt.value,'新草稿')
elements.send.click()
assert.equal(messages.at(-1).history.length,0)
assert.equal(messages.at(-1).control,true)
assert.equal(messages.at(-1).screen,true)
emit('delta',{text:'答：新回复'});emit('done')
document.onkeydown({metaKey:true,key:'n'})
start()
assert.equal(messages.at(-1).history.length,0)
console.log('PASS: 100 full turns, context overflow, button and Cmd-N clear without changing settings')

elements.mic.click()
elements.fresh.click()
const switchTo=id=>{
  elements.quick.value=id
  elements.quick.onchange()
  assert.equal(messages.at(-1).op,'check')
  assert.equal(messages.at(-1).config.model,id)
}
const sendTo=(id,question)=>{
  elements.prompt.value=question;elements.send.click()
  const item=messages.at(-1)
  assert.equal(item.op,'send')
  assert.equal(item.config.model,id)
  assert.equal(elements.quick.disabled,true)
  emit('delta',{text:'答：'+question+'的回复'});emit('done')
  assert.equal(elements.quick.disabled,false)
  return item.history
}
const keys=['gpt-6.3-astra','gemini-4-hydrogen-high','deepseek-flash','claude-sonnet-5-5']
for(const id of keys){switchTo(id);assert.equal(sendTo(id,id).length,0)}
for(const [i,id] of ['gpt-6.2-sol','gemini-4-hydrogen-low','deepseek-v4-pro','claude-opus-5-5'].entries()){
  switchTo(id)
  const saved=sendTo(id,'追问')
  assert.equal(saved.length,2)
  assert.equal(saved[0].text,keys[i])
}
elements.fresh.click()
for(const id of keys){switchTo(id);assert.equal(sendTo(id,'新会话').length,0)}
console.log('PASS: eight model choices, platform isolation, history restoration, clear all')
