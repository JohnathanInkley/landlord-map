/* Additional ownership-map filters; base map remains usable without tribunal data. */
'use strict';
let tribunalActivity=null, tribunalTableLimit=100;
const tribunalVariant=()=>((mode==='ccod'&&ownerView==='reported'&&$('tribunal-candidate').checked)?'candidate':'strict')+($('tribunal-notice').checked?'_notice':'');
const tribunalPropertyHistory=()=>mode==='newham'&&ownerView==='reported'&&$('tribunal-display')?.value==='cases'&&!!tribunalActivity?.propertyStatsVariants;
const tribunalStats=(type=ownerType)=>(tribunalPropertyHistory()?tribunalActivity?.propertyStatsVariants:tribunalActivity?.statsVariants)?.[tribunalVariant()]?.[ownerView]?.[type]||{};
const tribunalMetric=()=>$('tribunal-ranking')?.value||'portfolio';
function tribunalValue(s,i,type){if(!s)return null;const metric=tribunalMetric();return metric==='rate'?(filters[type][i][1]?100*s.cases/filters[type][i][1]:null):s[metric]??null;}
function tribunalOrder(type,source){
  if(!tribunalActivity)return source;
  if(tribunalMetric()==='portfolio'&&$('tribunal-display').value!=='portfolio'&&!tribunalPropertyHistory())return source;
  const stats=tribunalStats(type), min=Math.max(1,Number($('tribunal-min').value)||1);
  if(tribunalMetric()==='portfolio')return source.filter(i=>stats[i]&&stats[i].cases>=min);
  return source.filter(i=>stats[i]&&stats[i].cases>=min).sort((a,b)=>{const x=tribunalValue(stats[a],a,type),y=tribunalValue(stats[b],b,type);return (x==null)-(y==null)||(y??0)-(x??0)||stats[b].cases-stats[a].cases||a-b;});
}
function tribunalSelection(){
  if(!tribunalActivity)return {tribunalOwners:null,tribunalProperties:null};
  const display=$('tribunal-display').value;
  if(display==='cases'){
    const tribunalProperties=Object.keys(tribunalActivity.byProperty||{}).map(Number);
    // Only apply group restrictions when explicitly requested; otherwise keep
    // all properties with decisions, including any unnamed licence holder.
    if(tribunalPropertyHistory()&&(Number($('tribunal-min').value)>1||Number($('tribunal-top').value)>0)){
      const source=categoryOrders?categoryOrders[ownerType]:sortOrders[ownerType];
      const ids=tribunalOrder(ownerType,source).slice(0,Number($('tribunal-top').value)||1000000);
      return {tribunalOwners:{type:ownerType,ids},tribunalProperties};
    }
    return {tribunalOwners:null,tribunalProperties};
  }
  if(display!=='portfolio')return {tribunalOwners:null,tribunalProperties:null};
  const source=categoryOrders?categoryOrders[ownerType]:sortOrders[ownerType];
  const stats=tribunalStats(ownerType),min=Math.max(1,Number($('tribunal-min').value)||1),limit=Number($('tribunal-top').value)||1000000;
  const ids=tribunalOrder(ownerType,source).filter(i=>stats[i]&&stats[i].cases>=min).slice(0,limit);
  return {tribunalOwners:{type:ownerType,ids},tribunalProperties:null};
}
function tribunalFiltersActive(){return !!tribunalActivity && ($("tribunal-ranking").value!=="portfolio"||$("tribunal-display").value!=="all"||$("tribunal-min").value!=="1"||$("tribunal-top").value!=="0"||$("tribunal-candidate").checked||$("tribunal-notice").checked);}
function resetTribunalControls(){if(!tribunalActivity)return;$("tribunal-ranking").value="portfolio";$("tribunal-display").value="all";$("tribunal-min").value="1";$("tribunal-top").value="0";$("tribunal-candidate").checked=false;$("tribunal-notice").checked=false;}
function updateTribunalReset(){if(tribunalActivity){$('tribunal-candidate').disabled=ownerView!=='reported'||mode!=='ccod';if(ownerView!=='reported')$('tribunal-candidate').checked=false;$('candidate-control').hidden=$('candidate-hint').hidden=ownerView!=='reported'||mode!=='ccod';}const active=tribunalFiltersActive();$("clear-tribunal").disabled=!active;$("tribunal-filter-summary").textContent=tribunalPropertyHistory()?"Showing decisions at licensed properties, including those not linked to the current licence holder.":active?"Showing selected tribunal filters. Missing statistics are ranked last.":"Rank by tribunal activity or browse all properties.";}
function clearTribunalFilters(){resetTribunalControls();ownerLimit=80;renderOwners();renderChips();filterChanged();}
function tribunalOwnerLabel(type,i){const s=tribunalStats(type)[i];if(!s)return '';const v=tribunalValue(s,i,type),m=tribunalMetric();return (tribunalPropertyHistory()?` · ${fmt(s.matched_properties)} with decisions · ${fmt(s.cases)} ${s.cases===1?'decision':'decisions'}`:` · ${fmt(s.cases)} ${s.cases===1?'case':'cases'}`)+(['portfolio','cases'].includes(m)?'':v==null?' · statistic unavailable':` · ${m==='monthly_median'?'£':''}${Number(v.toFixed(2)).toLocaleString('en-GB')}${['median','maximum','determined_median'].includes(m)?'%':''}`);}
function tribunalOwnerProfile(){
  const root=$('tribunal-profiles');if(!root||!tribunalActivity||!$('tribunal-statistics-dialog').open)return;root.replaceChildren();
  for(const type of ['names','numbers'])for(const i of groupSet(type)){
    const s=tribunalStats(type)[i];if(!s)continue;
    const card=node('div',null,'detail-card');card.append(node('h4',groupLabel(type,i)));field(card,tribunalPropertyHistory()?'Decisions at properties':'Published tribunal cases',fmt(s.cases));if(tribunalPropertyHistory())field(card,'Properties with decisions',fmt(s.matched_properties));if(s.candidate_only)field(card,'Possible company-name links',fmt(s.candidate_only));field(card,tribunalPropertyHistory()?'Name-matched cases with rent comparisons':'Cases with rent comparisons',fmt(s.requested_n));field(card,'Median requested increase',s.median===null?'Unavailable':`${s.median}%`);const extra=node('details',null,'trib-advanced');extra.append(node('summary','More statistics'));field(extra,'Property and landlord matched',s.corroborated==null?'Not released':fmt(s.corroborated));field(extra,'Largest requested increase',s.maximum===null?'Unavailable':`${s.maximum}%`);field(extra,'Median monthly increase',s.monthly_median===null?'Unavailable':`£${s.monthly_median.toLocaleString('en-GB')}`);field(extra,tribunalPropertyHistory()?'Property decisions per 100 mapped properties':'Cases per 100 mapped properties',(s.cases/filters[type][i][1]*100).toFixed(2));field(extra,'Median determined increase',s.determined_median===null?'Unavailable':`${s.determined_median}%`);field(extra,'Invalid notices',s.invalid===null?'Not released':s.invalid);field(extra,'No jurisdiction',s.no_jurisdiction==null?'Not released':s.no_jurisdiction);const years=Object.entries(s.years||{}).sort();if(years.length)field(extra,'Published decisions by year',years.map(([y,n])=>`${y}: ${n}`).join(' · '));card.append(extra);if(tribunalActivity.privacy==='internal'&&!tribunalPropertyHistory()){
      const ids=tribunalActivity.ownerCaseVariants?.[tribunalVariant()]?.[ownerView]?.[type]?.[i]||[];
      const recent=ids.map(id=>tribunalActivity.cases[id]).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date));
      if(recent.length){const details=node('details'),head=node('summary',`Recent decisions (${Math.min(10,recent.length)} of ${recent.length})`);details.append(head);for(const c of recent.slice(0,10))appendTribunalCase(details,c);card.append(details);}
    }root.append(card);
  }
  renderTribunalTable();
}
function appendTribunalCase(root,c){
  const card=node('div',null,'detail-card');card.append(node('h4','Tribunal decision'));field(card,'Case',c.ref);field(card,'Decision date',c.date);field(card,'Landlord named in decision',c.landlord);if(c.property_landlord_status)field(card,'Link to current owner or licence holder',({corroborated:'Name corroborated',source_disagreement:'Source disagreement — not corroborated',not_corroborated:'Not corroborated'})[c.property_landlord_status]);field(card,'Agent named in decision',c.agent);field(card,'Outcome',({reduced:'Rent set below proposal',upheld:'Rent set at proposal',exceeded:'Rent set above proposal',invalid:'Invalid rent increase notice',no_jurisdiction:'Tribunal lacked jurisdiction',withdrawn:'Withdrawn',unknown:'Unavailable'})[c.outcome]||c.outcome?.replaceAll('_',' '));for(const [label,v] of [['Existing rent / month',c.old],['Requested rent / month',c.proposed],['Determined rent / month',c.award]])field(card,label,v==null?'Not available':`£${v.toLocaleString('en-GB')}`);const req=c.requested??($('tribunal-notice').checked?c.notice_requested:null),det=c.determined??($('tribunal-notice').checked?c.notice_determined:null);field(card,'Existing rent stated in notice',c.notice_old==null?'Not available':`£${c.notice_old}`);field(card,'Requested increase',req==null?'Not available':`${req}%${c.requested==null?' (notice basis)':''}`);field(card,'Determined increase',det==null?'Not available':`${det}%${c.determined==null?' (notice basis)':''}`);if(c.old_basis==='conflicting_or_disputed')field(card,'Existing rent status','Conflicting or disputed');if(c.requested==null&&c.notice_requested!=null)field(card,'Requested increase (notice basis)',`${c.notice_requested}%`);if(c.determined==null&&c.notice_determined!=null)field(card,'Determined increase (notice basis)',`${c.notice_determined}%`);if(c.reduction!=null)field(card,'Requested minus determined per month',`£${c.reduction.toFixed(2)}`);if(c.precision==='postcode_approximate')field(card,'Location','Approximate postcode only');if(c.candidate_number)field(card,'Company-name candidate',`${c.candidate_name} (${c.candidate_number}) — ${c.candidate_relationship?.replaceAll('_',' ')}`);if(c.review)card.append(node('p','Extraction needs review. Check the decision before relying on these figures.','hint'));if(c.url?.startsWith('https://www.gov.uk/residential-property-tribunal-decisions/')){const a=node('a','Read original GOV.UK decision');a.href=c.url;a.target='_blank';a.rel='noopener';card.append(a);}root.append(card);
}
function appendTribunalProperty(root,p,records=[]){
  if(!tribunalActivity?.byProperty)return;
  const ids=tribunalActivity.byProperty[String(p.id)]||[];
  const section=node('div',null,'detail-card');
  section.append(node('h4',ids.length?`${fmt(ids.length)} tribunal ${ids.length===1?'decision':'decisions'} for this property`:'Tribunal decisions for this property'));
  if(!ids.length){section.append(node('p','No published decisions matched to this property in this dataset. Other properties in the same portfolio may have cases.','hint'));root.append(section);return;}
  section.append(node('p','Matched by property address (UPRN). The landlord at the time of the decision may differ from today’s proprietor or licence holder.','hint'));
  for(const i of ids){const c=tribunalActivity.cases?.[i];if(c)appendTribunalCase(section,c);}
  root.append(section);
}
async function loadTribunalActivity(){
  try{
    const response=await fetch(new URL('tribunal-activity.json.gz?v=trib9',base).href);if(response.status===404)return;if(!response.ok)throw Error(`HTTP ${response.status}`);
    const bytes=new Uint8Array(await response.arrayBuffer());const obj=bytes[0]===31&&bytes[1]===139?await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json():JSON.parse(new TextDecoder().decode(bytes));
    if(obj.version!==2)throw Error('Unsupported tribunal activity version');
    if(manifest.build_id&&obj.build_id!==manifest.build_id)throw Error('Tribunal activity and property data come from different builds');
    if(!manifest.build_id){const raw=await (await fetch(new URL('manifest.json',base).href)).arrayBuffer();if(!crypto.subtle)throw Error('Use HTTPS or localhost for integrity checks');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('');if(hash!==obj.manifest_sha256)throw Error('Tribunal activity does not match this map build');}
    tribunalActivity=obj;$('candidate-control').hidden=$('candidate-hint').hidden=mode!=='ccod';$('tribunal-section').hidden=false;$('tribunal-mode-label').textContent=obj.privacy==='internal'?'The landlord at the time of a decision may differ from the current owner.':'Published cases linked to current portfolios.';
    if(obj.byProperty){$('tribunal-display').append(new Option('Only properties with published decisions','cases'));$('tribunal-legend').hidden=false;}
    for(const id of ['tribunal-ranking','tribunal-min','tribunal-display','tribunal-top','tribunal-candidate','tribunal-notice'])$(id).addEventListener('change',()=>{if(id==='tribunal-ranking'&&tribunalMetric()!=='portfolio'&&$('tribunal-display').value==='all')$('tribunal-display').value='portfolio';ownerLimit=80;renderOwners();renderChips();filterChanged();});
    $('clear-tribunal').onclick=clearTribunalFilters;
    $('tribunal-table-sort').replaceChildren(...Array.from($('tribunal-ranking').options,opt=>new Option(opt.textContent,opt.value)));
    $('tribunal-table-sort').onchange=()=>{$('tribunal-ranking').value=$('tribunal-table-sort').value;$('tribunal-ranking').dispatchEvent(new Event('change'));};
    $('open-tribunal-stats').onclick=()=>{tribunalTableLimit=100;$('tribunal-statistics-dialog').showModal();tribunalOwnerProfile();};
    $('close-tribunal-stats').onclick=()=>$('tribunal-statistics-dialog').close();
    $('tribunal-table-more').onclick=()=>{tribunalTableLimit+=100;renderTribunalTable();};
    renderOwners();renderChips();
  }catch(e){$('tribunal-section').hidden=false;$('tribunal-mode-label').textContent=`Tribunal filters unavailable: ${e.message}. Rebuild the export.`;for(const id of ['tribunal-ranking','tribunal-min','tribunal-display','tribunal-top','tribunal-candidate','tribunal-notice'])$(id).disabled=true;}
}

