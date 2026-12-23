const express=require('express'),http=require('http'),path=require('path'),crypto=require('crypto');
const app=express(),srv=http.createServer(app),io=require('socket.io')(srv);
app.get('/',(q,r)=>r.sendFile(path.join(__dirname,'index.html')));
const S=['♠','♥','♦','♣'],R=['7','8','9','10','J','Q','K','A'],rooms={};
const SUN=['7','8','9','J','Q','K','10','A'],HOK=['7','8','Q','K','10','A','9','J'];
const PS={A:11,'10':10,K:4,Q:3,J:2},PH={J:20,'9':14,A:11,'10':10,K:4,Q:3};
const isT=(g,c)=>g.mode==='hokm'&&c.s===g.trump;
const str=(g,c)=>(isT(g,c)?HOK:SUN).indexOf(c.r);
const pts=(g,c)=>(isT(g,c)?PH:PS)[c.r]||0;
function best(g){let b=g.table[0];for(const p of g.table.slice(1)){
 if(p.c.s===b.c.s?str(g,p.c)>str(g,b.c):isT(g,p.c))b=p;}return b;}
function legal(g,i){const h=g.hands[i];if(!g.table.length)return h;
 const lead=g.table[0].c.s,w=best(g),same=h.filter(c=>c.s===lead);
 const over=l=>{const u=l.filter(c=>str(g,c)>str(g,w.c));return u.length?u:l;};
 if(same.length)return g.mode==='hokm'&&lead===g.trump?over(same):same;
 if(g.mode==='hokm'&&w.p!==(i+2)%4){const t=h.filter(c=>c.s===g.trump);
  if(t.length)return isT(g,w.c)?over(t):t;}
 return h;}
function deal(g){const d=[];for(const s of S)for(const r of R)d.push({s,r});
 for(let i=31;i>0;i--){const j=crypto.randomInt(i+1);[d[i],d[j]]=[d[j],d[i]];}
 g.hands=[0,1,2,3].map(()=>d.splice(0,5));g.floor=d.shift();g.deck=d;
 Object.assign(g,{phase:'bid',round:1,passes:0,mode:null,trump:null,table:[],raw:[0,0],won:[0,0],turn:(g.dealer+1)%4});}
function buy(g,i,mode,trump){Object.assign(g,{mode,trump,buyer:i,phase:'play'});
 g.hands[i].push(g.floor);g.hands.forEach(h=>{while(h.length<8)h.push(g.deck.shift());});
 g.hands.forEach(h=>h.sort((a,b)=>S.indexOf(a.s)-S.indexOf(b.s)||str(g,a)-str(g,b)));
 g.turn=(g.dealer+1)%4;g.msg=g.players[i].name+' شرى '+(mode==='sun'?'صن':'حكم '+trump);}
function endRound(g){const sun=g.mode==='sun',b=g.buyer%2,o=1-b,total=sun?26:16,sc=[0,0];
 const kab=g.won.indexOf(8);
 if(kab>=0)sc[kab]=sun?44:25;
 else if(g.raw[b]<g.raw[o])sc[o]=total;
 else{sc[b]=sun?Math.round(g.raw[b]/5):Math.ceil(g.raw[b]/10-0.5);sc[o]=total-sc[b];}
 g.score[0]+=sc[0];g.score[1]+=sc[1];g.msg='نتيجة الجولة: '+sc[0]+' - '+sc[1];
 if(Math.max(...g.score)>=152&&g.score[0]!==g.score[1]){g.phase='over';g.msg+='، فاز فريق '+g.players[g.score[0]>g.score[1]?0:1].name;}
 else{g.dealer=(g.dealer+1)%4;deal(g);}}
function send(g){g.players.forEach((p,i)=>io.to(p.sid).emit('state',{
 code:g.code,me:i,phase:g.phase,round:g.round,turn:g.turn,floor:g.floor,mode:g.mode,trump:g.trump,
 table:g.table,score:g.score,msg:g.msg,names:g.players.map(x=>x.name),
 counts:(g.hands||[]).map(h=>h.length),hand:g.hands?g.hands[i]:[],
 legal:g.phase==='play'&&g.turn===i&&g.table.length<4?legal(g,i).map(c=>c.r+c.s):[]}));}
io.on('connection',so=>{let g,i;
 so.on('join',d=>{if(!d||typeof d.token!=='string')return;
  const name=String(d.name||'لاعب').slice(0,15);let code=String(d.code||'').trim();
  if(!code){do code=String(crypto.randomInt(1000,10000));while(rooms[code]);
   rooms[code]={code,players:[],score:[0,0],phase:'wait',dealer:0,msg:''};}
  const room=rooms[code];if(!room)return so.emit('err','ما فيه غرفة بهذا الرمز');
  let n=room.players.findIndex(p=>p.token===d.token);
  if(n<0){if(room.players.length>=4)return so.emit('err','الغرفة مليانة');
   n=room.players.push({name,token:d.token})-1;}
  g=room;i=n;g.players[i].sid=so.id;
  if(g.players.length===4&&g.phase==='wait')deal(g);send(g);});
 so.on('bid',d=>{if(!g||g.phase!=='bid'||g.turn!==i||!d)return;
  if(d.type==='sun')buy(g,i,'sun',null);
  else if(d.type==='hokm'){const s=g.round===1?g.floor.s:d.suit;
   if(!S.includes(s)||(g.round===2&&s===g.floor.s))return;buy(g,i,'hokm',s);}
  else if(d.type==='pass'){g.passes++;g.turn=(g.turn+1)%4;
   if(g.passes===4)g.round=2;
   if(g.passes===8){g.dealer=(g.dealer+1)%4;g.msg='الكل قال بس، توزيع جديد';deal(g);}}
  send(g);});
 so.on('play',id=>{if(!g||g.phase!=='play'||g.turn!==i||g.table.length>=4)return;
  if(!legal(g,i).some(c=>c.r+c.s===id))return;
  const c=g.hands[i].splice(g.hands[i].findIndex(c=>c.r+c.s===id),1)[0];
  g.table.push({p:i,c});
  if(g.table.length<4){g.turn=(i+1)%4;return send(g);}
  send(g);const room=g;
  setTimeout(()=>{const w=best(room).p,t=w%2;
   room.raw[t]+=room.table.reduce((a,p)=>a+pts(room,p.c),0);room.won[t]++;
   room.table=[];room.turn=w;
   if(!room.hands[w].length){room.raw[t]+=10;endRound(room);}
   send(room);},1500);});
 so.on('again',()=>{if(g&&g.phase==='over'){g.score=[0,0];g.msg='';deal(g);send(g);}});
});
srv.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
