(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const tool=byId("wish-tools"), sheet=byId("guest-sheet"), opener=byId("open-wishes"),
        toggle=byId("barrage-switch"), nameField=byId("wish-name"), message=byId("wish-message"),
        sky=byId("wish-sky"), lanes=Array.from(sky.children), count=byId("wish-count"),
        feedback=byId("wish-feedback"), note=byId("barrage-note"), send=byId("wish-send"),
        list=byId("guest-items"), status=byId("wish-status"), form=byId("write-wish");
  const api=(location.hostname==="jaschendonri.github.io"?"https://ourday.wangliangtravel.online":"")+"/api/ourday/v1/wishes";
  const preview=location.protocol==="file:";
  const prefersStill=window.matchMedia("(prefers-reduced-motion: reduce)");
  let enabled=true;
  try{ enabled=localStorage.getItem("ourday.barrage")!=="off"; }catch{}
  let revision=-1, items=[], cursor=0, limit=15, refreshTimer, inflight=null,
      submitting=false, pending=null, resume=false, storedFocus=null, toastTimer;
  let returnY=0, reading=false;
  const jobs=new Map();
  function element(tag,text){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;}
  function randomId(){
    const bytes=new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes,n=>n.toString(16).padStart(2,"0")).join("");
  }
  function stamp(sec){
    const d=new Date((sec+28800)*1000),pad=n=>String(n).padStart(2,"0");
    return (d.getUTCMonth()+1)+"月"+d.getUTCDate()+"日 "+pad(d.getUTCHours())+":"+pad(d.getUTCMinutes());
  }
  function tell(text,bad=false){
    feedback.textContent=text;
    feedback.classList.toggle("bad",bad);
    feedback.hidden=!text;
  }
  function flash(text){
    clearTimeout(toastTimer);
    note.textContent=text;note.hidden=false;
    toastTimer=setTimeout(()=>{note.hidden=true;},1700);
  }
  function sizeCount(){
    const n=Array.from(message.value).length;
    count.textContent=n+" / 160";count.classList.toggle("over",n>160);
  }
  function render(){
    if(!sheet.open&&!sheet.hasAttribute("open"))return;
    byId("guest-count").textContent=revision<0?"":"· "+items.length;
    const frag=document.createDocumentFragment();
    for(const item of items.slice(0,limit)){
      const article=element("article"), meta=element("div"), author=element("b",item.author), when=element("time",stamp(item.posted));
      when.dateTime=new Date(item.posted*1000).toISOString();
      meta.className="guest-meta";meta.append(author,when);
      article.append(meta,element("p",item.body));frag.append(article);
    }
    list.replaceChildren(frag);
    byId("wish-more").hidden=items.length<=limit;
    status.hidden=items.length>0;
    status.textContent=preview?"请在在线请柬中查看和发送祝福。":revision<0?"正在读取祝福…":"还没有留言，来写下第一份祝福吧。";
  }
  function stopLane(lane){
    const job=jobs.get(lane);
    if(!job)return;
    jobs.delete(lane);
    clearTimeout(job.timer);
    if(job.animation){job.animation.onfinish=null;job.animation.cancel()}
    lane.replaceChildren();
  }
  function clearSky(){lanes.forEach(stopLane);}
  function available(){return enabled&&!document.hidden&&!sheet.open&&items.length>0}
  function startLane(lane,delay){
    if(!available()||jobs.has(lane))return;
    const job={id:null,timer:0,animation:null};
    jobs.set(lane,job);
    const done=()=>{
      if(jobs.get(lane)!==job)return;
      stopLane(lane);playSky(items.length===1?4800:1250);
    };
    job.timer=setTimeout(()=>{
      if(!available()||jobs.get(lane)!==job){stopLane(lane);return}
      const playing=new Set(Array.from(jobs.values(),j=>j.id));
      let item=null;
      for(let attempt=0;attempt<items.length;attempt++){
        const next=items[cursor++ % items.length];
        if(!playing.has(next.id)){item=next;break}
      }
      if(!item){stopLane(lane);return}
      job.id=item.id;
      const chip=element("div");chip.className="flying-wish";
      const shorten=(s,n)=>{const chars=Array.from(s.replace(/\s+/g," "));return chars.length<=n?chars.join(""):chars.slice(0,n).join("")+"…"};
      chip.append(element("i","♥"),element("b",shorten(item.author,12)),element("span",shorten(item.body,46)));
      lane.replaceChildren(chip);
      if(prefersStill.matches||!chip.animate){
        chip.classList.add("static");job.timer=setTimeout(done,6500);return;
      }
      const width=lane.clientWidth, end=chip.offsetWidth+2;
      const duration=(width+end)/(lane===lanes[1]?58:51)*1000;
      job.animation=chip.animate([{transform:"translate3d("+width+"px,0,0)"},{transform:"translate3d(-"+end+"px,0,0)"}],
        {duration,easing:"linear",fill:"both"});
      job.animation.onfinish=done;
      job.timer=setTimeout(done,duration+400);
    },delay);
  }
  function playSky(delay=180){
    if(!available()){clearSky();return}
    const active=new Set(items.map(m=>m.id));
    for(const [lane,job] of jobs)if(job.id!==null&&!active.has(job.id))stopLane(lane);
    const first=reading||lanes[0].clientWidth>=150?0:1;
    startLane(lanes[first],delay);
    if(!reading&&items.length>1&&first===0)startLane(lanes[1],delay+2150);
  }
  function switchState(){
    const text=enabled?"关闭弹幕":"打开弹幕";
    toggle.setAttribute("aria-pressed",String(enabled));
    toggle.setAttribute("aria-label",text);toggle.title=text;
    sky.hidden=!enabled;
  }
  function applyFeed(data){
    if(!data||!Number.isInteger(data.revision)||!Array.isArray(data.items))throw Error("留言数据暂不可用");
    if(data.revision<revision)return;
    revision=data.revision;
    const old=items.length?items[0].id:0;
    items=data.items;
    if(items.length&&old!==items[0].id)cursor=0;
    render();playSky();
  }
  async function request(body,known){
    const opts={cache:"no-store",credentials:"omit"};
    if(body){
      opts.method="POST";opts.headers={"Content-Type":"application/json"};
      opts.body=JSON.stringify(body);
    }
    const ctrl=typeof AbortController==="function"?new AbortController():null;
    if(ctrl)opts.signal=ctrl.signal;
    let timer=setTimeout(()=>ctrl?.abort(),10000);
    try{
      const r=await fetch(api+(!body&&known>=0?"?known="+known:""),opts);
      if(r.status===204)return null;
      const data=await r.json().catch(()=>null);
      if(!r.ok)throw Error(r.status===429?"留言有点多，请稍后再试。":data?.error||"留言服务暂时不可用，请重试。");
      if(!data)throw Error("没有收到服务器确认，请重试。");
      return data;
    }finally{clearTimeout(timer)}
  }
  function schedule(){
    clearTimeout(refreshTimer);
    if(!preview&&!document.hidden&&(sheet.open||enabled))
      refreshTimer=setTimeout(()=>load(),sheet.open?8000:12000);
  }
  async function load(force=false){
    if(preview){render();return false}
    if(inflight){
      if(!force)return inflight;
      await inflight;
    }
    const task=(async()=>{
      try{
        const next=await request(null,force?-1:revision);
        if(next)applyFeed(next);
        else{if(sheet.open&&(!status.hidden||!list.childElementCount))render();playSky()}
        return true;
      }catch{
        clearSky();
        if(sheet.open){status.hidden=false;status.textContent="暂时无法更新，点「刷新」再试。"}
        return false;
      }
    })();
    inflight=task;
    try{return await task}finally{if(inflight===task)inflight=null;schedule()}
  }
  toggle.addEventListener("click",()=>{
    enabled=!enabled;switchState();
    try{localStorage.setItem("ourday.barrage",enabled?"on":"off")}catch{}
    if(!enabled){clearSky();flash("已关闭弹幕");schedule()}
    else{flash("已开启弹幕");load(true)}
  });
  function openSheet(){
    if(sheet.open||sheet.hasAttribute("open"))return;
    if(!sheet.classList.contains("chalk-ready")){
      const type=new Image();
      type.onload=()=>sheet.classList.add("chalk-ready");
      type.src=sheet.dataset.ink;
    }
    resume=(!movie.paused||movie.ended&&replayTimer!==null);
    cancelReplay();movie.pause();
    clearSky();note.hidden=true;
    returnY=window.scrollY;
    storedFocus=document.activeElement;
    document.documentElement.classList.add("wishes-open");
    if(typeof sheet.showModal==="function")sheet.showModal();
    else{sheet.setAttribute("open","");document.querySelector("main").inert=true;}
    byId("wish-scroll").scrollTop=0;
    render();load(true);
  }
  function closeSheet(){
    if(!sheet.open&&!sheet.hasAttribute("open"))return;
    if(typeof sheet.close==="function")sheet.close();else sheet.removeAttribute("open");
    document.querySelector("main").inert=false;
    document.documentElement.classList.remove("wishes-open");
    if(storedFocus&&storedFocus.focus)storedFocus.focus({preventScroll:true});
    const y=returnY;
    if(Math.abs(window.scrollY-y)>1)window.scrollTo(0,y);
    requestAnimationFrame(()=>{if(!sheet.open&&Math.abs(window.scrollY-y)>1)window.scrollTo(0,y)});
    if(resume&&!document.hidden)start();
    resume=false;
    if(enabled){playSky(200);load()}
    else schedule();
  }
  function goBack(){
    if(history.state?.ourdayGuest){
      history.back();
    }else{
      if(location.hash==="#wishes")history.replaceState(history.state,"",location.pathname+location.search);
      closeSheet();
    }
  }
  function followHash(){if(location.hash==="#wishes")openSheet();else closeSheet()}
  opener.addEventListener("click",()=>{
    if(location.hash!=="#wishes"){
      try{history.pushState({ourdayGuest:1},"","#wishes")}catch{}
    }
    openSheet();
  });
  byId("close-wishes").onclick=goBack;
  sheet.addEventListener("cancel",e=>{e.preventDefault();goBack()});
  sheet.addEventListener("click",e=>{
    if(e.target!==sheet)return;
    const rect=sheet.getBoundingClientRect();
    if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)goBack();
  });
  window.addEventListener("popstate",followHash);window.addEventListener("hashchange",followHash);
  document.addEventListener("fullscreenchange",()=>{
    const target=document.fullscreenElement===film?film:document.body;
    target.append(tool);
    if(target===film)target.append(sheet);else document.body.append(sheet);
    clearSky();playSky();
  });
  byId("wish-more").onclick=()=>{limit+=15;render()};
  byId("wish-refresh").onclick=async e=>{
    const button=e.currentTarget;button.disabled=true;
    try{await load(true)}finally{button.disabled=false}
  };
  message.addEventListener("input",sizeCount);
  form.addEventListener("input",()=>{tell("");pending=null;sizeCount()});
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    if(submitting)return;
    if(preview){tell("请在在线请柬中送出祝福。",true);return}
    const name=nameField.value.trim(),body=message.value.trim();
    if(!name||Array.from(name).length>24){tell("请填写 1–24 个字的名字或昵称。",true);nameField.focus();return}
    if(!body||Array.from(body).length>160){tell("请写下 1–160 个字的祝福。",true);message.focus();return}
    submitting=true;send.disabled=true;message.readOnly=nameField.readOnly=true;tell("正在送出…");
    try{
      if(!pending)pending={name,message:body,requestId:randomId()};
      const result=await request(pending);
      if(result?.ok!==true)throw Error("没有收到确认，请点送出重试。");
      pending=null;message.value="";sizeCount();limit=15;
      tell(result.repeat?"这条祝福已经收到啦。":"已收到你的祝福，谢谢你！");
      cursor=0;
      const ok=await load(true);
      if(!ok)tell("祝福已送出，请稍后刷新留言板。");
    }catch(err){
      tell(err.name==="AbortError"||err.name==="TypeError"?"网络暂时不稳定，内容已保留，请点送出重试。":err.message,true);
    }finally{submitting=false;send.disabled=false;message.readOnly=nameField.readOnly=false}
  });
  const launch=tool.querySelector(".wish-launch");
  function measureTools(){
    tool.style.setProperty("--tools-space",Math.ceil(innerWidth-launch.getBoundingClientRect().left+6)+"px");
  }
  function updateMode(){
    const next=film.getBoundingClientRect().bottom<115;
    if(reading!==next){
      reading=next;
      tool.classList.toggle("reading",reading);
      if(reading)stopLane(lanes[1]);
      playSky();
    }
  }
  let updating=false;
  addEventListener("scroll",()=>{
    if(!updating){updating=true;requestAnimationFrame(()=>{updating=false;updateMode()})}
  },{passive:true});
  let resizeTimer;
  window.addEventListener("resize",()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{measureTools();updateMode();clearSky();playSky()},280)});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){clearSky();clearTimeout(refreshTimer)}
    else if(sheet.open||enabled)load(true);
  });
  tool.hidden=false;switchState();measureTools();updateMode();
  if(location.hash==="#wishes") openSheet();
  else if(enabled)load();
})();
