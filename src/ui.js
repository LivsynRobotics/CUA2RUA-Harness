'use strict'
const $=id=>document.getElementById(id)
const icons={
  skip:'M4 5l10 7-10 7z M19 5v14',
  expand:'M4 10V4h6M14 4h6v6M4 14v6h6M20 14v6h-6',
  shrink:'M4 10h6V4M14 4v6h6M4 14h6v6M20 14h-6v6',
  new:'M12 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7 M10 14l1-4 8-8 3 3-8 8z',
  pin:'M15 3l6 6-3 1-4 5v4l-9-9h4l5-4zM3 21l6-6',
  settings:'M9.4 4l.7-2h3.8l.7 2 2.3 1.3 2.2-.3 1.9 3.3-1.4 1.9v3.6l1.4 1.9-1.9 3.3-2.2-.3-2.3 1.3-.7 2h-3.8l-.7-2-2.3-1.3-2.2.3L3 15.7l1.4-1.9v-3.6L3 8.3 4.9 5l2.2.3z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  chevron:'M6 9l6 6 6-6',close:'M6 6l12 12M6 18L18 6',
  audio:'M3 10v4M7.5 6v12M12 3v18M16.5 7v10M21 10v4',
  mic:'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0z M5 11v1a7 7 0 0 0 14 0v-1M12 19v3',
  screen:'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2M12 18v3M8 21h8',
  mouse:'M4 3l16 8-7 2-2 7z M14 14l6 6',
  sound:'M3 9h4l5-4v14l-5-4H3z M16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14',
  mute:'M3 9h4l5-4v14l-5-4H3z M16 10l5 5M21 10l-5 5',
  send:'M12 20V4M5 11l7-7 7 7',stop:'M6 6h12v12H6z'
}
function icon(el,k){el.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.8" fill="'+(k==='stop'?'currentColor':'none')+'"><path d="'+icons[k]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(e=>icon(e,e.dataset.icon))
const call=(op,data={})=>window.webkit.messageHandlers.bridge.postMessage({op,...data})
const catalog={
  'gpt-6.3-astra':['Codex','GPT-6.3 Astra','Codex · 6.3 Astra'],
  'gpt-6.2-sol':['Codex','GPT-6.2 Sol','Codex · 6.2 Sol'],
  'gemini-4-hydrogen-low':['Antigravity','Gemini 4 Hydrogen · Low','Antigravity · Low'],
  'gemini-4-hydrogen-high':['Antigravity','Gemini 4 Hydrogen · High','Antigravity · High'],
  'deepseek-flash':['DeepSeek','Flash','DeepSeek · Flash'],
  'deepseek-v4-pro':['DeepSeek','V4 Pro','DeepSeek · V4 Pro'],
  'claude-opus-5-5':['Claude','Opus 5.5','Claude · Opus 5.5'],
  'claude-sonnet-5-5':['Claude','Sonnet 5.5','Claude · Sonnet 5.5'],
  'Qwen4-Max':['Qwen','Qwen4 Max','Qwen · 4 Max'],
  'Qwen3.8-Flash':['Qwen','Qwen3.8 Flash（极速）','Qwen · 3.8 Flash']
}
const channels={Codex:'Codex CLI · CC Switch 127.0.0.1:15721',Antigravity:'Antigravity CLI · Google 账户',DeepSeek:'DeepSeek Harness · 登录账户',Claude:'CC Switch · Claude Desktop → hhdc',Qwen:'OpenAI 兼容 API（本机 openai-api.json）'}
const modelList=Object.keys(channels).map(name=>{
  const options=Object.entries(catalog).filter(([,v])=>v[0]===name).map(([id,v])=>'<option value="'+id+'">'+v[1]+'</option>').join('')
  return '<optgroup label="'+name+'">'+options+'</optgroup>'
}).join('')
$('quick').innerHTML=$('models').innerHTML=modelList
let config={quietActions:true,clash:'verge',node:'',port:7897,model:'gpt-6.3-astra'}
const sessions=new Map()
function provider(){return catalog[config.model][0]}
function modelHint(){
  const name=catalog[$('models').value][0]
  $('modelHint').textContent=(name==='DeepSeek'?'本机识别屏幕文字与坐标，纯图片请选择视觉模型。':'支持看图和电脑操作。')+'不同平台分开记忆，切回来可继续。'
}
function choose(id){
  if(state!=='idle'||!Object.hasOwn(catalog,id))return
  const before=provider()
  config={...config,model:id}
  if(before!==provider()){
    sessions.set(before,{history,lastText,nodes:Array.from(log.childNodes||[])})
    const saved=sessions.get(provider())
    history=saved?.history||[];lastText=saved?.lastText||''
    log.replaceChildren(...(saved?.nodes||[]))
    document.body.classList.toggle('chat',!!history.length)
    log.scrollTop=log.scrollHeight
    steps=0;userBubble=previousLike=null;query=raw=suggestion=''
  }
  call('save',{config});alertText('');render();check()
}
$('quick').onchange=()=>choose($('quick').value)
$('models').onchange=modelHint
let state='idle',live=true,loop=false,sound=true,screenOn=false,control=false,volume=0
let steps=0,watching=false,previousLike=null,lastText=""
let trail=[],userBubble=null
let raw="",history=[],answer=null,query='',suggestion='',timer,permission='',spokenOffset=0
const box=$('prompt'),log=$('log')
function render(){
  const idle=state==='idle'
  $('skip').hidden=$('skipFull').hidden=state!=='talk'&&state!=='reply'
  $('modes').hidden=state==='acting'
  const label={idle:history.length?'继续聊聊':'想聊点什么？',starting:'准备麦克风…',listen:'正在听…',decode:'正在识别…',waiting:steps?'核验第 '+steps+' 步':'正在思考…',reply:'正在回答',talk:'正在朗读',acting:'执行第 '+(steps+1)+' 步'}
  $('headline').textContent=label[state]
  $('hint').textContent=idle?(live?'点击麦克风开始对话，或直接输入文字':'录完一段后点击结束，确认文字再发送'):state==='listen'?(live?'停顿后自动发送，点击按钮结束对话':'说完后点击结束录音'):'点击下方按钮可随时停止'
  for(const id of ['segment','live','screen','control','settings','quick'])$(id).disabled=!idle
  $('segment').classList.toggle('chosen',!live)
  $('live').classList.toggle('chosen',live)
  $('screen').classList.toggle('active',screenOn)
  $('control').classList.toggle('active',control)
  $('control').disabled=!idle&&!control
  $('control').title=control?'关闭自动执行并停止当前任务':'开启后按你的指令自动点击、滚动、输入和按键'
  $('mic').setAttribute('aria-label',idle?(live?'开始对话':'开始录音'):'停止')
  $('mode').textContent=live?'实时':'分段'
  $('mode').disabled=!idle
  $('status').textContent=state==='idle'?(watching?(control?'自动执行':'看屏中'):screenOn?'连接中':'就绪'):label[state]
  $('snippet').textContent=state==='listen'?'请说话…':answer?.textContent||(state==='waiting'?query:lastText)||'试试说「帮我打开 QQ」'
  $('screen').classList.toggle('watching',watching)
  $('screen').setAttribute('aria-pressed',String(screenOn))
  $('control').setAttribute('aria-pressed',String(control))
  $('mic').classList.toggle('busy',!idle)
  icon($('mic').querySelector('b'),idle?'mic':'stop')
  $('mic').querySelector('span').textContent=idle?(live?'开始对话':'开始录音'):state==='listen'?(live?'结束对话':'结束录音'):state==='talk'?'停止朗读':'停止'
  icon($('sound'),sound?'sound':'mute')
  $('sound').title=sound?'关闭朗读':'开启朗读'
  $('send').disabled=!idle||!box.value.trim()
  $('send').classList.toggle('ready',!$('send').disabled)
  const [platform,name,short]=catalog[config.model]
  $('quick').value=config.model
  $('quick').title=platform+' · '+name+'，点击切换模型'
  $('selected').textContent=short
  $('model').textContent=platform+' · '+name
  $('channel').textContent=channels[platform]
  $('screen').title=platform==='DeepSeek'?'本机识别文字与位置，纯图片请切换视觉模型':'提问及操作时提供当前画面'
}
function alertText(text,key=''){
  $('alert').hidden=!text
  $('alert').querySelector('span').textContent=text
  permission=key
  $('resolve').hidden=!key
}
function setState(s){state=s;render()}
// Keep a single conversation in this window. Only real user turns go into history.
function turn(result){
  return [{role:'user',text:query},{role:'assistant',text:[...trail,result].filter(Boolean).join('\n')}]
}
function finishTurn(result){
  if(!answer)return
  history.push(...turn(result))
  trail=[];answer=null;raw=''
}
function stop(){
  clearTimeout(timer);loop=false;volume=0
  call('cancel')
  if(answer && !answer.textContent)answer.remove()
  finishTurn([stripLabel(replyText()).trim(),'[本轮已停止，未核实的操作结果未知]'].filter(Boolean).join('\n'))
  setState('idle')
}
function resume(){
  if(loop){setState('starting');timer=setTimeout(()=>call('listen',{live:true}),230)}
  else setState('idle')
}
function add(role,text){
  document.body.classList.add('chat')
  const el=document.createElement('div')
  if(role==='assistant')el.setAttribute('data-model',catalog[config.model][2])
  el.className='bubble '+role;el.textContent=text;log.append(el);log.scrollTop=log.scrollHeight
  return el
}
function update(){
  box.style.height='auto';box.style.height=Math.min(84,box.scrollHeight)+'px';render()
}
function send(text,follow=false){
  if(!text.trim())return
  alertText('')
  raw="";spokenOffset=0
  if(!follow){
    query=text;steps=0;previousLike=null;trail=[]
    userBubble=add('user',text);lastText=text
  }
  if(!answer)answer=add('assistant','')
  else answer.textContent=''
  setState('waiting')
  const context=follow?history.concat(turn()):history.slice()
  call('send',{config,history:context,text,screen:screenOn,control})
}
function replyText(){
  return raw.replace(/^\s*\/?antml:reasoning_effort>/i,'').replace(/<(thinking_mode|think|thinking)>[\s\S]*?(<\/\1>|$)/gi,'').trimStart()
}
function stripLabel(text){
  return config.quietActions&&control?text.replace(/^(答|未完成)[：:]\s*/,''):text
}
function sendTyped(){
  if(state!=='idle'||!box.value.trim())return
  const text=box.value.trim();box.value='';update();send(text)
}
function executeStep(a){
  const names={click:'单击',doubleClick:'双击',type:'输入',scrollUp:'向上滚动',scrollDown:'向下滚动',key:'按键'}
  const point=[a.x,a.y].every(n=>Number.isInteger(n)&&n>=0&&n<=1000)
  const valid=a.action==='key'?['return','escape','tab','left','right','up','down'].includes(a.text):
    a.action==='type'?typeof a.text==='string'&&a.text.length>0:point
  if(!control||!screenOn||!watching||!Object.hasOwn(names,a.action)||!valid){
    stop();alertText('未执行，请检查看屏状态和操作参数');return
  }
  const like=a.action==='click'&&/点赞|点个赞|点一下赞|大拇指|thumbs? up|\blike\b/i.test(a.reason)
  if(like&&previousLike&&Math.hypot(previousLike.x-a.x,previousLike.y-a.y)<12){
    stop();alertText('刚点过这个位置，已停止重复点赞');return
  }
  previousLike=like?{x:a.x,y:a.y}:null
  suggestion=names[a.action]+' '+(['type','key'].includes(a.action)?a.text:'('+a.x+', '+a.y+')')
  setState('acting')
  call('perform')
}
function network(e){
  // Offer the detected values only on first setup. Never change a saved route.
  if(!config.node && e.active && e.mixed && $('panel').open && !$('node').value){
    $('node').value=e.active
    $('port').value=e.mixed
  }
  if(e.ok&&permission==='settings')alertText('')
  $('route').classList.toggle('ok',!!e.ok)
  $('route').title=e.ok?'本机检查通过':e.text
  $('netstate').textContent=e.ok?'本机线路检查通过':e.text
  $('netstate').style.color=e.ok?'#23845a':'#bf5227'
  $('netinfo').textContent=e.active?[e.active,e.mixed,e.global?'全局':'非全局',e.tun?'TUN 开启':'TUN 关闭',e.routing].filter(Boolean).join(' · '):''
}
window.receive=e=>{
  if(e.model&&e.model!==config.model)return
  switch(e.event){
    case 'config':Object.assign(config,e.config);if(!Object.hasOwn(catalog,config.model))config.model='gpt-6.3-astra';render();check();break
    case 'route':network(e);break
    case 'error':
      if(e.local){stop();alertText(e.text);break}
      network(e)
      if(answer&&!box.value){box.value=query;update()}
      stop();alertText(e.text,'settings');break
    case 'watching':watching=screenOn;render();break
    case 'screenError':
      if(answer&&!box.value){box.value=query;update()}
      stop();toggleScreen(false);alertText(e.text,'ScreenCapture');break
    case 'tested':{
      $('selftest').disabled=false
      const failed=[!e.mic&&'麦克风收音',!e.screen&&'屏幕取帧',!e.control&&'辅助功能访问'].filter(Boolean)
      $('diagnosis').textContent=failed.length?failed.join('、')+'未通过，请检查设备或重开灵生。':'已收到麦克风音频和屏幕画面，辅助功能可用。测试数据未保存或上传。'
      break
    }
    case 'permissions':
      $('selftest').hidden=!(e.mic&&e.screen&&e.control)
      if(!$('selftest').hidden)clearInterval(permissionTimer)
      if(({Microphone:e.mic,Accessibility:e.control,ScreenCapture:e.screen})[permission])alertText('')
      for(const [id,ok,name] of [['micro',e.mic,'麦克风'],['record',e.screen,'屏幕录制'],['ax',e.control,'辅助功能']]){
        $(id).disabled=ok;$(id).textContent=name+(ok?' ✓':' ↗');$(id).style.color=ok?'#23845a':''
      }
      break
    case 'access':
      if(!e.ok)alertText('请在辅助功能中允许灵生，授权后再点操作电脑','Accessibility')
      else{control=true;toggleScreen(true)}
      break
    case 'listening':if(state==='starting')setState('listen');break
    case 'level':volume=e.value;break
    case 'decoding':volume=0;setState('decode');break
    case 'voiceError':stop();alertText(e.text,e.permission);break
    case 'transcript':
      if(!['listen','decode'].includes(state))break
      volume=0
      if(!e.text){alertText('没听清，请再说一次');resume();break}
      if(loop)send(e.text)
      else{box.value+=e.text;setState('idle');update();box.focus()}
      break
    case 'delta':{
      if(!answer||!['waiting','reply'].includes(state))break
      raw+=e.text
      const text=replyText()
      // A tool call may be preceded by narration. Stream only actual answers.
      if(config.quietActions&&control&&!/^答[：:]/.test(text))break
      answer.textContent=stripLabel(text)
      if(!answer.textContent)break
      if(state!=='reply')setState('reply')
      $('snippet').textContent=answer.textContent
      log.scrollTop=log.scrollHeight
      if(sound&&!control&&!answer.textContent.includes('```')){
        const rest=answer.textContent.slice(spokenOffset)
        const m=rest.match(/^([\s\S]{6,}?[。！？!?\n]|[\s\S]{24,}?[，,])/)
        if(m){
          const first=spokenOffset===0
          spokenOffset+=m[1].length
          const clean=m[1].replace(/[*#\x60]/g,'').trim()
          if(clean)call('speak',{text:clean,append:!first,end:false})
        }
      }
      break
    }
    case 'done':{
      if(!answer||!['waiting','reply'].includes(state))break
      const quiet=config.quietActions
      if(e.action){
        const reason=e.action.reason||'正在操作…'
        trail.push('第 '+(steps+1)+' 步计划：'+reason)
        if(quiet){answer.textContent='';lastText=query}
        else answer.textContent=lastText=reason
        executeStep(e.action);break
      }
      let output=replyText().trim()
      if(quiet&&control)output=output.replace(/^[\s\S]*?\n\s*(?=答[：:]|未完成[：:]|已完成[。！!]*$)/,'')
      const tagged=quiet&&control&&/^答[：:]/.test(output)
      const blocked=quiet&&control&&/^未完成[：:]/.test(output)
      const completed=quiet&&(e.local?e.success===true:control&&/^(?:已完成|操作已完成|已操作成功|已成功完成)[。！!]*$/.test(output))
      let text=completed?'已完成':stripLabel(output)
      if(!text){stop();alertText('没有收到文字回复');break}
      // If the model omitted its label after a tool, don't read a recap.
      const recap=quiet&&steps>0&&!tagged&&!blocked&&!completed
      if(recap||blocked)text=text.split(/(?<=[。！？])|\n/)[0].trim()
      if(completed){
        userBubble.classList.add('completed')
        answer.remove()
        lastText='✓ '+query
      }else{
        answer.textContent=lastText=text
        log.scrollTop=log.scrollHeight
      }
      finishTurn(completed?text:output)
      if(sound&&!completed&&!recap){
        setState('talk')
        if(spokenOffset>0){
          const tail=text.slice(spokenOffset).replace(/\x60\x60\x60[\s\S]*?\x60\x60\x60/g,'代码见对话。').replace(/[*#\x60]/g,'')
          call('speak',{text:tail,append:true,end:true})
        }else{
          call('speak',{text:text.replace(/\x60\x60\x60[\s\S]*?\x60\x60\x60/g,'代码见对话。').replace(/[*#\x60]/g,'')})
        }
      }else resume()
      break
    }
    case 'spoken':if(state==='talk')resume();break
    case 'acted':
      if(state!=='acting')break
      if(!e.ok){stop();alertText('没有执行操作，请检查目标窗口和权限');break}
      steps++
      trail[trail.length-1]+='；已执行：'+suggestion
      send('第 '+steps+' 步已执行「'+suggestion+'」。根据最新画面核验原任务，目标未达成且能继续时直接执行下一步。',true)
      break
  }
}
function toggleScreen(on){
  alertText('')
  if(on!==screenOn)call('watch',{on})
  screenOn=on
  if(!on){control=false;watching=false}
  render()
}
function check(){
  $('route').classList.remove('ok')
  $('netstate').textContent='正在检测…'
  call('check',{config})
}
const permissionGuide=$('diagnosis').textContent
let permissionTimer
function settings(){
  if(state!=='idle'||$('panel').open)return
  permissionTimer=setInterval(()=>call('permissions'),2000)
  if(!$('selftest').disabled)$('diagnosis').textContent=permissionGuide
  $('quietActions').checked=config.quietActions
  $('clashClient').value=config.clash||'verge'
  $('models').value=config.model;modelHint();$('node').value=config.node;$('port').value=config.port
  call('permissions');call('hold',{on:true});call('size',{small:false});$('panel').showModal();check()
}
$('mic').onclick=()=>{
  if(state==='listen'&&!live){call('finish');return}
  if(state!=='idle'){stop();return}
  loop=live;alertText('');setState('starting');call('listen',{live})
}
$('live').onclick=()=>{live=true;render()}
$('segment').onclick=()=>{live=false;render()}
function skipReply(){
  if(state==='reply'){
    call('cancel')
    answer?.remove();finishTurn('[用户已跳过本次回复]')
  }else if(state==='talk')call('mute')
  else return
  lastText=''
  resume()
}
$('skip').onclick=$('skipFull').onclick=skipReply
$('sound').onclick=()=>{sound=!sound;if(!sound&&state==='talk'){call('mute');resume()}render()}
$('size').onclick=()=>call('size',{small:innerHeight>400})
$('mode').onclick=()=>{live=!live;render()}
window.onresize=()=>{icon($('size'),innerHeight>400?'shrink':'expand');log.scrollTop=log.scrollHeight}
$('panel').onclose=()=>{clearInterval(permissionTimer);call('hold',{on:false})}
$('fresh').onclick=()=>{
  stop()
  sessions.clear();history=[];trail=[];steps=0;previousLike=userBubble=null
  lastText=query=suggestion=raw=''
  log.replaceChildren();document.body.classList.remove('chat')
  alertText('');update()
}
$('screen').onclick=()=>toggleScreen(!screenOn)
$('control').onclick=()=>{if(control){control=false;if(state!=='idle')stop();else render()}else call('access')}
$('resolve').onclick=()=>{if(permission==='settings')settings();else call('open',{key:permission})}
$('dismiss').onclick=()=>alertText('')
$('send').onclick=sendTyped
box.oninput=update
let composing=false
box.oncompositionstart=()=>{composing=true}
box.oncompositionend=()=>{composing=false}
box.onkeydown=e=>{
  if(composing||e.isComposing||e.keyCode===229)return
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendTyped()}
}
document.onkeydown=e=>{
  if(composing||e.isComposing||e.keyCode===229||$('panel').open)return
  if(e.key==='Escape')stop()
  if(e.metaKey&&e.key==='n')$('fresh').click()
  if(e.metaKey&&e.key===',')settings()
  if(e.code==='Space'&&document.activeElement===document.body&&!e.repeat){e.preventDefault();$('mic').click()}
}
$('settings').onclick=settings
$('close').onclick=()=>$('panel').close()
$('selftest').onclick=()=>{
  $('selftest').disabled=true
  $('diagnosis').textContent='正在本机检查收音、看屏和辅助功能…'
  call('testPermissions')
}
$('clashClient').onchange=()=>{
  if(!config.node)$('node').value=''
  $('route').classList.remove('ok')
  $('netstate').textContent='正在检测…'
  call('check',{config:{...config,clash:$('clashClient').value||'verge'}})
}
$('test').onclick=check
$('save').onclick=()=>{
  const clash=$('clashClient').value||'verge',node=$('node').value.trim(),port=Number($('port').value)
  if(!node||!Number.isInteger(port)||port<1||port>65535){$('netstate').textContent='请输入节点和有效端口';return}
  config={...config,clash,node,port,quietActions:$('quietActions').checked}
  choose($('models').value)
}
$('cc').onclick=()=>call('open',{key:'switch'})
$('clash').onclick=()=>call('open',{key:$('clashClient').value==='neo'?'clash-neo':'clash'})
for(const [id,key] of Object.entries({micro:'Microphone',ax:'Accessibility',record:'ScreenCapture'}))$(id).onclick=()=>call('authorize',{key})
// Report draggable backgrounds, never the route button, editing controls or settings.
const header=document.querySelector('header')
function syncDrags(){
  const rects=[]
  if(!$('panel').open){
    const {bottom}=header.getBoundingClientRect()
    let edge=0
    for(const button of header.querySelectorAll('#route,button')){
      const b=button.getBoundingClientRect()
      rects.push([edge,25,b.left-edge,bottom-25])
      edge=b.right
    }
    rects.push([edge,25,innerWidth-edge,bottom-25])
    if(innerHeight<400&&$('alert').hidden){
      const row=$('compactText').getBoundingClientRect()
      const edge=$('skip').hidden?innerWidth:$('skip').getBoundingClientRect().left-4
      rects.push([0,bottom,edge,row.bottom-bottom])
    }
  }
  call('dragRects',{rects})
}
const layoutObserver=new ResizeObserver(syncDrags)
for(const el of [header,$('route'),$('compactText'),$('skip'),$('panel')])layoutObserver.observe(el)
syncDrags()
call('load')

// Fine, overlapping filaments. Idle animation runs at a reduced frame rate.
const canvas=$('orb'),ctx=canvas.getContext('2d')
let last=0,power=0,phase=0
function paint(t){
  requestAnimationFrame(paint)
  if(innerHeight<400||document.hidden||t-last<(state==='idle'?82:31))return
  const small=document.body.classList.contains('chat')
  if(small&&state==='idle'&&t-last<500)return
  phase+=Math.min(100,t-last)*.001*(state==='idle'?.46:1.6)
  last=t
  power+=((state==='talk'?.32+.14*Math.sin(t*.01):volume)-power)*.23
  const w=Math.round(canvas.clientWidth*devicePixelRatio),h=Math.round(canvas.clientHeight*devicePixelRatio)
  if(!w||!h)return
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  ctx.setTransform(w/400,0,0,h/340,w/2,h/2)
  ctx.clearRect(-200,-170,400,340)
  const c=ctx.createLinearGradient(-72,-115,90,120)
  c.addColorStop(0,'#78bcff');c.addColorStop(.38,'#9564fa');c.addColorStop(.63,'#6224ed');c.addColorStop(1,'#ae47e8')
  ctx.strokeStyle=c
  const n=small?44:106, k=small?56:120
  ctx.lineWidth=small?2.5:.87
  const s=1+Math.sin(phase*2)*.026+power*.13
  ctx.scale(s,s)
  for(let i=0;i<n;i++){
    const a=i/n*Math.PI*2,b=phase+a
    ctx.beginPath()
    ctx.globalAlpha=small?.62:.29+.09*Math.cos(a)
    for(let j=0;j<=k;j++){
      const u=j/k*Math.PI*2
      const r=88+21*Math.cos(3*u+b)+12*Math.sin(2*u-2*a+phase*.5)+7*Math.cos(4*u-2*b)
      const x=(r+7*Math.sin(u*2+a))*Math.cos(u)+13*Math.cos(a+phase)
      const y=r*Math.sin(u)+15*Math.sin(2*u+b)+13*Math.cos(a-phase)
      if(j===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)
    }
    ctx.closePath();ctx.stroke()
  }
  ctx.globalAlpha=1
}
requestAnimationFrame(paint)
