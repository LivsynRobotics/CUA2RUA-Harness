'use strict'
function createTeaching($,call){
  const initial={
    version:1,enabled:false,profile:'c2r',
    c2r:{
      context:'只在 C2R MuJoCo 仿真网页使用。先看当前任务、夹爪状态、步长和完成提示。俯视判断平面偏差，正面或侧面判断高度；遮挡时换视角或查看深度。按页面文字定位按钮：左移/右移是 −X/+X，前进/后退是 +Y/−Y，上升/下降是 +Z/−Z。平移步长可切换，旋转看滚转、俯仰、偏航及正负号。每次只点一次，等动作结束，用新画面对照目标。碰撞或无位移时换视角检查，不连点。以当前页面为准。',
      examples:[
        {enabled:true,input:'螺丝刀入筒｜刀尖在筒口左侧约 10 mm，前后已对齐，当前步长 10 mm。',output:'保持夹紧，点一次「右移」。复查俯视图，刀尖对准筒口上方就点「张开」，无需下降。观察刀尖是否落入筒内。'},
        {enabled:true,input:'抓水瓶｜两指已张开并位于瓶身两侧，目标是把水瓶抬高 120 mm。',output:'点一次「闭合」。确认夹紧瓶身后小步上升，核对瓶子是否随夹爪一起运动。根据瓶子相对起始高度和任务提示判断是否达标，不能只数点击次数。'},
        {enabled:true,input:'调整姿态｜用户要求在仿真里增加 3° 偏航，面板显示旋转步长为 3°。',output:'点一次「偏航 +」，等面板更新，核对偏航读数变化。不要用「右移」代替旋转。'}
      ]
    },
    custom:{context:'',examples:[]}
  }
  const dialog=$('teaching'),list=$('teachList'),preview=$('teachPreview')
  let current=initial,draft,compact,pending,imageTarget,imageId=0,readError=false
  const profile=()=>draft[draft.profile]
  function selected(state){
    if(!state.enabled)return null
    const p=state[state.profile],context=p.context.trim()
    const examples=p.examples.filter(x=>x.enabled&&x.input.trim()&&x.output.trim())
      .map(x=>({input:x.input.trim(),output:x.output.trim(),...(x.jpeg?{jpeg:x.jpeg}:{})}))
    return context||examples.length?{context,examples}:null
  }
  function valid(state){
    return state?.version===1&&['c2r','custom'].includes(state.profile)&&typeof state.enabled==='boolean'&&
      ['c2r','custom'].every(key=>{
        const p=state[key]
        return typeof p?.context==='string'&&Array.isArray(p.examples)&&p.examples.every(x=>
          typeof x?.enabled==='boolean'&&typeof x.input==='string'&&typeof x.output==='string'&&
          (x.jpeg===undefined||typeof x.jpeg==='string'))
      })
  }
  function badge(){
    const data=selected(current)
    $('teach').classList.toggle('active',!!data)
    $('teach').title=data?(current.profile==='c2r'?'C2R':'自定义')+' · 已启用 '+data.examples.length+' 条示例':'示教与上下文'
  }
  function node(tag,text=''){
    const el=document.createElement(tag)
    el.textContent=text
    return el
  }
  function picture(jpeg){
    const img=node('img')
    img.alt='示教参考图'
    img.src='data:image/jpeg;base64,'+jpeg
    return img
  }
  function status(error){
    const data=selected(draft)
    const msg=data?'每次请求随附'+(data.context?'背景和':'')+data.examples.length+' 条样例（'+data.examples.filter(x=>x.jpeg).length+' 张图），经 hhdc 发送。':
      draft.enabled?'请填写背景或启用完整样例。':'当前关闭。保存到本机，不随请求发送。'
    $('teachStatus').classList.toggle('warn',!!error)
    $('teachStatus').textContent=error||msg
  }
  function showPreview(){
    preview.replaceChildren()
    const data=selected(draft)
    if(!data){preview.textContent='没有要发送的示教内容。';return}
    if(data.context)preview.append(node('strong','背景与操作规则'),node('div',data.context))
    data.examples.forEach((x,i)=>{
      preview.append(node('strong','样例 '+(i+1)+' · 任务与观察'))
      if(x.jpeg)preview.append(picture(x.jpeg))
      preview.append(node('div',x.input),node('strong','示范与判断'),node('div',x.output))
    })
  }
  function view(isPreview){
    $('teachEditor').hidden=isPreview
    preview.hidden=!isPreview
    $('teachView').textContent=isPreview?'返回编辑':'注入预览'
    if(isPreview)showPreview()
    $('teachBody').scrollTop=0
  }
  function card(x,i){
    const details=node('details'),summary=node('summary'),row=node('div')
    row.className='row'
    const enabled=node('input'),label=node('label'),paste=node('button','粘贴参考图')
    const space=node('div'),remove=node('button','删除样例'),photo=node('div')
    space.className='space';remove.className='remove'
    const title=()=>{summary.textContent=(x.enabled?'':'已停用 · ')+(i+1)+'  '+(x.input.trim()||'新样例')}
    enabled.type='checkbox';enabled.checked=x.enabled
    enabled.onchange=()=>{x.enabled=enabled.checked;title();status()}
    label.append(enabled,'启用')
    row.append(label,space,paste,remove)
    function refreshPhoto(){
      photo.replaceChildren()
      if(x.jpeg){
        const clear=node('button','移除参考图')
        clear.onclick=()=>{delete x.jpeg;refreshPhoto();status()}
        photo.append(picture(x.jpeg),clear)
      }
    }
    paste.onclick=()=>{
      imageTarget={id:++imageId,x,refreshPhoto}
      call('pasteTeachingImage',{id:imageId})
    }
    remove.onclick=()=>{profile().examples.splice(i,1);draw()}
    function field(key,name,hint){
      const box=node('textarea'),caption=node('label')
      box.value=x[key];box.rows=key==='input'?2:3;box.placeholder=hint
      box.setAttribute('aria-label',name)
      box.oninput=()=>{x[key]=box.value;title();status()}
      caption.textContent=name
      details.append(caption,box)
      return box
    }
    title();refreshPhoto();details.append(summary,row,photo)
    const input=field('input','任务与观察','用户要做什么？此时页面上能看到什么？')
    field('output','示范与判断','下一步怎么做？如何判断是否成功？')
    list.append(details)
    return {details,input}
  }
  function draw(){
    imageTarget=null
    $('teachProfile').value=draft.profile
    $('teachOn').checked=draft.enabled
    $('teachContext').value=profile().context
    $('teachNote').hidden=draft.profile!=='c2r'
    list.replaceChildren()
    profile().examples.forEach(card)
    view(false);status()
  }
  $('teach').onclick=()=>{
    compact=innerHeight<400
    draft=JSON.parse(JSON.stringify(current))
    draw()
    if(readError)status('本地示教文件读取失败，已暂停注入。请先检查 teaching.json。')
    $('teachSave').disabled=readError
    call('hold',{on:true});call('size',{small:false});dialog.showModal()
  }
  dialog.oncancel=e=>{if(pending)e.preventDefault()}
  dialog.onclose=()=>{
    imageTarget=null
    call('hold',{on:false})
    if(compact)call('size',{small:true})
  }
  $('teachClose').onclick=()=>{if(!pending)dialog.close()}
  $('teachOn').onchange=()=>{draft.enabled=$('teachOn').checked;status();if(!preview.hidden)showPreview()}
  $('teachProfile').onchange=()=>{draft.profile=$('teachProfile').value;draw()}
  $('teachContext').oninput=()=>{profile().context=$('teachContext').value;status()}
  $('teachAdd').onclick=()=>{
    const x={enabled:true,input:'',output:''},examples=profile().examples
    examples.push(x)
    const {details,input}=card(x,examples.length-1)
    details.open=true;input.focus();details.scrollIntoView({block:'nearest'});status()
  }
  $('teachView').onclick=()=>view(preview.hidden)
  $('teachSave').onclick=()=>{
    if(pending||readError)return
    if(draft.enabled&&profile().examples.some(x=>x.enabled&&(!x.input.trim()||!x.output.trim()))){
      view(false);status('请填完已启用的样例，或取消该样例的勾选。');return
    }
    if(draft.enabled&&!selected(draft)){status('请填写背景或启用至少一条样例。');return}
    pending=JSON.parse(JSON.stringify(draft))
    dialog.inert=true
    call('saveTeaching',{teaching:pending})
  }
  return {
    load(e){
      if(e.teaching!==undefined||e.teachingError){
        readError=!!e.teachingError||!valid(e.teaching)
        current=readError?initial:e.teaching
      }
      badge()
    },
    request(){
      const teaching=selected(current)
      return teaching?{teaching}:{}
    },
    saved(ok){
      if(!pending)return
      dialog.inert=false
      if(ok){current=pending;badge();dialog.close()}
      else status('保存失败，原配置未更改。请检查本机文件写入权限。')
      pending=null
    },
    image(e){
      if(!imageTarget||imageTarget.id!==e.id||!dialog.open)return
      const target=imageTarget
      imageTarget=null
      if(!e.jpeg){status('剪贴板中没有图片。可按 ⌃⇧⌘4 框选后再粘贴。');return}
      target.x.jpeg=e.jpeg;target.refreshPhoto();status()
      if(!preview.hidden)showPreview()
    }
  }
}
