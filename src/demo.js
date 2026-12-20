'use strict'
// Only explicitly attached pixels cross the simulation bridge. Filenames and
// local movie handles are UI metadata, never model inputs.
function createDemo($,call){
  const keys=['start','end','video'], labels={start:'初态图',end:'终态图',video:'视频'}
  const source=data=>'data:image/jpeg;base64,'+data
  let files={},pending=0,warning='',imported='',active=null
  let memo='',sent=null
  const has=()=>keys.some(k=>files[k])
  const enabled=()=>simulation&&simScreen&&has()
  function summary(media){
    if(!media)return ''
    return keys.filter(k=>media[k]).map(k=>k==='video'?'视频 '+media.video.length+' 帧':labels[k]).join(' · ')
  }
  function snapshot(){
    active=null
    if(!enabled())return
    active={}
    for(const key of keys)if(files[key])active[key]=key==='video'?files[key].frames:files[key].jpeg
    const tag=document.createElement('span')
    tag.className='demoTag';tag.textContent=summary(active)
    userBubble.append(tag)
  }
  // Each new task gets the full visual reference once. The model returns
  // a visual summary alongside its first action, without a second API call.
  function remember(action){
    if(!sent||memo)return
    const value=typeof action.demo_summary==='string'?action.demo_summary.trim():''
    memo=value?value.slice(0,800):'未返回示教摘要。首步观察仅供参考。'+String(action.reason||'').slice(0,240)
  }
  function request(follow){
    sent=follow?null:active
    return sent?{demo:sent}:{}
  }
  function gallery(id,media){
    const root=$(id)
    root.replaceChildren()
    function show(label,data){
      const fig=document.createElement('figure'),img=document.createElement('img')
      fig.textContent=img.alt=label
      img.src=source(data)
      fig.append(img);root.append(fig)
    }
    if(media?.start)show('初态',media.start)
    if(media?.end)show('终态',media.end)
    media?.video?.forEach((frame,i)=>show('示教视频 · '+(i+1)+' / '+media.video.length,frame))
  }
  function reset(){
    if(pending||has())call('demoReset')
    if(imported&&box.value===imported)box.value=''
    pending=0;warning=imported='';files={}
    $('composer').classList.toggle('dropping',false)
  }
  function receive(e){
    if(e.event==='demoDrag'){$('composer').classList.toggle('dropping',e.on&&state==='idle');return}
    if(e.event==='demoError'){warning=e.text;render();return}
    if(e.event==='demoBegin'){pending++;warning='';render();return}
    if(!pending)return
    pending--
    if(e.replace && e.items.length){
      files={}
      if(imported&&box.value===imported)box.value=''
      imported=''
    }
    const errors=[...e.errors]
    const photos=e.items.filter(f=>f.kind==='image')
    // Resolve explicit names before assigning unlabelled photos to empty slots.
    const staged={},unknown=[]
    for(const photo of photos){
      const key=photos.length===1&&['start','end'].includes(e.slot)?e.slot:
        /终态|终点|目标|final|goal|after|end/i.test(photo.name)?'end':
        /初态|起点|初始|start|before|initial/i.test(photo.name)?'start':null
      if(key&&!staged[key])staged[key]=photo
      else unknown.push(photo)
    }
    for(const photo of unknown){
      const key=['start','end'].find(k=>!staged[k]&&!files[k])||
        (photos.length===2&&['start','end'].find(k=>!staged[k]))
      if(key)staged[key]=photo
      else errors.push('已有两张图，请先移除要替换的图片')
    }
    for(const f of e.items){
      if(f.kind==='video')staged.video=f
      if(f.kind==='text'){
        const current=box.value.trim()
        if(!current||current===imported)box.value=imported=f.text
        else if(!current.includes(f.text))box.value=current+'\n'+f.text
      }
    }
    Object.assign(files,staged)
    warning=errors.join('。')
    update()
  }
  function draw(idle){
    document.body.classList.toggle('withDemo',enabled())
    const locked=!idle||!simReady, busy=pending>0
    for(const k of keys){
      const item=files[k],pic=$('pic'+k),pick=$('pick'+k)
      const data=k==='video'?item?.frames[2]:item?.jpeg
      if(pic.currentDemo!==data){
        if(data)pic.src=source(data)
        else pic.removeAttribute('src')
        pic.currentDemo=data
      }
      pic.hidden=!item
      pick.parentElement.classList.toggle('has',!!item)
      pick.title=item?(k==='video'?'播放':'预览')+' · '+item.name:'添加'+labels[k]
      pick.disabled=locked
      $('del'+k).hidden=!item
      $('del'+k).disabled=locked||busy
    }
    $('swapDemo').hidden=!files.start&&!files.end
    $('clearDemo').hidden=!has()&&!busy&&!warning&&!imported
    for(const id of ['pasteDemo','pickDemo','clearDemo','swapDemo'])$(id).disabled=locked
    $('swapDemo').disabled=locked||busy
    const note=$('demoNote')
    note.classList.toggle('warn',!!warning)
    note.classList.toggle('loaded',!warning&&!busy&&enabled())
    note.textContent=busy?'正在本机读取示教，请稍候…':warning||
      (!simScreen?'纯文字模式不发送图片或视频，请切到看屏或操作。':
      has()?summary(files.video?{...files,video:files.video.frames}:files)+(idle?' · 每轮首步附带':memo?' · 后续仅用摘要':' · 首步附带'):
      '点击添加，或拖入图片、视频和任务 TXT')
    if(busy){$('send').disabled=true;$('mic').disabled=idle}
    else if(idle&&simReady&&enabled())$('send').disabled=false
    $('send').classList.toggle('ready',!$('send').disabled)
    box.placeholder=enabled()?defaultPrompt():'输入仿真任务，或点击麦克风说话'
  }
  const defaultPrompt=()=>simControl?'参考示教，用遥操作按钮完成当前任务。':'请根据示教和当前画面，说明下一步。'
  function pick(slot){
    if(simulation&&simReady&&state==='idle')call('demoPick',{slot})
  }
  for(const key of keys){
    $('pick'+key).onclick=()=>{
      if(!files[key])return pick(key)
      if(key==='video')return call('demoPlay')
      gallery('demoGallery',{[key]:files[key].jpeg})
      call('simCover',{on:true});$('demoZoom').showModal()
    }
    $('del'+key).onclick=()=>{delete files[key];warning='';render()}
  }
  $('closeZoom').onclick=()=>$('demoZoom').close()
  $('demoZoom').onclose=()=>{call('simCover',{on:false});$('demoGallery').replaceChildren()}
  $('pickDemo').onclick=()=>pick('all')
  $('pasteDemo').onclick=()=>call('demoPaste')
  $('swapDemo').onclick=()=>{[files.start,files.end]=[files.end,files.start];warning='';render()}
  $('clearDemo').onclick=()=>{reset();update()}
  return {receive,draw,reset,snapshot,enabled,defaultPrompt,busy:()=>pending>0,
    request,remember,context:()=>memo?{示教摘要:memo}:{},audit:()=>gallery('auditDemo',sent),
    forget:()=>{active=sent=null;memo='';$('auditDemo').replaceChildren()}}
}
