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
const lessons=createTeaching($,call)
const demo=createDemo($,call)
let config={quietActions:true,node:'',port:7897,model:'claude-opus-5-5'}
let state='idle',live=true,loop=false,sound=true,screenOn=false,control=false,volume=0
let steps=0,watching=false,previousLike=null,lastText=""
let trail=[],userBubble=null
let raw="",history=[],answer=null,query='',suggestion='',timer,permission=''
const box=$('prompt'),log=$('log')
let simulation=false, simReady=false, simScreen=true, simControl=true, simShot='', simText='', simActions=[]
let simTimer,waitStart=0,reviewTask='',retryAt=0,queueWait=false,retryLabel=''
function updateTime(){
  if(retryAt&&state==='waiting'){
    const left=Math.max(0,Math.ceil((retryAt-Date.now())/1000))
    $('simStatus').textContent=retryLabel+' · '+left+(queueWait?' 秒后发送':' 秒后重试')
    return
  }
  if(simulation && state==='waiting')$('simStatus').textContent='等待模型 · 第 '+(steps+1)+' 步 · '+Math.floor((Date.now()-waitStart)/1000)+' 秒'
}
const panes=new Map()
const desktopTeach=$('teach').onclick
const desktopPlaceholder=box.placeholder
function switchMode(on){
  if(on===simulation)return
  stop()
  if(screenOn)toggleScreen(false)
  if(simulation&&demo.busy())demo.reset()
  panes.set(simulation,{nodes:Array.from(log.childNodes||[]),history,lastText,draft:box.value})
  simulation=on
  simReady=false
  const pane=panes.get(on)
  history=pane?.history||[]
  lastText=pane?.lastText||''
  log.replaceChildren(...(pane?.nodes||[]))
  box.value=pane?.draft||''
  box.placeholder=on?'输入仿真任务，或点击麦克风说话':desktopPlaceholder
  steps=0;trail=[];query=raw=suggestion='';previousLike=userBubble=null
  document.body.classList.toggle('simulation',on)
  document.body.classList.toggle('chat',!!log.children.length)
  $('simTools').hidden=!on
  $('demo').hidden=!on
  $('fresh').setAttribute('aria-label',on?'清空对话和仿真示教':'清空对话，保留示教')
  $('simToggle').textContent=on?'返回助手':'仿真'
  $('simToggle').title=on?'退出仿真，恢复日常对话':'在灵生内打开 MuJoCo'
  $('teach').title=on?'从本机添加示教文件或任务文件夹':'示教与上下文'
  call('simulation',{on})
  alertText('')
  update()
  box.focus()
}
function simulationMode(withImage,allowActions){
  if(!simulation||!simReady)return
  if(state!=='idle')stop()
  simScreen=withImage
  simControl=withImage&&allowActions
  render()
}
function simRender(idle,label){
  document.body.classList.toggle('no-image',!simScreen)
  for(const [id,on] of [['screen',simScreen],['control',simControl]]){
    $(id).classList.toggle('active',on)
    $(id).setAttribute('aria-pressed',String(on))
    $(id).disabled=!simReady||(!idle&&!on)
  }
  $('screen').classList.toggle('watching',simScreen&&simReady)
  $('screen').title='每一步只看内嵌仿真区。关闭后停止看屏与操作，切换到纯文字。'
  $('control').title='只允许操作仿真内的控件和终端。开启会同时打开实时看屏。'
  $('simPlain').classList.toggle('chosen',!simScreen)

  $('simCUA').classList.toggle('chosen',simControl)
  $('simAsk').classList.toggle('chosen',simScreen&&!simControl)
  for(const id of ['simCUA','simAsk','simPlain','simFolder','teach'])$(id).disabled=!idle||!simReady
  $('simAudit').disabled=!idle||!simShot
  $('simStop').hidden=idle
  $('simReview').hidden=!idle||!simReady||!reviewTask
  $('simStatus').textContent=!simReady?'正在加载工作区…':idle?(!simScreen?'纯文字 · 不发送画面':simControl?'仅仿真 RGB · 操作已开启':'仿真 RGB · 只看屏'):state==='waiting'?'等待模型 · 第 '+(steps+1)+' 步':label[state]
  $('simStatus').parentElement.classList.toggle('online',simReady)
  if(retryAt)updateTime()
  if(!simReady){$('send').disabled=true;$('mic').disabled=true}
  demo.draw(idle)
}
$('simToggle').onclick=()=>switchMode(!simulation)
$('simCUA').onclick=()=>simulationMode(true,true)
$('simAsk').onclick=()=>simulationMode(true,false)
$('simPlain').onclick=()=>simulationMode(false,false)
$('simFolder').onclick=()=>call('simFolder')
$('teach').onclick=()=>simulation?$('pickDemo').click():desktopTeach()
$('simStop').onclick=stop
$('simReview').onclick=()=>{
  if(!simulation||!simReady||!reviewTask||state!=='idle')return
  simulationMode(true,false)
  send('只看当前画面、终端日志和结果提示，核实下列任务的执行情况。只报告可见证据，不操作。任务为「'+reviewTask+'」')
}
$('simAudit').onclick=()=>{
  if(!simulation||!simShot)return
  call('simCover',{on:true})
  $('simImage').src='data:image/jpeg;base64,'+simShot
  demo.audit()
  $('inspection').showModal()
}
$('simDismiss').onclick=()=>$('inspection').close()
$('inspection').onclose=()=>{call('simCover',{on:false});$('simImage').removeAttribute('src')}
function simClear(){
  reviewTask='';$('simReview').hidden=true
  simActions=[];simShot=simText=''
  demo.forget()
  $('simDetails').textContent=''
  $('simAudit').disabled=true
}
function render(){
  const idle=state==='idle'
  $('skip').hidden=$('skipFull').hidden=state!=='talk'&&state!=='reply'
  $('modes').hidden=state==='acting'
  const label={idle:history.length?'继续聊聊':'想聊点什么？',starting:'准备麦克风…',listen:'正在听…',decode:'正在识别…',waiting:steps?'核验第 '+steps+' 步':'正在思考…',reply:'正在回答',talk:'正在朗读',acting:'执行第 '+(steps+1)+' 步'}
  $('headline').textContent=label[state]
  $('hint').textContent=idle?(live?'点击麦克风开始对话，或直接输入文字':'录完一段后点击结束，确认文字再发送'):state==='listen'?(live?'停顿后自动发送，点击按钮结束对话':'说完后点击结束录音'):'点击下方按钮可随时停止'
  for(const id of ['segment','live','screen','control','settings','route','teach'])$(id).disabled=!idle
  $('segment').classList.toggle('chosen',!live)
  $('live').classList.toggle('chosen',live)
  $('screen').title='提问及操作时发送最新桌面画面'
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
  $('mic').disabled=false
  if(simulation)simRender(idle,label)
  $('model').textContent=isCodex()?'Codex · GPT-6.3 Astra':config.model.includes('opus')?'Claude Opus 5.5':'Claude Sonnet 5.5'
}
function alertText(text,key=''){
  $('alert').hidden=!text
  $('alert').querySelector('span').textContent=text
  permission=key
  $('resolve').hidden=!key
}
function setState(s){
  if(simTimer){clearInterval(simTimer);simTimer=null}
  if(simulation&&s==='waiting'){waitStart=Date.now();simTimer=setInterval(updateTime,1000)}
  state=s;render()
}
// Keep a single conversation in this window. Only real user turns go into history.
function turn(result){
  return [{role:'user',text:query},{role:'assistant',text:[...trail,result].filter(Boolean).join('\n')}]
}
function finishTurn(result){
  if(!answer)return
  history.push(...turn(result))
  trail=[];answer=null;raw=''
}
function stop(reason=''){
  if(retryAt)alertText('')
  if(answer&&state==='waiting'&&(!reason||typeof reason!=='string'))badge('pending','请求已停止','本次请求已取消')
  retryAt=0
  clearTimeout(timer);loop=false;volume=0
  call('cancel')
  if(simulation&&answer){
    const manual=reviewTask?'已停止后续操作，先前动作不会撤销。':'已手动停止。'
    add('step',typeof reason==='string'&&reason?reason:manual)
  }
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
  el.className='bubble '+role;el.textContent=text;log.append(el);log.scrollTop=log.scrollHeight
  return el
}
function update(){
  box.style.height='auto';box.style.height=Math.min(84,box.scrollHeight)+'px';render()
}
function send(text,follow=false){
  if(!text.trim()||(simulation&&demo.busy()&&!follow))return
  if(simulation&&!simReady){box.value=text;stop();alertText('仿真仍在加载，请稍候');return}
  alertText('')
  raw=""
  if(!follow){
    retryAt=0
    query=text;steps=0;previousLike=null;trail=[]
    userBubble=add('user',text);lastText=text
  }
  if(!answer)answer=add('assistant','')
  else answer.textContent=''
  setState('waiting')
  if(simulation){
    if(!follow){simClear();demo.snapshot()}
    if(!simScreen){call('simText',{config,text:query});return}
    simText=JSON.stringify({任务:query,...demo.context(),本轮操作:simActions})
    call('simSend',{config,control:simControl,text:simText,...demo.request(follow)})
    return
  }
  const context=follow?history.concat(turn()):history.slice()
  call('send',{config,history:context,text,screen:screenOn,control,...lessons.request()})
}
function replyText(){
  return raw.replace(/^\s*\/?antml:reasoning_effort>/i,'').replace(/<(thinking_mode|think|thinking)>[\s\S]*?(<\/\1>|$)/gi,'').trimStart()
}
function stripLabel(text){
  return config.quietActions&&control?text.replace(/^(答|未完成)[：:]\s*/,''):text
}
function sendTyped(){
  if(state!=='idle'||(simulation&&demo.busy()))return
  const text=box.value.trim()||(demo.enabled()?demo.defaultPrompt():'')
  if(!text)return
  box.value='';update();send(text)
}
function executeStep(a){
  const names={click:'单击',doubleClick:'双击',type:'输入',scrollUp:'向上滚动',scrollDown:'向下滚动',key:'按键'}
  const point=[a.x,a.y].every(n=>Number.isInteger(n)&&n>=0&&n<=1000)
  const valid=a.action==='key'?['return','escape','tab','left','right','up','down'].includes(a.text):
    a.action==='type'?typeof a.text==='string'&&a.text.length>0:point
  if((simulation?!simControl:(!control||!screenOn||!watching))||!Object.hasOwn(names,a.action)||!valid){
    stop();alertText('未执行，请检查看屏状态和操作参数');return
  }
  if(simulation){
    const step={action:a.action,x:a.x,y:a.y,text:a.text?.slice(0,1200),reason:String(a.reason||'').slice(0,240)}
    demo.remember(a)
    simActions.push(step)
    answer.remove()
    add('step',(steps+1)+' · '+names[a.action]+'  '+step.reason)
    answer=add('assistant','')
    setState('acting')
    call('perform')
    return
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
let checking=false
function badge(kind,label,detail){
  $('route').classList.toggle('ok',kind==='ok')
  $('route').classList.toggle('pending',kind==='pending')
  $('route').classList.toggle('issue',kind==='issue')
  $('route').querySelector('span').textContent=label
  $('route').title=detail
}
const isCodex=(id=config.model)=>id==='gpt-6.3-astra'
const provider=()=>isCodex()?'Codex':'Claude · hhdc'
function showProvider(){
  const model=$('models').value
  const changed=model!==config.model
  $('providerInfo').textContent=isCodex(model)?'Codex CLI · ChatGPT 登录 · GPT-6.3 Astra':'CC Switch · 127.0.0.1:15721 · hhdc'
  $('probe').disabled=changed
  if(changed){
    $('netstate').textContent='请保存后检测新节点'
    $('netinfo').textContent=''
    $('probeInfo').textContent='保存后可实测所选模型。'
  }else check()
}
$('models').onchange=showProvider
function probeBusy(on){
  checking=on
  $('probe').textContent=on?'取消检测':'实测模型'
  for(const id of ['save','test','models'])$(id).disabled=on
}
$('probe').onclick=()=>{
  if(checking){
    call('stopProbe');probeBusy(false)
    $('probeInfo').textContent='已取消实测。'
    badge('pending','本机待测','尚未验证模型响应')
    return
  }
  probeBusy(true)
  $('probeInfo').textContent='正在等待 '+provider()+' 回复…'
  badge('pending','正在实测','等待模型回复')
  call('probe',{config})
}
function network(e){
  if(e.ok&&permission==='settings')alertText('')
  if(!checking){
    if(!e.ok)badge('issue','线路未就绪',e.text)
    else if(state==='waiting'||state==='reply')badge('pending',provider()+' 请求中','本机已核验，等待模型回复')
    else badge('pending',provider(),'已检查本机配置，尚未实测模型')
  }
  $('netstate').textContent=e.ok?'本机线路检查通过':e.text
  $('netstate').style.color=e.ok?'#23845a':'#bf5227'
  $('netinfo').textContent=e.active?[e.active,e.mixed,e.global?'全局':'非全局',e.tun?'TUN 开启':'TUN 关闭',e.routing].filter(Boolean).join(' · '):''
}
window.receive=e=>{
  switch(e.event){
    case 'teachingSaved':lessons.saved(e.ok);break
    case 'teachingImage':lessons.image(e);break
    case 'config':lessons.load(e);Object.assign(config,e.config);render();if(e.simulation)switchMode(true);check();break
    case 'simReady':simReady=true;render();break
    case 'simFailure':stop();simReady=false;render();$('simStatus').textContent='工作区不可用';alertText('请返回助手，再重新打开仿真。');break
    case 'simTakeover':if(simulation){stop();$('simStatus').textContent='已手动接管'}break
    case 'demoBegin':case 'demoLoaded':case 'demoDrag':case 'demoError':
      if(simulation)demo.receive(e)
      break
    case 'simClear':simClear();demo.reset();update();break
    case 'simFrame':
      if(simulation&&state==='waiting'){
        simShot=e.shot
        $('simDetails').textContent=JSON.stringify(JSON.parse(simText),null,2)+(simControl?'\n\n遥操作按键与指令\n'+e.guide:'')
      }
      break
    case 'requestSize':
      if(simulation&&answer&&state==='waiting'){
        $('simDetails').textContent=(isCodex()?'本次交给 Codex 的输入估算约 ':'本次请求体约 ')+Math.ceil(e.bytes/1024)+' KiB · '+e.images+' 张图（含实时画面）\n'+$('simDetails').textContent
      }
      break
    case 'probeWait':if(checking)$('probeInfo').textContent=e.text;break
    case 'probeResult':
      if(!checking)break
      probeBusy(false)
      $('probeInfo').textContent=e.text
      badge(e.ok?'ok':'issue',e.ok?provider():'检测失败',e.text)
      break
    case 'retry':
      if(!answer)return
      retryAt=Date.now()+e.seconds*1000
      queueWait=!!e.queued
      retryLabel=queueWait?'请求排队':e.text.includes('CPU')?'上游 CPU 过载':'hhdc · '+e.status
      badge('pending','hhdc · '+e.status,e.text)
      if(!simulation)alertText(e.text+'。'+e.seconds+(queueWait?' 秒后发送。':' 秒后重试本次请求。'))
      updateTime()
      break
    case 'retrying':
      if(!answer)return
      retryAt=0
      alertText('')
      badge('pending',queueWait?'hhdc 请求中':'hhdc 重试中','等待同一模型回复')
      updateTime()
      break
    case 'route':network(e);break
    case 'error':
      if(e.upstream)badge('issue',e.status?provider()+' · '+e.status:provider()+' 异常',e.text)
      else if(!e.local)network(e)
      if(simulation&&simControl&&steps&&answer&&simActions.some(a=>a.result)){
        reviewTask=query
        stop(e.text+' 已有 '+steps+' 步操作记录，未重放。')
        alertText('可点「只看屏复核」查看当前结果。')
        break
      }
      if(e.local||e.upstream){
        if(answer&&!steps&&!box.value)box.value=query
        stop(e.text);alertText(e.text);break
      }
      if(answer&&!box.value&&(!simulation||!steps)){box.value=query;update()}
      stop(e.text);alertText(e.text,'settings');break
    case 'watching':watching=screenOn;render();break
    case 'screenError':
      if(answer&&!box.value&&(!simulation||!steps)){box.value=query;update()}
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
      if(simulation)break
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
      log.scrollTop=log.scrollHeight;break
    }
    case 'done':{
      if(!answer||!['waiting','reply'].includes(state))break
      if(!e.local)badge('ok',provider(),'最近一次模型响应成功')
      const quiet=config.quietActions
      if(e.action){
        const reason=e.action.reason||'正在操作…'
        trail.push('第 '+(steps+1)+' 步计划：'+reason)
        if(quiet){answer.textContent='';lastText=query}
        else answer.textContent=lastText=reason
        executeStep(e.action);break
      }
      if(simulation)call('simFinish')
      let output=replyText().trim()
      if(quiet&&control)output=output.replace(/^[\s\S]*?\n\s*(?=答[：:]|未完成[：:]|已完成[。！!]*$)/,'')
      const tagged=quiet&&control&&/^答[：:]/.test(output)
      const blocked=quiet&&control&&/^未完成[：:]/.test(output)
      const completed=quiet&&(e.local?e.success===true:control&&/^(?:已完成|操作已完成|已操作成功|已成功完成)[。！!]*$/.test(output))
      let text=completed?'已完成':stripLabel(output)
      if(!text){stop();alertText('没有收到文字回复');break}
      // If the model omitted its label after a tool, don't read a recap.
      const recap=!simulation&&quiet&&steps>0&&!tagged&&!blocked&&!completed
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
      if(sound&&!completed&&!recap&&!(simulation&&text==='已完成')){
        setState('talk')
        call('speak',{text:text.replace(/\x60\x60\x60[\s\S]*?\x60\x60\x60/g,'代码见对话。').replace(/[*#\x60]/g,'')})
      }else resume()
      break
    }
    case 'spoken':if(state==='talk')resume();break
    case 'acted':
      if(state!=='acting')break
      if(!e.ok){stop();alertText('没有执行操作，请检查目标窗口和权限');break}
      steps++
      if(simulation){
        simActions[simActions.length-1].result=e.outcome
        if(answer?.previousElementSibling)answer.previousElementSibling.textContent+=' · '+e.outcome
        send(query,true)
        break
      }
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
  $('probeInfo').textContent='发送一条简短测试，不含截图、示教或对话。可能计费。'
  $('netstate').textContent='正在检测…'
  call('check',{config})
}
const permissionGuide=$('diagnosis').textContent
let permissionTimer
function settings(){
  if(state!=='idle'||$('panel').open||$('teaching').open)return
  permissionTimer=setInterval(()=>call('permissions'),2000)
  if(!$('selftest').disabled)$('diagnosis').textContent=permissionGuide
  $('quietActions').checked=config.quietActions
  $('models').value=config.model;$('node').value=config.node;$('port').value=config.port
  if(simulation)call('simCover',{on:true})
  call('permissions');call('hold',{on:true});call('size',{small:false});$('panel').showModal();showProvider()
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
$('size').onclick=()=>{if(simulation)switchMode(false);call('size',{small:simulation||innerHeight>400})}
$('mode').onclick=()=>{live=!live;render()}
window.onresize=()=>{icon($('size'),innerHeight>400?'shrink':'expand');log.scrollTop=log.scrollHeight}
$('panel').onclose=()=>{if(checking)$('probe').click();if(simulation)call('simCover',{on:false});clearInterval(permissionTimer);call('hold',{on:false})}
$('fresh').onclick=()=>{
  if(simulation){simClear();demo.reset()}
  stop()
  history=[];trail=[];steps=0;previousLike=userBubble=null
  lastText=query=suggestion=raw=''
  log.replaceChildren();document.body.classList.remove('chat')
  alertText('');update()
}
$('screen').onclick=()=>simulation?simulationMode(!simScreen,false):toggleScreen(!screenOn)
$('control').onclick=()=>{if(simulation)return simulationMode(true,!simControl);if(control){control=false;if(state!=='idle')stop();else render()}else call('access')}
$('resolve').onclick=()=>{if(permission==='settings')settings();else call('open',{key:permission})}
$('dismiss').onclick=()=>alertText('')
$('send').onclick=sendTyped
box.oninput=update
// Some macOS keyboard layouts dispatch paste to WebKit via the Edit menu.
box.onpaste=e=>{
  if(simulation&&state==='idle'&&e.clipboardData?.files?.length){
    e.preventDefault()
    call('demoPaste')
  }
}
let composing=false
box.oncompositionstart=()=>{composing=true}
box.oncompositionend=()=>{composing=false}
box.onkeydown=e=>{
  if(composing||e.isComposing||e.keyCode===229)return
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendTyped()}
}
document.onkeydown=e=>{
  if(composing||e.isComposing||e.keyCode===229||$('panel').open||$('teaching').open||$('inspection').open||$('demoZoom').open)return
  if(e.key==='Escape')stop()
  if(e.metaKey&&e.key==='n')$('fresh').click()
  if(e.metaKey&&e.key===',')settings()
  if(e.code==='Space'&&document.activeElement===document.body&&!e.repeat){e.preventDefault();$('mic').click()}
}
$('route').onclick=$('settings').onclick=settings
$('close').onclick=()=>$('panel').close()
$('selftest').onclick=()=>{
  $('selftest').disabled=true
  $('diagnosis').textContent='正在本机检查收音、看屏和辅助功能…'
  call('testPermissions')
}
$('test').onclick=check
$('save').onclick=()=>{
  const node=$('node').value.trim(),port=Number($('port').value)
  if(!node||!Number.isInteger(port)||port<1||port>65535){$('netstate').textContent='请输入节点和有效端口';return}
  config={model:$('models').value,node,port,quietActions:$('quietActions').checked}
  call('save',{config});render();alertText('');showProvider()
}
for(const [id,key] of Object.entries({cc:'switch',clash:'clash'}))$(id).onclick=()=>call('open',{key})
for(const [id,key] of Object.entries({micro:'Microphone',ax:'Accessibility',record:'ScreenCapture'}))$(id).onclick=()=>call('authorize',{key})
// Report draggable backgrounds, never the route button, editing controls or settings.
const header=document.querySelector('header')
function syncDrags(){
  const rects=[]
  if(!$('panel').open&&!$('teaching').open&&!$('inspection').open&&!$('demoZoom').open){
    const {bottom}=header.getBoundingClientRect()
    let edge=0
    for(const button of header.querySelectorAll('button')){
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
for(const el of [header,$('route'),$('compactText'),$('skip'),$('panel'),$('teaching'),$('inspection'),$('demoZoom')])layoutObserver.observe(el)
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
