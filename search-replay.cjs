const fs=require('fs');
const {Lampa,storage,createSource}=require('./smoke-test.js');
const path=require('path');
const file=process.argv[2]||path.join(__dirname,'security/fixtures/search/tv-search-20261220.jsonl');
const records=fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse);
const cases=records.filter(r=>r.event==='case');
const norm=v=>String(v||'').replace(/^tt/i,'').replace(/^0+/,'');
const results=[];
for(const entry of cases){
 const answers=new Map(records.filter(r=>r.event==='search'&&r.index===entry.index).map(r=>[JSON.stringify([r.query,r.type,r.page]),r]));
 const pool=new Map();for(const a of answers.values())for(const c of a.items||[])pool.set(Number(c.id),c);
 const queries=[],missing=[];let opened=null,choices=[],failed=false;
 Lampa.Reguest=function(){this.clear=this.timeout=()=>{};this.silent=(url,ok,err)=>{
  const u=new URL(url);
  if(/^\/v1\/items\/\d+$/.test(u.pathname)){opened=Number(u.pathname.split('/').pop());return;}
  if(u.pathname==='/v1/items/search'){
   const q=[u.searchParams.get('q'),u.searchParams.get('type')||'',Number(u.searchParams.get('page')||1)];queries.push(q);
   const a=answers.get(JSON.stringify(q));if(!a){missing.push(q);err({status:599},'missing-capture');return;}
   if(a.status===200)ok({items:a.items,pagination:a.pagination});else err({status:a.status},'captured-error');return;
  }
  err({status:599},'unexpected-operation');
 };};
 const movie=entry.movie;
 new createSource({loading(){},similars:xs=>{choices=Array.from(xs,x=>Number(x.id));},doesNotAnswer(){failed=true;}},{movie}).searchByTitle({movie},movie.name||movie.title);
 const wanted=norm(movie.imdb_id||movie.external_ids?.imdb_id);
 const isTarget=id=>id===entry.expected||(wanted&&norm(pool.get(id)?.imdb)===wanted);
 const ids=opened?[opened]:choices;
 const status=opened?(isTarget(opened)?'selected':'wrong-item'):ids.some(isTarget)?'offered':'missing';
 results.push({index:entry.index,label:entry.label,title:movie.name||movie.title,expected:entry.expected,imdb:wanted,status,opened:opened?pool.get(opened)||{id:opened}:null,choices:choices.map(id=>pool.get(id)||{id}),requests:queries.length,queries:queries,missingCapture:missing,failed});
}
const done=records.some(r=>r.event==='done');
console.log(JSON.stringify({complete:done,count:cases.length,results},null,2));
if(!done||!results.length||results.some(r=>!['selected','offered'].includes(r.status)||r.missingCapture.length))process.exitCode=1;
