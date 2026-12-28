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
  // Manual overrides belong to the current section for this visit.
  const barrage={video:false,story:true};
  let enabled=barrage.video;
  let revision=-1, items=[], cursor=0, limit=15, refreshTimer, inflight=null,
      submitting=false, pending=null, resume=false, storedFocus=null, toastTimer;
  let returnY=0, reading=false;
  const offer=byId("wish-offer"), announcement=byId("our-story").querySelector(".announcement");
  let offered=false, offerTimer;
  const jobs=new Map();
  const editBar=byId("wish-editing"),cancel=byId("wish-cancel"),action=byId("wish-action");
  const ownerKeys=new Map();
  let editing=null;
  function rememberKey(id,key){
    ownerKeys.set(id,key);
    try{localStorage.setItem("ourday.edit.v1."+id,key);return true}catch{return false}
  }
  function ownerKey(item){
    if(!item.version)return null;
    let key=ownerKeys.get(item.id);
    if(!key)try{key=localStorage.getItem("ourday.edit.v1."+item.id)}catch{}
    return typeof key==="string"&&/^[a-f0-9]{64}$/.test(key)?key:null;
  }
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
    byId("music-tip").hidden=true;
    clearTimeout(toastTimer);
    note.textContent=text;note.hidden=false;
    toastTimer=setTimeout(()=>{note.hidden=true;},1700);
  }
  function sizeCount(){
    const n=Array.from(message.value).length;
    count.textContent=n+" / 160";count.classList.toggle("over",n>160);
  }
  function beginEdit(item){
    if(editing||submitting||!ownerKey(item))return;
    editing={id:item.id,version:item.version,draftName:nameField.value,draftText:message.value,draftPending:pending};
    pending=null;
    nameField.value=item.author;message.value=item.body;
    editBar.hidden=false;action.textContent="保存修改";
    sizeCount();tell("");render();
    byId("wish-scroll").scrollTop=0;
    nameField.focus({preventScroll:true});
  }
  function finishEdit(savedName){
    const saved=editing;
    if(!saved)return;
    editing=null;editBar.hidden=true;action.textContent="送出祝福";
    nameField.value=(saved.draftText||!savedName)?saved.draftName:savedName;
    message.value=saved.draftText;pending=saved.draftPending;
    sizeCount();tell("");render();
  }
  cancel.addEventListener("click",()=>{if(!submitting)finishEdit()});
  function render(){
    if(!sheet.open&&!sheet.hasAttribute("open"))return;
    byId("guest-count").textContent=revision<0?"":"· "+items.length;
    const frag=document.createDocumentFragment();
    for(const item of items.slice(0,limit)){
      const article=element("article"), meta=element("div"), author=element("b",item.author), when=element("time",stamp(item.posted));
      when.dateTime=new Date(item.posted*1000).toISOString();
      meta.className="guest-meta";meta.append(author);
      if(!editing&&ownerKey(item)){
        const edit=element("button","编辑");
        edit.type="button";edit.className="wish-edit";
        edit.addEventListener("click",()=>beginEdit(item));
        meta.append(edit);
      }
      meta.append(when);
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
  function available(){return enabled&&!document.hidden&&!sheet.hasAttribute("open")&&items.length>0}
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
      job.id=item.id;job.version=item.version;
      const chip=element("div");chip.className="flying-wish";
      const shorten=(s,n)=>{const chars=Array.from(s.replace(/\s+/g," "));return chars.length<=n?chars.join(""):chars.slice(0,n).join("")+"…"};
      chip.append(element("i","♥"),element("b",shorten(item.author,12)),element("span",shorten(item.body,46)));
      lane.replaceChildren(chip);
      if(prefersStill.matches||!chip.animate){
        chip.classList.add("static");job.timer=setTimeout(done,6500);return;
      }
      const width=lane.clientWidth;
      const duration=(width+chip.offsetWidth)/(lane===lanes[1]?58:51)*1000;
      job.animation=chip.animate([{transform:"translate3d("+width+"px,0,0)"},{transform:"translate3d(-100%,0,0)"}],
        {duration,easing:"linear",fill:"both"});
      job.animation.onfinish=done;
      job.timer=setTimeout(done,duration+400);
    },delay);
  }
  function playSky(delay=180){
    document.documentElement.classList.toggle("barrage-live",enabled&&items.length>0);
    if(!available()){clearSky();return}
    const active=new Map(items.map(m=>[m.id,m.version]));
    for(const [lane,job] of jobs)if(job.id!==null&&(!active.has(job.id)||active.get(job.id)!==job.version))stopLane(lane);
    startLane(lanes[0],delay);
    if(items.length>1)startLane(lanes[1],delay+1550);
    else stopLane(lanes[1]);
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
  function setBarrage(next){
    enabled=next;switchState();playSky();
    if(enabled)load();else schedule();
  }
  toggle.addEventListener("click",()=>{
    const section=reading?"story":"video";
    barrage[section]=!enabled;
    setBarrage(barrage[section]);
    flash(enabled?"已开启弹幕":"已关闭弹幕");
  });
  function openSheet(){
    if(sheet.open||sheet.hasAttribute("open"))return;
    offered=true;
    hideOffer();
    resume=!movie.paused&&!movie.ended;
    movie.pause();
    clearSky();note.hidden=true;byId("music-tip").hidden=true;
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
    if(resume&&!movie.ended&&!document.hidden)start();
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
    clearSky();updateMode();playSky();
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
    const edit=editing;
    submitting=true;cancel.disabled=send.disabled=true;message.readOnly=nameField.readOnly=true;
    tell(edit?"正在保存…":"正在送出…");
    try{
      if(edit){
        const editKey=ownerKey(edit);
        if(!editKey)throw Error("请在送出祝福时使用的浏览器中编辑。");
        const result=await request({action:"edit",id:edit.id,version:edit.version,editKey,name,message:body});
        if(result?.ok!==true||result.id!==edit.id)throw Error("未确认修改，请重试。");
        finishEdit(name);
        tell("祝福已更新。");
      }else{
        if(!pending)pending={name,message:body,requestId:randomId(),editKey:randomId()+randomId()};
        const result=await request(pending);
        if(result?.ok!==true)throw Error("没有收到确认，请点送出重试。");
        const stored=Number.isSafeInteger(result.id)&&rememberKey(result.id,pending.editKey);
        pending=null;message.value="";sizeCount();limit=15;
        tell(result.repeat?"这条祝福已经收到啦。":stored?"已收到你的祝福，可在本浏览器中编辑。":"祝福已送出，当前页面关闭后可能无法编辑。");
      }
      cursor=0;
      const ok=await load(true);
      if(!ok)tell(edit?"修改已保存，请稍后刷新留言板。":"祝福已送出，请稍后刷新留言板。");
    }catch(err){
      if(edit)load(true);
      tell(err.name==="AbortError"||err.name==="TypeError"?"网络暂时不稳定，内容已保留，请重试。":err.message,true);
    }finally{submitting=false;cancel.disabled=send.disabled=false;message.readOnly=nameField.readOnly=false}
  });
  // The bubble is part of the existing button, so both open exactly the same dialog.
  function hideOffer(){
    if(offer.hidden)return;
    clearTimeout(offerTimer);
    offer.hidden=true;
    opener.removeAttribute("aria-describedby");
  }
  function updateOffer(){
    if(offered&&offer.hidden)return;
    const rect=announcement.getBoundingClientRect();
    if(document.hidden||sheet.hasAttribute("open")||film.hasAttribute("data-expanded")||
       document.fullscreenElement===film||rect.bottom<=0||rect.top>innerHeight*.55){
      hideOffer();
      return;
    }
    if(offered||rect.top>innerHeight*.35)return;
    offered=true;
    offer.hidden=false;
    opener.setAttribute("aria-describedby",offer.id);
    offerTimer=setTimeout(hideOffer,5500);
  }
  function updateMode(){
    updateOffer();
    const rect=film.getBoundingClientRect();
    const progress=-rect.top/Math.max(1,rect.height);
    const next=!film.hasAttribute("data-expanded")&&document.fullscreenElement!==film&&
      (reading?progress>0.09:progress>=0.22);
    if(reading!==next){
      reading=next;
      tool.classList.toggle("reading",reading);
      setBarrage(reading?barrage.story:barrage.video);
    }
  }
  let updating=false;
  addEventListener("scroll",()=>{
    if(!updating){updating=true;requestAnimationFrame(()=>{updating=false;updateMode()})}
  },{passive:true});
  let resizeTimer;
  let lastWidth=innerWidth;
  window.addEventListener("resize",()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{
    updateMode();
    if(innerWidth!==lastWidth){lastWidth=innerWidth;clearSky();playSky()}
  },200)});
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){hideOffer();clearSky();clearTimeout(refreshTimer)}
    else {updateOffer();if(sheet.open||enabled)load(true)}
  });
  tool.hidden=false;switchState();updateMode();
  if(location.hash==="#wishes") openSheet();
})();

