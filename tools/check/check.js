// Release checks. Run: node check.js <index.html> [cards.json]
// Without cards.json it looks the cards up on Scryfall. Exits with an error if anything fails.
const fs=require('fs'),vm=require('vm');const html=fs.readFileSync(process.argv[2]||'index.html','utf8');
let bad=0,n=0;const ok=(name,pass,info='')=>{n++;if(!pass){bad++;console.log('FAIL  '+name+(info!==''?'  ('+info+')':''))}},near=(name,got,want,tol)=>ok(name,Math.abs(got-want)<=tol,`got ${(+got).toFixed(4)}, want ${(+want).toFixed(4)}`);
const scripts=[...html.matchAll(/<script(?![^>]*(?:src|ld\+json))[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);ok('page has its two scripts',scripts.length===2);
for(const s of scripts)try{new vm.Script(s)}catch(e){ok('scripts parse',false,e.message)}
const E=new Function(scripts[0]+'\nreturn E')();
const GOLD=require('./gold.js');
async function cards(){const names=[...new Set([...GOLD.cards.map(x=>x[0]),...GOLD.use])];if(process.argv[3]){const db=JSON.parse(fs.readFileSync(process.argv[3]));const o={};for(const k of names)if(db[k])o[k]=db[k];return o}
  const o={};for(let i=0;i<names.length;i+=75){const r=await fetch('https://api.scryfall.com/cards/collection',{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json','User-Agent':'DeckTesterChecks/1.0'},body:JSON.stringify({identifiers:names.slice(i,i+75).map(name=>({name}))})});if(!r.ok)throw new Error('Scryfall answered '+r.status);for(const c of (await r.json()).data){o[c.name]=c;o[c.name.split(' // ')[0]]=c}await new Promise(z=>setTimeout(z,150))}return o}
const mk=(o)=>{const c=E.compile({mana_cost:'',oracle_text:'',color_identity:['G'],cmc:0,...o});c.key=o.name;return c};
(async()=>{const DB=await cards();
  // 1. exact odds and hand-worked decks
  const forest=()=>mk({name:'Forest',type_line:'Basic Land — Forest'}),boss=mk({name:'Boss',type_line:'Legendary Creature — Elf',mana_cost:'{9}{G}',cmc:10,power:'1',toughness:'1'}),bear=mk({name:'Bear',type_line:'Creature — Bear',mana_cost:'{1}{G}',cmc:2,power:'2',toughness:'2'});
  const lc=(n,k)=>{let r=0;for(let i=0;i<k;i++)r+=Math.log(n-i)-Math.log(i+1);return r},hyp=(N,K,a,k)=>k>K||a-k>N-K?0:Math.exp(lc(K,k)+lc(N-K,a-k)-lc(N,a));
  {const D=E.prep(Array.from({length:99},forest),[boss]);let l=0,c=0;for(let i=0;i<100;i++){const r=E.play(D,{turns:10},i+1);l+=r.l6;c+=r.cmdT}near('99 Forests: 6 lands on turn 6',l/100,6,0);near('99 Forests: a 10-mana commander lands on turn 10',c/100,10,0)}
  {const f=forest(),x=mk({name:'X',type_line:'Artifact',mana_cost:'{20}',cmc:20}),D=E.prep([...Array(98).fill(f),x],[boss]),K=D.uniq.length;let k=0;for(let i=0;i<6000;i++){const seen=new Float64Array(K);E.play(D,{turns:6,seen,inh:new Float64Array(K),cst:new Float64Array(K),why:new Float64Array(K*3),minL:0,maxL:7},i+1);if(seen[x.i])k++}near('odds of seeing one card by turn 6',k/6000,13/99,.015)}
  {const f=forest(),D=E.prep([...Array(37).fill(f),...Array(62).fill(bear)],[boss]);let k=0,over=0;for(let i=0;i<5000;i++)if(!E.play(D,{turns:1},i+1,true).replay.mull)k++;let p=0;for(let i=2;i<=5;i++)p+=hyp(99,37,7,i);near('opening hands kept with 37 lands',k/5000,p,.02);for(let i=0;i<300;i++)for(const t of E.play(D,{turns:8},i+1,true).replay.turns)if(t.log.filter(z=>/^Cast Bear/.test(z)).length*2>t.lands.length)over++;near('never spends more mana than it has',over,0,0)}
  // 2. cards that must be read a certain way
  const get=(c,p)=>p.split('.').reduce((a,k)=>a==null?a:a[k],c);
  for(const[name,say,f]of GOLD.cards){const x=DB[name];if(!x){ok(name+' found',false);continue}let c,r=false;try{c=E.compile(x);r=f(c,x)}catch(e){r=false;say+=' / '+e.message}ok(`${name}: ${say}`,!!r,c?JSON.stringify({tr:c.tr.map(t=>[t.ev,t.cond,t.fx.map(e=>[e.k,e.n])]),act:c.act.length,fx:c.fx.map(e=>[e.k,e.n]),mana:c.mana}).slice(0,220):'')}
  // 3. games that must come out a certain way
  const C=(name)=>{const c=E.compile(DB[name]);c.key=name.toLowerCase();return c};for(const[name,f]of GOLD.games)try{const r=f(E,C,mk);ok(name,r===true,r)}catch(e){ok(name,false,e.message)}
  // 4. precon results saved in the page still look sane
  {let m=null;const a=html.indexOf('{"names":[');if(a>=0){let d=0,q=false,z=a;for(;z<html.length;z++){const ch=html[z];if(q){if(ch==='\\')z++;else if(ch==='"')q=false}else if(ch==='"')q=true;else if(ch==='{')d++;else if(ch==='}'&&--d===0)break}m=[0,html.slice(a,z+1)]}ok('precon data found',!!m);if(m){const P=JSON.parse(m[1]);ok('184 precons',P.pre.length===184,P.pre.length);let w=0;for(const p of P.pre){const t=p.l.split(',').reduce((a,x)=>a+(+x.split('x')[1]||1),0)+p.k.length;if(t!==100)w++}near('every precon has 100 cards',w,0,0);ok('every precon has results',P.pre.every(p=>p.m.length===13&&p.m.every(Number.isFinite)))}}
  // 5. things the page must always carry
  for(const t of['permitted under the Fan Content Policy','Scryfall','Commander Spellbook','All rights reserved'])ok('page says "'+t+'"',html.includes(t));
  ok('search title, description, address and picture',/<title>Deck Shakedown: [^<]{20,60}<\/title>/.test(html)&&/name="description" content="[^"]{80,165}"/.test(html)&&html.includes('rel="canonical" href="https://deckshakedown.com/"')&&html.includes('https://deckshakedown.com/share.png'));
  ok('no keys or tokens in the page',!/(sk-|ghp_|AKIA|AIza)[A-Za-z0-9_-]{16,}/.test(html.replace('AIzaSyAJH30XD6Lp4DnfnITAAYD2WZJKnjbyPqQ',''))); // that one is the public Firebase web key; the database rules do the protecting
  console.log(bad?`${bad} of ${n} checks failed`:`All ${n} checks passed`);process.exit(bad?1:0)})().catch(e=>{console.log('Could not finish: '+e.message);process.exit(2)});
