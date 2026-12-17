import fs from "node:fs";
import process from "node:process";

process.env.TZ = "Asia/Seoul";

const fmt=n=>Number(n||0).toLocaleString('ko-KR');
const pct=(a,b)=>b?Math.round(a/b*100):0;
const pad=n=>String(n).padStart(2,'0');
const dk=ms=>{const d=new Date(ms);return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
const DAY=864e5;
const ssCat=s=>{s=String(s||'').toLowerCase().trim();if(!s)return 'other';if(['not started','할 일','해야 할 일','backlog','대기','미착수'].includes(s))return 'todo';if(['in progress','진행 중','진행중','처리 중','검토 중'].includes(s))return 'prog';if(['complete','completed','done','완료','closed'].includes(s))return 'done';if(['on hold','보류','blocked','지연'].includes(s))return 'hold';return 'other';};
const CL={todo:'할 일',prog:'진행 중',done:'완료',hold:'보류',other:'기타'};
const cut=t=>t.length>14?t.slice(0,13)+'…':t;
function tipList(head,label,arr,unit){
  const a=arr.slice().sort((x,y)=>y.n-x.n||String(x.name).localeCompare(String(y.name),'ko'));
  const lines=[head,`${label} ${fmt(a.length)}명`];
  const shown=a.slice(0,15).map(v=>`${v.name} ${fmt(v.n)}${unit}`);
  for(let i=0;i<shown.length;i+=3)lines.push('  '+shown.slice(i,i+3).join(' · '));
  if(a.length>15)lines.push(`  외 ${fmt(a.length-15)}명`);
  return lines;
}

function usageCard(list,volLabel,volVal,volHint,notes){
  const n=list.length,c={act:0,low:0,none:0};list.forEach(x=>c[x.st]++);
  return {total:n,counts:c,rate7:pct(c.act,n),rate30:pct(c.act+c.low,n),nonePct:pct(c.none,n),
    bar:{act:pct(c.act,n),low:pct(c.low,n),none:pct(c.none,n)},
    volume:{label:volLabel,value:volVal,hint:volHint},notes:(notes||[]).filter(Boolean)};
}
function cards(R){
  const jl=R.persons.filter(p=>p.j).map(p=>p.j), sl=R.persons.filter(p=>p.s).map(p=>p.s);
  let jira=null,smartsheet=null;
  if(R.J){const j30=R.J.issues.filter(x=>x.u>=R.T30);jira=usageCard(jl,'30일 갱신 작업',j30.length,`스페이스 ${fmt(new Set(j30.map(x=>x.p)).size)}개`,[R.J.outsiders?`배정 가능 목록 외 작업 참여자 ${fmt(R.J.outsiders)}명 포함`:'',R.J.assignFail?`스페이스 ${fmt(R.J.assignFail)}개의 배정 가능 인원 조회 실패(대상 인원 일부 누락 가능)`:'',R.J.partial?'일부 기간 작업 조회 실패(응답 지연) · 활동 수치가 실제보다 적을 수 있음':'']);}
  if(R.S){const s30=R.S.rows.filter(r=>r.m&&r.m>=R.T30);smartsheet=usageCard(sl,'30일 수정 행',s30.length,`시트 ${fmt(new Set(s30.map(r=>r.sh)).size)}개`,[R.S.partial?'일부 수정 행 조회 실패(응답 지연) · 활동 수치가 실제보다 적을 수 있음':'',R.S.asgError&&R.S.asgDone?`담당 작업 조회 실패 · 그래프 말풍선은 수정자 기준 표시 (${R.S.asgError})`:'']);}
  return {jira,smartsheet};
}

function people(R,VIEW){
  const list=R.persons.slice();const rank={none:0,low:1,act:2};
  const worst=p=>Math.min(p.j?rank[p.j.st]:3,p.s?rank[p.s.st]:3);
  list.sort((a,b)=>worst(a)-worst(b)||String(a.name).localeCompare(String(b.name),'ko'));
  const cnt=k=>list.filter(p=>(p.j&&p.j.st===k)||(p.s&&p.s.st===k)).length;
  if(!['all','none','low','act'].includes(VIEW.fil))VIEW.fil='all';
  const counts={all:list.length,none:cnt('none'),low:cnt('low'),act:cnt('act')};
  const agoTxt=ms=>{if(!ms)return '';const n=Math.floor((R.now-ms)/DAY);return n<=0?'오늘':n+'일 전';};
  function keyOf(p){return p.email||('n:'+p.name);}
  const byName=(a,b)=>String(a.name).localeCompare(String(b.name),'ko');
  const SK={name:p=>p.name,jst:p=>p.j?rank[p.j.st]:null,jlast:p=>p.j?(p.j.last||0):null,jsp:p=>p.j?p.j.sp.length:null,
    sst:p=>p.s?rank[p.s.st]:null,slast:p=>p.s?(p.s.last||0):null,ssp:p=>p.s?(p.s.pending?-1:p.s.sp.length):null};
  function sortRows(rows){const S=VIEW.sorts.filter(s=>SK[s.k]);if(!S.length)return rows;
    return rows.slice().sort((a,b)=>{for(const s of S){const f=SK[s.k],x=f(a),y=f(b);
        if(x==null&&y==null)continue;if(x==null)return 1;if(y==null)return -1;
        const c=s.k==='name'?String(x).localeCompare(String(y),'ko'):(x-y);if(c)return c*s.dir;}
      return byName(a,b);});}
  const item=(n,t)=>({name:n,text:t});
  function det(p){
    const jl=!p.j?{items:[],empty:'라이선스 미보유'}:(p.j.proj.length?{items:p.j.proj.map(([n,c])=>item(n,[c.a?`담당 ${fmt(c.a)}`:'',c.r?`등록 ${fmt(c.r)}`:'',c.u?`직접 수정 ${fmt(c.u)}`:''].filter(Boolean).join(' · '))),empty:null}:{items:[],empty:'최근 30일 담당 · 등록 작업 미발생'});
    const sl=!p.s?{items:[],empty:'라이선스 미보유'}:(p.s.mod.length?{items:p.s.mod.map(([n,c])=>item(n,[c.m?`수정 ${fmt(c.m)}행`:'',c.c?`작성 ${fmt(c.c)}행`:''].filter(Boolean).join(' · '))),empty:null}:(p.s.st!=='none'?{items:[],empty:'「최근 30일 수정 행」 보고서 범위 밖 활동만 기록됨(시트명 확인 불가)'}:{items:[],empty:'최근 30일 수정 미발생'}));
    return {j:jl,s:sl};
  }
  const cell=t=>t?{st:t.st,last:{date:t.last?dk(t.last):'30일 이상',ago:agoTxt(t.last),empty:!t.last},spCount:t.sp.length,spTitle:t.sp.join(', '),pending:!!t.pending}:null;
  const q=VIEW.q.trim().toLowerCase();
  const rows=sortRows(list.filter(p=>(VIEW.fil==='all'||(p.j&&p.j.st===VIEW.fil)||(p.s&&p.s.st===VIEW.fil))&&(!q||String(p.name).toLowerCase().includes(q)||String(p.email).includes(q))));
  return {counts,rows:rows.map(p=>({key:keyOf(p),name:p.name,emailId:p.email?p.email.split('@')[0]:'',j:cell(p.j),s:cell(p.s),detail:det(p)}))};
}

function lastText(ms,now){return {date:ms?dk(ms):'30일 이상',ago:(()=>{if(!ms)return '';const n=Math.floor((now-ms)/DAY);return n<=0?'오늘':n+'일 전';})(),empty:!ms};}

function usage3(R){
  const out={jira:null,smartsheet:null,stale:null,risk:null};
  const days=[];for(let i=29;i>=0;i--)days.push(dk(R.now-i*DAY));const lab=days.map(d=>d.slice(5).replace('-','/'));
  if(R.J){
    const JI=R.J.issues.filter(x=>x.u&&x.u>=R.T30);
    const sp={};JI.forEach(x=>{const o=sp[x.p]=sp[x.p]||{n:0,un:0,pp:new Map()};o.n++;
      if(x.a){const v=o.pp.get(x.a.id)||{name:x.a.name||'이름 미확인',n:0};v.n++;o.pp.set(x.a.id,v);}else o.un++;});
    const top=Object.entries(sp).sort((a,b)=>b[1].n-a[1].n).slice(0,8);
    const topItems=top.map(([name,o])=>({name,label:cut(name),n:o.n,tip:tipList(`${fmt(o.n)}건${o.un?` (미배정 ${fmt(o.un)}건)`:''}`,'담당자',[...o.pp.values()],'건')}));
    const cr={},dn={};JI.forEach(x=>{if(x.c&&x.c>=R.T30){const k=dk(x.c);cr[k]=(cr[k]||0)+1;}if(x.sc==='done'&&x.scd&&x.scd>=R.T30){const k=dk(x.scd);dn[k]=(dn[k]||0)+1;}});
    const trend={labels:lab,series:[{label:'생성',data:days.map(d=>cr[d]||0)},{label:'완료',data:days.map(d=>dn[d]||0)}]};
    const cj={new:0,indeterminate:0,done:0};JI.forEach(x=>{if(x.sc in cj)cj[x.sc]++;});
    const dist={keys:['todo','prog','done'],labels:['할 일','진행 중','완료'],data:[cj.new,cj.indeterminate,cj.done],total:cj.new+cj.indeterminate+cj.done};
    out.jira={top:topItems,trend,dist};
    const P=R.J.projects;const stale=P.filter(p=>p.total>0&&p.last&&p.last<R.T30).sort((a,b)=>a.last-b.last);
    out.stale={count:stale.length,total:P.length,rows:stale.slice(0,6).map(p=>({name:p.name,last:p.last,date:dk(p.last)})),more:stale.length>6?stale.length-6:0};
  }
  if(R.S){
    const RS=R.S.rows.filter(r=>r.m&&r.m>=R.T30);
    const nameOf=new Map();R.persons.forEach(p=>{if(p.email)nameOf.set(p.email,p.name);});
    const sh={};RS.forEach(r=>{const o=sh[r.sh]=sh[r.sh]||{n:0,pp:new Map()};o.n++;
      if(r.mb){const nm=nameOf.get(r.mb)||r.mb.split('@')[0];const v=o.pp.get(nm)||{name:nm,n:0};v.n++;o.pp.set(nm,v);}});
    const asgBy={};
    if(R.S.asgOK)R.S.asg.forEach(r=>{if(!r.m||r.m<R.T30)return;const m=asgBy[r.sh]=asgBy[r.sh]||new Map();const seen=new Set();
      (r.who||[]).forEach(w=>{const nm=(w.email&&nameOf.get(w.email))||w.name||(w.email?w.email.split('@')[0]:'');if(!nm||nm.length<2||seen.has(nm))return;seen.add(nm);const v=m.get(nm)||{name:nm,n:0};v.n++;m.set(nm,v);});});
    const top=Object.entries(sh).sort((a,b)=>b[1].n-a[1].n).slice(0,8);
    const topItems=top.map(([s,o])=>{const a=asgBy[s];
      return {name:s,label:cut(s),n:o.n,tip:a&&a.size?tipList(`${fmt(o.n)}행 수정`,'담당자',[...a.values()],'건'):tipList(`${fmt(o.n)}행 수정`,'수정자',[...o.pp.values()],'행')};});
    const md={},mp={};RS.forEach(r=>{const k=dk(r.m);md[k]=(md[k]||0)+1;(mp[k]=mp[k]||new Set()).add(r.mb);});
    const trend={labels:lab,series:[{label:'수정 행',data:days.map(d=>md[d]||0)},{label:'수정자 수',data:days.map(d=>mp[d]?mp[d].size:0)}]};
    const cs={todo:0,prog:0,done:0,hold:0,other:0};RS.forEach(r=>cs[ssCat(r.st)]++);const ks=Object.keys(cs).filter(k=>cs[k]>0);
    const dist={keys:ks,labels:ks.map(k=>CL[k]),data:ks.map(k=>cs[k]),total:ks.reduce((a,k)=>a+cs[k],0)};
    out.smartsheet={top:topItems,trend,dist};
    const RK=R.S.risk,sheets=new Set(RS.map(r=>r.sh));
    out.risk={error:R.S.riskError||null,count:RK.length,sheets:sheets.size,rows:RK.slice(0,6).map(r=>({t:r.t||'-',title:String(r.desc||r.t||''),sh:r.sh,ro:r.ro||'-'})),more:RK.length>6?RK.length-6:0};
  }
  return out;
}

function widen(R){
  const W=JSON.parse(JSON.stringify(R));
  const at=(d,h)=>R.now-d*DAY-h*3600e3;
  const person=i=>({id:`syn-${String(i).padStart(2,'0')}`,name:i%7===0?'':`합성담당자${String(i).padStart(2,'0')}`,email:`syn${i}@example.com`,type:'atlassian',active:true});
  const cats=['new','indeterminate','done','other'];
  let id=50000;
  for(let k=1;k<=12;k++){
    const name=k%2?`Synthetic Long Project Name ${k}`:`짧은${k}`;
    W.J.projects.push({key:`SYN${k}`,name,total:k*3,last:at(k,0)});
    for(let i=0;i<k*2;i++){
      const a=i%5===4?null:person((k+i)%20);
      W.J.issues.push({id:String(id++),p:name,a,r:person(i%3),u:at((k+i)%31,i%24),c:at((k*i)%35,3),sc:cats[(k+i)%4],scd:at((k+2*i)%33,5)});
    }
  }
  for(const name of ['2024','77'])for(let i=0;i<20;i++)W.J.issues.push({id:String(id++),p:name,a:null,r:null,u:at(i%20,1),c:null,sc:'done',scd:null});
  for(let k=1;k<=9;k++)W.J.projects.push({key:`OLD${k}`,name:`오래된 스페이스 ${k}`,total:k,last:R.T30-k*7*DAY+k});
  W.J.projects.push({key:'ZERO',name:'빈 스페이스',total:0,last:R.T30-90*DAY});
  W.J.projects.push({key:'NOLAST',name:'기록 없음',total:5,last:null});
  const sts=['Not Started','진행 중','완료','보류','???',''];
  for(let k=1;k<=10;k++){
    const sh=`합성 시트 이름이 꽤 긴 경우 ${k}`;
    for(let i=0;i<k*3;i++)W.S.rows.push({sh,mb:`syn${(k*i)%19}@example.com`,m:at((k+i)%32,i%24),cr:at(31,0),st:sts[(k+i)%6],cb:''});
    if(k%3===0)for(let i=0;i<4;i++)W.S.asg.push({sh,who:[{email:'',name:`담당${k}${i}`},{email:'',name:'김'},{email:`syn${i}@example.com`,name:''},{email:'',name:`담당${k}${i}`}],st:sts[i],m:at(i,1)});
  }
  for(const sh of ['100','7'])for(let i=0;i<30;i++)W.S.rows.push({sh,mb:`syn${i%4}@example.com`,m:at(i%29,2),cr:null,st:'',cb:''});
  for(let i=0;i<20;i++)W.S.asg.push({sh:'합성 시트 이름이 꽤 긴 경우 9',who:[{email:'',name:`많은담당자${String(i).padStart(2,'0')}`}],st:'',m:at(i%25,0)});
  for(let i=0;i<8;i++)W.S.risk.push({t:i%3===0?'':`합성 리스크 ${i}`,sh:`합성 시트 ${i}`,as:'',ro:i%2?'Open':'',desc:i%4===1?`설명 ${i}`:'',st:'',m:at(i,0)});
  return W;
}

function degraded(R){
  const D=JSON.parse(JSON.stringify(R));
  D.J.outsiders=3;D.J.assignFail=1234;D.J.partial=1;
  D.S.partial=2;D.S.asgOK=false;D.S.asgDone=true;D.S.asgError='담당 작업 조회 미완료';D.S.asg=[];D.S.riskError='리스크 보고서 조회 실패';
  return D;
}

function noData(R){return {...JSON.parse(JSON.stringify(R)),J:null,S:null};}

const [, , rPath, outPath] = process.argv;
const R = JSON.parse(fs.readFileSync(rPath, "utf8"));
const W = widen(R);
const D = degraded(R);
const N = noData(R);

const views = [];
for (const fil of ["all", "none", "low", "act", "zzz"])
  for (const q of ["", " 이 ", "hong", "LEE", "example", "lee"])
    views.push({ f: fil, q, sort: null });
for (const k of ["name", "jst", "jlast", "jsp", "sst", "slast", "ssp"])
  for (const dir of [1, -1]) {
    views.push({ f: "all", q: "", sort: { k, dir } });
    views.push({ f: "low", q: "이", sort: { k, dir } });
  }

const peopleCases = views.map((v) => {
  const res = people(R, { fil: v.f, q: v.q, sorts: v.sort ? [v.sort] : [] });
  return { view: v, keys: res.rows.map((r) => r.key) };
});

const lastNow = R.now;
const lastInputs = [null, 0, lastNow, lastNow - 1, lastNow - DAY + 1, lastNow - DAY, lastNow - 2.5 * DAY, lastNow - 30 * DAY, lastNow + DAY];

const expected = {
  tz: process.env.TZ,
  widened: W,
  degraded: D,
  noData: N,
  golden: {
    cards: cards(R),
    filterCounts: people(R, { fil: "all", q: "", sorts: [] }).counts,
    rows: people(R, { fil: "all", q: "", sorts: [] }).rows,
    peopleCases,
    usage3: usage3(R),
  },
  widenedOut: { cards: cards(W), usage3: usage3(W) },
  degradedOut: { cards: cards(D), usage3: usage3(D) },
  noDataOut: { cards: cards(N), usage3: usage3(N), filterCounts: people(N, { fil: "all", q: "", sorts: [] }).counts },
  fmtLast: lastInputs.map((ms) => ({ ms, now: lastNow, out: lastText(ms, lastNow) })),
};

fs.writeFileSync(outPath, JSON.stringify(expected, null, 1) + "\n");