// One audible source at a time. The browser's autoplay policy is respected.
(() => {
  "use strict";
  const toggle = document.getElementById("music-switch");
  const music = document.getElementById("invite-song");
  const sheet = document.getElementById("guest-sheet");
  const toast = document.getElementById("music-tip");
  const filename = music.dataset.soundtrack;
  const onGitHub=location.hostname==="jaschendonri.github.io";
  if(onGitHub)music.crossOrigin="anonymous";
  const source = filename && (onGitHub?"https://ourday.wangliangtravel.online/":"")+filename;
  const FADE_OUT = 680, FADE_IN = 950;
  const SONG_LEVEL = 0.67;
  // User intent is separate from a browser refusing an autoplay request.
  let enabled=true, reading=false, pausedForScroll=false, pausedForTab=false;
  let ctx=null, frame=0, lastTick=0, notice=0, pendingSong=false, failedSong=false;
  let transition=0, filmAttempt=0;
  const video = {el:movie, node:null, level:0, blocked:false};
  const tune = {el:music, node:null, level:0, blocked:false};
  const soundOn = () => enabled && !(reading ? tune : video).blocked;
  const canPlaySong = () => !!source&&!failedSong;
  const busySheet = () => sheet.open||sheet.hasAttribute("open");
  // A brief opening cue and a caption under the play prompt. Never change audio here.
  let opening=true;
  function syncAdvice(){
    const onFilm=enabled&&!reading&&!document.hidden&&!busySheet()&&!movie.ended&&!movie.error;
    const mode=!onFilm?"off":movie.paused?"paused":opening?"intro":"off";
    if(film.dataset.advice!==mode)film.dataset.advice=mode;
  }
  function show(text){
    clearTimeout(notice);
    toast.textContent=text;toast.hidden=false;
    notice=setTimeout(()=>{toast.hidden=true},2200);
  }
  // Pause the existing animation, so a mute never resets the note's angle.
  function syncSpin(){
    const playing=t=>t.level>0&&!t.waiting&&!t.el.muted&&!t.el.paused&&!t.el.ended&&t.el.readyState>=2&&(!t.node||ctx.state==="running");
    const next=enabled&&!document.hidden&&(playing(video)||playing(tune))?"yes":"no";
    if(toggle.dataset.spinning!==next)toggle.dataset.spinning=next;
  }
  for(const t of [video,tune]){
    t.el.addEventListener("waiting",()=>{t.waiting=true;syncSpin()});
    t.el.addEventListener("playing",()=>{t.waiting=false;syncSpin()});
    for(const event of ["pause","ended","volumechange","error"])t.el.addEventListener(event,syncSpin);
  }
  function sync(){
    syncAdvice();
    syncSpin();
    const label=soundOn()?"关闭音乐":"开启音乐";
    toggle.title=label;toggle.setAttribute("aria-label",label);
    toggle.setAttribute("aria-pressed",String(soundOn()));
  }
  function connect(track){
    if(!ctx||track.node)return;
    try{
      const gain=ctx.createGain();
      gain.gain.value=track.level;
      gain.connect(ctx.destination);
      const stream=ctx.createMediaElementSource(track.el);
      stream.connect(gain);
      track.node=gain;
      track.el.volume=1;
    }catch{}
  }
  function prepare(){
    // Gain nodes support gradual changes even on phones with read-only media volume.
    const Engine=window.AudioContext||window.webkitAudioContext;
    if(!ctx&&Engine&&location.protocol!=="file:"){
      try{ctx=new Engine();ctx.onstatechange=syncSpin}catch{}
    }
    if(ctx&&ctx.state!=="running"){
      try{ctx.resume().then(()=>{if(enabled)wake()}).catch(()=>{})}catch{}
    }
    if(ctx&&ctx.state==="running"){connect(video);if(canPlaySong())connect(tune)}
  }
  function setLevel(track,v){
    v=Math.max(0,Math.min(1,v));
    if(v===0)track.el.muted=true;
    if(track.node){
      track.node.gain.value=v;
    }else{
      try{track.el.volume=v}catch{}
    }
    if(v>0)track.el.muted=false;
    track.level=v;
    syncSpin();
  }
  function stopSong(){
    setLevel(tune,0);
    if(!music.paused||pendingSong){
      transition++;pendingSong=false;music.pause();
    }
  }
  function off(){
    enabled=false;filmAttempt++;sync();
    stopSong();setLevel(video,0);
  }
  // Request real audio up front. If blocked, keep the picture moving silently
  // and wait for a permitted interaction instead of unmuting on every frame.
  playMovie=async () => {
    const ticket=++filmAttempt;
    const audible=enabled&&!reading&&!document.hidden&&!busySheet()&&tune.level===0;
    if (audible) {
      video.blocked=false;
      setLevel(video,Math.max(video.level,.025));
      sync();
    } else setLevel(video,0);
    try { await movie.play(); }
    catch(error) {
      if(ticket!==filmAttempt||document.hidden||busySheet()||reading||movie.ended)return;
      if(!audible||error.name!=="NotAllowedError")throw error;
      video.blocked=true;setLevel(video,0);sync();
      await movie.play();
    }
  };
  function startSong(inGesture=false){
    if(!reading||!canPlaySong()||tune.blocked||pendingSong||!music.paused||document.hidden||!enabled)return;
    // A running GainNode can hold the song at zero during the video's fade.
    if(video.level>0 && !(inGesture&&tune.node&&ctx.state==="running"))return;
    const ticket=++transition;
    pendingSong=true;
    if(video.level>0){setLevel(tune,0);music.muted=false}
    else setLevel(tune,.005);
    if(!music.hasAttribute("src"))music.src=source;
    const attempt=music.play();
    Promise.resolve(attempt).then(()=>{
      if(ticket!==transition)return;
      pendingSong=false;wake();
    }).catch(error=>{
      if(ticket!==transition)return;
      pendingSong=false;
      setLevel(tune,0);
      if(error.name==="AbortError")return;
      if(error.name==="NotAllowedError"){
        tune.blocked=true;sync();
      }else{failedSong=true;stopSong();show("背景音乐暂时无法播放")}
    });
  }
  const up=(track,target,dt,ms)=>setLevel(track,Math.min(target,track.level+dt/ms*target));
  function down(track,dt,max){
    if(track.level<=0)return false;
    setLevel(track,Math.max(0,track.level-dt/FADE_OUT*max));
    return track.level>0;
  }
  function wake(){
    if(!frame&&!document.hidden)frame=requestAnimationFrame(step);
  }
  function step(now){
    frame=0;
    if(document.hidden)return;
    const dt=lastTick?Math.min(Math.max(1,now-lastTick),50):16;
    lastTick=now;
    if(enabled&&ctx&&ctx.state==="running"){connect(video);if(canPlaySong())connect(tune)}
    const atEnd=movie.ended;
    // The end frame is silent. Only moving into the invitation selects the song.
    const wantsSong=reading;
    if(wantsSong){
      if(!enabled||movie.paused||atEnd)setLevel(video,0);
      else if(down(video,dt,1)){wake();return}
      setLevel(video,0);
      if(reading&&!movie.ended&&!movie.paused){
        pausedForScroll=true;
        movie.pause();
      }
      if(!enabled||!canPlaySong()){stopSong();return}
      if(music.paused){startSong();return}
      if(pendingSong||music.readyState<2)return;
      up(tune,SONG_LEVEL,dt,FADE_IN);
      if(tune.level<SONG_LEVEL)wake();
      return;
    }
    if(enabled&&down(tune,dt,SONG_LEVEL)){wake();return}
    stopSong();
    if(pausedForScroll&&!busySheet()){
      pausedForScroll=false;
      if(movie.paused&&!movie.ended&&!movie.error)start();
    }
    if(!enabled||video.blocked||movie.paused||busySheet()){setLevel(video,0);return}
    // Ease the last fraction of the original soundtrack before the end event.
    const seconds=movie.duration-movie.currentTime;
    const target=Number.isFinite(seconds)?Math.min(1,Math.max(0,seconds/0.85)):1;
    if(target<video.level)setLevel(video,target);
    else up(video,target,dt,FADE_IN);
    if(video.level<target||(seconds>0&&seconds<=1.15))wake();
  }
  function measure(){
    const rect=film.getBoundingClientRect();
    const left=-rect.top/Math.max(1,rect.height);
    const next=film.hasAttribute("data-expanded")?false:(reading?left>0.09:left>=0.22);
    if(next!==reading){
      reading=next;
      if(reading)opening=false;
      sync();
      wake();
    }
  }
  function resumeSound(){
    if(!enabled||document.hidden)return;
    measure();
    if(reading){
      if(!canPlaySong()||busySheet())return;
      tune.blocked=false;sync();startSong(true);
    }else if(!busySheet()&&!movie.ended&&!movie.error&&
              ((video.blocked&&!movie.paused)||(!hasStarted&&movie.paused&&movie.currentTime===0))){
      start();
    }
    wake();
  }
  function interaction(event){
    if(!enabled||document.hidden||event.target?.closest?.("#music-switch")||event.repeat)return;
    if(!ctx||ctx.state!=="running")prepare();
    resumeSound();
  }
  // A normal tap, swipe ending or keypress may grant audio. Explicit mute wins.
  for(const type of ["touchend","click","keydown"]){
    document.addEventListener(type,interaction,{passive:true,capture:true});
  }
  document.addEventListener("WeixinJSBridgeReady",resumeSound,{once:true});
  toggle.addEventListener("click",()=>{
    opening=false;
    if(soundOn()){off();show("音乐已关闭");wake();return}
    failedSong=false;
    video.blocked=false;tune.blocked=false;
    prepare();enabled=true;sync();measure();
    if(canPlaySong()){
      if(!music.hasAttribute("src")){music.preload="metadata";music.src=source}
      if(reading&&video.level===0)startSong();
    }
    if(!reading&&!movie.ended&&!busySheet()){
      // Unmute in the user's gesture, keeping the volume at zero until fade-in.
      if(!pausedForScroll)start();
    }
    show(!reading&&movie.ended?"下滑后播放音乐":canPlaySong()?"音乐已开启":"已开启视频声音");
    wake();
  });
  function leavingPage(){
    opening=false;
    cancelAnimationFrame(frame);frame=0;lastTick=0;
    if(!movie.paused&&!movie.ended){pausedForTab=true;movie.pause()}
    setLevel(video,0);stopSong();
  }
  function comingBack(){
    if(document.hidden)return;
    measure();
    if(enabled&&ctx)prepare();
    if(pausedForTab){
      pausedForTab=false;
      if(!movie.ended&&!movie.error)pausedForScroll=true;
    }
    wake();
  }
  document.addEventListener("visibilitychange",()=>document.hidden?leavingPage():comingBack());
  window.addEventListener("pagehide",leavingPage);
  window.addEventListener("pageshow",comingBack);
  window.addEventListener("resize",measure);
  window.addEventListener("scroll",measure,{passive:true});
  document.addEventListener("fullscreenchange",measure);
  movie.addEventListener("play",()=>{measure();wake()});
  movie.addEventListener("playing",()=>{syncAdvice();wake()});
  movie.addEventListener("pause",()=>{opening=false;syncAdvice();setLevel(video,0);wake()});
  movie.addEventListener("timeupdate",()=>{if(movie.duration-movie.currentTime<1.15)wake()});
  movie.addEventListener("ended",()=>{opening=false;syncAdvice();pausedForScroll=false;setLevel(video,0);wake()});
  movie.addEventListener("error",()=>{syncAdvice();pausedForScroll=false;setLevel(video,0)});
  movie.addEventListener("seeking",wake);
  music.addEventListener("playing",wake);
  music.addEventListener("canplay",wake);
  music.addEventListener("error",()=>{
    if(!music.hasAttribute("src"))return;
    failedSong=true;stopSong();
    if(enabled)show("背景音乐暂时无法播放");
  });
  sheet.addEventListener("close",wake);
  document.getElementById("close-wishes").addEventListener("click",wake);
  window.addEventListener("popstate",wake);
  toggle.hidden=false;
  measure();sync();
  if(!document.hidden&&!busySheet()&&!reading&&!movie.ended)start();
  wake();
})();
