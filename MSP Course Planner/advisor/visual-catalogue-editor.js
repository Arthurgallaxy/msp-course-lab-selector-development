/* MSP Visual Catalogue Editor. Independent named drafts, with server-enforced permissions. */
(() => {
'use strict';
const P=['P1','P2','P4','P5'], DAYS=['Mon','Tue','Wed','Thu','Fri'];
const root=document.getElementById('visualCatalogueAdmin'); if(!root)return;
const S={tab:'drafts',drafts:[],active:null,selected:null,comparison:['live',''],search:'',period:'all',busy:false,client:null,init:false,tabSelection:'courses',notice:'',dirty:false,editing:false,subject:'all',slotFilter:'all',undo:[],redo:[],saved:null};
const $=(s)=>root.querySelector(s), esc=(v)=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=(x)=>structuredClone(x); const key=(p,s)=>`${p}:${s}`;const now=()=>new Date().toLocaleString();

function client(){const cfg=window.MSP_ADVISOR_CONFIG;if(!cfg?.enabled||!window.supabase?.createClient||!cfg.supabaseUrl||!cfg.supabaseAnonKey)throw Error('Supabase configuration is unavailable');return S.client ||=window.MSPCatalogueSharedClient ||=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseAnonKey);}
async function actor(){const {data,error}=await client().auth.getUser();if(error||!data?.user)throw Error('Please sign in with an admin account');return data.user;}
function status(msg){S.notice=msg;const e=$('.vc-status');if(e)e.textContent=msg;}
function normalize(d){d=clone(d);d.catalogue ||= [];d.periods ||= {};P.forEach(p=>d.periods[p] ||= []);d.namedPrerequisites ||= {};d.slotDefinitions ||= {};d.archive ||= [];d.periodMeta ||= {};d.bundles ||= [];d.antireqs ||= {};d.descriptionsMd ||= '';
 // A slot's days are inferred only if ALL existing offerings in that period/slot agree.
 for(const p of P){const groups={};for(const c of d.periods[p]){const s=String(c.Slot||'').trim().toUpperCase();if(!/^[A-E]$/.test(s))continue;(groups[s] ||= []).push(c)}for(const [s,rows] of Object.entries(groups)){const k=key(p,s);if(d.slotDefinitions[k])continue;const variants=[...new Set(rows.map(x=>JSON.stringify(x.Days||[])))];if(variants.length===1)d.slotDefinitions[k]=JSON.parse(variants[0]);}}
 return d;}
function effective(doc){const d=clone(doc);for(const p of P)for(const c of d.periods[p]){const days=d.slotDefinitions[key(p,String(c.Slot||'').toUpperCase())];if(Array.isArray(days))c.Days=clone(days)}return d;}
function validate(doc){const errors=[],seen=new Set();for(const p of P){for(const c of doc.periods[p]){if(!c.Code)errors.push(`${p}: module without code`);const k=`${p}:${c.Code}`;if(seen.has(k))errors.push(`Duplicate ${k}`);seen.add(k);if(/^[A-E]$/.test(c.Slot||'')&&!Array.isArray(doc.slotDefinitions[key(p,c.Slot)]))errors.push(`${k}: undefined slot ${c.Slot}`);}}
 for(const [name,codes] of Object.entries(doc.namedPrerequisites||{}))if(!name.trim()||!Array.isArray(codes)||!codes.length)errors.push(`Invalid prerequisite bundle ${name}`);return errors;}
function snapshotChange(){if(!S.active)return;S.undo.push(clone(S.active.document));if(S.undo.length>80)S.undo.shift();S.redo=[];}
function changeStatus(){S.dirty=!!S.saved&&JSON.stringify(S.active?.document)!==JSON.stringify(S.saved);}
function restoreEdit(direction){if(!S.active)return;const from=direction==='undo'?S.undo:S.redo,to=direction==='undo'?S.redo:S.undo;if(!from.length)return;to.push(clone(S.active.document));S.active.document=from.pop();changeStatus();S.editing=false;render();status(direction==='undo'?'Last change undone.':'Change restored.');}
function canLeave(){return !S.dirty||confirm('There are unsaved changes in this draft. Discard them?');}
function resetHistory(){S.undo=[];S.redo=[];S.saved=S.active?clone(S.active.document):null;S.dirty=false;S.editing=false;}
function markdownParts(code){const md=S.active?.document?.descriptionsMd||'';const block=md.split(/^---\s*$/m).find(b=>new RegExp('^\\s*(?:##[^\\n]*\\n)?\\s*'+code+'\\s+','im').test(b));const labels=['Course coordinator','Course co-coordinators','Coordinator','Contact','Pre-requisites','Prerequisites','Co-requisites','Corequisites','Objectives','Description of the course','Description of the skill','Description of the practical','Literature','Recommended reading','Recommended','Instructional format','Assessment','Note'];const sections={};if(block){let current='';for(const line of block.replace(/\r/g,'').split('\n').slice(1)){const found=labels.find(x=>x.toLowerCase()===line.trim().toLowerCase());if(found){current=found;sections[found]='';}else if(current)sections[current]+=(sections[current]?'\n':'')+line;}}return Object.fromEntries(Object.entries(sections).map(([k,v])=>[k,v.trim()]));}
function dayText(days){return (days||[]).map(x=>String(x).replace(/(AM|PM)$/,' $1')).join(' · ')||'Schedule not defined';}
function subjectOf(code){return String(code||'').replace(/[0-9].*$/,'')||'Other';}
// Availability comes from period rows, not from having a standard A-E timetable slot.
// A practical with a blank/CUSTOM slot is still offered when its period row exists.
function offeringGroup(course, period='all'){
 const rows=period==='all'?course.offerings:course.offerings.filter(o=>o.p===period);
 if(!rows.length)return 'UNSCHEDULED';
 const slotted=rows.find(o=>/^[A-E]$/i.test(String(o.Slot||'').trim()));
 return slotted?String(slotted.Slot).trim().toUpperCase():'PRA';
}
function offeringLabel(offering){
 const slot=String(offering.Slot||'').trim().toUpperCase();
 return /^[A-E]$/.test(slot)?'Slot '+slot:'Custom schedule';
}
function entries(doc){const map=new Map();for(const c of doc.catalogue||[]){const code=String(c.code||c.Code||'').trim().toUpperCase();if(code)map.set(code,{...c,Code:code,Title:c.title||c.Title||code,Coordinator:c.coordinator||c.Coordinator||'',CoordinatorEmail:c.coordinatorEmail||c.CoordinatorEmail||'',Description:c.description||c.Description||'',prerequisiteCodes:c.prerequisiteCodes||c.PrerequisiteCodes||'',corequisiteOf:c.corequisiteOf||c.CorequisiteOf||'',periods:[],offerings:[]});}for(const p of P)for(const c of doc.periods?.[p]||[]){const e=map.get(c.Code)||{Code:c.Code,Title:c.Title,Coordinator:c.Coordinator,periods:[],offerings:[]};e.periods.push(p);e.offerings.push({p,...c});map.set(c.Code,e)}return [...map.values()].sort((a,b)=>a.Code.localeCompare(b.Code));}
function changes(a,b){const aa=entries(a),bb=entries(b);const am=new Map(aa.map(x=>[x.Code,x])),bm=new Map(bb.map(x=>[x.Code,x]));const out=[];for(const code of new Set([...am.keys(),...bm.keys()])){const left=am.get(code),right=bm.get(code);if(JSON.stringify(left)!==JSON.stringify(right))out.push({code,type:!left?'added':!right?'removed':'modified',left,right})}return out;}
const btn=(name,label)=>`<button type="button" data-action="${name}">${label}</button>`;
function render(){const active=S.active;root.innerHTML=`<div class="vc-shell"><div class="vc-top"><div><h2>Visual catalogue editor</h2><div class="vc-muted">Named drafts, editable courses and shared timetable slots</div></div><div class="vc-actions">${btn('reload','Refresh drafts')}${btn('import-files','Import files as draft')}${btn('new','+ New draft')}<input id="vcImportFiles" type="file" multiple accept=".csv,.md,.markdown,text/csv,text/markdown" hidden></div></div><div class="vc-history-bar">${S.active?`<span class="vc-muted">${S.dirty?'Unsaved changes':'All changes saved'} · ${esc(S.active.name)}</span><div class="vc-actions"><button data-action="undo" ${!S.undo.length?'disabled':''}>↶ Undo</button><button data-action="redo" ${!S.redo.length?'disabled':''}>↷ Redo</button><button data-action="discard" ${!S.dirty?'disabled':''}>Discard unsaved</button></div>`:''}</div><div class="vc-tabs">${['drafts','courses','slots','rules','compare','export'].map(t=>`<button data-tab="${t}" class="${S.tab===t?'vc-selected':''}">${({drafts:'Drafts',courses:'Courses',slots:'Timetable slots',rules:'Academic rules',compare:'Compare',export:'Export & publish'})[t]}</button>`).join('')}</div><div id="vcBody">${S.tab==='drafts'?renderDrafts():S.tab==='courses'?renderCourses():S.tab==='slots'?renderSlots():S.tab==='rules'?renderRules():S.tab==='compare'?renderCompare():renderExport()}</div><div class="vc-status" role="status">${esc(S.notice)}</div></div>`;}
function draftLabel(){return S.active?`<strong>${esc(S.active.name)}</strong> <span class="vc-muted">· revision ${S.active.revision} · based on published v${S.active.base_version}</span>`:'<span class="vc-muted">Open or create a draft first.</span>';}
function renderDrafts(){return `<div class="vc-row"><h3>Independent catalogue drafts</h3><span class="vc-muted">${S.drafts.length} draft(s)</span></div><div class="vc-grid">${S.drafts.map(d=>`<div class="vc-card"><div class="vc-row"><strong>${esc(d.name)}</strong><span class="vc-chip">${esc(d.status)}</span></div><p class="vc-muted">${esc(d.description||'No description')}</p><div class="vc-muted">Updated ${esc(new Date(d.updated_at).toLocaleString())}<br>Owner: ${esc(d.owner_id||'Unknown')} · rev ${d.revision}</div><div class="vc-toolbar"><button data-action="open" data-id="${d.id}">Open</button><button data-action="fork" data-id="${d.id}">Duplicate</button><button data-action="rename" data-id="${d.id}">Rename</button>${d.status==='published'?'':`<button class="vc-danger" data-action="delete-draft" data-id="${d.id}">Delete</button>`}</div></div>`).join('')||'<p class="vc-muted">No drafts yet. Create one from the current catalogue.</p>'}</div>${draftLabel()}`;}
function renderCourses(){
 if(!S.active)return draftLabel();
 const doc=S.active.document, allEntries=entries(doc);
 const subjects=[...new Set(allEntries.map(c=>subjectOf(c.Code)))].sort();
 const filtered=allEntries.filter(c=>(S.period==='all'||c.periods.includes(S.period))&&(S.subject==='all'||subjectOf(c.Code)===S.subject)&&(S.slotFilter==='all'||(S.slotFilter==='unscheduled'?!c.offerings.length:S.slotFilter==='practicals'?c.offerings.some(o=>(S.period==='all'||o.p===S.period)&&!/^[A-E]$/i.test(String(o.Slot||'').trim())):c.offerings.some(o=>(S.period==='all'||o.p===S.period)&&String(o.Slot||'').trim().toUpperCase()===S.slotFilter)))&&`${c.Code} ${c.Title} ${c.Coordinator}`.toLowerCase().includes(S.search.toLowerCase()));
 const groups=new Map();for(const c of filtered){const group=offeringGroup(c,S.period);if(!groups.has(group))groups.set(group,[]);groups.get(group).push(c)}
 const chips=(values,current,kind)=>values.map(([value,label])=>`<button type="button" class="fchip ${current===value?'active':''}" data-action="filter-${kind}" data-value="${esc(value)}">${esc(label)}</button>`).join('');
 return `<div class="vc-catalogue-heading"><div><div class="msp-cat-eyebrow">EDITABLE COURSE CATALOGUE</div><h2>Course Catalogue</h2><p class="vc-muted">${draftLabel()} · ${filtered.length} modules</p></div><div class="vc-actions">${btn('add-course','+ Add module')}${btn('save','Save draft')}</div></div>
 <div class="vc-native-filters"><div class="search-box"><input id="vcSearch" type="search" placeholder="Search by code, title, coordinator, or keyword…" value="${esc(S.search)}"></div>
 <div class="filter-group"><span class="filter-label">Period</span><div class="filter-chips">${chips([['all','All'],...P.map(p=>[p,p])],S.period,'period')}</div></div>
 <div class="filter-group"><span class="filter-label">Subject</span><div class="filter-chips">${chips([['all','All'],...subjects.map(x=>[x,x])],S.subject,'subject')}</div></div>
 <div class="filter-group"><span class="filter-label">Slot / Type</span><div class="filter-chips">${chips([['all','All'],...['A','B','C','D','E'].map(x=>[x,'Slot '+x]),['practicals','Practicals / custom'],['unscheduled','Not offered']],S.slotFilter,'slot')}</div></div></div>
 ${[...groups].sort((a,b)=>(['A','B','C','D','E','PRA','UNSCHEDULED'].indexOf(a[0])-['A','B','C','D','E','PRA','UNSCHEDULED'].indexOf(b[0]))).map(([group,items])=>`<section class="slot-section"><div class="slot-header"><span class="slot-badge sl-${esc(group)}">${esc(group==='UNSCHEDULED'?'?':group)}</span><div><h2>${esc(group==='UNSCHEDULED'?'Not offered':group==='PRA'?'Practicals & custom schedules':'Slot '+group)}</h2><div class="slot-info">${items.length} modules</div></div></div><div class="cards-grid">${items.map(renderNativeCard).join('')}</div></section>`).join('')||'<div class="no-results"><p>No matching courses</p></div>'}`;
}
function renderNativeCard(c){
 const open=S.selected===c.Code, edit=open&&S.editing;
 const catTag=offeringGroup(c,S.period);
 const badges=c.offerings.length?c.offerings.map(o=>`<span class="cat-period-badge">${esc(o.p)} · ${esc(offeringLabel(o))}</span>`).join(''):'<span class="cat-period-badge">No listed offering</span>';
 const req=c.offerings.some(o=>o.Prerequisite||o.PrerequisiteCodes)||c.prerequisiteCodes;
 const co=c.offerings.some(o=>o.Corequisite||o.CorequisiteOf)||c.corequisiteOf;
 return `<article class="ccard card-${esc(catTag)} ${open?'expanded':''} ${edit?'vc-editing':''}" data-code="${esc(c.Code)}">
 <div class="ccard-top" data-action="expand-course" data-code="${esc(c.Code)}" role="button" tabindex="0" aria-expanded="${open}"><div class="ccard-row1"><span class="cc-code">${esc(c.Code)}</span>${req?'<span class="tag tag-pre">▲ Pre-req</span>':''}${co?'<span class="tag tag-co">◇ Co-req</span>':''}</div><div class="cc-title">${esc(c.Title||'Untitled course')}</div><div class="cc-coord">${esc(c.Coordinator||'')}</div></div>
 <div class="ccard-meta">${badges}${c.offerings.flatMap(o=>o.Days||[]).filter((x,i,a)=>a.indexOf(x)===i).map(d=>`<span class="daychip">${esc(d)}</span>`).join('')}</div>
 ${!open?`<div class="ccard-expand"><span>▸ Click to view full course description</span><button type="button" class="vc-edit-shortcut" data-action="edit-course" data-code="${esc(c.Code)}">Edit course</button></div>`:
 `<div class="ccard-detail" style="display:block">${edit?renderCourseForm(c):renderCourseDetails(c)}<div class="vc-card-footer">${edit?'':`<button type="button" class="vc-edit-shortcut vc-edit-primary" data-action="edit-course" data-code="${esc(c.Code)}">Edit course</button>`}<button type="button" data-action="close-course">Close details</button></div></div>`}</article>`;
}
function renderCourseDetails(c){const sec=markdownParts(c.Code),description=sec['Description of the course']||sec['Description of the skill']||sec['Description of the practical']||c.Description||c.description||'';
 const fields=[['Description',description],['Objectives',sec.Objectives],['Requirements',[sec['Pre-requisites']||sec.Prerequisites||c.prerequisiteCodes,sec['Co-requisites']||sec.Corequisites||c.corequisiteOf].filter(Boolean).join('\n')],['Literature',sec.Literature||sec['Recommended reading']],['Instructional Format',sec['Instructional format']],['Assessment',sec.Assessment],['Contact',sec.Contact||c.CoordinatorEmail]];
 return `<div class="detail-grid">${fields.filter(x=>x[1]).map(([title,value])=>`<section class="detail-section ${title==='Description'?'detail-full':''}"><h4>${esc(title)}</h4><p class="vc-readable">${esc(value).replace(/\n/g,'<br>')}</p></section>`).join('')}${!fields.some(x=>x[1])?'<p class="vc-muted">No detailed description has been entered.</p>':''}<section class="detail-section detail-full"><h4>Period offerings</h4><div class="vc-offering-pills">${c.offerings.map(o=>`<span class="cat-period-badge">${esc(o.p)} · ${esc(offeringLabel(o))} · ${esc(dayText(o.Days))}</span>`).join('')||'<span>Not currently scheduled</span>'}</div></section></div>`;
}
function renderCourseForm(c){const sec=markdownParts(c.Code),d=S.active.document,description=sec['Description of the course']||sec['Description of the skill']||sec['Description of the practical']||c.Description||c.description||'';
 const field=(title,name,value,wide=false,textarea=false)=>`<label class="${wide?'vc-span':''}"><span>${esc(title)}</span>${textarea?`<textarea name="${esc(name)}" rows="${name==='Description'?6:3}">${esc(value||'')}</textarea>`:`<input name="${esc(name)}" value="${esc(value||'')}">`}</label>`;
 const periodBlock=p=>{const o=c.offerings.find(x=>x.p===p),slot=o?.Slot||'',days=d.slotDefinitions[key(p,slot)]||o?.Days||[];return `<section class="vc-period-offering"><div class="vc-row"><h4>Period ${esc(p.slice(1))}</h4><label class="vc-compact-checkbox"><input type="checkbox" name="Offer_${p}" ${o?'checked':''}> Offered this period</label></div><div class="vc-offering-fields"><label>Time slot<select name="Slot_${p}">${[['','Practical / custom schedule'],...['A','B','C','D','E'].map(x=>[x,'Slot '+x])].map(([value,label])=>`<option value="${value}" ${slot===value?'selected':''}>${label}</option>`).join('')}</select></label><label>Schedule (inherited)<input class="vc-inherited" data-period="${p}" value="${esc(dayText(days))}" readonly></label><label class="vc-span vc-custom-days">Custom meeting blocks (practicals only)<input name="Days_${p}" value="${esc(slot?'':(o?.Days||[]).join(', '))}" placeholder="MonAM, WedPM"></label><label class="vc-span">Field course bundle (optional)<input name="Bundle_${p}" value="${esc(o?.Bundle||'')}"></label></div></section>`};
 return `<form id="vcEdit" data-code="${esc(c.Code)}"><div class="detail-grid vc-detail-form"><section class="detail-section detail-full"><h4>Course information</h4><div class="vc-form">${field('Course code','Code',c.Code)}${field('Course title','Title',c.Title)}${field('Coordinator','Coordinator',c.Coordinator)}${field('Coordinator email','CoordinatorEmail',c.CoordinatorEmail||'')}
 ${field('Description','Description',description,true,true)}${field('Objectives','Objectives',sec.Objectives,true,true)}</div></section>
 <section class="detail-section detail-full"><h4>Requirements</h4><div class="vc-form">${field('Prerequisite expression (planner logic)','PrerequisiteCodes',c.offerings.find(x=>x.PrerequisiteCodes)?.PrerequisiteCodes||c.prerequisiteCodes||'',true)}${field('Co-requisite expression (planner logic)','CorequisiteOf',c.offerings.find(x=>x.CorequisiteOf)?.CorequisiteOf||c.corequisiteOf||'',true)}${field('Prerequisites (catalogue wording)','Pre-requisites',sec['Pre-requisites']||sec.Prerequisites||'',true,true)}${field('Co-requisites (catalogue wording)','Co-requisites',sec['Co-requisites']||sec.Corequisites||'',true,true)}</div></section>
 <section class="detail-section"><h4>Literature</h4>${field('Literature','Literature',sec.Literature||sec['Recommended reading']||'',true,true)}</section><section class="detail-section"><h4>Instructional format & assessment</h4>${field('Instructional format','Instructional format',sec['Instructional format']||'',true,true)}${field('Assessment','Assessment',sec.Assessment||'',true,true)}</section>
 <section class="detail-section detail-full"><h4>Period availability & slots</h4><p class="vc-muted">Set a course's availability per period. Scheduled slots inherit centrally managed days, which are not editable here. Custom days are allowed for practicals.</p><div class="vc-offering-grid">${P.map(periodBlock).join('')}</div></section></div><div class="vc-card-footer"><button class="vc-primary" type="submit">Apply changes</button><button type="button" data-action="cancel-edit">Cancel</button><button type="button" class="vc-danger" data-action="remove-course" data-code="${esc(c.Code)}">Archive course</button></div></form>`;
}
function renderSlots(){if(!S.active)return draftLabel();const d=S.active.document;return `<div class="vc-row">${draftLabel()}${btn('save','Save draft')}</div><p class="vc-muted">Edit the weekdays once. All courses assigned to a period and slot inherit that schedule automatically. Existing inconsistent slots are left undefined until reviewed.</p><table class="vc-table"><thead><tr><th>Period</th><th>Slot</th><th>Weekdays</th><th>Assigned</th></tr></thead><tbody>${P.flatMap(p=>['A','B','C','D','E'].map(s=>{const k=key(p,s),ds=d.slotDefinitions[k]||[];return `<tr><td>${p}</td><td>${s}</td><td>${DAYS.map(day=>`<label style="display:inline-flex;margin-right:9px"><input type="checkbox" data-slot="${k}" data-day="${day}" ${ds.includes(day)?'checked':''}>${day}</label>`).join('')}</td><td>${d.periods[p].filter(c=>c.Slot===s).length} modules</td></tr>`})).join('')}</tbody></table>`;}
function renderRules(){if(!S.active)return draftLabel();return `<div class="vc-row">${draftLabel()}${btn('save','Save draft')}</div><h3>Named prerequisite bundles</h3><p class="vc-muted">One named rule per line, in the form name: CODE1, CODE2. These are distinct from field-course bundles.</p><textarea id="vcRules" style="min-height:200px">${esc(Object.entries(S.active.document.namedPrerequisites||{}).map(([name,codes])=>name+': '+codes.join(', ')).join('\n'))}</textarea><div class="vc-toolbar">${btn('apply-rules','Apply prerequisite bundles')}</div>`;}
function renderCompare(){const opts=[`<option value="live">Published catalogue</option>`,...S.drafts.map(d=>`<option value="${d.id}">${esc(d.name)}</option>`)].join('');return `<h3>Compare versions</h3><div class="vc-toolbar"><label>Left<select id="vcLeft">${opts}</select></label><label>Right<select id="vcRight">${opts}</select></label>${btn('do-compare','Compare')}</div><div id="vcDiff" class="vc-muted">Select two versions to compare course records, schedules and academic rules.</div>`;}
function renderExport(){if(!S.active)return draftLabel();const errors=validate(S.active.document);return `<div class="vc-row">${draftLabel()}${btn('save','Save draft')}</div><h3>Review & publish</h3><p class="vc-muted">Published updates are served through Supabase. JSON and period CSV exports are available for the standalone planner.</p>${errors.length?`<div class="vc-alert"><strong>Fix ${errors.length} issue(s) before publishing:</strong><p>${errors.map(esc).join('<br>')}</p></div>`:'<p class="vc-muted">No structural validation errors detected.</p>'}<div class="vc-toolbar">${btn('export-json','Download JSON')}${btn('export-csv','Download period CSVs')}${btn('export-md','Download Markdown')}${btn('publish','Publish this draft')}</div><p class="vc-muted">Publication uses an atomic database operation and rejects drafts based on an outdated live catalogue.</p>`;}
async function load(){await actor();const {data,error}=await client().from('msp_catalogue_named_drafts').select('*').order('updated_at',{ascending:false});if(error)throw error;S.drafts=data||[];if(S.active){const row=S.drafts.find(x=>x.id===S.active.id)||null;if(!S.dirty)S.active=row;else if(row&&row.revision!==S.active.revision)status('Another admin changed this draft. Save will detect the conflict.');}render();}
function base(){const b=window.MSPCatalogBridge;if(!b?.ready)throw Error('The planner catalogue is still loading');return normalize(b.snapshot());}
async function live(){const r=await client().rpc('msp_catalogue_visual_public_snapshot');if(r.error)throw r.error;if(r.data?.document)return {version:r.data.version,document:normalize(r.data.document)};const r2=await client().rpc('msp_catalogue_public_snapshot');if(r2.error)throw r2.error;return r2.data?.document?{version:r2.data.version,document:normalize(r2.data.document)}:{version:0,document:base()};}

// File imports use the existing planner's period CSV and course-description Markdown
// formats. They always create a new named database draft and never publish.
function parseCsv(text) {
 const rows=[];let row=[],field='',quoted=false;
 const s=String(text).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 for(let i=0;i<s.length;i++){const ch=s[i];
  if(quoted){if(ch==='"'&&s[i+1]==='"'){field+='"';i++;}else if(ch==='"')quoted=false;else field+=ch;}
  else if(ch==='"'){if(field.trim())throw Error('Invalid CSV quotation');quoted=true;}
  else if(ch===','){row.push(field);field='';}
  else if(ch==='\n'){row.push(field);if(row.some(x=>x.trim()))rows.push(row);row=[];field='';}
  else field+=ch;
 }
 if(quoted)throw Error('Unclosed quote in CSV');
 row.push(field);if(row.some(x=>x.trim()))rows.push(row);
 return rows;
}
function csvPeriod(rows,filename) {
 const h=rows.findIndex(r=>r[0]?.trim()==='Slot'&&r.some(c=>c.trim()==='Code'));
 if(h<0)throw Error(`${filename}: no schedule CSV header (Slot, Code, Title...)`);
 const meta=rows[0]?.[0]?.trim()==='Version' ? rows[1] : null;
 const n=meta?.[1]?.trim()||((filename.match(/(?:^|[^A-Z0-9])P([1245])(?:[^A-Z0-9]|$)/i)||[])[1]);
 const period=/^P?[1245]$/i.test(String(n||''))?'P'+String(n).replace(/^P/i,''):'';
 if(!P.includes(period))throw Error(`${filename}: period not recognized (use P1, P2, P4 or P5)`);
 const columns=rows[h].map(x=>x.trim()),required=['Slot','Code','Title','Coordinator','Days'];
 if(required.some(k=>!columns.includes(k)))throw Error(`${filename}: missing column(s): ${required.filter(x=>!columns.includes(x)).join(', ')}`);
 const seen=new Set(),offerings=[];
 for(let i=h+1;i<rows.length;i++){
  const raw=rows[i],item=Object.fromEntries(columns.map((col,n)=>[col,raw[n]??'']));
  const code=String(item.Code||'').trim().toUpperCase();
  if(!code)continue;
  if(!/^[A-Z]{2,6}\d{4}$/.test(code))throw Error(`${filename} row ${i+1}: invalid course code ${code}`);
  if(seen.has(code))throw Error(`${filename}: duplicate ${code}`);
  seen.add(code);
  const slot=String(item.Slot||'').trim().toUpperCase();
  if(slot&&!/^[A-E]$/.test(slot))throw Error(`${filename} row ${i+1}: unsupported slot "${slot}"`);
  const days=String(item.Days||'').split(/[;,]/).map(s=>s.trim()).filter(Boolean);
  if(days.some(x=>!/^(Mon|Tue|Wed|Thu|Fri)(AM|PM)?$/.test(x)))throw Error(`${filename} row ${i+1}: unsupported day value`);
  offerings.push({...item,Code:code,Slot:slot,
   Title:String(item.Title||'').trim()||code,
   Days:days,
   Prerequisite:String(item.Prerequisite||'').trim().toUpperCase()==='TRUE',
   Corequisite:String(item.Corequisite||'').trim().toUpperCase()==='TRUE'});
 }
 if(!offerings.length)throw Error(`${filename}: no offerings found`);
 const slotDays={};
 for(const item of offerings)if(item.Slot){
  const k=key(period,item.Slot),days=item.Days.join(',');
  if(slotDays[k]!==undefined&&slotDays[k]!==days)throw Error(`${filename}: Slot ${item.Slot} has inconsistent meeting days. Fix the source CSV before importing.`);
  slotDays[k]=days;
 }
 return {period,offerings,meta,slotDays};
}
function extractMarkdownBlocks(text) {
 const content=String(text||'').replace(/^\uFEFF/,'');
 const blocks=content.split(/^---\s*$/m).map(s=>s.trim()).filter(Boolean);
 if(!blocks.length)throw Error('Markdown file is empty');
 const found=new Map();
 for(const block of blocks){
  const match=block.match(/^\s*(?:#{1,6}\s+[^\n]*\n\s*)?([A-Z]{2,6}\d{4})\s+([^\n]+)/i);
  if(match){const code=match[1].toUpperCase();if(found.has(code))throw Error(`Markdown repeats course ${code}`);found.set(code,{body:block, title:match[2].trim()});}
 }
 if(!found.size)throw Error('Markdown does not contain recognizable CODE Title entries. Expected the planner course-description Markdown format.');
 return found;
}
function applyMarkdownImport(doc,text){
 const imported=extractMarkdownBlocks(text);
 const current=String(doc.descriptionsMd||'').split(/^---\s*$/m).map(s=>s.trim()).filter(Boolean);
 const result=[];const replaced=new Set();
 for(const block of current){
  const match=block.match(/^\s*(?:#{1,6}\s+[^\n]*\n\s*)?([A-Z]{2,6}\d{4})\s+/i);
  const code=match?.[1]?.toUpperCase();
  if(code&&imported.has(code)){if(!replaced.has(code))result.push(imported.get(code).body);replaced.add(code);}
  else result.push(block);
 }
 for(const [code,value] of imported)if(!replaced.has(code))result.push(value.body);
 doc.descriptionsMd=result.join('\n\n---\n\n')+'\n';
 // The master catalogue owns titles and coordinator fields. Markdown is kept as
 // descriptive text to avoid overriding schedule and prerequisite logic.
 return imported.size;
}
async function importFiles(files){
 if(!files?.length)return;
 if(!canLeave())return;
 await actor();
 const selected=Array.from(files);
 const maxBytes=8*1024*1024;
 if(selected.length>8)throw Error('Import up to eight files at once');
 if(selected.some(f=>f.size>maxBytes))throw Error('File exceeds the 8 MB import limit');
 const docs=selected.filter(f=>/\.(md|markdown)$/i.test(f.name));
 const csvs=selected.filter(f=>/\.csv$/i.test(f.name));
 if(docs.length>1)throw Error('Import one Markdown file at a time');
 if(docs.length+csvs.length!==selected.length)throw Error('Only .csv, .md and .markdown files are supported');
 const current=await live();
 const doc=normalize(current.document);
 const periodSet=new Set(),summaries=[];
 for(const file of csvs){
  const parsed=csvPeriod(parseCsv(await file.text()),file.name);
  if(periodSet.has(parsed.period))throw Error(`Two CSV files target ${parsed.period}`);
  periodSet.add(parsed.period);
  doc.periods[parsed.period]=parsed.offerings;
  if(parsed.meta){doc.periodMeta[parsed.period]={...doc.periodMeta[parsed.period],version:parsed.meta[0]?.trim()||'1.0',validFrom:parsed.meta[2]?.trim()||'2026-2027'};}
  for(const [slot,days] of Object.entries(parsed.slotDays))doc.slotDefinitions[slot]=days.split(',').filter(Boolean);
  for(const o of parsed.offerings){
   let c=doc.catalogue.find(x=>String(x.code||x.Code).toUpperCase()===o.Code);
   if(!c){c={code:o.Code,title:o.Title,coordinator:o.Coordinator||'',prerequisiteCodes:o.PrerequisiteCodes||'',corequisiteOf:o.CorequisiteOf||''};doc.catalogue.push(c);}
   // New master entries adopt imported information. Existing master metadata
   // remains unchanged, avoiding accidental cross-period overwrites.
  }
  summaries.push(`${parsed.period}: ${parsed.offerings.length} offerings`);
 }
 if(docs.length)summaries.push(`${await applyMarkdownImport(doc,await docs[0].text())} description entries`);
 const issues=validate(doc);
 if(issues.length)throw Error(`Import validation failed: ${issues.slice(0,6).join('; ')}${issues.length>6?'...':''}`);
 if(!confirm(`Create a NEW catalogue draft from these imported files?\n\n${summaries.join('\n')}\n\nPeriods supplied by CSV are replaced in the new draft. Other periods and existing catalogue records are preserved. No live data will change.`))return;
 const name=prompt('Name this imported draft',`Imported catalogue ${new Date().toLocaleDateString()}`);
 if(!name?.trim())return;
 const user=await actor();
 const {data,error}=await client().from('msp_catalogue_named_drafts').insert({
  name:name.trim(),description:`Imported from: ${selected.map(f=>f.name).join(', ')}`,
  document:doc,base_version:current.version||0,owner_id:user.id,last_editor_id:user.id
 }).select().single();
 if(error)throw error;
 S.active=data;S.tab='courses';S.selected=null;S.search='';S.period='all';S.subject='all';S.slotFilter='all';resetHistory();
 await load();
 status(`Imported ${summaries.join('; ')} into new draft "${name.trim()}". Review and save changes before publishing.`);
}
window.MSPVisualCatalogueEditor={showDrafts(){if(!canLeave())return;S.tab='drafts';S.selected=null;S.editing=false;render();}};

async function create(copy){const name=prompt('Name this catalogue draft',copy?copy.name+' (copy)':'New catalogue proposal');if(!name?.trim())return;const u=await actor();const initial=copy?{version:copy.base_version,document:clone(copy.document)}:await live();const {data,error}=await client().from('msp_catalogue_named_drafts').insert({name:name.trim(),description:'',document:normalize(initial.document),base_version:initial.version||0,owner_id:u.id,last_editor_id:u.id}).select().single();if(error)throw error;S.active=data;S.tab='courses';S.selected=null;resetHistory();await load();}
async function save(){if(!S.active)throw Error('No draft is open');const u=await actor(),doc=effective(S.active.document);const {data,error}=await client().from('msp_catalogue_named_drafts').update({document:doc,last_editor_id:u.id,revision:S.active.revision+1}).eq('id',S.active.id).eq('revision',S.active.revision).select().single();if(error)throw error;if(!data)throw Error('This draft was changed by another admin. Refresh and compare before saving.');S.active=data;resetHistory();await load();status('Draft saved at '+now());}
function updateField(code,form){
 const d=S.active.document,found=entries(d).find(c=>c.Code===code);if(!found)throw Error('Module not found');
 const v=Object.fromEntries(new FormData(form).entries()), title=String(v.Title||'').trim();if(!title)throw Error('Course title is required');
 const next=clone(d);for(const p of P){const enabled=!!v['Offer_'+p],slot=v['Slot_'+p]||'';if(!enabled)continue;
 if(/^[A-E]$/.test(slot)&&!Array.isArray(next.slotDefinitions[key(p,slot)]))throw Error(p+' Slot '+slot+' has not been configured in Timetable slots.');
 }
 snapshotChange();
 const master=next.catalogue.find(c=>(c.code||c.Code)===code);
 const changes={title,coordinator:v.Coordinator||'',coordinatorEmail:v.CoordinatorEmail||'',description:v.Description||'',prerequisiteCodes:v.PrerequisiteCodes||'',corequisiteOf:v.CorequisiteOf||''};
 if(master)Object.assign(master,changes);else next.catalogue.push({code,...changes});
 for(const p of P){const enabled=!!v['Offer_'+p],slot=v['Slot_'+p]||'';const old=next.periods[p].find(x=>x.Code===code);next.periods[p]=next.periods[p].filter(x=>x.Code!==code);if(!enabled)continue;
 const days=slot?clone(next.slotDefinitions[key(p,slot)]):String(v['Days_'+p]||'').split(',').map(x=>x.trim()).filter(Boolean);
 next.periods[p].push({...old,Code:code,Title:title,Coordinator:changes.coordinator,CoordinatorEmail:changes.coordinatorEmail,Slot:slot,Days:days,Bundle:v['Bundle_'+p]||'',PrerequisiteCodes:changes.prerequisiteCodes,CorequisiteOf:changes.corequisiteOf,Prerequisite:!!changes.prerequisiteCodes,Corequisite:!!changes.corequisiteOf});}
 updateMarkdown(next,code,title,changes.coordinator,changes.description);
 const sections={'Objectives':v.Objectives,'Pre-requisites':v['Pre-requisites'],'Co-requisites':v['Co-requisites'],'Literature':v.Literature,'Instructional format':v['Instructional format'],'Assessment':v.Assessment};
 for(const [name,value] of Object.entries(sections))if(value!==undefined)writeMarkdownSection(next,code,name,value);
 S.active.document=next;changeStatus();S.editing=false;render();status('Course updated in this draft. Save draft to share it with other admins.');
}
function writeMarkdownSection(d,code,name,value){
 const parts=String(d.descriptionsMd||'').split(/^---\s*$/m),match=new RegExp('^\\s*(?:##[^\\n]*\\n)?\\s*'+code+'\\s+','im');let i=parts.findIndex(p=>match.test(p));if(i<0){parts.push('\n'+code+' '+code+'\n');i=parts.length-1;}
 const labels=['Course coordinator','Course co-coordinators','Coordinator','Contact','Pre-requisites','Prerequisites','Co-requisites','Corequisites','Objectives','Description of the course','Description of the skill','Description of the practical','Literature','Recommended reading','Recommended','Instructional format','Assessment','Note'];
 const lines=parts[i].trimEnd().split('\n'),start=lines.findIndex(x=>x.trim().toLowerCase()===name.toLowerCase());
 if(start>=0){let end=start+1;while(end<lines.length&&!labels.some(x=>x.toLowerCase()===lines[end].trim().toLowerCase()))end++;lines.splice(start,end-start,name,...String(value||'').split('\n'));}
 else if(String(value||'').trim())lines.push(name,...String(value).split('\n'));
 parts[i]=lines.join('\n');d.descriptionsMd=parts.join('\n---\n');
}
function updateMarkdown(d,code,title,coordinator,description){
 const normalized=String(d.descriptionsMd||'');
 const blocks=normalized.split(/^---$/m);
 const re=new RegExp('^\\s*(?:##[^\\n]*\\n)?\\s*'+code+'\\s+','im');
 let found=false;
 for(let i=0;i<blocks.length;i++){
   if(!re.test(blocks[i]))continue;
   found=true;
   let block=blocks[i].replace(new RegExp('(^\\s*(?:##[^\\n]*\\n)?\\s*)'+code+'\\s+[^\\n]*','im'),(_,prefix)=>prefix+code+' '+title);
   if(coordinator){
     if(/^Course coordinator\s*$/im.test(block))block=block.replace(/(^Course coordinator\s*\n)[^\n]*/im,(_,prefix)=>prefix+coordinator);
     else block+='\nCourse coordinator\n'+coordinator+'\n';
   }
   if(description){
     const marker=/^Description of the (?:course|skill|practical)\s*$/im;
     const match=marker.exec(block);
     if(match){
       const at=match.index+match[0].length,tail=block.slice(at),next=/\n(?:Course coordinator|Coordinator|Practical coordinator|Contact|Pre-requisites|Prerequisites|Co-requisites|Corequisites|Objectives|Literature|Recommended reading|Recommended|Instructional format|Assessment|Note)\s*(?:\n|:)/im.exec(tail);
       const stop=next?at+next.index:block.length;
       block=block.slice(0,at)+'\n'+description.trim()+'\n'+block.slice(stop);
     }else block+='\nDescription of the course\n'+description.trim()+'\n';
   }
   blocks[i]=block;break;
 }
 if(!found)blocks.push('\n'+code+' '+title+'\nCourse coordinator\n'+(coordinator||'')+'\nDescription of the course\n'+(description||'')+'\n');
 d.descriptionsMd=blocks.join('---');
}
function download(name,body,mime){const blob=new Blob([body],{type:mime}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const csv=x=>{const s=String(x??'');return /[",\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
function periodCsv(p,d){const meta=d.periodMeta?.[p]||{};const cols=['Slot','Code','Title','Coordinator','Corequisite','Prerequisite','Days','CorequisiteOf','PrerequisiteCodes','Bundle'];return [['Version','Period','ValidFrom','','','','','','',''],[meta.version||'1.0',p.slice(1),meta.validFrom||'2026-2027','','','','','','',''],cols,...d.periods[p].map(x=>cols.map(k=>k==='Days'?(x.Days||[]).join(', '):k==='Prerequisite'||k==='Corequisite'?(x[k]?'TRUE':'FALSE'):x[k]||''))].map(r=>r.map(csv).join(',')).join('\n')+'\n';}
async function publish(){if(!S.active)throw Error('No active draft');if(S.dirty)throw Error('Save the draft before publishing');const errors=validate(S.active.document);if(errors.length)throw Error(errors.join('; '));const {data,error}=await client().rpc('msp_catalogue_visual_publish',{p_draft_id:S.active.id,p_expected_revision:S.active.revision});if(error)throw error;status('Published catalogue version '+data.version+'. Reload the planner to see it.');await load();}
async function compare(){const a=$('#vcLeft')?.value,b=$('#vcRight')?.value;if(a===b){status('Choose two different versions');return}const published=await live();const get=(id)=>id==='live'?published.document:normalize(S.drafts.find(d=>d.id===id)?.document||{});const l=get(a),r=get(b);const ch=changes(l,r);const misc=['slotDefinitions','namedPrerequisites','bundles','antireqs'].filter(k=>JSON.stringify(l[k])!==JSON.stringify(r[k]));$('#vcDiff').innerHTML=`<h3>${ch.length} module changes, ${misc.length} rule/schedule sections changed</h3>${ch.map(c=>`<div class="vc-card ${c.type==='added'?'vc-diff-add':c.type==='removed'?'vc-diff-del':''}"><strong>${esc(c.code)}</strong> · ${c.type}<details><summary>Compare fields</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">Before: ${esc(JSON.stringify(c.left||null,null,2))}\nAfter: ${esc(JSON.stringify(c.right||null,null,2))}</pre></details></div>`).join('')}${misc.map(k=>`<div class="vc-card"><strong>${esc(k)}</strong><details><summary>Show changes</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere">Before: ${esc(JSON.stringify(l[k],null,2))}\nAfter: ${esc(JSON.stringify(r[k],null,2))}</pre></details></div>`).join('')}`;}
root.addEventListener('click',async e=>{
 const tab=e.target.closest('[data-tab]');if(tab){if(S.editing&&!confirm('Cancel this course edit?'))return;S.editing=false;S.tab=tab.dataset.tab;render();return;}
 const b=e.target.closest('[data-action]');if(!b)return;const action=b.dataset.action;
 try{
 if(action==='undo'){restoreEdit('undo');return;}if(action==='redo'){restoreEdit('redo');return;}
 if(action==='discard'){if(S.dirty&&confirm('Discard ALL unsaved edits since your last save?')){S.active.document=clone(S.saved);resetHistory();render();status('Unsaved changes discarded.');}return;}
 if(action==='reload'){if(!canLeave())return;resetHistory();await load();return;}
 if(action==='new'){if(!canLeave())return;await create();return;}
 if(action==='import-files'){$('#vcImportFiles')?.click();return;}
 if(action==='open'){if(!canLeave())return;S.active=S.drafts.find(d=>d.id===b.dataset.id);S.tab='courses';S.selected=null;resetHistory();render();return;}
 if(action==='fork'){if(!canLeave())return;await create(S.drafts.find(d=>d.id===b.dataset.id));return;}
 if(action==='rename'){const x=S.drafts.find(d=>d.id===b.dataset.id),name=prompt('Draft name',x.name);if(name?.trim()){const {error}=await client().from('msp_catalogue_named_drafts').update({name:name.trim()}).eq('id',x.id);if(error)throw error;await load();}return;}
 if(action==='delete-draft'){const x=S.drafts.find(d=>d.id===b.dataset.id);if(!x||x.status==='published')throw Error('Published drafts cannot be deleted.');if(!confirm(`Permanently delete draft "${x.name}"? This cannot be undone.`))return;const {error}=await client().rpc('msp_catalogue_visual_delete_draft',{p_draft_id:x.id});if(error)throw error;if(S.active?.id===x.id){S.active=null;S.selected=null;resetHistory();}await load();status('Draft deleted.');return;}
 if(action==='save'){await save();return;}
 if(['filter-period','filter-subject','filter-slot'].includes(action)){const prop=action.slice(7)==='slot'?'slotFilter':action.slice(7);S[prop]=b.dataset.value;S.selected=null;S.editing=false;render();return;}
 if(action==='expand-course'){if(S.selected===b.dataset.code){if(S.editing&&!confirm('Cancel editing this course?'))return;S.selected=null;S.editing=false;}else{if(S.editing&&!confirm('Cancel editing this course?'))return;S.selected=b.dataset.code;S.editing=false;}render();return;}
 if(action==='edit-course'){S.selected=b.dataset.code;S.editing=true;render();root.querySelector('.ccard.expanded')?.scrollIntoView({block:'nearest',behavior:'smooth'});return;}
 if(action==='cancel-edit'){S.editing=false;render();return;}
 if(action==='close-course'){S.selected=null;S.editing=false;render();return;}
 if(action==='add-course'){const code=prompt('New unique module code')?.trim().toUpperCase();if(!code)return;if(entries(S.active.document).some(x=>x.Code===code))throw Error('Code already exists');snapshotChange();S.active.document.catalogue.push({code,title:'New module'});changeStatus();S.search='';S.period='all';S.subject='all';S.slotFilter='all';S.selected=code;S.editing=true;render();return;}
 if(action==='remove-course'){if(confirm('Archive this module and remove its scheduled offerings from this draft?')){snapshotChange();const code=b.dataset.code,d=S.active.document;d.archive.push(...d.catalogue.filter(x=>(x.code||x.Code)===code));d.catalogue=d.catalogue.filter(x=>(x.code||x.Code)!==code);P.forEach(p=>d.periods[p]=d.periods[p].filter(x=>x.Code!==code));S.selected=null;S.editing=false;changeStatus();render();}return;}
 if(action==='apply-rules'){const rules={};for(const line of $('#vcRules').value.split(/\n/).filter(x=>x.trim())){const i=line.indexOf(':');if(i<1)throw Error('Invalid bundle line: '+line);rules[line.slice(0,i).trim().toLowerCase()]=line.slice(i+1).split(',').map(x=>x.trim().toUpperCase()).filter(Boolean);}snapshotChange();S.active.document.namedPrerequisites=rules;changeStatus();render();status('Rules applied locally. Save draft to share.');return;}
 if(action==='do-compare'){await compare();return;}
 if(action==='publish'){await publish();return;}
 if(action==='export-json'){download('catalogue-draft.json',JSON.stringify(effective(S.active.document),null,2),'application/json');return;}
 if(action==='export-csv'){const d=effective(S.active.document);for(const p of P)download(p+'.csv',periodCsv(p,d),'text/csv');return;}
 if(action==='export-md'){download('MSP_Course_Descriptions.md',S.active.document.descriptionsMd||'','text/markdown');return;}
 }catch(err){status('Error: '+err.message);console.error(err);}
});
root.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('[data-action="expand-course"]')){e.preventDefault();e.target.click();}});
root.addEventListener('change',async e=>{
 if(e.target.id==='vcImportFiles'){try{await importFiles(e.target.files);}catch(err){status('Import failed: '+(err.message||err));console.error(err);}finally{e.target.value='';}return;}
 if(e.target.matches('[data-slot]')){if(!S.active)return;const k=e.target.dataset.slot,day=e.target.dataset.day,set=new Set(S.active.document.slotDefinitions[k]||[]);snapshotChange();e.target.checked?set.add(day):set.delete(day);S.active.document.slotDefinitions[k]=DAYS.filter(x=>set.has(x));changeStatus();status('Timetable change applied locally. Save draft to share.');}
 if(e.target.matches('#vcEdit [name^="Slot_"]')){const p=e.target.name.slice(5),slot=e.target.value,field=root.querySelector(`.vc-inherited[data-period="${p}"]`);if(field)field.value=slot?dayText(S.active.document.slotDefinitions[key(p,slot)]):'Custom schedule';}
});
root.addEventListener('input',e=>{if(e.target.id==='vcSearch'){S.search=e.target.value;const i=e.target.selectionStart;render();const input=$('#vcSearch');input?.focus();input?.setSelectionRange(i,i)}});
root.addEventListener('submit',e=>{if(e.target.id!=='vcEdit')return;e.preventDefault();try{updateField(e.target.dataset.code,e.target)}catch(err){status(err.message)}});
window.addEventListener('msp-catalogue-refreshed',()=>{status('The published catalogue changed. Check the base version before publishing drafts.')});
// The admin view itself is controlled by advisor/integrated.js, and SQL policies enforce permissions.
render();load().catch(err=>{render();status('Named drafts unavailable: '+err.message+'. Apply the supplied SQL migration and sign in as an admin.')});
})();
