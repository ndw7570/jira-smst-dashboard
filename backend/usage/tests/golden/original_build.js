'use strict';
const fs=require('fs');
const ts=v=>{if(v==null||v==='')return null;if(typeof v==='number')return v;const s=String(v).replace(/([+-]\d\d)(\d\d)$/,'$1:$2');const t=Date.parse(s);return isNaN(t)?null:t;};
const DAY=864e5;
const hk=s=>{const h=String(s||'').replace(/[^가-힣]/g,'');return h.length>=2?h:String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');};
const ssCat=s=>{s=String(s||'').toLowerCase().trim();if(!s)return 'other';if(['not started','할 일','해야 할 일','backlog','대기','미착수'].includes(s))return 'todo';if(['in progress','진행 중','진행중','처리 중','검토 중'].includes(s))return 'prog';if(['complete','completed','done','완료','closed'].includes(s))return 'done';if(['on hold','보류','blocked','지연'].includes(s))return 'hold';return 'other';};
function build(J,S,nowArg){
  const now=nowArg||Date.now(),T7=now-7*DAY,T30=now-30*DAY;
  const st=(a7,a30,last)=>(a7>0||(last&&last>=T7))?'act':((a30>0||(last&&last>=T30))?'low':'none');
  const persons=new Map();
  const norm=s=>String(s||'').replace(/[\s_]/g,'').toLowerCase();
  const keyOf=(email,name)=>email?('e:'+email):('n:'+norm(name));
  const P=(email,name)=>{const k=keyOf(email,name);if(k==='n:')return null;let p=persons.get(k);if(!p){p={name:name||email,email:email||'',j:null,s:null};persons.set(k,p);}return p;};
  const R={now,T7,T30,st,persons:null,J:null,S:null};

  if(J&&!J.error){
    const jp=new Map();
    J.data.users.forEach(u=>jp.set(u.id,{...u,inList:true,a7:0,a30:0,last:null,pj:new Map(),ids:new Set()}));
    let outsiders=0;
    J.data.issues.forEach(x=>{
      const ids=new Map();[x.a,x.r].forEach(p=>{if(p&&p.id&&(p.type==='atlassian'||!p.type)&&p.active)ids.set(p.id,p);});
      ids.forEach((p,id)=>{let o=jp.get(id);if(!o){o={id,name:p.name,email:p.email,inList:false,a7:0,a30:0,last:null,pj:new Map(),ids:new Set()};jp.set(id,o);outsiders++;}
        if(x.u&&x.u>=T30){if(x.id)o.ids.add(x.id);o.a30++;if(x.u>=T7)o.a7++;if(!o.last||x.u>o.last)o.last=x.u;
          const c=o.pj.get(x.p)||{a:0,r:0};if(x.a&&x.a.id===id)c.a++;if(x.r&&x.r.id===id)c.r++;o.pj.set(x.p,c);}});
    });
    const EX=J.data.extra||new Map();
    jp.forEach(o=>{const e=EX.get(o.id);if(!e)return;
      const add=(arr,w7)=>(arr||[]).forEach(it=>{if(!it||!it.u||it.u<T30||o.ids.has(it.id))return;
        o.ids.add(it.id);o.a30++;if(w7)o.a7++;
        const c=o.pj.get(it.p)||{a:0,r:0,u:0};c.u=(c.u||0)+1;o.pj.set(it.p,c);
        const lu=w7?Math.min(it.u,now):Math.min(it.u,T7-1);if(!o.last||lu>o.last)o.last=lu;});
      add(e.u7,true);add(e.u30,false);});
    jp.forEach(o=>{const p=P(o.email,o.name);if(!p)return;if(o.name)p.name=o.name;const proj=[...o.pj.entries()].sort((a,b)=>(b[1].a+b[1].r+(b[1].u||0))-(a[1].a+a[1].r+(a[1].u||0)));p.j={last:o.last,a7:o.a7,a30:o.a30,sp:proj.map(e=>e[0]),proj,st:st(o.a7,o.a30,o.last)};});
    R.J={outsiders,assignFail:J.data.assignFail,partial:J.data.partial||0,issues:[...J.data.issues.values()],projects:J.data.projects};
  }
  if(S&&!S.error){
    const sp=new Map();
    S.data.seats.filter(s=>s&&s.status!=='INACTIVE'&&s.email).forEach(s=>{const e=String(s.email).toLowerCase();sp.set(e,{email:e,name:String((S.data.names&&S.data.names[e])||s.name||'').replace(/^_+/,'').trim().replace(/^([가-힣])\s+([가-힣]{1,3})$/,'$1$2'),a7:0,a30:0,last:ts(s.lastPaidActivity),sp:new Set(),mod:new Map(),asg:new Map(),edits90:s.components?s.components.editsInWindow:null});});
    S.data.rows.forEach(r=>{const o=sp.get(r.mb);if(!o||!r.m||r.m<T30)return;o.a30++;if(r.m>=T7)o.a7++;o.sp.add(r.sh);const v=o.mod.get(r.sh)||{m:0,c:0};v.m++;o.mod.set(r.sh,v);if(!o.last||r.m>o.last)o.last=r.m;});
    S.data.rows.forEach(r=>{if(!r.cb||r.cb===r.mb||!r.m||r.m<T30)return;const o=sp.get(r.cb);if(!o)return;
      const v=o.mod.get(r.sh)||{m:0,c:0};v.c++;o.mod.set(r.sh,v);o.sp.add(r.sh);
      if(r.cr&&r.cr>=T30){o.a30++;if(r.cr>=T7)o.a7++;if(!o.last||r.cr>o.last)o.last=r.cr;}});
    const asgDone=!!S.data.asgDone,asgOK=asgDone&&!S.data.asgError;
    if(asgOK){
      const byName=new Map(),dup=new Set();sp.forEach(o=>{const k=hk(o.name);if(!k)return;if(byName.has(k))dup.add(k);else byName.set(k,o.email);});dup.forEach(k=>byName.delete(k));
      S.data.asg.forEach(r=>{if(!r.m||r.m<T30)return;const seen=new Set();
        r.who.forEach(c=>{const e=c.email||byName.get(hk(c.name));if(!e||seen.has(e))return;seen.add(e);const o=sp.get(e);if(!o)return;
          const v=o.asg.get(r.sh)||{n:0,open:0};v.n++;if(ssCat(r.st)!=='done')v.open++;o.asg.set(r.sh,v);});});
    }
    sp.forEach(o=>{const p=P(o.email,o.name);if(!p)return;if(!p.j&&o.name)p.name=o.name;const asg=[...o.asg.entries()].sort((a,b)=>b[1].n-a[1].n);
      const mod=[...o.mod.entries()].sort((a,b)=>(b[1].m+b[1].c)-(a[1].m+a[1].c));
      p.s={last:o.last,a7:o.a7,a30:o.a30,sp:mod.map(e=>e[0]),mod,asg,asgOK,pending:false,st:st(o.a7,o.a30,o.last),edits90:o.edits90};});
    R.S={rows:S.data.rows,risk:S.data.risk,riskError:S.data.riskError,seats:sp.size,asgOK,asgDone,asgError:S.data.asgError,partial:S.data.partial||0,asg:asgOK?S.data.asg:[]};
  }
  R.persons=[...persons.values()];
  return R;
}

const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const toMap=obj=>new Map(Object.entries(obj));
const J={data:{...input.J_data,users:toMap(input.J_data.users),issues:new Map(input.J_data.issues.map((x,i)=>[x.id||i,x])),extra:toMap(input.J_data.extra)}};
const S={data:input.S_data};
const R=build(J,S,input.now_ms);
delete R.st;
process.stdout.write(JSON.stringify(R,null,1)+'\n');