function renderTribunalTable(){
  const type=ownerType,stats=tribunalStats(type),min=Math.max(1,Number($('tribunal-min').value)||1);
  const source=(categoryOrders?categoryOrders[type]:sortOrders[type]).filter(i=>stats[i]&&stats[i].cases>=min);
  const ids=tribunalOrder(type,source);const tbody=$('tribunal-table-body');tbody.replaceChildren();
  const propertyHistory=tribunalPropertyHistory();
  const heads=$('tribunal-table').querySelectorAll('thead th');
  heads[1].textContent=propertyHistory?'Total portfolio properties':'Properties';
  heads[2].textContent=propertyHistory?'Properties with decisions':'Cases';
  heads[3].textContent=propertyHistory?'Decisions at properties':'Property + name matched';
  heads[4].textContent=propertyHistory?'Landlord name matched':'Company name only';
  heads[9].textContent=propertyHistory?'Property decisions / 100 properties':'Cases / 100 properties';
  $('tribunal-table-sort').value=$('tribunal-ranking').value;const rank=$('tribunal-ranking').selectedOptions[0]?.textContent||'Number of properties';
  $('tribunal-table-context').textContent=propertyHistory?`${fmt(ids.length)} current licence-holder groups with decisions at their properties. Decisions may predate the current licence. Rent and outcome summaries use only name-matched decisions; other columns show property history. A property with multiple licence holders may appear in multiple groups. The table covers all qualifying groups, not just the current map selection.`:`${fmt(ids.length)} landlord groups · ${rank} · ${ownerView==='reported'?'Registered proprietor / licence holder':'Ultimate controller / endpoint'} · ${$('tribunal-candidate').checked&&mode==='ccod'&&ownerView==='reported'?'Including possible company-name matches':'Property and landlord matched only'}. The table covers all qualifying landlords in the selected categories; the map may show a smaller top-N or landlord selection.`;
  const percent=v=>v==null?'—':`${v}%`,money=v=>v==null?'—':`£${fmt(v)}`;
  for(const i of ids.slice(0,tribunalTableLimit)){
    const s=stats[i],row=node('tr'),first=node('td'),btn=node('button',groupLabel(type,i),'table-landlord');btn.type='button';btn.onclick=()=>{names.clear();numbers.clear();groupSet(type).add(i);$('owner-search').value='';$('tribunal-top').value='0';$('tribunal-display').value=propertyHistory?'cases':'portfolio';$('tribunal-statistics-dialog').close();renderOwners();renderChips();filterChanged();};first.append(btn);row.append(first);
    for(const v of [fmt(filters[type][i][1]),...(propertyHistory?[fmt(s.matched_properties),fmt(s.cases),fmt(s.corroborated??0)]:[fmt(s.cases),fmt(s.corroborated??0),fmt(s.candidate_only??0)]),percent(s.median),percent(s.maximum),percent(s.determined_median),money(s.monthly_median),filters[type][i][1]?(100*s.cases/filters[type][i][1]).toFixed(2):'—',s.invalid??'—',s.no_jurisdiction??'—'])row.append(node('td',v));tbody.append(row);
  }
  $('tribunal-table-note').textContent=ids.length?`Showing ${fmt(Math.min(ids.length,tribunalTableLimit))} of ${fmt(ids.length)} landlord groups. — means unavailable or withheld, not zero.`:'No qualifying landlord groups. Try clearing filters or lowering the minimum case count.';
  $('tribunal-table-more').hidden=ids.length<=tribunalTableLimit;
}
