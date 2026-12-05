/* Heavy data processing stays off the browser's UI thread. */
'use strict';
let rows = [], lat, lon, xs, ys, searchText = [], associations = [], shard, offset;
let selected = null, selectedIds = null, lastClusters = new Map(), lastView = 0, total = 0;
const GRID = 4096, cells = new Map();
let ultimateAssociations = null, tribunalPropertyIds=new Set();
let filterKey = null, filterCount = 0;
const normal = s => String(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const mercY = v => (1-Math.asinh(Math.tan(Math.max(-85,Math.min(85,v))*Math.PI/180))/Math.PI)/2;
const mercX = v => (v+180)/360;
const invY = v => Math.atan(Math.sinh(Math.PI*(1-2*v)))*180/Math.PI;
const fmt = (id) => ({id, address:rows[id], lat:lat[id], lon:lon[id], shard:shard[id], offset:offset[id]});
async function readGzip(url) {
  const response=await fetch(url); if(!response.ok) throw Error(`${url}: HTTP ${response.status}`);
  if(!('DecompressionStream' in self)) throw Error('Please use a current browser with gzip decompression support.');
  // Pages normally serves .gz as raw bytes. Also tolerate a server that already decompressed it.
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes[0]!==31 || bytes[1]!==139) return JSON.parse(new TextDecoder().decode(bytes));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}
async function init(m) {
  total=m.manifest.stats.properties;tribunalPropertyIds=new Set(m.tribunalPropertyIds||[]);
  lat=new Float64Array(total); lon=new Float64Array(total); xs=new Float64Array(total); ys=new Float64Array(total);
  shard=new Uint32Array(total); offset=new Uint32Array(total); rows=new Array(total); searchText=new Array(total); associations=new Array(total);
  let index=0;
  if(m.manifest.psc) ultimateAssociations=new Array(total);
  for(let p=0;p<m.manifest.parts.length;p+=4){
    const parts=m.manifest.parts.slice(p,p+4);
    const data=await Promise.all(parts.map(part=>readGzip(new URL(part.index,m.base).href)));
    for(let j=0;j<data.length;j++){
      if(data[j].length!==parts[j].count) throw Error('Map index count does not match manifest. Rebuild the data.');
      for(let o=0;o<data[j].length;o++){
        const [a,b,address,assoc,aliases,ultimate]=data[j][o], id=index++;
        lat[id]=a; lon[id]=b; xs[id]=mercX(b); ys[id]=mercY(a); rows[id]=address;
        associations[id]=assoc; if(ultimateAssociations) ultimateAssociations[id]=ultimate||[]; shard[id]=p+j; offset[id]=o;
        searchText[id]=normal([address,...(aliases||[])].join(' '));
        const cell=Math.floor(xs[id]*GRID)+Math.floor(ys[id]*GRID)*GRID;
        if(!cells.has(cell)) cells.set(cell,[]); cells.get(cell).push(id);
      }
    }
    postMessage({type:'progress',loaded:index,total});
  }
  if(index!==total) throw Error('Map index incomplete. Rebuild the data.');
  postMessage({type:'ready',total});
}
function filter(m){
  const signature=JSON.stringify([m.ownerView,m.names,m.numbers,m.categories,m.tribunalOwners,m.tribunalProperties]);
  if(signature===filterKey)return filterCount;
  filterKey=signature;
  const names=new Set(m.names), numbers=new Set(m.numbers), cats=new Set(m.categories);
  const owner=names.size||numbers.size;const tOwners=m.tribunalOwners?new Set(m.tribunalOwners.ids):null;const tProps=m.tribunalProperties?new Set(m.tribunalProperties):null;
  if(!owner&&!cats.size&&!tOwners&&!tProps){selected=null;selectedIds=null;return filterCount=total;}
  selected=new Uint8Array(total); selectedIds=[];
  for(let i=0;i<total;i++){
    if(tProps&&!tProps.has(i))continue;
    const a=(m.ownerView==='ultimate'&&ultimateAssociations?ultimateAssociations:associations)[i];
    for(let j=0;j<a.length;j+=3){
      if((!owner||names.has(a[j])||numbers.has(a[j+1]))&&(!cats.size||cats.has(a[j+2]))&&(!tOwners||tOwners.has(a[j+(m.tribunalOwners.type==='numbers'?1:0)]))){selected[i]=1;selectedIds.push(i);break;}
    }
  }
  return filterCount=selectedIds.length;
}
// Count unique properties per proprietor, restricted to matching associations.
function ownerCounts(m){
  const cats=new Set(m.categories);
  const nameCounts=new Uint32Array(m.nameCount), numberCounts=new Uint32Array(m.numberCount);
  const seenNames=new Uint32Array(m.nameCount), seenNumbers=new Uint32Array(m.numberCount);
  for(let i=0;i<total;i++){
    const a=(m.ownerView==='ultimate'&&ultimateAssociations?ultimateAssociations:associations)[i], stamp=i+1;
    for(let j=0;j<a.length;j+=3){
      if(cats.size&&!cats.has(a[j+2]))continue;
      const n=a[j], b=a[j+1];
      if(n>=0&&seenNames[n]!==stamp){seenNames[n]=stamp;nameCounts[n]++;}
      if(b>=0&&seenNumbers[b]!==stamp){seenNumbers[b]=stamp;numberCounts[b]++;}
    }
  }
  postMessage({type:'ownerCounts',request:m.request,names:nameCounts,numbers:numberCounts});
}
function render(m){
  const count=filter(m);
  const [south,west,north,east]=m.bounds;
  const minX=Math.max(0,mercX(west)),maxX=Math.min(1,mercX(east)),minY=Math.max(0,mercY(north)),maxY=Math.min(1,mercY(south));
  const scale=256*2**m.zoom/56;
  const clusters=new Map();
  function add(i){
    if(selected&&!selected[i])return;
    const x=xs[i],y=ys[i]; if(x<minX||x>maxX||y<minY||y>maxY)return;
    const k=`${Math.floor(x*scale)}:${Math.floor(y*scale)}`;
    let c=clusters.get(k);
    if(!c){c={ids:[],x:0,y:0,minA:lat[i],maxA:lat[i],minB:lon[i],maxB:lon[i]};clusters.set(k,c);}
    c.ids.push(i); c.x+=x;c.y+=y;if(tribunalPropertyIds.has(i))c.tribunal=true;
    c.minA=Math.min(c.minA,lat[i]);c.maxA=Math.max(c.maxA,lat[i]);c.minB=Math.min(c.minB,lon[i]);c.maxB=Math.max(c.maxB,lon[i]);
  }
  const x0=Math.max(0,Math.floor(minX*GRID)),x1=Math.min(GRID-1,Math.floor(maxX*GRID));
  const y0=Math.max(0,Math.floor(minY*GRID)),y1=Math.min(GRID-1,Math.floor(maxY*GRID));
  if((x1-x0+1)*(y1-y0+1)<50000){
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const list=cells.get(x+y*GRID);if(list)for(const i of list)add(i);}
  }else if(selectedIds){for(const i of selectedIds)add(i);}else{for(let i=0;i<total;i++)add(i);}
  lastClusters=clusters;lastView=m.request;
  let visible=0;
  const result=[];
  for(const [key,c] of clusters){const n=c.ids.length;visible+=n;result.push({key,n,tribunal:!!c.tribunal,lat:invY(c.y/n),lon:c.x/n*360-180,bounds:[[c.minA,c.minB],[c.maxA,c.maxB]],same:c.minA===c.maxA&&c.minB===c.maxB,property:n===1?fmt(c.ids[0]):null});}
  postMessage({type:'render',request:m.request,count,visible,clusters:result});
}
function find(m){
  const q=normal(m.query), tokens=q.split(' '), compact=q.replace(/ /g,'');
  // Full UK postcode without spaces should match the spaced representation too.
  const postcode=/^[a-z]{1,2}\d[a-z\d]?\d[a-z]{2}$/.test(compact);
  let hits=[], count=0;
  if(q.length>=2){for(let i=0;i<total;i++){
    const s=searchText[i]; if(!tokens.every(t=>s.includes(t)) && !(postcode&&s.replace(/ /g,'').includes(compact)))continue;
    // Whole-token matches rank ahead of substring matches (1 vs 11, for example).
    const padded=' '+s+' ', whole=tokens.every(t=>padded.includes(' '+t+' '));
    const score=s===q?0:s.startsWith(q+' ')?1:whole?2:s.includes(q)?3:4;
    count++; if(hits.length<50){hits.push({i,score});if(hits.length===50)hits.sort((a,b)=>a.score-b.score||a.i-b.i);}else if(score<hits[49].score){hits[49]={i,score};hits.sort((a,b)=>a.score-b.score||a.i-b.i);}
  }}
  hits.sort((a,b)=>a.score-b.score||a.i-b.i);
  postMessage({type:'search',request:m.request,count,results:hits.map(h=>fmt(h.i))});
}
function members(m){
  const c=lastClusters.get(m.key);
  if(!c||m.view!==lastView){postMessage({type:'members',request:m.request,expired:true});return;}
  const start=Math.max(0,m.start||0);
  postMessage({type:'members',request:m.request,total:c.ids.length,start,results:c.ids.slice(start,start+30).map(fmt)});
}
self.onmessage=async ({data:m})=>{
  try{if(m.type==='init')await init(m);else if(m.type==='render')render(m);else if(m.type==='ownerCounts')ownerCounts(m);else if(m.type==='search')find(m);else if(m.type==='members')members(m);}
  catch(e){postMessage({type:'error',message:e.message||String(e)});}
};
