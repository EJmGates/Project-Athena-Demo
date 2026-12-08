
var optionalEpoch=0;
var S={optionalUploads:{},optionalOwner:null,optionalOwnerPending:null,page:"start",cfg:null,bq:null,answers:{},upload:null,plan:null,confirmed:false,result:null,view:"overview",busy:false,failed:null,updateFailed:null,updateBusy:false,drawer:null,acctIssues:null,config:null,configSummary:null,staged:null,cfgIssues:null,cfgNotice:null,shell:"classic",draftNote:null,wiz:null,wizDraft:null,wizFocus:null};
var main=document.getElementById("main"),drawer=document.getElementById("drawer");
S.xblocks=[];S.drawerFrom=null;
var pending=0,planGeneration=0,updateGeneration=0,wizardGeneration=0,configStageGeneration=0,uploadGeneration=0,resultGeneration=0;
function busy(d){pending+=d;document.documentElement.setAttribute("aria-busy",pending>0?"true":"false");}
document.documentElement.setAttribute("aria-busy","false");
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
function busyLabel(message){return '<span class="analysis-spinner" aria-hidden="true"></span>'+esc(message);}
function n0(x){return Math.round(x).toLocaleString("en-US");}
function n1(x){return (Math.round(x*10)/10).toLocaleString("en-US",{minimumFractionDigits:1,maximumFractionDigits:1});}
function pct(x){return (Math.round(x*1000)/10).toLocaleString("en-US",{minimumFractionDigits:1,maximumFractionDigits:1})+"%";}
function api(path,body,opts){opts=opts||{};busy(1);var p=athenaFetch(path,{method:body===undefined?"GET":"POST",headers:opts.headers||{"Content-Type":"application/json"},body:body===undefined?undefined:(opts.raw?body:JSON.stringify(body))}).then(function(r){return r.json().then(function(j){return {status:r.status,body:j};});});var d=function(){setTimeout(function(){busy(-1);},0);};p.then(d,d);return p;}
// Uploads are short-lived server-side handles, not saved analysis data. A
// generation lets the browser ignore and release a late inspection response
// after the operator starts over or selects a different file.
function releaseUpload(uploadId){
  if(!uploadId)return;
  athenaFetch("/api/end-session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({upload_id:uploadId}),keepalive:true}).catch(function(){});
}
function abandonUpload(){
  uploadGeneration++;
  var uploadId=S.upload&&S.upload.upload_id;
  S.upload=null;S.busy=false;S.uploadingFile=null;S.uploadingGrain=null;
  releaseUpload(uploadId);
}
// One owner for every navigation or input action that invalidates a visible
// result. Advancing the generation prevents an older request from reclaiming
// the screen after the operator has changed course.
function invalidateResult(){S.analysisBusy=false;resultGeneration++;S.confirmed=false;S.result=null;}
function go(p){if(S.shell==="sidebar"&&gRoute(p))return;S.modal=null;S.cockpit=false;S.page=p;closeDrawer();document.body.classList.remove("menu-open");render();if(S.shell==="sidebar")window.scrollTo(0,0);main.focus(S.shell==="sidebar"?{preventScroll:true}:undefined);document.getElementById("live").textContent={start:"Start",data:"Your data",insights:"Insights","full-insights":"Full-detail Insights",home:"Home",new:"New Analysis",config:"Session Configuration",guides:"Templates and Guides"}[p]||"";}
function optionalUploadIds(){var o={};Object.keys(S.optionalUploads||{}).forEach(function(k){var u=S.optionalUploads[k].upload;if(u&&u.ok&&u.upload_id)o[k]=u.upload_id;});return o;}
function planBody(){
  var b={answers:S.answers,upload_id:S.upload&&S.upload.ok?S.upload.upload_id:null,configuration:S.config};
  if(S.analysisSetup&&S.analysisSetup.metric_id&&S.analysisSetup.metric_id!=='aht'){
    var setup=S.analysisSetup;
    var modes=scoringModes(setup.metric_id);
    if(modes.length&&!modes.includes(setup.scoring?.scoring_type))changeScoredUnit(setup,modes[0]);
    else setup.unit=metricUnitOf(setup.metric_id,setup.scoring);
  }
  if(S.shell==="sidebar"){b.journey="cycle1";b.display_unit=S.displayUnit;if(S.analysisMapping)b.analysis_mapping=S.analysisMapping;else if(S.analysisSetup&&setupPeriodsComplete(S.analysisSetup)&&(S.analysisSetup.metric_id==='aht'||scoringValid(S.analysisSetup.scoring)))b.analysis_setup=S.analysisSetup;}
  return b;
}
var cockpitFieldEdits=new WeakSet();
document.addEventListener('input',function(e){
  if(e.target.matches('#cockpit-form input:is([data-setup-field],[data-scoring],[data-num],[data-date])'))cockpitFieldEdits.add(e.target);
});
document.addEventListener('change',function(e){cockpitFieldEdits.delete(e.target);});
document.addEventListener('focusout',function(e){cockpitFieldEdits.delete(e.target);});
function renderPlan(generation){
  if(generation!==planGeneration)return;
  var field=document.activeElement;
  if(cockpitFieldEdits.has(field)){
    // Keep the live control while it holds an uncommitted edit, including partial native date and number input.
    saveDraft();
    field.addEventListener('blur',function(){requestAnimationFrame(function(){renderPlan(generation);});},{once:true});
    return;
  }
  render();
}
function replan(){
  var generation=++planGeneration;
  return api("/api/plan",planBody()).then(function(r){
    if(generation!==planGeneration)return S.plan;
    if(r.status!==200){S.mappingIssues=(r.body&&r.body.message)||"Review your analysis setup.";S.confirmed=false;renderPlan(generation);return S.plan;}
    S.mappingIssues=null;S.plan=r.body;
    // The plan returns only complete, validated answers.  Keep an in-progress
    // number-with-unit or date-range entry in the browser until its companion
    // field is supplied, otherwise every change would erase the prior part.
    var shown={};(S.plan.questions||[]).forEach(function(q){if(!q.unavailable)shown[q.id]=true;});
    Object.keys(S.answers).forEach(function(k){if(!shown[k]&&k!=='report_questions')delete S.answers[k];});
    Object.keys(S.plan.answers||{}).forEach(function(k){if(S.answers[k]===undefined)S.answers[k]=S.plan.answers[k];});
    (S.plan.derived||[]).forEach(function(x){if(x&&x.question)S.answers[x.question]=x.value;});
    renderPlan(generation);return S.plan;
  });
}
function setAnswer(id,val){
  if(S.shell==="sidebar")S.cockpitChosen=true;
  // Controls are disabled during Update Analysis, but keep the state guard here
  // as well so a queued/programmatic event cannot make the eventual result and
  // the visible answers disagree.
  if(S.updateBusy)return Promise.resolve(S.plan);
  if(id==='goal')delete S.answers.report_questions;
  if(val===null||val===undefined)delete S.answers[id];else S.answers[id]=val;
  invalidateResult();
  return replan();
}
function openDrawer(html){S.drawerFrom=document.activeElement;S.drawer=html;drawer.hidden=false;drawer.innerHTML=html+'<div class="actions"><button class="btn secondary" id="drawer-close">Close</button></div>';drawer.setAttribute("data-open","true");document.body.classList.add("drawer-open");drawer.focus();}
function closeDrawer(){S.drawer=null;drawer.setAttribute("data-open","false");drawer.hidden=true;document.body.classList.remove("drawer-open");}

function requiredLabel(){return ' <span class="required-label">(Required)</span>';}
function qHtml(q){
 if(S.shell==="sidebar"&&(q.id==="scope_lines_of_business"||q.id==="scope_contact_types"))return scopeSelector(q);
  if(q.unavailable)return '';
  var locked=!!(S.updateBusy&&S.modal&&S.modal.tab==="update");
  var a=S.answers[q.id],cockpit=S.shell==="sidebar"&&S.cockpit,h='<div class="'+(cockpit?(q.type==="date_range"?"cockpit-date-question":"cockpit-question"):"panel")+'"><fieldset'+(locked?' disabled':'')+'><legend>'+esc(q.prompt)+((q.id==='goal'||q.id==='scope_period')?requiredLabel():'')+'</legend>'+(q.hint?'<div class="muted">'+esc(q.hint)+'</div>':'');
  if(q.type==="multi"||q.type==="single"){
    if(cockpit)h+='<div class="cockpit-question-options">';
    if(q.bulk_select)h+='<div class="actions" style="margin-top:6px"><button class="btn secondary" data-all="'+q.id+'">Select all</button></div>';
    q.options.forEach(function(o){var lk=(q.locked||[]).indexOf(o.id)!==-1,on=lk||(q.type==="multi"?(a||[]).indexOf(o.id)!==-1:a===o.id);
      h+='<label class="opt'+(lk?' locked':'')+'"><input type="'+(q.type==="multi"?"checkbox":"radio")+'" name="q-'+q.id+'" data-q="'+q.id+'" value="'+esc(o.id)+'"'+(on?" checked":"")+(lk?" disabled":"")+'><span>'+esc(o.label)+'</span></label>';});
    if(cockpit)h+='</div>';
  }else if(q.type==="number_with_unit"){
    var v=a?a.value:"",u=a?a.unit:"",src=S.plan.prefilled&&S.plan.prefilled[q.id];
    h+='<div class="inline"><input type="number" min="0" step="any" '+(cockpit?'id="cockpit-value-'+esc(q.id)+'" ':'')+'aria-label="'+esc(q.prompt)+'" data-num="'+q.id+'" value="'+esc(v)+'">';
    q.units.forEach(function(x){h+='<label><input type="radio" name="u-'+q.id+'" data-unit="'+q.id+'" value="'+esc(x.id)+'"'+(u===x.id?" checked":"")+'> '+esc(x.label)+'</label>';});
    h+='</div>'+(src?'<p class="muted" style="margin:8px 0 0">From your saved configuration '+esc(src.profile_id)+' '+esc(src.profile_version)+'. Change it here if this run uses a different target.</p>':'');
    if(q.requires_confirmation)h+='<label class="opt" style="margin-top:10px"><input type="checkbox" data-confirm="'+q.id+'"'+(a&&a.confirmed?" checked":"")+'><span>'+esc(q.confirmation_label)+'</span></label>';
  }else if(q.type==="date_range"){
    var s=a?a.start:"",e=a?a.end:"",b=q.bounds||{},dateId='cockpit-date-'+esc(q.id);
    h+=(b.min?'<div class="muted">Your file covers '+esc(b.min)+' to '+esc(b.max)+'.</div>':'')
      +'<div class="'+(cockpit?'cockpit-dates':'inline')+'"><label>From <input type="date" '+(cockpit?'id="'+dateId+'-start" ':'')+'required aria-required="true" data-date="'+q.id+'" data-end="0" value="'+esc(s)+'" min="'+esc(b.min||"")+'" max="'+esc(b.max||"")+'"></label>'
      +'<label>Until <input type="date" '+(cockpit?'id="'+dateId+'-end" ':'')+'required aria-required="true" data-date="'+q.id+'" data-end="1" value="'+esc(e)+'" min="'+esc(b.min||"")+'" max="'+esc(b.max||"")+'"></label></div>';
  }
  return h+'</fieldset></div>';
}
function metricScoreFormat(id){
  var summary=S.upload&&S.upload.summary;
  return summary&&summary.score_formats&&summary.score_formats[id];
}
function scoringModes(id){
  if(metricScoreFormat(id)==='fraction')return ['percent'];
  var u=S.upload,have=u&&u.summary&&u.summary.extra_columns||[],cols=(metricInfo(id).columns||{})[u&&u.grain]||{};
  var outcomes=u?.summary?.eligible_outcome_columns;
  return [['percent',cols.pass_flag||cols.pass_rate_pct],['scale',cols.score]]
    .filter(function(mode){return have.includes(mode[1])&&(mode[0]!=='percent'||!outcomes||outcomes.includes(mode[1]));}).map(function(mode){return mode[0];});
}
function metricOptions(){
  return ['aht','csat','qa_score'].filter(function(id){return id==='aht'||scoringModes(id).length;}).map(function(id){return {id:id,label:metricInfo(id).label};});}
function scaleDefaults(id){
  if(metricScoreFormat(id)==='binary')return {scoring_type:'scale',scale_start:0,scale_end:1};
  return {scoring_type:'scale',scale_start:id==='csat'?1:0,scale_end:id==='csat'?5:100};
}
function metricUnitOf(id,sc){return id==='aht'?'seconds':(sc&&sc.scoring_type==='percent'?'percent':'points');}
function setMetric(id){var info=metricInfo(id),dir=info.default_direction||'lower_is_better';
  var scoring=scoringModes(id)[0]==='percent'?{scoring_type:'percent'}:scaleDefaults(id);
 S.analysisSetup=id==='aht'?{metric_id:id,direction:dir}:{metric_id:id,direction:dir,scoring:scoring,unit:metricUnitOf(id,scoring)};
  S.cockpitChosen=true;invalidateResult();saveDraft();replan();}
/* Constraints analysis card: shown only when the constraints file is loaded. The choices are sent with the analysis and are not kept in the saved draft. */
function constraintSetup(){S.constraintSetup=S.constraintSetup||{adoption:0.8};return S.constraintSetup;}
function constraintCard(){var u=S.optionalUploads&&S.optionalUploads.D09&&S.optionalUploads.D09.upload;if(!(u&&u.ok))return '';var c=constraintSetup();
  return '<section class="cockpit-adoption" aria-labelledby="cockpit-adoption-h"><h3 id="cockpit-adoption-h">Action plan adoption rate</h3><label class="field cockpit-effectivity"><span>Expected effectivity of implemented actions (allowance added to avoid expectations of 100% effectivity)</span><select id="cockpit-adoption" data-constraint="adoption">'
   +[0.5,0.7,0.8].map(function(v){return '<option value="'+v+'"'+(c.adoption===v?' selected':'')+'>'+Math.round(v*100)+'%</option>';}).join('')+'</select></label></section>';}
document.addEventListener('change',function(e){var t=e.target;if(!t.dataset.constraint||S.analysisBusy||S.updateBusy)return;var c=constraintSetup();
  if(t.dataset.constraint==='adoption')c.adoption=Number(t.value);S.cockpitChosen=true;invalidateResult();render();});
function cockpitUnitChooser(id,options,value){
 return '<label class="field cockpit-unit" for="'+id+'"><span>Unit'+requiredLabel()+'</span><select id="'+id+'" aria-required="true">'
   +options.map(([key,label])=>'<option value="'+key+'"'+(key===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label>';
}
function metricExtra(id){
 if(id!==metricId())return '';
 if(id==='aht')return durationUnitChooser();
 var sc=S.analysisSetup?.scoring||{};
 var options=[['percent','Percentage'],['scale','Points']].filter(o=>scoringModes(id).includes(o[0]));
 var num=function(k,label){return '<label class="field"><span>'+label+requiredLabel()+'</span><input type="number" id="cockpit-scoring-'+k+'" step="any" aria-required="true" data-scoring="'+k+'" value="'+esc(sc[k]??'')+'"></label>';};
 return cockpitUnitChooser('cockpit-score-unit',options,sc.scoring_type)
  +(sc.scoring_type==='scale'?'<div class="cockpit-thresholds cockpit-scoring-fields">'+num('scale_start','Scale start')+num('scale_end','Scale end')+num('cutoff',id==='csat'?'Satisfied cut-off':'Pass cut-off')+'</div>':'');
}
var requirementValues=['target','lower_specification_limit','upper_specification_limit'];
function changeScoredUnit(setup,mode){
 [setup,...(setup.periods||[])].forEach(p=>requirementValues.forEach(key=>delete p[key]));
 setup.scoring=mode==='scale'?scaleDefaults(setup.metric_id):{scoring_type:'percent'};
 setup.unit=metricUnitOf(setup.metric_id,setup.scoring);
}
function setupPeriodsComplete(a){
 return (a.periods||[]).every(p=>p.effective_start&&requirementValues.some(key=>p[key]!==undefined));
}
document.addEventListener('change',function(e){var t=e.target;if(S.updateBusy||!S.analysisSetup)return;
  if(t.id==='cockpit-score-unit'){
    changeScoredUnit(S.analysisSetup,t.value);
    S.cockpitChosen=true;invalidateResult();saveDraft();replan();return;
  }
  if(t.dataset.scoring){var b=S.analysisSetup;b.scoring=b.scoring||{};if(t.value==='')delete b.scoring[t.dataset.scoring];else b.scoring[t.dataset.scoring]=Number(t.value);S.cockpitChosen=true;invalidateResult();saveDraft();replan();}});
function selectorState(id){S.selectorFilters=S.selectorFilters||{};return S.selectorFilters[id]||(S.selectorFilters[id]={query:'',open:false});}
function selectorBox(id,label,options,selected,single){
 var filter=selectorState(id),match=o=>o.label.toLowerCase().includes(filter.query.toLowerCase());
 var visible=options.filter(match),radioTab=visible.find(o=>selected.includes(o.id))||visible[0];
 var show=options.length>6||filter.open||!!filter.query,utility=function(mode,text){return '<button type="button" class="selector-utility" id="bulk-'+id+'-'+mode+'" data-selector-bulk="'+id+'" data-bulk-mode="'+mode+'">'+text+'</button>';};
 return '<section class="selection-panel"><div class="selection-heading"><h3>'+esc(label)+requiredLabel()+'</h3><div class="selector-tools"><span class="selection-count">'+selected.length+' selected'+(single?'':' of '+options.length)+'.'+(!single&&selected.length===0?' Select at least one group.':'')+'</span>'+(single?'':utility('all','Select all')+utility('none','Clear all'))+(options.length<=6?'<button type="button" class="selector-utility" id="filter-'+id+'" data-selector-filter="'+id+'" aria-controls="filter-box-'+id+'" aria-expanded="'+show+'">Filter</button>':'')+'</div></div><div id="filter-box-'+id+'"'+(show?'':' hidden')+'><label class="selector-filter-label" for="search-'+id+'">Search '+esc(label.toLowerCase())+'</label><div class="selector-search"><span aria-hidden="true">'+gIcon('M21 21l-5-5M18 10a8 8 0 11-16 0 8 8 0 0116 0',18)+'</span><input id="search-'+id+'" type="search" data-selector-search="'+id+'" value="'+esc(filter.query)+'" autocomplete="off"></div></div><div class="selector-box" data-selector-box="'+id+'" role="'+(single?'radiogroup':'group')+'" aria-label="'+esc(label)+'">'+options.map(function(o){var checked=selected.includes(o.id),hidden=!match(o);return (single?'<div class="cockpit-metric-card">':'')+'<button type="button" role="'+(single?'radio':'checkbox')+'" class="selector-option" id="choice-'+id+'-'+esc(o.id)+'" data-selector="'+id+'" data-value="'+esc(o.id)+'" aria-checked="'+checked+'"'+(single?' tabindex="'+(o===radioTab?0:-1)+'"':' aria-pressed="'+checked+'"')+(hidden?' hidden':'')+'><span class="selection-check" aria-hidden="true">'+(!single&&checked?'✓':'')+'</span><span>'+esc(o.label)+'</span></button>'+(single?metricExtra(o.id)+'</div>':'');}).join('')+'<p class="muted selector-empty"'+(options.some(o=>o.label.toLowerCase().includes(filter.query.toLowerCase()))?' hidden':'')+'>No matching options.</p></div></section>';
}
function scopeSelector(q){var values=S.answers[q.id]||q.options.map(function(o){return o.id;});return selectorBox(q.id,q.id==='scope_lines_of_business'?'Lines of Business':'Contact drivers',q.options,values,false);}
document.addEventListener('input',function(e){var id=e.target.dataset.selectorSearch;if(!id)return;if(cockpitDrag?.control.dataset.selectorBox===id)finishCockpitDrag(false);selectorState(id).query=e.target.value;var box=document.querySelector('[data-selector-box="'+id+'"]'),any=false;Array.from(box.querySelectorAll('button')).forEach(function(o){o.hidden=!o.textContent.toLowerCase().includes(e.target.value.toLowerCase());if(!o.hidden)any=true;});box.querySelector('.selector-empty').hidden=any;
 if(box.getAttribute('role')==='radiogroup'){
   const radios=[...box.querySelectorAll('[role=radio]')];
   const tabStop=radios.find(r=>!r.hidden&&r.getAttribute('aria-checked')==='true')||radios.find(r=>!r.hidden);
   radios.forEach(r=>r.tabIndex=r===tabStop?0:-1);
 }
});
document.addEventListener('keydown',function(e){
 const radio=e.target.closest('[role=radio][data-selector=metric]');
 const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];
 if(!radio||!step||S.analysisBusy||S.updateBusy)return;
 const radios=[...radio.closest('[role=radiogroup]').querySelectorAll('[role=radio]:not([hidden])')];
 if(radios.length<2)return;
 e.preventDefault();
 const next=radios[(radios.indexOf(radio)+step+radios.length)%radios.length];
 next.focus();
 setMetric(next.dataset.value);
});
document.addEventListener('click',function(e){
 var t=e.target.closest('button');if(!t||S.analysisBusy||S.updateBusy)return;
 if(t.dataset.selectorFilter){var id=t.dataset.selectorFilter,state=selectorState(id);state.open=!state.open;if(!state.open&&state.query)state.open=true;render();var el=document.getElementById(state.open?'search-'+id:'filter-'+id);if(el)el.focus({preventScroll:true});return;}
 if(t.dataset.selectorBulk){var id=t.dataset.selectorBulk,q=S.plan.questions.find(q=>q.id===id);if(q)setAnswer(id,t.dataset.bulkMode==='all'?q.options.map(o=>o.id):[]);return;}
 if(!t.dataset.selector)return;S.cockpitChosen=true;if(t.dataset.selector==='metric'){if(t.dataset.value!==metricId())setMetric(t.dataset.value);else render();return;}var q=S.plan.questions.find(q=>q.id===t.dataset.selector),values=(S.answers[q.id]||q.options.map(o=>o.id)).slice(),i=values.indexOf(t.dataset.value);if(i<0)values.push(t.dataset.value);else values.splice(i,1);setAnswer(q.id,values);
});
function phaseQs(ph){return ((S.plan&&S.plan.questions)||[]).filter(function(q){return q.phase===ph&&!q.auto&&!q.unavailable;});}
function issuesHtml(list,showManifest){
  return list.map(function(i){
    return '<div class="notice" role="alert"><b>'+esc(i.problem)+'</b>'+esc(i.why)+' '+esc(i.remedy)
      +(i.rows?'<div class="muted">Rows '+i.rows.join(", ")+(i.row_count>i.rows.length?" and "+n0(i.row_count-i.rows.length)+" more":"")+'</div>':'')+'</div>';
  }).join("")+(showManifest&&S.upload.manifest_url?'<div class="actions"><a class="btn secondary" href="'+esc(S.upload.manifest_url)+'" download>Download the rows to correct</a></div>':"");
}
function setAsideHtml(){
  var N=S.upload.notices||[],rc=S.upload.reconciliation;if(!N.length||!rc)return "";
  var h='<h2>What we set aside</h2><div class="panel"><p style="margin:0 0 8px">'+n0(rc.source_rows)+' rows in your file: '+n0(rc.canonical_valid)+' counted'
    +(rc.collapsed_copies?', '+n0(rc.collapsed_copies)+' repeats counted once':'')+(rc.quarantined?', '+n0(rc.quarantined)+' set aside as invalid':'')+(rc.held?', '+n0(rc.held)+' held because of a conflict':'')+'.</p>';
  N.forEach(function(n){var info=(n.disposition==="valid"||n.disposition==="flag");
    h+='<div class="notice'+(info?' info':'')+'"><b>'+esc(n.problem)+'</b>'+esc(n.why)+' '+esc(n.effect)+(info?'':' '+esc(n.remedy))
      +'<div class="muted">Rows '+n.rows.join(", ")+(n.row_count>n.rows.length?" and "+n0(n.row_count-n.rows.length)+" more":"")+'</div></div>';});
  if(S.upload.manifest_url)h+='<div class="actions"><a class="btn secondary" href="'+esc(S.upload.manifest_url)+'" download>Download the rows to correct</a></div>';
  return h+'</div>';
}

function dayBefore(d){var t=new Date(d+"T00:00:00Z");t.setUTCDate(t.getUTCDate()-1);return t.toISOString().slice(0,10);}
function dirText(d){return {lower_is_better:"Lower is better",higher_is_better:"Higher is better",within_bounds:"Within bounds",monitor_only:"Monitor only"}[d]||d;}
function num(x){return (x===null||x===undefined)?"—":durationNumber(x,true);}
/* The analysed metric: from the result when there is one, otherwise from the Cockpit setup. Units come from the registry served in /api/config. */
function metricId(){var R=S.result;return R&&R.metric?R.metric.metric_id:((S.analysisSetup&&S.analysisSetup.metric_id)||'aht');}
function metricInfo(id){return (S.cfg&&S.cfg.metrics&&S.cfg.metrics[id||metricId()])||{label:'Average handle time',directions:['lower_is_better','higher_is_better','within_bounds','monitor_only']};}
function metricScoring(){var R=S.result;return R&&R.metric?R.metric.scoring:(S.analysisSetup&&S.analysisSetup.scoring)||null;}
function metricKind(){var id=metricId(),sc=metricScoring();if(id==='aht')return 'seconds';return sc&&sc.scoring_type==='percent'?'percent':'points';}
function ML(){var id=metricId();if(id==='aht')return 'Average handle time';
  var basis=S.result&&S.result.metric&&S.result.metric.percent_basis;
  var supplied=basis?basis==='supplied_fraction':metricScoreFormat(id)==='fraction';
  if(metricKind()==='percent'&&!supplied)return id==='csat'?'Customer satisfaction rate':'QA pass rate';
  return metricInfo().label;}
function metricSentenceCase(label){return label.toLowerCase().replace(/\b(?:aht|qa|csat|fcr)\b/g,word=>word.toUpperCase());}
function ml(){return metricSentenceCase(ML());}
function scoringValid(s){if(!s)return false;if(s.scoring_type==='percent')return true;if(s.scoring_type!=='scale')return false;var f=function(x){return typeof x==='number'&&isFinite(x);};return f(s.scale_start)&&f(s.scale_end)&&s.scale_start<s.scale_end&&f(s.cutoff)&&s.cutoff>=s.scale_start&&s.cutoff<=s.scale_end;}
function durationUnit(){if(metricKind()!=='seconds')return metricKind();return S.displayUnit||'seconds';}
function durationFactor(unit){if(metricKind()!=='seconds')return 1;return S.cfg.duration_units[unit||durationUnit()];}
function durationUnitName(capitalize){var value=durationUnit();return capitalize?value[0].toUpperCase()+value.slice(1):value;}
function reportUnitSymbol(unit){return unit==='seconds'?'sec':unit;}
function durationUnitSymbol(){return {seconds:'sec',minutes:'min',hours:'hr',percent:'%',points:'pts'}[durationUnit()];}
function displayNumber(value,digits,maxDigits=digits){
  var magnitude=Math.abs(value);
  if(magnitude>0&&magnitude<.5*10**(-maxDigits)){
    maxDigits=Math.max(maxDigits,1-Math.floor(Math.log10(magnitude)));
    if(maxDigits>7)return value.toExponential(2);
  }
  return (value===0?0:value).toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:maxDigits});
}
function durationNumber(value,integer){
  if(value===null||value===undefined)return '—';
  if(metricKind()!=='seconds')return displayNumber(value,integer?0:1,integer?20:1);
  var digits=durationUnit()==='seconds'?(integer?0:1):2;
  return displayNumber(value/durationFactor(),digits);
}
function percentNumber(value){return displayNumber(value,1);}
function editableDuration(value,inputUnit){if(metricKind()!=='seconds')return value;return value*durationFactor(inputUnit||'seconds')/durationFactor();}
function durationUnitChooser(){
 return cockpitUnitChooser('aht-unit',Object.keys(S.cfg.duration_units).map(unit=>[unit,unit[0].toUpperCase()+unit.slice(1)]),
   S.displayUnit);
}
function calcText(R){var k=metricKind();
  if(k==='seconds')return "Total handling "+durationUnitName(false)+" divided by handled contacts: "+durationNumber(R.total,true)+" "+durationUnitSymbol()+" ÷ "+n0(R.count)+" contacts = "+durationNumber(R.value,false)+" "+durationUnitSymbol();
  if(k==='percent'){
    var rate=durationNumber(R.value,false)+' %';
    if(R.metric.percent_basis==='supplied_fraction')return 'Weighted average of the supplied scores over '+n0(R.count)+' '+gCountLabel(R).toLowerCase()+', expressed as a percentage = '+rate;
    return R.metric.percent_basis==='pass_flags'
      ? n0(R.total/100)+' passes out of '+n0(R.count)+' contacts with pass outcomes = '+rate
      : 'Supplied rates pooled over '+n0(R.count)+' handled contacts = '+rate;
  }
  return 'Weighted average over '+n0(R.count)+' '+gCountLabel(R).toLowerCase()+' = '+durationNumber(R.value,false)+' '+durationUnitSymbol();}
function weightingFormula(unweighted){if(metricKind()!=='seconds')return unweighted?"Sum of each agent's result ÷ number of agents":"Pooled over every scored contact";return unweighted?"Sum of each agent's mean ("+durationUnitName()+") ÷ number of agents":"Total handling "+durationUnitName()+" ÷ handled contacts";}
function weightingNarrative(w){return 'Contact-weighted average '+durationNumber(w.contact_weighted.value,false)+' '+durationUnitSymbol()+', compared with '+durationNumber(w.unweighted_agent_mean.value,false)+' '+durationUnitSymbol()+' for the average of agent averages. Each contact contributes according to its volume.';}
document.addEventListener('change',function(e){if(e.target.id==='sample-set'){
  S.sampleSet=e.target.value==='stress'?'stress':'happy';
  try{sessionStorage.setItem(SAMPLE_CHOICE_KEY,S.sampleSet);}catch(error){}
}});
document.addEventListener('change',function(e){if(e.target.id!=='aht-unit')return;S.displayUnit=e.target.value;S.cockpitChosen=true;invalidateResult();saveDraft();replan();});
function targetsTable(ts){
  return '<div class="scroll"><table><thead><tr><th>Applies</th><th class="n">Target ('+durationUnitSymbol()+')</th><th class="n">Lower limit ('+durationUnitSymbol()+')</th><th class="n">Upper limit ('+durationUnitSymbol()+')</th><th>Direction</th></tr></thead><tbody>'
   +ts.map(function(t){return '<tr><td>'+(t.scope?esc((t.scope.kind==="line_of_business"?"Line of Business ":"Contact type ")+t.scope.values.join(", "))+', ':'')+esc(t.start)+(t.end?' to '+esc(dayBefore(t.end)):' onward')+'</td><td class="n">'+num(t.target)+'</td><td class="n">'+num(t.lower_specification_limit)+'</td><td class="n">'+num(t.upper_specification_limit)+'</td><td>'+esc(dirText(t.direction))+'</td></tr>';}).join('')+'</tbody></table></div>';
}
function profileDetailRows(p){
  var rows=[['Industry',p.industry],['Lines of business',(p.lines_of_business||[]).join(', ')],['Contact channels',(p.contact_channels||[]).join(', ')],['Countries and regions supported',(p.regions_supported||[]).join(', ')]];
  if(p.hours)rows.push(['Operating hours',p.hours.mode==='24_7'?'24/7':p.hours.days.map(d=>['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][d]).join(', ')+' '+p.hours.start+'–'+p.hours.end+(p.hours.ends_next_day?' (next day)':'')]);
  if(p.shifts&&p.shifts.length)rows.push(['Shifts',p.shifts.map(v=>v.name).join(', ')]);
  return rows;
}
function profileSummaryHtml(p){var rows=[['Project or analysis title',p.project_name],...profileDetailRows(p)];return '<dl>'+rows.filter(v=>v[1]).map(v=>'<dt>'+esc(v[0])+'</dt><dd>'+esc(v[1])+'</dd>').join('')+'</dl>';}
function cfgSummaryDl(m){return '<dl><dt>Account name</dt><dd>'+esc(m.account_id)+'</dd><dt>Operating hours time zone</dt><dd>'+esc(m.business_timezone)+'</dd><dt>Date format</dt><dd>'+esc(dateFormatText(m.date_format))+'</dd></dl>'+profileSummaryHtml(m.operating_profile||{});}
function activeConfigName(){return (S.configSummary&&S.configSummary.business_label)||"Active session configuration";}
function cfgIssuesHtml(list){
  return list.map(function(i){return '<div class="notice" role="alert"><b>'+esc(i.problem)+'</b>'+esc(i.why)+' '+esc(i.remedy)+(i.fields?'<div class="muted">Fields: '+esc(i.fields.join(", "))+'</div>':'')+'</div>';}).join("");
}
function sessionConfigHtml(){
  var h='<h2>Account configuration</h2>';
  if(S.cfgNotice)h+='<div class="notice info"><b>The configuration saved for this tab was not restored.</b>'+esc(S.cfgNotice)+'</div>';
  if(S.config)h+='<div class="panel"><strong>Active for this session</strong>'+cfgSummaryDl(S.configSummary)+targetsTable(S.configSummary.targets)
    +(S.configSummary.scoped_targets&&S.configSummary.scoped_targets.length?'<p class="muted" style="margin:10px 0 4px">Targets that name a Line of Business or contact type</p>'+targetsTable(S.configSummary.scoped_targets):'')+'</div>';
  else h+='<p class="muted">No configuration is active for this session. Upload one and Athena applies it for as long as this tab stays open. Nothing is stored on the server.</p>';
  if(S.staged){
    h+='<div class="panel"><strong>Review before using</strong>'+cfgSummaryDl(S.staged.summary)+targetsTable(S.staged.summary.targets)
      +(S.staged.warnings||[]).map(function(w){return '<p class="muted">'+esc(w.text)+(w.from?' ('+esc(w.from)+' to '+esc(dayBefore(w.to)||w.to)+')':'')+'</p>';}).join('')
      +(S.staged.changes&&S.staged.changes.length?'<strong>What changes</strong><ul class="plain">'+S.staged.changes.map(function(c){return '<li>'+esc(c)+'</li>';}).join('')+'</ul>':'')
      +'<div class="actions"><button class="btn" id="cfg-use">Use for this session</button><button class="btn secondary" id="cfg-discard">Discard</button></div></div>';
  }
  if(S.cfgIssues&&S.cfgIssues.length)h+=cfgIssuesHtml(S.cfgIssues);
  h+='<div class="actions"><a class="btn secondary" href="/api/account-template" download>Download the blank configuration</a>'
    +'<label class="btn secondary" for="acctfile">'+(S.config?'Replace the configuration':'Upload a configuration')+'</label><input class="sr" id="acctfile" type="file" accept=".json,application/json">'
    +(S.config?'<button class="btn secondary" id="cfg-end">End session</button>':'')+'</div>';
  return h;
}
/* ---- guided configuration wizard (sidebar shell). The server validates; the page only builds, shows and explains. ---- */
var WKEY="athena.wizard", NEW_WKEY="athena.wizard.new", SAMPLE_CHOICE_KEY="athena.settings.sample";
var WSTEPS=["Account","Coverage","Business time zone","Review"];
var WREASON={"profile-hours":"Choose operating days and valid start/end times. Select Ends on the following day for overnight hours.","profile-shifts":"Each shift needs a unique name, operating days and valid times. Mark overnight shifts as ending on the following day.","profile-value":"Check this operating-business field and its allowed length or choices.",required:"Required.","enum":"Choose one.","format:date":"Enter a real date.","format:date-time":"Enter a real date and time.",minItems:"Add at least one.",minLength:"Required.",pattern:"Enter a value without spaces at the start or end.",exclusiveMinimum:"Must be above zero.",minimum:"Too small.",type:"Not the right kind of value.",additionalProperties:"Not recognised.","const":"Not valid."};
var WDIRS=[["lower_is_better","Lower is better"],["higher_is_better","Higher is better"],["within_bounds","Within bounds"],["monitor_only","Monitor only"]];
function wJ(x){return JSON.parse(JSON.stringify(x));}
function nextDay(d){var t=new Date(d+"T00:00:00Z");t.setUTCDate(t.getUTCDate()+1);return t.toISOString().slice(0,10);}
function p2(n){return String(n).padStart(2,"0");}
function localFromIso(iso){if(!iso)return "";var t=new Date(iso);if(isNaN(t))return "";return t.getFullYear()+"-"+p2(t.getMonth()+1)+"-"+p2(t.getDate())+"T"+p2(t.getHours())+":"+p2(t.getMinutes())+":"+p2(t.getSeconds());}
function isoFromLocal(l){if(!l)return "";var t=new Date(l);if(isNaN(t))return "";return t.toISOString().replace(/\.\d{3}Z$/,"Z");}
function blankVersion(){return {label:"",start:"",last:"",target:"",lower:"",upper:"",material:"",scopeKind:"",scopeVals:[],dir:"",orig:null};}
function blankModel(){return {draft_id:crypto.randomUUID(),id:"",ver:"",acc:{id:"",tz:"",covFrom:"",covLast:"",fmt:"month_first"},profile:{}};}
function modelFromConfig(cfg){var m=blankModel(),a=cfg.account;m.id=cfg.configuration_id;m.ver=cfg.configuration_version;m.draft_id=cfg.draft_id||m.draft_id;m.acc={id:a.account_id,tz:a.business_timezone,covFrom:a.coverage_start||"",covLast:a.coverage_end?dayBefore(a.coverage_end):"",fmt:a.date_format||"month_first"};m.profile=wJ(cfg.operating_profile||(cfg.extensions||{}).operating_profile||{});delete m.profile.markets_served;m.source_configuration=wJ(cfg);return m;}
/* Direction requirements come from the metric registry (served in /api/config), never from a copy here. */
/* How uploaded files are read comes from the applied configuration: the account time zone and the date format. */
function dateSettings(){var a=(S.config&&S.config.account)||{};return {date_format:a.date_format||'month_first',time_zone:a.business_timezone||'Asia/Manila'};}
function dateHeaders(){var d=dateSettings();return {'X-Date-Format':d.date_format,'X-Business-Timezone':d.time_zone};}
/* True when a loaded file was read with a different format or zone than the configuration now says. */
function datesStale(){var d=dateSettings(),differs=function(u){var s=u&&u.date_settings;return !!s&&(s.date_format!==d.date_format||s.time_zone!==d.time_zone);};
  return differs(S.upload)||Object.keys(S.optionalUploads||{}).some(function(id){return differs(S.optionalUploads[id].upload);});}
function dirRequires(d){var D=S.cfg&&S.cfg.directions&&S.cfg.directions[d];return D?D.requires:[];}
function ruleFor(d){return dirRequires(d).indexOf('target')>=0?S.cfg.directions[d].target_rule:null;}
function verLabel(v){return v.label||("AHT from "+(v.start||"the start")+((v.scopeKind==="lines_of_business"||v.scopeKind==="types")&&v.scopeVals.length?" ("+v.scopeVals.join(", ")+")":""));}
function versionMetric(m,v){
  var o=v.orig?wJ(v.orig):{},dir=m.mixedDir?v.dir:m.direction,rule=ruleFor(dir);
  o.metric_id="aht";o.definition_version=verLabel(v);o.canonical_unit="seconds";o.direction=dir;
  if(v.start)o.effective_start=v.start;else delete o.effective_start;
  if(v.last)o.effective_end=nextDay(v.last);else delete o.effective_end;
  if(v.target!==""&&rule){o.target=Number(v.target);o.target_rule=rule;}else{delete o.target;delete o.target_rule;}
  [["lower","lower_specification_limit"],["upper","upper_specification_limit"],["material","materiality_seconds"]].forEach(function(p){if(v[p[0]]!=="")o[p[1]]=Number(v[p[0]]);else delete o[p[1]];});
  delete o.applies_to;
  if(v.scopeKind==="lines_of_business")o.applies_to={line_of_business_ids:v.scopeVals.slice()};else if(v.scopeKind==="types")o.applies_to={contact_types:v.scopeVals.slice()};
  return o;
}
function cleanProfile(p){var out=wJ(p||{});Object.keys(out).forEach(function(k){if(typeof out[k]==='string'&&!out[k].trim()||Array.isArray(out[k])&&!out[k].length)delete out[k];});return out;}
function modelToPayload(m){var a=m.acc,acct={account_id:a.id,business_timezone:a.tz},profile=cleanProfile(m.profile);if(a.covFrom)acct.coverage_start=a.covFrom;if(a.covLast)acct.coverage_end=nextDay(a.covLast);
 var source=m.source_configuration;
 /* The date format is stored only when it is not the default or the source already had one, so an unchanged setup keeps its revision. */
 if(a.fmt==='day_first'||(source&&source.account.date_format))acct.date_format=a.fmt;
 if(source){var priorAccount={account_id:source.account.account_id,business_timezone:source.account.business_timezone,...(source.account.coverage_start?{coverage_start:source.account.coverage_start}:{}),...(source.account.coverage_end?{coverage_end:source.account.coverage_end}:{}),...(source.account.date_format?{date_format:source.account.date_format}:{})},priorProfile=source.operating_profile||(source.extensions||{}).operating_profile||{};
 if(JSON.stringify(acct)===JSON.stringify(priorAccount)&&JSON.stringify(profile)===JSON.stringify(cleanProfile(priorProfile)))return wJ(source);
 if(!['0.3.0','0.4.0'].includes(source.schema_version)){var original=wJ(source),olderAcct=Object.assign({},acct);delete olderAcct.date_format;original.account=Object.assign({},original.account,olderAcct);if(!a.covFrom)delete original.account.coverage_start;if(!a.covLast)delete original.account.coverage_end;original.extensions=original.extensions||{};if(Object.keys(profile).length)original.extensions.operating_profile=profile;else delete original.extensions.operating_profile;delete original.provenance;original.prior_provenance=wJ(source.provenance);original.prior_snapshot=wJ(source);return {guided_form:original};}}
 var payload={schema_version:'0.4.0',draft_id:m.draft_id,account:acct};if(Object.keys(profile).length)payload.operating_profile=profile;if(m.id)payload.configuration_id=m.id;return {session_setup:payload};}
function ctlRank(k){
  var fixed=["label","acc.id","acc.lines_of_business","acc.types","acc.covFrom","acc.covLast","acc.tz","acc.fmt","direction","others","conf.preparedBy","conf.authorizedBy","conf.authorizedAt","conf.ref"],i=fixed.indexOf(k);
  if(i>=0)return i;var r=/^v(\d+)\.(\w+)$/.exec(k);
  if(r)return 100+(+r[1])*20+["dir","start","last","target","lower","upper","material","scope"].indexOf(r[2]);return 9999;
}
function ctlStep(k){if(k==="acc.tz"||k==="acc.fmt")return 3;if(k==="acc.covFrom"||k==="acc.covLast")return 2;if(k==="label"||k.indexOf("acc.")===0)return 1;if(k==="direction"||k==="others"||/^v\d+\./.test(k))return 2;if(k.indexOf("conf.")===0)return 3;return 4;}
function fieldCtl(m,f){
  if(f.indexOf('operating_profile.')===0){var key=f.slice(18);return 'profile.'+(key==='hours'?'hours.start':key==='shifts'?'shift-error':key);}
  var map={"account.account_id":"acc.id","account.line_of_business_ids":"acc.lines_of_business","account.contact_types":"acc.types","account.business_timezone":"acc.tz","account.date_format":"acc.fmt","account.coverage_start":"acc.covFrom","account.coverage_end":"acc.covLast",
    "confirmation.prepared_by":"conf.preparedBy","confirmation.confirmed_by":"conf.authorizedBy","confirmation.confirmed_at":"conf.authorizedAt","confirmation.confirmation_reference":"conf.ref"};
  if(map[f])return map[f];
  var r=/^metrics\[(\d+)\]\.(\w+)$/.exec(f);
  if(r){var i=+r[1];if(i>=m.versions.length)return "others";
    var k={effective_start:"start",definition_version:"start",effective_end:"last",target:"target",lower_specification_limit:"lower",upper_specification_limit:"upper",materiality_seconds:"material",applies_to:"scope"}[r[2]];
    if(!k)return (m.mixedDir&&r[2]==="direction")?("v"+i+".dir"):"direction";
    return "v"+i+"."+k;}
  return "general";
}
function wizClientErrors(m,errs){}
function wizCollect(res,m){
  var errs={};
  (res.issues||[]).forEach(function(it){
    (it.fields||[]).forEach(function(f){var ctl=fieldCtl(m,f);if(errs[ctl])return;errs[ctl]=(it.field_reasons&&it.field_reasons[f])?(WREASON[it.field_reasons[f]]||"Not valid."):(it.problem+" "+it.remedy);});
    if(!(it.fields||[]).length&&!errs.general)errs.general=it.problem+" "+it.remedy;
  });
  wizClientErrors(m,errs);return errs;
}
function wizValidate(){
  var wiz=S.wiz;if(!wiz)return Promise.resolve(null);
  var m=wiz.m,generation=++wizardGeneration;
  return api("/api/configuration/validate",modelToPayload(m)).then(function(r){
    if(generation!==wizardGeneration||S.wiz!==wiz)return null;
    if(r.body.ok&&m.source_configuration&&JSON.stringify(modelToPayload(m))===JSON.stringify(m.source_configuration))r.body.configuration=wJ(m.source_configuration);
    wiz.result=r.body;wiz.errors=wizCollect(r.body,m);return r.body;
  });
}
function saveWiz(){
  if(!S.wiz||(!S.pendingNew&&(S.wizRecovery||S.legacyWizPending)))return;
  try{
    var m=wJ(S.wiz.m),src=m.source_configuration;
    if(S.pendingNew&&JSON.stringify(m)===S.pendingNew.initial&&!S.newWizDraft)return;
    delete m.source_configuration;
    sessionStorage.setItem(S.pendingNew?NEW_WKEY:WKEY,JSON.stringify(Object.assign({v:4,m:m},src?{source_configuration:src}:{})));
  }catch(e){}
}
function clearWiz(){S.wizRecovery=false;S.legacyWizPending=false;try{sessionStorage.removeItem(WKEY);}catch(e){}S.wizDraft=null;}
function readNewWizardDraft(){
  try{
    var draft=JSON.parse(sessionStorage.getItem(NEW_WKEY));
    if(draft&&draft.v===4&&validWizardDraft(draft))return draft;
  }catch(e){}
  return null;
}
function clearNewWizardDraft(){S.newWizDraft=null;try{sessionStorage.removeItem(NEW_WKEY);}catch(e){}}
function keysOnly(o,keys){return plainObject(o)&&Object.keys(o).every(function(k){return keys.includes(k);});}
function shortText(v,n){return typeof v==='string'&&v.length<=n;}
function validStringList(a){return Array.isArray(a)&&a.length<=10000&&a.every(function(v){return shortText(v,128)&&v.length>0;})&&new Set(a).size===a.length;}
function draftDate(v){return v===undefined||v===''||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(new Date(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;}
function finiteDraftNumber(v){return typeof v==='number'&&Number.isFinite(v);}
function validMappingDraft(a){return Array.isArray(a)&&a.length<=100&&a.every(function(m){if(!keysOnly(m,['metric_id','definition_version','effective_start','effective_end','direction','canonical_unit','target','target_rule','lower_specification_limit','upper_specification_limit','applies_to','aggregation_rule','handling_components','materiality_seconds','numerator_id','denominator_id','guardrail','bounded_min','bounded_max','handling_equals_component_sum']))return false;
 if(m.metric_id!=='aht'||m.canonical_unit!=='seconds'||!shortText(m.definition_version,128)||!['','lower_is_better','higher_is_better','within_bounds','monitor_only'].includes(m.direction)||!draftDate(m.effective_start)||!draftDate(m.effective_end))return false;
 if(['target','lower_specification_limit','upper_specification_limit','materiality_seconds','bounded_min','bounded_max'].some(function(k){return k in m&&!finiteDraftNumber(m[k]);})||['guardrail','handling_equals_component_sum'].some(function(k){return k in m&&typeof m[k]!=='boolean';}))return false;
 if('target_rule' in m&&!['at_or_below','at_or_above','inclusive_range','none'].includes(m.target_rule))return false;
 if(m.applies_to!==undefined&&(!keysOnly(m.applies_to,['line_of_business_ids','contact_types'])||Object.keys(m.applies_to).length!==1||!Object.values(m.applies_to).every(validStringList)))return false;
 return (!('handling_components' in m)||validStringList(m.handling_components))&&['aggregation_rule','numerator_id','denominator_id'].every(function(k){return !(k in m)||shortText(m[k],1000);});});}
function validSetupDraft(a){if(!keysOnly(a,['metric_id','direction','unit','scoring','target','lower_specification_limit','upper_specification_limit','periods'])||!['aht','csat','qa_score'].includes(a.metric_id)||('unit' in a&&(typeof a.unit!=='string'||(a.metric_id==='aht'?!Object.prototype.hasOwnProperty.call(S.cfg.duration_units,a.unit):!['percent','points'].includes(a.unit))))||('scoring' in a&&(!plainObject(a.scoring)||!['scale','percent'].includes(a.scoring.scoring_type)||Object.keys(a.scoring).some(function(k){return !['scoring_type','scale_start','scale_end','cutoff'].includes(k)||(k!=='scoring_type'&&!finiteDraftNumber(a.scoring[k]));})))||!['lower_is_better','higher_is_better','within_bounds','monitor_only'].includes(a.direction))return false;
 var numbers=['target','lower_specification_limit','upper_specification_limit'];if(numbers.some(function(k){return k in a&&!finiteDraftNumber(a[k]);}))return false;
 return !('periods' in a)||Array.isArray(a.periods)&&a.periods.length<=100&&a.periods.every(function(p){return keysOnly(p,['effective_start','effective_end'].concat(numbers))&&draftDate(p.effective_start)&&draftDate(p.effective_end)&&numbers.every(function(k){return !(k in p)||finiteDraftNumber(p[k]);});});}
function validSourceDraft(c){if(!plainObject(c)||!['0.2.0','0.3.0','0.4.0'].includes(c.schema_version)||!plainObject(c.account)||!shortText(c.account.account_id,128)||!shortText(c.account.business_timezone,64))return false;
 if(!plainObject(c.provenance)||!Array.isArray(c.provenance.inputs)||!Array.isArray(c.provenance.transformations))return false;
 if(c.schema_version==='0.2.0')return Array.isArray(c.metrics)&&c.metrics.every(function(m){return plainObject(m)&&shortText(m.metric_id,128);})&&plainObject(c.confirmation);
 return !('metrics' in c)&&!('confirmation' in c)&&(!('operating_profile' in c)||validProfileDraft(c.operating_profile));}
function validLegacyVersion(v){if(!plainObject(v))return false;var strings=['label','start','last','target','lower','upper','material','scopeKind','dir'];if(strings.some(function(k){return k in v&&!shortText(v[k],128);}))return false;
 if(['target','lower','upper','material'].some(function(k){return k in v&&v[k]!==''&&!Number.isFinite(Number(v[k]));}))return false;
 if(!draftDate(v.start)||!draftDate(v.last)||('scopeVals' in v&&!validStringList(v.scopeVals)))return false;
 if(v.scopeKind&& !['account','lines_of_business','types'].includes(v.scopeKind))return false;
 if((v.scopeKind==='lines_of_business'||v.scopeKind==='types')&&!Array.isArray(v.scopeVals))return false;
 return v.orig===undefined||v.orig===null||plainObject(v.orig)&&validMappingDraft([v.orig]);}
function validProfileDraft(p){if(!keysOnly(p,['project_name','account_name','industry','current_phase','contact_flow','service_scope','support_notes','account_background','lines_of_business','contact_channels','regions_supported','service_languages','delivery_sites','hours','shifts']))return false;
 var limits={project_name:128,account_name:128,industry:128,current_phase:128,contact_flow:20,service_scope:2000,support_notes:2000,account_background:8000};if(Object.keys(limits).some(k=>k in p&&(!shortText(p[k],limits[k])||(['service_scope','support_notes','account_background'].includes(k)?/[\x00-\x08\x0b-\x1f\x7f]/:/[\x00-\x1f\x7f]/).test(p[k]))))return false;
 var lists=['lines_of_business','contact_channels','regions_supported','service_languages','delivery_sites'];if(lists.some(k=>k in p&&(!Array.isArray(p[k])||p[k].length>50||p[k].some(v=>!shortText(v,128)||/[\x00-\x1f\x7f]/.test(v)))))return false;
 function interval(v,shift){if(!keysOnly(v,shift?['name','days','start','end','ends_next_day']:['mode','days','start','end','ends_next_day']))return false;if(!shift&&v.mode==='24_7')return Object.keys(v).length===1;if(!shift&&v.mode!=='weekly')return false;if(shift&&(!shortText(v.name,128)||/[\x00-\x1f\x7f]/.test(v.name)))return false;return Array.isArray(v.days)&&v.days.length<=7&&v.days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)&&typeof v.start==='string'&&(v.start===''||/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.start))&&typeof v.end==='string'&&(v.end===''||/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v.end))&&typeof v.ends_next_day==='boolean';}
 return (!('hours' in p)||interval(p.hours,false))&&(!('shifts' in p)||Array.isArray(p.shifts)&&p.shifts.length<=50&&p.shifts.every(v=>interval(v,true)));}
function validWizardDraft(d){if(!plainObject(d)||![1,2,3,4].includes(d.v)||!plainObject(d.m)||!plainObject(d.m.acc))return false;var m=d.m,a=m.acc;
 if(!shortText(a.id,128)||!shortText(a.tz,64)||!draftDate(a.covFrom)||!draftDate(a.covLast))return false;
 if(d.v===1)return Array.isArray(m.versions)&&m.versions.length<=100&&m.versions.every(validLegacyVersion)&&plainObject(m.conf)&&['preparedBy','authorizedBy','authorizedAt','authorizedAtOrig','ref'].every(function(k){return !(k in m.conf)||shortText(m.conf[k],2000);})&&(!('lines_of_business' in a)||validStringList(a.lines_of_business))&&(!('types' in a)||validStringList(a.types))&&(!('direction' in m)||['','lower_is_better','higher_is_better','within_bounds','monitor_only'].includes(m.direction))&&(!('mixedDir' in m)||typeof m.mixedDir==='boolean');
 return keysOnly(d,['v','m','source_configuration'])&&keysOnly(m,d.v===4?['draft_id','id','ver','acc','profile','chip_pending']:['draft_id','id','ver','acc','profile'])&&(d.v!==4||!('chip_pending' in m)||validChipPending(m.chip_pending))&&(d.v<3||validProfileDraft(m.profile))&&keysOnly(a,['id','tz','covFrom','covLast','fmt'])&&(!('fmt' in a)||a.fmt==='month_first'||a.fmt==='day_first')&&shortText(m.draft_id,64)&&/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(m.draft_id)&&shortText(m.id,128)&&shortText(m.ver,128)&&(d.source_configuration===undefined||validSourceDraft(d.source_configuration));}
function restoreWiz(){if(S.shell!=="sidebar")return Promise.resolve();S.newWizDraft=readNewWizardDraft();var raw=null;try{raw=sessionStorage.getItem(WKEY);}catch(e){}if(!raw)return Promise.resolve();var d=null;try{d=JSON.parse(raw);}catch(e){}if(!validWizardDraft(d)){S.wizRecovery=true;S.cfgNotice="A saved configuration draft could not be restored. It is kept until you choose Reset saved draft.";return Promise.resolve();}
 if(d.v===1){var old=d.m,m=blankModel();m.id=old.id||"";m.ver=old.ver||"";m.acc={id:old.acc.id,tz:old.acc.tz,covFrom:old.acc.covFrom||"",covLast:old.acc.covLast||"",fmt:"month_first"};if(Array.isArray(old.versions)){S.analysisMapping=old.versions.map(function(v){return versionMetric(old,v);});}d={v:2,m:m};S.legacyWizPending=true;}
 if(!d.m.profile)d.m.profile={};if(d.source_configuration)d.m.source_configuration=d.source_configuration;d.step=1;d.furthest=4;S.wizDraft=d;return Promise.resolve();}
function openWizard(model,step){wizardGeneration++;stageOther=false;S.wiz={step:step||1,furthest:step||1,m:model,errors:{},attempted:{},result:null,compat:null,changes:[]};S.wizDraft=null;saveWiz();if(S.shell!=="sidebar")S.page="config";S.wizFocus="w-first";if(S.shell==="sidebar"&&!S.modal)S.modal={tab:"wizard",from:null};render();}
function resumeWizard(){var d=S.wizDraft;if(!d)return;wizardGeneration++;stageOther=false;S.wiz={step:d.step,furthest:d.furthest,m:d.m,errors:{},attempted:{},result:null,compat:null,changes:[]};S.wizDraft=null;wizEnter();}
function closeWizard(){if(!flushProfileChips())return;var wiz=S.wiz;if(!wiz)return;wiz.attempted={1:true,2:true,3:true,4:true};wizValidate().then(function(r){if(S.wiz!==wiz||S.modal?.closing)return;if(r&&r.ok){gDismissSettings(wizUse);return;}saveWiz();wiz.step=Object.keys(wiz.errors).map(ctlStep).sort()[0]||1;S.wizFocus=ctlId(Object.keys(wiz.errors).sort(function(a,b){return ctlRank(a)-ctlRank(b);})[0]||"acc.id");render();});}
function wizEnter(){
  var wiz=S.wiz;if(!wiz)return Promise.resolve(null);
  busy(1);var fin=function(){setTimeout(function(){busy(-1);},0);};
  var go2=function(){if(S.wiz!==wiz)return;S.wizFocus="w-first";render();};
  var p=wiz.step===4?wizReview().then(go2):wizValidate().then(go2);
  p.then(fin,fin);return p;
}
function wizRender(){saveWiz();render();}
function wizReview(){
  var wiz=S.wiz;if(!wiz)return Promise.resolve(null);
  var m=wiz.m;wiz.attempted[4]=true;
  return wizValidate().then(function(res){
    if(!res||S.wiz!==wiz)return res;
    wiz.compat=null;wiz.changes=[];
    var jobs=[];
    if(res.ok&&S.configSummary)jobs.push(api("/api/configuration/diff",{active:S.configSummary,staged:res.summary}).then(function(d){if(S.wiz===wiz)wiz.changes=d.body.lines||[];}));
    if(res.ok&&S.upload&&S.upload.ok)jobs.push(api("/api/plan",{answers:{},upload_id:S.upload.upload_id,configuration:res.configuration}).then(function(p){if(S.wiz===wiz)wiz.compat=p.body;}));
    return Promise.all(jobs).then(function(){return res;});
  });
}
function wizNext(){
  var wiz=S.wiz;if(!wiz)return;
  busy(1);var fin=function(){setTimeout(function(){busy(-1);},0);};
  wizValidate().then(function(res){
    if(!res||S.wiz!==wiz)return;
    var step=wiz.step;wiz.attempted[step]=true;
    var bad=Object.keys(wiz.errors).filter(function(k){return ctlStep(k)===step;});
    if(bad.length){bad.sort(function(a,b){return ctlRank(a)-ctlRank(b);});S.wizFocus=ctlId(bad[0]);wizRender();return;}
    wiz.step=step+1;wiz.furthest=Math.max(wiz.furthest,wiz.step);saveWiz();return wizEnter();
  }).then(fin,fin);
}
function wizBack(){if(S.wiz&&S.wiz.step>1){S.wiz.step--;saveWiz();wizEnter();}}
function wizUse(){
  var r=S.wiz.result;if(!r||!r.ok)return;var migrated=S.legacyWizPending&&S.analysisMapping?wJ(S.analysisMapping):null;
  S.staged={configuration:r.configuration,summary:r.summary,warnings:r.warnings,changes:S.wiz.changes};
  if(S.pendingNew){commitNew();clearNewWizardDraft();}
  wizardGeneration++;S.wiz=null;clearWiz();useStaged();if(migrated){S.analysisMapping=migrated;replan();}
}
function downloadConfig(cfg){
  var url=URL.createObjectURL(new Blob([JSON.stringify(cfg,null,2)],{type:"application/json"})),a=document.createElement("a");
  a.href=url;a.download="session_configuration.json";document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);
}
/* ---- rendering ---- */
function ctlId(k){if(k==='profile.account_background')return 'profile-background';if(k==='profile.contact_flow')return 'profile-contact-flow';if(k.indexOf('profile.')===0&&PROFILE_LISTS&&PROFILE_LISTS.includes(k.slice(8)))return 'profile-'+k.slice(8);return "w-"+k.replace(/\./g,"-");}
function wErr(k){var e=S.wiz.errors[k];return (e&&S.wiz.attempted[ctlStep(k)])?'<div class="werr" id="'+ctlId(k)+'-e" role="alert">'+esc(e)+'</div>':'';}
function wBad(k){return (S.wiz.errors[k]&&S.wiz.attempted[ctlStep(k)])?' aria-invalid="true"':'';}
function wDesc(k,hint){return ' aria-describedby="'+(hint?ctlId(k)+'-h ':'')+ctlId(k)+'-e"';}
function wGet(k){var r=/^v(\d+)\.(\w+)$/.exec(k);var path=r?["versions",r[1],r[2]]:k.split(".");return path.reduce(function(a,x){return a==null?a:a[x];},S.wiz.m);}
function wSet(k,v){var r=/^v(\d+)\.(\w+)$/.exec(k);var path=r?["versions",r[1],r[2]]:k.split(".");var t=S.wiz.m;for(var i=0;i<path.length-1;i++)t=t[path[i]];t[path[path.length-1]]=v;}
function wText(k,type,label,hint,attrs){
  var mandatory=k==='acc.id'||/^profile\.(hours|shifts\.\d+)\.(start|end|name)$/.test(k);
  return '<div class="field"><label class="f" for="'+ctlId(k)+'">'+label+(mandatory?requiredLabel():'')+'</label>'+(hint?'<div class="hint" id="'+ctlId(k)+'-h">'+hint+'</div>':'')
    +'<input type="'+type+'" id="'+ctlId(k)+'" data-w="'+k+'" value="'+esc(wGet(k)||"")+'"'+wBad(k)+wDesc(k,hint)+(mandatory?' required aria-required="true"':'')+(attrs||'')+'>'+wErr(k)+'</div>';
}
function wList(k,list,label,hint,addLabel){
  var name=k.split(".")[1];
  return '<fieldset class="field"><legend>'+label+'</legend><div class="hint" id="'+ctlId(k)+'-h">'+hint+'</div>'
    +'<div class="chips">'+list.map(function(x){return '<span class="tag">'+esc(x)+' <button type="button" class="linkbtn" data-wdel="'+name+'|'+esc(x)+'" aria-label="Remove '+esc(x)+'">Remove</button></span>';}).join("")+'</div>'
    +'<div class="addrow"><input type="text" id="w-add-'+name+'" data-wadd-input="'+name+'" aria-label="'+addLabel+'"'+wBad(k)+wDesc(k,true)+'><button type="button" class="btn secondary" data-wadd="'+name+'">Add</button></div>'+wErr(k)+'</fieldset>';
}
var tzShown=[],tzActive=-1,tzCommitted="";
function tzZones(){var z=[];try{z=Intl.supportedValuesOf("timeZone").slice();}catch(e){}if(z.indexOf("UTC")<0)z.push("UTC");return z;}
function tzLabel(z){return z.replace(/_/g," ");}
function tzOptId(i){return "w-tz-opt-"+i;}
function tzMatches(q){
  var qq=(q||"").trim().toLowerCase(),all=tzZones();
  var rows=all.map(function(z,i){return {z:z,i:i,id:z.toLowerCase(),lbl:tzLabel(z).toLowerCase()};});
  if(!qq)return rows;
  var out=rows.filter(function(x){return x.id.indexOf(qq)>=0||x.lbl.indexOf(qq)>=0;});
  out.sort(function(a,b){var as=a.lbl.indexOf(qq)===0?0:1,bs=b.lbl.indexOf(qq)===0?0:1;return as-bs||(a.z<b.z?-1:a.z>b.z?1:0);});
  return out;
}
function tzPopHtml(rows,active){
  if(!rows.length)return '<li class="tz-none">No time zone matches "'+esc((document.getElementById("w-acc-tz")&&document.getElementById("w-acc-tz").value)||"")+'". Search by city or region, such as Manila or New York.</li>';
  return rows.map(function(x,j){return '<li id="'+tzOptId(x.i)+'" role="option" data-tz="'+esc(x.z)+'" aria-selected="'+(j===active?"true":"false")+'"'+(j===active?' class="sel"':'')+'><span class="tzh">'+esc(tzLabel(x.z))+'</span><span class="tzid">'+esc(x.z)+'</span></li>';}).join("");
}
function tzOptions(){return '<datalist id="w-tzlist">'+tzZones().map(function(x){return '<option value="'+esc(x)+'">';}).join("")+'</datalist>';}
function renderTzPop(rows,active){var pop=document.getElementById("w-tzpop");if(pop)pop.innerHTML=tzPopHtml(rows,active);}
function tzOpen(inp){
  var pop=document.getElementById("w-tzpop");if(pop)pop.hidden=false;
  if(inp)inp.setAttribute("aria-expanded","true");
  var btn=document.getElementById("w-tzopen");if(btn)btn.setAttribute("aria-expanded","true");
}
function tzClose(inp){
  var pop=document.getElementById("w-tzpop");if(pop)pop.hidden=true;
  tzActive=-1;
  if(inp){inp.setAttribute("aria-expanded","false");inp.removeAttribute("aria-activedescendant");}
  var btn=document.getElementById("w-tzopen");if(btn)btn.setAttribute("aria-expanded","false");
}
function tzFilter(inp){
  var rows=tzMatches(inp.value);tzShown=rows;tzActive=-1;renderTzPop(rows,-1);tzOpen(inp);
}
function tzClearErr(inp){
  delete S.wiz.errors["acc.tz"];
  var er=document.getElementById("w-acc-tz-e");if(er)er.remove();
  inp.removeAttribute("aria-invalid");
}
function tzPick(inp,z){
  inp.value=z;wSet("acc.tz",z);tzCommitted=z;tzClearErr(inp);tzClose(inp);saveWiz();
}
function tzRestore(inp){
  inp.value=tzCommitted;wSet("acc.tz",tzCommitted);tzClearErr(inp);tzClose(inp);saveWiz();
}
function tzMove(inp,dir){
  var rows=tzShown;if(!rows.length)return;
  tzActive=tzActive<0?(dir>0?0:rows.length-1):(tzActive+dir+rows.length)%rows.length;
  renderTzPop(rows,tzActive);
  inp.setAttribute("aria-activedescendant",tzOptId(rows[tzActive].i));
  var el=document.getElementById(tzOptId(rows[tzActive].i)),pop=document.getElementById("w-tzpop");
  if(el&&pop){var r=el.getBoundingClientRect(),q=pop.getBoundingClientRect();if(r.top<q.top)pop.scrollTop+=r.top-q.top;else if(r.bottom>q.bottom)pop.scrollTop+=r.bottom-q.bottom;}
}
function wTz(){
  var k="acc.tz",id=ctlId(k),v=wGet(k)||"";
  tzCommitted=v;tzShown=[];tzActive=-1;
  return '<div class="field"><label class="f" for="'+id+'">Operating hours time zone'+requiredLabel()+'</label>'
    +'<div class="hint" id="'+id+'-h">The shared time zone for this account and its operating schedule, for example Asia/Manila. An offset such as +08:00 is not enough.</div>'
    +'<div class="tzcomb" id="w-tzcomb"><div class="tzrow">'
    +'<input type="text" id="'+id+'" data-w="'+k+'" value="'+esc(v)+'" required aria-required="true" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" aria-controls="w-tzpop" autocomplete="off"'+wBad(k)+wDesc(k,true)+'>'
    +'<button type="button" class="btn secondary tzopen" id="w-tzopen" aria-label="Show all time zones" aria-expanded="false">Show all</button>'
    +'</div><ul id="w-tzpop" class="tzpop" role="listbox" aria-label="Time zones" tabindex="-1" hidden></ul></div>'+wErr(k)+'</div>';
}
function wStep1(){return '<h2>Account</h2>'+wText("acc.id","text","Account name","The account label for this analysis.",' autocomplete="off"');}
function wDirection(m){
  if(m.mixedDir)return '<div class="notice info"><b>The versions below use different directions.</b>Each version has its own direction.</div>';
  return '<fieldset class="field"><legend>Direction for average handle time</legend><div class="hint" id="w-direction-h">Which way is better decides how a result is described.</div>'
    +WDIRS.map(function(d){return '<label class="opt"><input type="radio" name="w-direction" data-w="direction" value="'+d[0]+'"'+(m.direction===d[0]?' checked':'')+(S.wiz.errors.direction&&S.wiz.attempted[2]?' aria-invalid="true"':'')+' aria-describedby="w-direction-h w-direction-e"><span>'+d[1]+'</span></label>';}).join("")
    +wErr("direction")+'</fieldset>';
}
function wVersion(m,v,i){
  var dir=m.mixedDir?v.dir:m.direction,rule=ruleFor(dir),k="v"+i+".";
  var h='<fieldset class="vers"><legend>Performance rule period '+(i+1)+'</legend>';
  if(m.mixedDir)h+='<fieldset class="field"><legend>Direction</legend>'+WDIRS.map(function(d){return '<label class="opt"><input type="radio" name="w-v'+i+'-dir" data-w="'+k+'dir" value="'+d[0]+'"'+(v.dir===d[0]?' checked':'')+'><span>'+d[1]+'</span></label>';}).join("")+wErr(k+"dir")+'</fieldset>';
  h+='<div class="cols2">'+wText(k+"start","date","Applies from","",'')+wText(k+"last","date","Applies until (last day)","Leave empty if this version is still current. The next version can start on the following day.",'')+'</div>';
  if(rule)h+=wText(k+"target","number","Target (seconds)","Optional. "+(rule==="at_or_below"?"Met when the average is at or below the target.":"Met when the average is at or above the target.")+" Leave empty for no target.",' step="any" inputmode="decimal"');
  else if(dir)h+='<p class="muted">'+(dir==="monitor_only"?"Monitor only: Athena shows the figure and reports any limits, but makes no target verdict.":"Within bounds: a figure is within bounds when it lies between the lower and upper limits.")+'</p>';
  h+='<div class="cols2">'+wText(k+"lower","number","Lower specification limit (seconds)","Optional. The lowest acceptable value.",' step="any" inputmode="decimal"')+wText(k+"upper","number","Upper specification limit (seconds)","Optional. The highest acceptable value.",' step="any" inputmode="decimal"')+'</div>';
  h+='<div class="notice info"><b>Smallest difference that matters</b>'
    +(v.material!==""?'<p>A recorded value of '+esc(v.material)+' seconds is retained with this configuration, but it is not used to change MVP analysis results.</p>':'<p>Not available for this MVP. Athena does not use this field to change analysis results.</p>')
    +'</div>';
  var kinds=[["account","The whole account"],["lines_of_business","Specific Lines of Business"],["types","Specific contact types"]],pool=v.scopeKind==="lines_of_business"?m.acc.lines_of_business:m.acc.types;
  h+='<fieldset class="field"><legend>Applies to</legend><div class="hint" id="w-'+k.replace(".","-")+'scope-h">A target applies to a Line of Business or contact type only when you name it here.</div>'
    +kinds.map(function(x){return '<label class="opt"><input type="radio" name="w-v'+i+'-scope" data-w="'+k+'scopeKind" value="'+x[0]+'"'+(v.scopeKind===x[0]?' checked':'')+'><span>'+x[1]+'</span></label>';}).join("");
  if(v.scopeKind==="lines_of_business"||v.scopeKind==="types")h+=pool.length?'<div class="chips">'+pool.map(function(x){return '<label class="opt"><input type="checkbox" data-wval="v'+i+'|'+esc(x)+'"'+(v.scopeVals.indexOf(x)>=0?' checked':'')+'><span>'+esc(x)+'</span></label>';}).join("")+'</div>':'<p class="muted">Add '+(v.scopeKind==="lines_of_business"?"Lines of Business":"contact types")+' in step 1 first.</p>';
  h+=wErr(k+"scope")+'</fieldset>';
  h+='<div class="setby"><strong>Period label (set by Athena)</strong> <span class="muted">'+esc(verLabel(v))+'</span></div>';
  h+='<div class="actions"><button type="button" class="btn secondary" data-wvdel="'+i+'">Remove this performance rule period</button></div></fieldset>';
  return h;
}
function wStep2(){return '<h2>Coverage dates (optional)</h2><p class="muted">Dates outside this account coverage are excluded. Leave empty to include the available dates.</p>'+wText("acc.covFrom","date","Covered from","",'')+wText("acc.covLast","date","Covered until (last included day)","",'');}
var DATE_FORMATS=[["month_first","Month first","3/4/2026 is March 4"],["day_first","Day first","3/4/2026 is April 3"]];
function dateFormatText(f){var d=DATE_FORMATS.filter(function(x){return x[0]===f;})[0]||DATE_FORMATS[0];return d[1]+' ('+d[2]+')';}
function wDateFormat(){var cur=wGet("acc.fmt")||"month_first";
  return '<fieldset class="field"><legend>Date format in your files</legend><div class="hint" id="w-fmt-h">How dates written with slashes are read. Dates written as 2026-03-04 never change. A time with no offset is read in the time zone above.</div>'
    +'<div class="w-date-format-options">'+DATE_FORMATS.map(function(d){return '<label class="opt"><input type="radio" name="w-fmt" data-w="acc.fmt" value="'+d[0]+'"'+(cur===d[0]?' checked':'')+' aria-describedby="w-fmt-h"><span>'+d[1]+' <span class="muted">('+d[2]+')</span></span></label>';}).join("")
    +'</div>'+wErr("acc.fmt")+'</fieldset>';}
function wStep3(){return '<h2>Business time zone</h2>'+wTz()+tzOptions();}
function wReviewList(m){return '<dl><dt>Account name</dt><dd>'+esc(m.acc.id)+'</dd><dt>Operating hours time zone</dt><dd>'+esc(m.acc.tz)+'</dd><dt>Date format</dt><dd>'+esc(dateFormatText(m.acc.fmt))+'</dd><dt>Coverage</dt><dd>'+esc((m.acc.covFrom||'First available date')+' to '+(m.acc.covLast||'latest available date'))+'</dd></dl>';}
function wCompat(){
  var u=S.upload&&S.upload.ok,c=S.wiz.compat,r=S.wiz.result;
  if(!r||!r.ok)return '<p class="muted">Checked once the configuration is valid.</p>';
  if(!u||!c)return '<p class="muted">Not checked yet. When you upload a data file, Athena checks it against this configuration.</p>';
  var lines=[];
  if(c.configuration_status&&!c.configuration_status.applied)lines.push(c.configuration_status.text);
  else{lines.push("The account matches your data file.");
    var sr=c.scope_restrictions;if(sr&&sr.lines_of_business_not_covered&&sr.lines_of_business_not_covered.length)lines.push("Lines of Business in your file that this configuration does not cover: "+sr.lines_of_business_not_covered.join(", ")+".");
    if(sr&&sr.contact_types_not_covered&&sr.contact_types_not_covered.length)lines.push("Contact types in your file that this configuration does not cover: "+sr.contact_types_not_covered.join(", ")+".");
    if(c.date_coverage&&c.date_coverage.outside)lines.push("Dates in your file fall outside the coverage window.");
    if(lines.length===1)lines.push("Every Line of Business and contact type in your file is covered.");}
  return '<ul class="plain">'+lines.map(function(x){return '<li>'+esc(x)+'</li>';}).join("")+'</ul>';
}
function wStep4(){return '<h2>Review</h2>'+wReviewList(S.wiz.m)+'<p class="muted">Save and close makes this setup current and brings you to your data.</p>';}
var PROFILE_LISTS=['lines_of_business','contact_channels','regions_supported','service_languages','delivery_sites'];
var COUNTRY_ROWS=[["AD","Andorra"],["AE","United Arab Emirates"],["AF","Afghanistan"],["AG","Antigua & Barbuda"],["AI","Anguilla"],["AL","Albania"],["AM","Armenia"],["AO","Angola"],["AQ","Antarctica"],["AR","Argentina"],["AS","Samoa (American)"],["AT","Austria"],["AU","Australia"],["AW","Aruba"],["AX","Åland Islands"],["AZ","Azerbaijan"],["BA","Bosnia & Herzegovina"],["BB","Barbados"],["BD","Bangladesh"],["BE","Belgium"],["BF","Burkina Faso"],["BG","Bulgaria"],["BH","Bahrain"],["BI","Burundi"],["BJ","Benin"],["BL","St Barthelemy"],["BM","Bermuda"],["BN","Brunei"],["BO","Bolivia"],["BQ","Caribbean NL"],["BR","Brazil"],["BS","Bahamas"],["BT","Bhutan"],["BV","Bouvet Island"],["BW","Botswana"],["BY","Belarus"],["BZ","Belize"],["CA","Canada"],["CC","Cocos (Keeling) Islands"],["CD","Congo (Dem. Rep.)"],["CF","Central African Rep."],["CG","Congo (Rep.)"],["CH","Switzerland"],["CI","Côte d’Ivoire"],["CK","Cook Islands"],["CL","Chile"],["CM","Cameroon"],["CN","China"],["CO","Colombia"],["CR","Costa Rica"],["CU","Cuba"],["CV","Cape Verde"],["CW","Curaçao"],["CX","Christmas Island"],["CY","Cyprus"],["CZ","Czech Republic"],["DE","Germany"],["DJ","Djibouti"],["DK","Denmark"],["DM","Dominica"],["DO","Dominican Republic"],["DZ","Algeria"],["EC","Ecuador"],["EE","Estonia"],["EG","Egypt"],["EH","Western Sahara"],["ER","Eritrea"],["ES","Spain"],["ET","Ethiopia"],["FI","Finland"],["FJ","Fiji"],["FK","Falkland Islands"],["FM","Micronesia"],["FO","Faroe Islands"],["FR","France"],["GA","Gabon"],["GB","Britain (UK)"],["GD","Grenada"],["GE","Georgia"],["GF","French Guiana"],["GG","Guernsey"],["GH","Ghana"],["GI","Gibraltar"],["GL","Greenland"],["GM","Gambia"],["GN","Guinea"],["GP","Guadeloupe"],["GQ","Equatorial Guinea"],["GR","Greece"],["GS","South Georgia & the South Sandwich Islands"],["GT","Guatemala"],["GU","Guam"],["GW","Guinea-Bissau"],["GY","Guyana"],["HK","Hong Kong"],["HM","Heard Island & McDonald Islands"],["HN","Honduras"],["HR","Croatia"],["HT","Haiti"],["HU","Hungary"],["ID","Indonesia"],["IE","Ireland"],["IL","Israel"],["IM","Isle of Man"],["IN","India"],["IO","British Indian Ocean Territory"],["IQ","Iraq"],["IR","Iran"],["IS","Iceland"],["IT","Italy"],["JE","Jersey"],["JM","Jamaica"],["JO","Jordan"],["JP","Japan"],["KE","Kenya"],["KG","Kyrgyzstan"],["KH","Cambodia"],["KI","Kiribati"],["KM","Comoros"],["KN","St Kitts & Nevis"],["KP","Korea (North)"],["KR","Korea (South)"],["KW","Kuwait"],["KY","Cayman Islands"],["KZ","Kazakhstan"],["LA","Laos"],["LB","Lebanon"],["LC","St Lucia"],["LI","Liechtenstein"],["LK","Sri Lanka"],["LR","Liberia"],["LS","Lesotho"],["LT","Lithuania"],["LU","Luxembourg"],["LV","Latvia"],["LY","Libya"],["MA","Morocco"],["MC","Monaco"],["MD","Moldova"],["ME","Montenegro"],["MF","St Martin (French)"],["MG","Madagascar"],["MH","Marshall Islands"],["MK","North Macedonia"],["ML","Mali"],["MM","Myanmar (Burma)"],["MN","Mongolia"],["MO","Macau"],["MP","Northern Mariana Islands"],["MQ","Martinique"],["MR","Mauritania"],["MS","Montserrat"],["MT","Malta"],["MU","Mauritius"],["MV","Maldives"],["MW","Malawi"],["MX","Mexico"],["MY","Malaysia"],["MZ","Mozambique"],["NA","Namibia"],["NC","New Caledonia"],["NE","Niger"],["NF","Norfolk Island"],["NG","Nigeria"],["NI","Nicaragua"],["NL","Netherlands"],["NO","Norway"],["NP","Nepal"],["NR","Nauru"],["NU","Niue"],["NZ","New Zealand"],["OM","Oman"],["PA","Panama"],["PE","Peru"],["PF","French Polynesia"],["PG","Papua New Guinea"],["PH","Philippines"],["PK","Pakistan"],["PL","Poland"],["PM","St Pierre & Miquelon"],["PN","Pitcairn"],["PR","Puerto Rico"],["PS","Palestine"],["PT","Portugal"],["PW","Palau"],["PY","Paraguay"],["QA","Qatar"],["RE","Réunion"],["RO","Romania"],["RS","Serbia"],["RU","Russia"],["RW","Rwanda"],["SA","Saudi Arabia"],["SB","Solomon Islands"],["SC","Seychelles"],["SD","Sudan"],["SE","Sweden"],["SG","Singapore"],["SH","St Helena"],["SI","Slovenia"],["SJ","Svalbard & Jan Mayen"],["SK","Slovakia"],["SL","Sierra Leone"],["SM","San Marino"],["SN","Senegal"],["SO","Somalia"],["SR","Suriname"],["SS","South Sudan"],["ST","Sao Tome & Principe"],["SV","El Salvador"],["SX","St Maarten (Dutch)"],["SY","Syria"],["SZ","Eswatini (Swaziland)"],["TC","Turks & Caicos Is"],["TD","Chad"],["TF","French S. Terr."],["TG","Togo"],["TH","Thailand"],["TJ","Tajikistan"],["TK","Tokelau"],["TL","East Timor"],["TM","Turkmenistan"],["TN","Tunisia"],["TO","Tonga"],["TR","Turkey"],["TT","Trinidad & Tobago"],["TV","Tuvalu"],["TW","Taiwan"],["TZ","Tanzania"],["UA","Ukraine"],["UG","Uganda"],["UM","US minor outlying islands"],["US","United States"],["UY","Uruguay"],["UZ","Uzbekistan"],["VA","Vatican City"],["VC","St Vincent"],["VE","Venezuela"],["VG","Virgin Islands (UK)"],["VI","Virgin Islands (US)"],["VN","Vietnam"],["VU","Vanuatu"],["WF","Wallis & Futuna"],["WS","Samoa (western)"],["YE","Yemen"],["YT","Mayotte"],["ZA","South Africa"],["ZM","Zambia"],["ZW","Zimbabwe"]],countryNamesCache=null;
var CHIP_PH={lines_of_business:'e.g. Billing support',contact_channels:'e.g. Voice, Chat',regions_supported:'Search or type a country or region',service_languages:'e.g. English',delivery_sites:'e.g. Manila'};
var STAGES=['Transition','Ramp-up','Steady-state','Wind-down'],stageOther=false;
function countryNames(){if(countryNamesCache)return countryNamesCache;var dn=null,seen={},out=[];try{dn=new Intl.DisplayNames(['en'],{type:'region'});}catch(x){}
 COUNTRY_ROWS.forEach(function(r){var n=r[1],x=null;try{x=dn&&dn.of(r[0]);}catch(e){}if(x&&x!==r[0])n=x;if(!seen[n]){seen[n]=1;out.push(n);}});out.sort(function(a,b){return a.localeCompare(b);});return countryNamesCache=out;}
function canonRegion(v){var l=v.toLowerCase();return countryNames().find(function(n){return n.toLowerCase()===l;})||v;}
function stageHtml(){var v=S.wiz.m.profile.current_phase||'',other=stageOther||(v&&!STAGES.includes(v));return '<div class="field"><label class="f" for="profile-stage">Account operating stage</label><select id="profile-stage" data-profile-stage>'+[['','Not specified']].concat(STAGES.map(function(x){return [x,x];}),[['__other','Other…']]).map(function(o){return '<option value="'+esc(o[0])+'"'+((other?'__other':v)===o[0]?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select></div>'+(other?wText('profile.current_phase','text','Other stage','', ' maxlength="128" placeholder="e.g. Pilot"'):'');}
function validChipPending(v){return keysOnly(v,PROFILE_LISTS)&&Object.keys(v).every(k=>typeof v[k]==='string'&&v[k].length<=8192&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v[k]));}
function chipPending(k){return (S.wiz.m.chip_pending||{})[k]||'';}
function chipError(k,message){S.wiz.chipErrors=S.wiz.chipErrors||{};if(message)S.wiz.chipErrors[k]=message;else delete S.wiz.chipErrors[k];}
function chipPlan(k){var pending=chipPending(k),values=(S.wiz.m.profile[k]||[]).slice(),parts=pending.split(/[,\r\n]+/).map(v=>v.trim()).filter(Boolean);
 if(parts.some(v=>v.length>128||/[\x00-\x1f\x7f]/.test(v)))return {error:'Use items up to 128 characters without control characters.'};
 parts.forEach(v=>{var reg=k==='regions_supported';if(reg)v=canonRegion(v);if(!values.some(x=>reg?x.toLowerCase()===v.toLowerCase():x===v))values.push(v);});return values.length>50?{error:'Use no more than 50 items.'}:{values:values};}
function commitProfileChip(k){var next=chipPlan(k);chipError(k,next.error);if(!next.error){if(next.values.length)S.wiz.m.profile[k]=next.values;else delete S.wiz.m.profile[k];if(S.wiz.m.chip_pending)delete S.wiz.m.chip_pending[k];}S.wizFocus='profile-'+k;wizRender();return !next.error;}
function flushProfileChips(){if(!S.wiz)return true;var plans=PROFILE_LISTS.map(k=>[k,chipPlan(k)]),bad=plans.filter(v=>v[1].error);if(bad.length){bad.forEach(v=>chipError(v[0],v[1].error));S.wizFocus='profile-'+bad[0][0];saveWiz();render();return false;}plans.forEach(v=>{if(v[1].values.length)S.wiz.m.profile[v[0]]=v[1].values;else delete S.wiz.m.profile[v[0]];chipError(v[0]);});delete S.wiz.m.chip_pending;saveWiz();return true;}
function profileIdentityHtml(){return '<div class="profile-project">'+wText('profile.project_name','text','Project or analysis title','', ' maxlength="128" placeholder="e.g. Q3 handle-time review"')+'</div>';}
function profileList(k,label){var ph=CHIP_PH[k]||'',values=S.wiz.m.profile[k]||[],error=(S.wiz.chipErrors||{})[k]||S.wiz.errors['profile.'+k];return '<div class="field profile-chip-field"><label class="f" for="profile-'+k+'">'+label+'</label><div class="profile-chip-box">'+values.map((v,i)=>'<span class="profile-chip"><span>'+esc(v)+'</span><button type="button" data-chip-remove="'+k+'" data-chip-index="'+i+'" aria-label="Remove '+esc(v)+' from '+label+'">×</button></span>').join('')+'<input type="text" id="profile-'+k+'" data-profile-chip="'+k+'" value="'+esc(chipPending(k))+'" maxlength="8192"'+(ph?' placeholder="'+esc(ph)+'"':'')+(k==='regions_supported'?' list="profile-region-options"':'')+' aria-describedby="profile-'+k+'-hint'+(error?' profile-'+k+'-error':'')+'"'+(error?' aria-invalid="true"':'')+'><button type="button" class="chip-add" data-chip-add="'+k+'" aria-label="Add '+label+'">Add</button></div><p class="hint" id="profile-'+k+'-hint">'+(k==='regions_supported'?'Pick a country or type your own region · ':'')+'Enter or comma to add · Up to 50 items</p>'+(error?'<p role="alert" id="profile-'+k+'-error">'+esc(error)+'</p>':'')+(k==='regions_supported'?'<datalist id="profile-region-options">'+countryNames().map(function(n){return '<option value="'+esc(n)+'"></option>';}).join('')+'</datalist>':'')+'</div>';}
function formSection(id,title,badge,body){return '<section class="profile-section" aria-labelledby="'+id+'"><div class="profile-section-heading"><h2 id="'+id+'" tabindex="-1">'+title+'</h2><span class="profile-badge">'+badge+'</span></div>'+body+'</section>';}
function operatingInterval(path,shift){var value=wGet(path),labels=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];return (shift?wText(path+'.name','text','Shift name','', ' maxlength="128"'):'')+'<fieldset class="field"><legend>Operating days'+requiredLabel()+'</legend>'+labels.map(function(label,i){return '<label class="inline"><input type="checkbox" data-profile-day="'+path+'" value="'+i+'"'+(value.days.includes(i)?' checked':'')+'>'+label+'</label>';}).join('')+'</fieldset><div class="cols2">'+wText(path+'.start','time','Starts','', '')+wText(path+'.end','time','Ends','', '')+'</div><label class="opt"><input type="checkbox" data-profile-overnight="'+path+'"'+(value.ends_next_day?' checked':'')+'>Ends on the following day</label>';}
function profileHtml(){var p=S.wiz.m.profile,h='<div class="profile-grid2">'+wText('profile.industry','text','Industry','', ' maxlength="128" placeholder="e.g. Retail"')+profileList('contact_channels','Contact channels')+profileList('lines_of_business','Lines of business')+profileList('regions_supported','Countries and regions supported')+'</div><div class="profile-schedule"><h3>Operating hours and shifts</h3><p class="hint">Descriptive schedule only. It does not exclude observations or change analysis dates.</p><div class="profile-schedule-heading"><div class="field"><label class="f" for="profile-hours-mode">Operating hours</label><select id="profile-hours-mode" data-profile-hours>'+[['','Not specified'],['24_7','24/7'],['weekly','Weekly hours']].map(function(v){return '<option value="'+v[0]+'"'+((p.hours||{}).mode===v[0]?' selected':'')+'>'+v[1]+'</option>';}).join('')+'</select></div><button type="button" class="btn secondary" id="profile-add-shift">Add shift</button></div>';
 if(p.hours&&p.hours.mode==='weekly')h+=operatingInterval('profile.hours',false);
 h+='<div id="w-profile-shift-error" tabindex="-1">'+(S.wiz.errors['profile.shift-error']?'<p role="alert">'+esc(S.wiz.errors['profile.shift-error'])+'</p>':'')+(p.shifts||[]).map(function(v,i){return '<fieldset class="vers"><legend>Shift '+(i+1)+'</legend>'+operatingInterval('profile.shifts.'+i,true)+'<button type="button" class="btn secondary" data-shift-remove="'+i+'">Remove shift</button></fieldset>';}).join('')+'</div></div>';
 return formSection('profile-business','2. Operating business & schedule','Optional · Business context',h);}
function profileDeliveryHtml(){var p=S.wiz.m.profile;return formSection('profile-delivery','3. Delivery & support','Optional · Business context','<div class="profile-grid2">'+profileList('service_languages','Service languages')+profileList('delivery_sites','Delivery sites')+'</div><div class="profile-grid2">'+stageHtml()+'<div class="field"><label class="f" for="profile-contact-flow">Contact flow</label><select id="profile-contact-flow" data-w="profile.contact_flow">'+[['','Not specified'],['inbound','Inbound'],['outbound','Outbound'],['blended','Blended']].map(function(v){return '<option value="'+v[0]+'"'+(p.contact_flow===v[0]?' selected':'')+'>'+v[1]+'</option>';}).join('')+'</select></div>'+wText('profile.service_scope','text','Service and support scope','The services this team handles for the client.', ' maxlength="2000" placeholder="e.g. Order changes, billing questions, returns"')+wText('profile.support_notes','text','Support tiers and handoffs','The team levels and how contacts escalate between them.', ' maxlength="2000" placeholder="e.g. Tier 1 to Tier 2 for refunds over a set amount"')+'</div><div class="field"><label class="f" for="profile-background">Account background / project purpose</label><textarea id="profile-background" data-w="profile.account_background" maxlength="8000" rows="4" placeholder="e.g. Why this analysis is being done and what the account does">'+esc(p.account_background||'')+'</textarea></div>');}
document.addEventListener('input',function(e){var t=e.target;if(S.wiz&&t.dataset.profileChip){var k=t.dataset.profileChip;S.wiz.m.chip_pending=S.wiz.m.chip_pending||{};S.wiz.m.chip_pending[k]=t.value;saveWiz();if(k==='regions_supported'&&e.inputType==='insertReplacementText'&&countryNames().includes(t.value))commitProfileChip(k);}});
document.addEventListener('change',function(e){var t=e.target;if(!S.wiz||t.dataset.profileStage===undefined)return;var p=S.wiz.m.profile;if(t.value==='__other'){if(STAGES.includes(p.current_phase))delete p.current_phase;stageOther=true;}else{stageOther=false;if(t.value)p.current_phase=t.value;else delete p.current_phase;}S.wizFocus='profile-stage';wizRender();});
document.addEventListener('keydown',function(e){var t=e.target;if(!S.wiz||!t.dataset.profileChip||e.isComposing)return;var k=t.dataset.profileChip;if(e.key==='Enter'||e.key===','){e.preventDefault();commitProfileChip(k);}else if(e.key==='Backspace'&&!t.value){var buttons=t.parentElement.querySelectorAll('[data-chip-remove]');if(buttons.length){e.preventDefault();buttons[buttons.length-1].focus();}}});
document.addEventListener('paste',function(e){var t=e.target;if(!S.wiz||!t.dataset.profileChip)return;var text=e.clipboardData.getData('text');if(!/[,\r\n]/.test(text))return;e.preventDefault();var k=t.dataset.profileChip,next=t.value.slice(0,t.selectionStart)+text+t.value.slice(t.selectionEnd);if(next.length>8192){chipError(k,'Add at most 8192 characters at a time.');S.wizFocus='profile-'+k;wizRender();return;}S.wiz.m.chip_pending=S.wiz.m.chip_pending||{};S.wiz.m.chip_pending[k]=next;saveWiz();commitProfileChip(k);});
document.addEventListener('click',function(e){var t=e.target.closest('button');if(!t||!S.wiz)return;if(t.dataset.chipAdd)commitProfileChip(t.dataset.chipAdd);if(t.dataset.chipRemove){var k=t.dataset.chipRemove;S.wiz.m.profile[k].splice(Number(t.dataset.chipIndex),1);S.wizFocus='profile-'+k;wizRender();}if(t.dataset.profileJump){var el=document.getElementById(t.dataset.profileJump),pane=el.closest('.g-modal-scroll-pane');var scale=pane.getBoundingClientRect().height/pane.offsetHeight||1;pane.scrollTo({top:pane.scrollTop+(el.getBoundingClientRect().top-pane.getBoundingClientRect().top)/scale-8,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});el.focus({preventScroll:true});}});
document.addEventListener('change',function(e){if(!S.wiz)return;var t=e.target;if(t.dataset.profileHours!==undefined){if(t.value)S.wiz.m.profile.hours=t.value==='24_7'?{mode:'24_7'}:{mode:'weekly',days:[],start:'',end:'',ends_next_day:false};else delete S.wiz.m.profile.hours;wizRender();}if(t.dataset.profileDay){var value=wGet(t.dataset.profileDay);value.days=Array.from(t.closest('fieldset').querySelectorAll('input:checked')).map(v=>Number(v.value));saveWiz();}if(t.dataset.profileOvernight){wGet(t.dataset.profileOvernight).ends_next_day=t.checked;saveWiz();}if(t.dataset.w==='profile.contact_flow'){wSet(t.dataset.w,t.value);saveWiz();}});
document.addEventListener('click',function(e){if(!S.wiz)return;var t=e.target.closest('button');if(!t)return;if(t.id==='profile-add-shift'){var p=S.wiz.m.profile;p.shifts=p.shifts||[];if(p.shifts.length<50)p.shifts.push({name:'',days:[],start:'',end:'',ends_next_day:false});wizRender();}if(t.dataset.shiftRemove!==undefined){S.wiz.m.profile.shifts.splice(Number(t.dataset.shiftRemove),1);wizRender();}});
function wizardHtml(){
  if(S.shell==='sidebar'){var p=S.wiz.m.profile,notice=p.account_name&&p.account_name!==S.wiz.m.acc.id?'<p class="hint">An earlier display name ('+esc(p.account_name)+') is retained in the imported configuration.</p>':'';return '<div class="wiz single-form">'+formSection('profile-account','1. Account & coverage','Core setup','<p class="muted">Fields marked Required must be completed.</p><div class="profile-grid2">'+wText('acc.id','text','Account name','', ' maxlength="128" placeholder="e.g. Contoso Retail"')+wTz()+profileIdentityHtml()+'</div>'+notice+tzOptions()+wDateFormat()+'<div class="profile-grid2">'+wText('acc.covFrom','date','Covered from','', '')+wText('acc.covLast','date','Covered until (last included day)','', '')+'</div><p class="muted">Account coverage is separate from analysis scope. Leave these dates empty when not specified.</p>')+profileHtml()+profileDeliveryHtml()+(S.wiz.errors.general?'<p role="alert">'+esc(S.wiz.errors.general)+'</p>':'')+'</div>';}

  var w=S.wiz,h='<div class="wiz"><nav aria-label="Configuration steps"><ol class="stepper">'+WSTEPS.map(function(t,i){var n=i+1;
    return '<li><button type="button" data-wstep="'+n+'"'+(w.step===n?' aria-current="step"':'')+(n>w.furthest?' disabled':'')+'>'+n+'. '+esc(t)+'</button></li>';}).join("")+'</ol></nav>';
  if(w.errors.general&&w.attempted[w.step])h+='<div class="notice" role="alert">'+esc(w.errors.general)+'</div>';
  h+=[wStep1,wStep2,wStep3,wStep4][w.step-1]();
  h+='<div class="actions wiz-nav">'+(w.step>1?'<button type="button" class="btn secondary" id="w-back">Back</button>':'')+(w.step<4?'<button type="button" class="btn" id="w-next">'+(w.step===3?'Review':'Next')+'</button>':'')
    +'<button type="button" class="btn secondary" id="w-close">Save and close</button></div></div>';
  return h;
}
function settingsCurrentSetup(summary,action,draftNote){
  var profile=summary.operating_profile||{},coverage=summary.coverage||{};
  var start=coverage.start,end=coverage.end?dayBefore(coverage.end):null;
  var coverageText=start&&end?'From '+start+' Until '+end:start?'From '+start:end?'Until '+end:'';
  var core=setupFactCells([
    ['Account name',summary.account_id],['Project or analysis title',profile.project_name],
    ['Operating hours time zone',summary.business_timezone],['Date format',dateFormatText(summary.date_format)]
  ]);
  var detail=setupFactCells([...profileDetailRows(profile),['Account coverage',coverageText],['Delivery sites',(profile.delivery_sites||[]).join(', ')]]);
  return '<section class="panel g-current-setup" aria-labelledby="g-current-setup-title"><div class="workspace-setup-heading"><h2 id="g-current-setup-title">Current setup</h2>'+action+'</div>'
    +'<div class="workspace-setup-core">'+core+'</div>'+draftNote
    +(detail?'<details class="g-current-profile"><summary>Business profile</summary><div class="workspace-setup-core">'+detail+'</div></details>':'')+'</section>';
}
function configLandingHtml(inSettings=false){
  var action=S.wizDraft?'<button class="btn" id="w-resume">Continue configuration</button>':S.newWizDraft?'<button class="btn" id="w-resume-new">Continue configuration</button>':S.config?'<button class="btn" id="w-edit">Edit configuration</button>':'<button class="btn" id="w-create">Create a configuration</button>';
  var secondary=(S.config||S.wizDraft||S.newWizDraft)?'<button class="btn secondary" id="w-create">'+(S.newWizDraft?'Continue new configuration':'Create a configuration')+'</button>':'';
  if(S.config&&(S.wizDraft||S.newWizDraft))secondary+='<button class="btn secondary" id="w-edit">Edit configuration</button>';
  var draftNote=S.wizDraft||S.newWizDraft?'<p class="muted g-current-setup-note">A configuration draft is available for this session.</p>':'';
  var h=inSettings&&S.config&&S.configSummary?settingsCurrentSetup(S.configSummary,action,draftNote):
    '<section class="panel"><div class="workspace-setup-heading"><h2>'+(S.config?'Current setup':S.wizDraft||S.newWizDraft?'Configuration draft':'Set up your account')+'</h2>'+action+'</div>'
    +(S.config&&S.configSummary?cfgSummaryDl(S.configSummary):'<p class="muted">Add your account and operating time zone to begin.</p>')
    +draftNote+'</section>';
  if(S.cfgNotice)h+='<p class="notice info">'+esc(S.cfgNotice)+'</p>';
  if(S.cfgIssues&&S.cfgIssues.length)h+=cfgIssuesHtml(S.cfgIssues);
  return h+stagedConfigHtml()+'<div class="actions">'+secondary+'<label class="btn secondary" for="acctfile">Import a configuration</label><input class="sr" id="acctfile" type="file" accept=".json,application/json">'
    +(S.config?'<button class="btn secondary" id="w-dl-active">Download configuration</button>':'<a class="btn secondary" href="/api/account-template" download>Download configuration template</a>')+'</div>';
}
function wizAddItem(name){
  var el=document.getElementById("w-add-"+name),v=((el&&el.value)||"").trim();if(!v)return;
  var arr=S.wiz.m.acc[name];if(arr.indexOf(v)<0)arr.push(v);delete S.wiz.errors["acc."+name];S.wizFocus="w-add-"+name;wizRender();
}
function wizDelItem(name,val){
  var m=S.wiz.m;m.acc[name]=m.acc[name].filter(function(x){return x!==val;});
  var kind=name==="lines_of_business"?"lines_of_business":"types";m.versions.forEach(function(v){if(v.scopeKind===kind)v.scopeVals=v.scopeVals.filter(function(x){return x!==val;});});
  S.wizFocus="w-add-"+name;wizRender();
}
document.addEventListener("input",function(e){
  var t=e.target;if(!S.wiz||!t.dataset||t.dataset.w===undefined||t.type==="radio")return;
  wSet(t.dataset.w,t.value);delete S.wiz.errors[t.dataset.w];
  var er=document.getElementById(ctlId(t.dataset.w)+"-e");if(er)er.remove();t.removeAttribute("aria-invalid");saveWiz();
});
document.addEventListener("change",function(e){
  var t=e.target;
  if(!S.wiz||!t.dataset)return;
  if(t.dataset.w!==undefined&&t.type==="radio"){
    var k=t.dataset.w;wSet(k,t.value);
    if(/scopeKind$/.test(k)){var i=/^v(\d+)/.exec(k)[1];S.wiz.m.versions[i].scopeVals=[];delete S.wiz.errors["v"+i+".scope"];}
    delete S.wiz.errors[k];S.wizFocus=t.id||null;wizRender();return;}
  if(t.dataset.wval!==undefined){
    var p=t.dataset.wval.split("|"),v=S.wiz.m.versions[+p[0].slice(1)],val=p.slice(1).join("|"),ix=v.scopeVals.indexOf(val);
    if(t.checked&&ix<0)v.scopeVals.push(val);if(!t.checked&&ix>=0)v.scopeVals.splice(ix,1);delete S.wiz.errors[p[0]+".scope"];saveWiz();}
});
document.addEventListener("keydown",function(e){
  var t=e.target;if(S.wiz&&t.dataset&&t.dataset.waddInput&&e.key==="Enter"){e.preventDefault();wizAddItem(t.dataset.waddInput);}
});
document.addEventListener('click',function(e){if(e.target.id==='reset-recovery'){if(S.draftRecovery){clearDraft();S.draftNote=null;}if(S.wizRecovery){clearWiz();S.cfgNotice=null;}render();}});
document.addEventListener("click",function(e){
  var t=e.target.closest("button");if(!t)return;
  if(t.id==="w-create"||t.id==="w-resume-new"){if(S.shell==="sidebar")gStartAnalysis(t);else openWizard(blankModel(),1);return;}
  if(t.id==="w-edit"&&S.config){if(S.wizDraft)resumeWizard();else openWizard(modelFromConfig(S.config),1);return;}
  if(t.id==="w-edit-staged"&&S.staged){var c=S.staged.configuration;clearStagedConfig();if(S.modal)S.modal.tab="wizard";openWizard(modelFromConfig(c),1);return;}
  if(t.id==="w-resume"&&S.wizDraft){resumeWizard();return;}
  if(t.id==="w-discard"){clearWiz();render();return;}
  if(t.id==="w-dl-active"&&S.config){downloadConfig(S.config);return;}
  if(!S.wiz)return;
  if(t.id==="w-next"){wizNext();return;}
  if(t.id==="w-back"){wizBack();return;}
  if(t.id==="w-close"){closeWizard();return;}
  if(t.id==="w-use"){wizUse();return;}
  if(t.id==="w-dl"&&S.wiz.result&&S.wiz.result.ok){downloadConfig(S.wiz.result.configuration);return;}
  if(t.id==="w-vadd"){S.wiz.m.versions.push(blankVersion());S.wizFocus="w-v"+(S.wiz.m.versions.length-1)+"-start";wizRender();return;}
  if(t.id==="w-now"){var n=new Date();S.wiz.m.conf.authorizedAt=n.getFullYear()+"-"+p2(n.getMonth()+1)+"-"+p2(n.getDate())+"T"+p2(n.getHours())+":"+p2(n.getMinutes())+":"+p2(n.getSeconds());delete S.wiz.errors["conf.authorizedAt"];S.wizFocus="w-conf-authorizedAt";wizRender();return;}
  if(t.dataset.wvdel!==undefined){S.wiz.m.versions.splice(+t.dataset.wvdel,1);if(!S.wiz.m.versions.length)S.wiz.m.versions.push(blankVersion());S.wizFocus="w-vadd";wizRender();return;}
  if(t.dataset.wadd){wizAddItem(t.dataset.wadd);return;}
  if(t.dataset.wdel){var q=t.dataset.wdel.split("|");wizDelItem(q[0],q.slice(1).join("|"));return;}
  if(t.dataset.wstep){var n2=+t.dataset.wstep;if(n2<=S.wiz.furthest&&n2!==S.wiz.step){S.wiz.step=n2;saveWiz();wizEnter();}return;}
});
/* ---- timezone combobox: search, keyboard and mouse selection ---- */
document.addEventListener("focusin",function(e){
  if(!S.wiz||!e.target||e.target.id!=="w-acc-tz")return;
  tzFilter(e.target);
});
document.addEventListener("focusout",function(e){
  var combo=e.target.closest("#w-tzcomb");
  if(combo&&!combo.contains(e.relatedTarget))tzClose(combo.querySelector("#w-acc-tz"));
});
document.addEventListener("input",function(e){
  if(!S.wiz||!e.target||e.target.id!=="w-acc-tz")return;
  tzFilter(e.target);
});
document.addEventListener("keydown",function(e){
  if(!S.wiz)return;
  var pop=document.getElementById("w-tzpop");
  if(e.target.id==="w-tzopen"&&e.key==="Escape"&&pop&&!pop.hidden){
    e.preventDefault();tzClose(document.getElementById("w-acc-tz"));return;
  }
  if(e.target.id!=="w-acc-tz")return;
  if(e.key==="Escape"){if(pop&&!pop.hidden){e.preventDefault();tzRestore(e.target);}}
  else if(e.key==="ArrowDown"){e.preventDefault();if(pop&&pop.hidden)tzFilter(e.target);tzMove(e.target,1);}
  else if(e.key==="ArrowUp"){e.preventDefault();if(pop&&pop.hidden)tzFilter(e.target);tzMove(e.target,-1);}
  else if(e.key==="Enter"){if(pop&&!pop.hidden&&tzShown.length){e.preventDefault();tzPick(e.target,tzShown[Math.max(tzActive,0)].z);}}
});
document.addEventListener("mousedown",function(e){
  if(!S.wiz)return;
  if(e.target.closest&&e.target.closest("#w-tzpop li[role=option]"))e.preventDefault();
});
document.addEventListener("click",function(e){
  if(!S.wiz)return;
  var inp=document.getElementById("w-acc-tz");if(!inp)return;
  if(e.target.closest&&e.target.closest("#w-tzpop li[role=option]")){tzPick(inp,e.target.closest("#w-tzpop li[role=option]").getAttribute("data-tz"));return;}
  if(e.target.closest&&e.target.closest("#w-tzopen")){var pop=document.getElementById("w-tzpop");if(pop.hidden)tzFilter(inp);else tzClose(inp);return;}
  if(!e.target.closest||!e.target.closest("#w-tzcomb"))tzClose(inp);
});

function endSession(){
  // Even an unusable file receives a temporary inspection handle. End Session
  // must clear that handle too, rather than only a file that reached analysis.
  var endingUploadId=S.upload&&S.upload.upload_id;clearOptionalInputs();S.pendingNew=null;S.selectorFilters={};delete S.cockpitDatasetsOpen;
  uploadGeneration++;invalidateResult();planGeneration++;updateGeneration++;wizardGeneration++;configStageGeneration++;S.cockpit=false;S.modal=null;S.updSnap=null;S.analysisMapping=null;S.analysisSetup=null;S.displayUnit='seconds';S.cockpitChosen=false;S.mappingIssues=null;S.workflowStart=false;
  try{sessionStorage.removeItem("athena.configuration");}catch(e){}
  clearDraft();S.draftNote=null;clearWiz();clearNewWizardDraft();clearStagedConfig();S.wiz=null;
  S.sampleSet=null;try{sessionStorage.removeItem(SAMPLE_CHOICE_KEY);}catch(e){}
  S.config=null;S.configSummary=null;S.staged=null;S.cfgIssues=null;S.cfgNotice=null;S.bq=null;S.answers={};S.upload=null;S.plan=null;S.updateFailed=null;S.updateBusy=false;S.busy=false;
  // Local session state has already been cleared above.  The server cleanup is
  // best-effort: an unavailable local server must not strand the operator on a
  // page that still looks like an active analysis.
  var finish=function(){go(S.shell==="sidebar"?"home":"start");};
  return api("/api/end-session",{upload_id:endingUploadId}).then(finish,finish);
}
function restoreConfig(){
  var raw=null;try{raw=sessionStorage.getItem("athena.configuration");}catch(e){}
  if(!raw||S.cfg.configuration_storage!=="session")return Promise.resolve();
  return api("/api/configuration/validate",raw,{raw:true,headers:{"Content-Type":"application/json"}}).then(function(r){
    if(r.body.ok){S.config=r.body.configuration;S.configSummary=r.body.summary;}
    else{S.cfgNotice=(r.body.issues&&r.body.issues[0]?r.body.issues[0].problem+" ":"")+"Upload it again to continue.";try{sessionStorage.removeItem("athena.configuration");}catch(e){}}
  });
}
function stageConfig(file){
  var generation=++configStageGeneration;
  busy(1);var fin=function(){setTimeout(function(){busy(-1);},0);};
  var p=stageConfig2(file,generation);p.then(fin,fin);return p;
}
var STAGED_CONFIG_KEY="athena.configuration.pending";
function clearStagedConfig(){
  S.staged=null;
  try{sessionStorage.removeItem(STAGED_CONFIG_KEY);}catch(e){}
}
function retainStagedConfig(staged){
  S.staged=staged;
  try{sessionStorage.setItem(STAGED_CONFIG_KEY,JSON.stringify(staged.configuration));}catch(e){}
}
function restoreStagedConfig(){
  var raw=null;
  try{raw=sessionStorage.getItem(STAGED_CONFIG_KEY);}catch(e){}
  if(!raw||S.shell!=="sidebar")return Promise.resolve();
  return api("/api/configuration/validate",raw,{raw:true,headers:{"Content-Type":"application/json"}}).then(function(r){
    if(!r.body.ok){clearStagedConfig();S.cfgIssues=r.body.issues;return;}
    return prepareStagedConfig(r.body);
  });
}
function prepareStagedConfig(result,generation){
  var staged={configuration:result.configuration,summary:result.summary,warnings:result.warnings,changes:[]};
  if(!S.configSummary){retainStagedConfig(staged);return Promise.resolve();}
  return api("/api/configuration/diff",{active:S.configSummary,staged:result.summary}).then(function(d){
    if(generation!==undefined&&generation!==configStageGeneration)return;
    staged.changes=d.body.lines||[];
    retainStagedConfig(staged);
  });
}
function stageConfig2(file,generation){
  S.cfgIssues=null;clearStagedConfig();
  return file.arrayBuffer().then(function(b){return api("/api/configuration/validate",b,{raw:true,headers:{"Content-Type":"application/json"}});}).then(function(r){
    if(generation!==configStageGeneration)return;
    if(!r.body.ok){S.cfgIssues=r.body.issues;render();return;}
    return prepareStagedConfig(r.body,generation).then(function(){if(generation===configStageGeneration)render();});
  });
}
function useStaged(){var staged=S.staged;if(!staged)return Promise.resolve();var unchanged=S.config&&JSON.stringify(S.config)===JSON.stringify(staged.configuration);
 clearStagedConfig();
 if(unchanged){var configOpener=S.modal?.from;S.cfgIssues=null;S.cfgNotice=null;S.modal=null;S.workflowStart=false;if(S.updSnap){var sn=S.updSnap;S.answers=sn.answers;S.analysisMapping=sn.analysisMapping;S.analysisSetup=sn.analysisSetup;S.displayUnit=sn.displayUnit||'seconds';S.cockpitChosen=sn.cockpitChosen;S.plan=sn.plan;S.result=sn.result;S.updSnap=null;}render();if(configOpener)document.getElementById(configOpener)?.focus({preventScroll:true});return Promise.resolve(S.plan);}
 if(S.updSnap){S.updSnap=null;S.updateFailed=null;S.updateBusy=false;updateGeneration++;}
 invalidateResult();S.config=staged.configuration;S.configSummary=staged.summary;S.staged=null;S.cfgIssues=null;S.cfgNotice=null;
 try{sessionStorage.setItem('athena.configuration',JSON.stringify(S.config));}catch(e){}
 // Run-local choices belong to the analysis, not to account metadata. Replan
 // them against changed inputs and keep invalid choices editable with feedback.
 S.mappingIssues=null;
 if(S.shell==='sidebar'){S.workflowStart=false;S.modal=null;S.cockpit=false;S.page='data';if(!S.bq)S.bq=S.cfg.business_questions[0].id;}
 if(S.plan||S.bq)return replan().then(function(plan){
   if(S.shell==="sidebar"&&S.page==="data"&&!S.modal&&!S.cockpit)workspaceFocus();
   return plan;
 });
 render();return Promise.resolve();}
function cardsHtml(){
  var h='<div class="cards">';
  S.cfg.business_questions.forEach(function(q){h+='<button class="card" data-bq="'+esc(q.id)+'"><strong>'+esc(q.title)+'</strong><span class="muted">'+esc(q.summary)+'</span></button>';});
  return h+'</div>';
}
function legacyConfigHtml(){
  var h='';
  h+='<h2>Account configuration</h2><p class="muted">Athena reads the contractual target, the scope and what handling time includes from a saved configuration, so you do not retype them for every run.</p>';
  if(S.cfg.profiles.length){
    h+='<div class="panel scroll"><table><thead><tr><th>Configuration</th><th>Account</th><th>Lines of Business</th><th class="n">Target</th><th>Confirmed by</th></tr></thead><tbody>'
      +S.cfg.profiles.map(function(p){return '<tr><td>'+esc(p.profile_id)+' '+esc(p.profile_version)+'</td><td>'+esc(p.account_id)+'</td><td>'+esc(p.line_of_business_ids.join(", "))+'</td><td class="n">'+(p.target_value===null||p.target_value===undefined?"—":n0(p.target_value)+" sec")+'</td><td>'+esc(p.confirmed_by)+'</td></tr>';}).join("")
      +'</tbody></table></div>';
  }else{
    h+='<div class="panel">No account configuration is saved yet. Add one and Athena will match it to your uploads.</div>';
  }
  h+='<div class="actions"><a class="btn secondary" href="/api/account-template" download>Download the blank configuration</a>'
    +'<label class="btn secondary" for="acctfile">Upload a configuration</label><input class="sr" id="acctfile" type="file" accept=".json,application/json"></div>';
  if(S.acctIssues&&S.acctIssues.length)h+=issuesHtml(S.acctIssues,false);
  return h;
}

/* ---- application shell (sidebar) ---- */
var TITLES={home:"Home",new:"New Analysis",data:"Data Workspace",insights:"Insights","full-insights":"Full-detail Insights",config:"Session Configuration",guides:"Templates & Guides"};
var DRAFT_KEY="athena.draft";
function questionTitle(){var q=S.cfg.business_questions.filter(function(x){return x.id===S.bq;})[0];return q?q.title:"";}
function pageNew(){return '<h1>New Analysis</h1><p class="muted">Pick a question to begin.</p>'+cardsHtml();}
function pageConfigDestination(){
  if(S.cfg.configuration_storage!=="session")return '<h1>Session Configuration</h1>'+legacyConfigHtml();
  return '<h1>Session Configuration</h1>'+(S.wiz?wizardHtml():configLandingHtml());
}
function homeState(){
  if(S.cfgNotice&&!S.config)return "unrestorable";
  if(S.result)return "results";
  if(S.bq)return "draft";
  if(S.config)return "configured";
  return "empty";
}
function pageHome(){
  var st=homeState(),h='<h1>Welcome to Athena</h1><p class="muted">Start a new analysis, or pick up where you left off.</p>';
  if(S.cfgNotice)h+='<div class="notice info"><b>The configuration saved for this tab was not restored.</b>'+esc(S.cfgNotice)+'</div>';
  if(S.draftNote)h+='<div class="notice info"><b>Part of your analysis was not restored.</b>'+esc(S.draftNote)+'</div>';
  if(st==="results"){
    var R=S.result;
    h+='<div class="panel"><strong>Results available for this session</strong><p style="margin:6px 0 0">'+esc(headlineText(R))+'</p><dl style="margin-top:10px"><dt>Scope</dt><dd>'+esc(R.scope.account)+' · '+esc(R.scope.lines_of_business.join(", "))+' · '+esc(R.scope.start)+' to '+esc(R.scope.end)+'</dd></dl></div>'
      +'<div class="actions"><button class="btn" id="h-view">View Insights</button><button class="btn secondary" id="h-new" data-go="new">New Analysis</button></div>';
  }else if(st==="draft"){
    var pl=S.plan||{},answered=!!(S.answers&&S.answers.goal),checked=!!(S.upload&&S.upload.ok),scoped=checked&&!!pl.complete;
    h+='<div class="panel"><strong>Analysis in progress</strong><dl style="margin-top:10px"><dt>Question</dt><dd>'+esc(questionTitle())+'</dd></dl>'
      +'<ul class="steps"><li class="'+(answered?'done':'todo')+'">'+(answered?'Questions answered':'Questions not yet answered')+'</li>'
      +'<li class="'+(checked?'done':'todo')+'">'+(checked?'File checked':'File not uploaded')+'</li>'
      +'<li class="'+(scoped?'done':'todo')+'">'+(scoped?'Scope chosen':'Scope not yet chosen')+'</li></ul></div>'
      +'<div class="actions"><button class="btn" id="h-continue">Continue analysis</button><button class="btn secondary" id="h-discard">Start over</button></div>';
  }else if(st==="configured"){
    h+='<div class="panel"><strong>Active configuration</strong>'+cfgSummaryDl(S.configSummary)+targetsTable(S.configSummary.targets)+'</div>'
      +'<div class="actions"><button class="btn" id="h-new" data-go="new">New Analysis</button><button class="btn secondary" id="h-config" data-go="config">Change the configuration</button></div>';
  }else if(st==="unrestorable"){
    h+='<div class="actions"><button class="btn" id="h-config" data-go="config">Upload a configuration</button><button class="btn secondary" id="h-new" data-go="new">New Analysis</button></div>';
  }else{
    h+='<div class="panel">No configuration is active for this session. Add one to apply your targets and scope, or start an analysis without one.</div>'
      +'<div class="actions"><button class="btn" id="h-new" data-go="new">New Analysis</button><button class="btn secondary" id="h-config" data-go="config">Add a configuration</button></div>';
  }
  return h;
}
function pageGuides(){
  var G=S.cfg.guides,h='<h1>Templates &amp; Guides</h1><p class="muted">Templates and plain explanations for the files Athena reads.</p><h2>Data templates</h2>';
  G.layouts.forEach(function(l){
    h+='<div class="panel"><strong>'+esc(l.label)+'</strong> · <a href="'+esc(l.template)+'" download>Download the template</a><div class="scroll"><table><thead><tr><th>Column</th><th>What it holds</th></tr></thead><tbody>'
      +l.columns.map(function(c){return '<tr><td>'+esc(c.name)+(c.optional?' <span class="muted">(optional)</span>':'')+'</td><td>'+esc(c.meaning)+'</td></tr>';}).join('')+'</tbody></table></div></div>';
  });
  h+='<h2>Account configuration</h2><div class="panel">'+(S.cfg.configuration_storage==="session"?'<p style="margin:0 0 10px">A configuration holds your targets, limits, scope and approval, so you do not retype them. It stays in this browser tab, and nothing is stored on the server.</p>':'')
    +'<a class="btn secondary" href="/api/account-template" download>Download the blank configuration</a><div class="scroll" style="margin-top:12px"><table><thead><tr><th>Field</th><th>What it holds</th></tr></thead><tbody>'
    +Object.keys(S.cfg.field_help).map(function(k){return '<tr><td>'+esc(k)+'</td><td>'+esc(S.cfg.field_help[k])+'</td></tr>';}).join('')+'</tbody></table></div></div>';
  h+='<h2>What happens to rows with problems</h2><div class="panel scroll"><table><thead><tr><th>What Athena finds</th><th>What happens</th><th>Why</th><th>What to do</th></tr></thead><tbody>'
    +G.problems.map(function(x){return '<tr><td>'+esc(x.problem)+'</td><td><strong>'+esc(x.kind)+'.</strong> '+esc(x.effect)+'</td><td>'+esc(x.why)+'</td><td>'+esc(x.remedy)+'</td></tr>';}).join('')+'</tbody></table></div>';
  return h;
}
/* ---- draft: kept for this tab session only. It holds identifiers and answers, never a dataset, a result or a confirmation. ---- */
function saveDraft(){try{if(!S.bq||S.draftRecovery)return;sessionStorage.setItem(DRAFT_KEY,JSON.stringify({v:4,displayUnit:S.displayUnit,bq:S.bq,answers:S.answers,analysisMapping:S.analysisMapping||null,analysisSetup:S.analysisSetup||null,upload:(S.upload&&S.upload.ok&&S.upload.restore_token)?{id:S.upload.upload_id,token:S.upload.restore_token}:null,cockpitChosen:!!S.cockpitChosen,optionalOwner:S.optionalOwner||null,optionals:optionalReferences()}));}catch(e){}}
function clearDraft(){S.draftRecovery=false;try{sessionStorage.removeItem(DRAFT_KEY);}catch(e){}}
function discardDraft(){clearOptionalInputs();S.selectorFilters={};invalidateResult();planGeneration++;abandonUpload();clearDraft();S.bq=null;S.answers={};S.plan=null;S.draftNote=null;S.analysisMapping=null;S.analysisSetup=null;S.displayUnit='seconds';S.cockpitChosen=false;S.mappingIssues=null;S.cockpit=false;render();}
function plainObject(x){return !!x&&typeof x==='object'&&!Array.isArray(x);}
function validAnswersDraft(a){if(!keysOnly(a,['goal','report_questions','scope_lines_of_business','scope_contact_types','scope_period','group_dimension','target','target_override']))return false;
 if(['goal','report_questions','scope_lines_of_business','scope_contact_types'].some(function(k){return k in a&&!validStringList(a[k]);}))return false;
 if('scope_period' in a&&(!keysOnly(a.scope_period,['start','end'])||!draftDate(a.scope_period.start)||!draftDate(a.scope_period.end)))return false;
 if('group_dimension' in a&&!['line_of_business','contact_type'].includes(a.group_dimension))return false;
 return ['target','target_override'].every(function(k){var v=a[k];return v===undefined||keysOnly(v,['value','unit','confirmed'])&&(!('value' in v)||finiteDraftNumber(v.value))&&(!('unit' in v)||['seconds','minutes',''].includes(v.unit))&&(!('confirmed' in v)||typeof v.confirmed==='boolean');});}
function validAnalysisDraft(d){return plainObject(d)&&[1,2,3,4].includes(d.v)&&(d.v===1||keysOnly(d,d.v===4?['v','bq','answers','analysisMapping','analysisSetup','upload','cockpitChosen','displayUnit','optionalOwner','optionals']:['v','bq','answers','analysisMapping','analysisSetup','upload','cockpitChosen','displayUnit']))&&S.cfg.business_questions.some(function(q){return q.id===d.bq;})&&(d.v<3||typeof d.displayUnit==='string'&&Object.prototype.hasOwnProperty.call(S.cfg.duration_units,d.displayUnit))&&validAnswersDraft(d.answers)&&(d.analysisMapping==null||validMappingDraft(d.analysisMapping))&&(d.v===1||(d.analysisSetup===null||validSetupDraft(d.analysisSetup))&&typeof d.cockpitChosen==='boolean')&&(d.upload===null||keysOnly(d.upload,['id','token'])&&typeof d.upload.id==='string'&&/^[0-9a-f]{16}$/.test(d.upload.id)&&typeof d.upload.token==='string'&&d.upload.token.length>0&&d.upload.token.length<=256)&&(d.v!==4||validOptionalDraft(d));}
function restoreDraft(){var raw=null;try{raw=sessionStorage.getItem(DRAFT_KEY);}catch(e){}if(!raw||S.shell!=="sidebar")return Promise.resolve();var d=null;try{d=JSON.parse(raw);}catch(e){}if(!validAnalysisDraft(d)){S.draftRecovery=true;S.draftNote='A saved analysis draft could not be restored. It is kept until you choose Reset saved draft.';return Promise.resolve();}
 var generation=++uploadGeneration,optionalRestoreEpoch=optionalEpoch;S.bq=d.bq;S.answers=d.answers;S.analysisMapping=d.analysisMapping||null;S.analysisSetup=d.analysisSetup||null;S.cockpitChosen=d.v>=2&&d.cockpitChosen;S.displayUnit=d.v>=3?d.displayUnit:'seconds';
 var p=Promise.resolve();if(d.upload)p=api('/api/upload/restore',{upload_id:d.upload.id,token:d.upload.token}).then(function(r){if(generation!==uploadGeneration)return;if(r.status===200)S.upload=r.body;else S.draftNote='Your file is no longer available. Upload it again to continue.';});return p.then(function(){return restoreOptionalDraft(d,optionalRestoreEpoch);}).then(function(){if(generation===uploadGeneration)return replan();});}
function pageStart(){
  var h='<h1>What would you like to understand?</h1><p class="muted">Pick a question to begin.</p>'+cardsHtml();
  if(S.cfg.configuration_storage==='session')return h+sessionConfigHtml();
  return h+legacyConfigHtml();
}

function dataConfigNotices(p){
  var h='',r=p.scope_restrictions,cs=p.configuration_status;
  if(cs&&!cs.applied)h+='<div class="notice info"><b>The active configuration is not applied.</b>'+esc(cs.text)+'</div>';
  if(r){
    var q=r.lines_of_business_not_covered||[],ct=r.contact_types_not_covered||[];
    if(q.length)h+='<div class="notice info"><b>Your saved configuration covers '+esc((r.lines_of_business_covered||[]).join(", ")||"none of these Lines of Business")+'.</b>'+esc(q.join(", "))+' in your file '+(q.length===1?'is':'are')+' left out until the configuration includes '+(q.length===1?'it':'them')+'.</div>';
    if(ct.length)h+='<div class="notice info"><b>Your configuration does not cover every contact type in your file.</b>'+esc(ct.join(", "))+' '+(ct.length===1?'is':'are')+' left out until the configuration includes '+(ct.length===1?'it':'them')+'.</div>';
  }

  return h;
}

function pageData(){
  var p=S.plan,h='<h1>'+(S.shell==="sidebar"?"Data Workspace":"Your data")+'</h1>';
  h+=phaseQs("before_upload").map(qHtml).join("");
  if(!p||!p.ready_for_upload)return h;
  h+='<h2>What to upload</h2>';
  p.dataset_requests.forEach(function(r){
    h+='<div class="panel"><strong>'+esc(r.label)+'</strong><p class="muted" style="margin:4px 0 8px">Upload a CSV in one of these layouts.</p><ul class="plain">'
      +r.accepted.map(function(g){return '<li><strong>'+esc(g.label)+'</strong>'+(r.preferred_grain===g.grain?' (preferred)':'')+' — columns: '+esc(g.columns.join(", "))+'. <a href="/templates/'+esc(g.template)+'" download>Template</a></li>';}).join("")
      +'</ul>'+(r.why?'<p class="muted" style="margin:10px 0 0">'+esc(r.why)+'</p>':'')+'</div>';
  });
  h+='<div class="drop" id="drop"><p style="margin:0 0 10px">Drop your CSV here or</p><label class="btn secondary" for="file">Choose a file</label><input class="sr" id="file" type="file" accept=".csv,text/csv"></div>';
  if(S.busy)h+='<p class="muted" role="status">'+busyLabel('Adding and checking '+(S.uploadingFile||'your file')+'\u2026')+'</p>';
  if(S.failed)h+='<div class="notice" role="alert"><b>The file could not be checked.</b>'+esc(S.failed)+'</div>';
  if(S.upload&&!S.upload.ok)h+=issuesHtml(S.upload.issues,!(S.upload.notices&&S.upload.notices.length))+setAsideHtml();
  if(S.upload&&S.upload.ok){
    var u=S.upload.summary;
    h+='<h2>What we found</h2><div class="panel"><dl><dt>File</dt><dd>'+esc(u.file)+'</dd><dt>Layout</dt><dd>'+(u.grain==="contact"?"One row per contact":"One row per agent per day")
      +'</dd><dt>Rows</dt><dd>'+n0(u.rows)+'</dd><dt>Account name</dt><dd>'+esc(u.accounts[0])+'</dd><dt>Dates</dt><dd>'+esc(u.date_min)+' to '+esc(u.date_max)
      +'</dd><dt>Agents</dt><dd>'+n0(u.agents)+'</dd><dt>Time unit</dt><dd>Seconds</dd>'
      +'<dt>Configuration</dt><dd>'+(S.upload.profile?esc(S.upload.profile.profile_id)+' '+esc(S.upload.profile.profile_version):(S.cfg.configuration_storage==="session"?(S.plan&&S.plan.configuration_status?(S.plan.configuration_status.applied?esc(activeConfigName()):"Not applied: a different account"):"None active for this session"):"None saved for this account"))+'</dd></dl></div>';
    if(S.upload.notices&&S.upload.notices.length)h+=setAsideHtml();
    else if(S.upload.exclusions)h+='<div class="notice info"><b>'+n0(S.upload.exclusions.excluded_row_count)+' rows were left out of this analysis.</b>They are listed in the evidence for this run.</div>'
      +(S.upload.manifest_url?'<div class="actions"><a class="btn secondary" href="'+esc(S.upload.manifest_url)+'" download>Download the rows to correct</a></div>':'');
    h+=dataConfigNotices(p);
    h+=phaseQs("after_upload").map(qHtml).join("");
    p.derived.forEach(function(d){h+='<p class="muted">Groups are based on '+esc(d.label==='Line of Business'?d.label:d.label.toLowerCase())+'.</p>';});
    if(p.complete){
      h+='<h2>Confirm scope and target</h2><div class="panel"><ul class="plain">'
        +'<li>Account '+esc(u.accounts[0])+', Lines of Business '+esc(p.answers.scope_lines_of_business.join(", "))+', '+esc(p.answers.scope_period.start)+' to '+esc(p.answers.scope_period.end)+'.</li>'
        +p.assumptions.map(function(x){return '<li>'+esc(x)+'</li>';}).join("")
        +'<li>Time values in the file are in seconds.</li></ul>'
        +'<label class="opt"><input type="checkbox" id="confirm"'+(S.confirmed?" checked":"")+'><span>These details are correct for this run.</span></label></div>'
        +'<div class="actions"><button class="btn" id="analyze"'+(S.confirmed?"":" disabled")+'>Show insights</button></div>';
    }
  }
  return h;
}

function lineChart(series,target,stepFn){
  var tv=stepFn?series.map(function(p){return stepFn(p.key);}).filter(function(v){return v!==null&&v!==undefined;}):(target===null?[]:[target]);
  var latest=tv.at(-1),W=640,H=240,m={l:48,r:horizontalTargetGutter(latest),t:12,b:30},vals=series.map(function(s){return s.value;}).concat(tv);
  var lo=Math.min.apply(null,vals)-20,hi=Math.max.apply(null,vals)+20;
  function x(i){return m.l+(W-m.l-m.r)*(series.length===1?.5:i/(series.length-1));}
  function y(v){return m.t+(H-m.t-m.b)*(1-(v-lo)/(hi-lo));}
  var s='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(chartMetricAxis())+' by day">';
  [lo,(lo+hi)/2,hi].forEach(function(v){s+='<line x1="'+m.l+'" x2="'+(W-m.r)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="var(--line)"/><text x="'+(m.l-6)+'" y="'+(y(v)+4)+'" text-anchor="end">'+esc(chartNumber(v))+'</text>';});
  if(stepFn){
    var segs=[],cur=[],lastIndex;series.forEach(function(p,i){var v=stepFn(p.key);if(v===null||v===undefined){if(cur.length)segs.push(cur);cur=[];}else{cur.push(x(i)+','+y(v));lastIndex=i;}});if(cur.length)segs.push(cur);
    segs.forEach(function(g){s+='<polyline fill="none" stroke="var(--accent)" stroke-dasharray="5 4" points="'+g.join(' ')+'"/>';});
    if(Number.isFinite(latest))s+=horizontalTargetTag(latest,x(lastIndex),y(latest),W-m.r);
  }else if(Number.isFinite(target))s+='<line x1="'+m.l+'" x2="'+(W-m.r)+'" y1="'+y(target)+'" y2="'+y(target)+'" stroke="var(--accent)" stroke-dasharray="5 4"/>'+horizontalTargetTag(target,W-m.r,y(target),W-m.r);
  s+='<polyline fill="none" stroke="var(--ink)" stroke-width="2" points="'+series.map(function(p,i){return x(i)+','+y(p.value);}).join(' ')+'"/>';
  series.forEach(function(p,i){s+='<circle cx="'+x(i)+'" cy="'+y(p.value)+'" r="3.5" fill="var(--ink)"><title>'+esc(p.key)+': '+durationNumber(p.value,false)+' '+durationUnitSymbol()+'</title></circle>';if(i%2===0||series.length<6)s+='<text x="'+x(i)+'" y="'+(H-8)+'" text-anchor="middle">'+esc(p.key.slice(5))+'</text>';});
  return s+'</svg>';
}
function comparisonBarScale(values,reference,zeroBaseline=false){
  var lowest=Math.min.apply(null,values),start=zeroBaseline?Math.min(0,lowest):lowest-Math.abs(lowest)*0.15;
  var highest=Math.max.apply(null,values),span=(Number.isFinite(reference)?Math.max(highest,reference):highest)-start;
  return {start:start,share:function(value){return span?(value-start)/span:0;}};
}
function comparisonBars(rows, format, scaleFormat, label, zeroBaseline=false){
  if(!rows.length)return '';
  var scale=comparisonBarScale(rows.map(function(row){return row.value;}),null,zeroBaseline);
  return '<p class="muted">Bars start at '+esc(scaleFormat(scale.start))+'.</p><div class="bars" role="group" aria-label="'+esc(label)+'">'+rows.map(function(row){
    return '<div class="barrow"><span>'+esc(row.key)+'</span><i aria-hidden="true" style="width:'+scale.share(row.value)*100+'%"></i><span>'+esc(format(row))+'</span></div>';
  }).join("")+'</div>';
}
function barChart(groups,target){
  if(!groups.length)return '';
  var W=640,rowH=38,H=groups.length*rowH+14,l=110,hasTarget=Number.isFinite(target);
  var scale=comparisonBarScale(groups.map(function(g){return g.value;}),target);
  function w(v){return (W-l-60)*scale.share(v)/1.1;}
  var s='<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(chartMetricAxis())+' by group">';
  groups.forEach(function(g,i){var y=i*rowH+8;s+='<text x="'+(l-8)+'" y="'+(y+19)+'" text-anchor="end">'+esc(g.key)+'</text><rect x="'+l+'" y="'+y+'" width="'+w(g.value)+'" height="26" rx="4" fill="var(--bar)"><title>'+esc(g.key+' · '+fcValue(g.value))+'</title></rect><text x="'+(l+w(g.value)+8)+'" y="'+(y+19)+'">'+esc(chartNumber(g.value))+'</text>';});
  if(hasTarget&&target>=scale.start)s+='<line x1="'+(l+w(target))+'" x2="'+(l+w(target))+'" y1="0" y2="'+H+'" stroke="var(--accent)" stroke-dasharray="5 4"><title>'+esc('Target '+fcValue(target))+'</title></line>';
  var note=hasTarget&&target<scale.start?' The '+fcValue(target)+' target is below this scale.':'';
  return '<p class="muted">Bars start at '+fcValue(scale.start)+'.'+note+'</p>'+s+'</svg>';
}
function gapText(g){if(g===null)return "";return g===0?"on target":durationNumber(Math.abs(g),false)+" "+durationUnitSymbol()+" "+(g>0?"above":"below")+" target";}
function gapCls(g){return g===null?"":g>0.05?"over":g<-0.05?"under":"";}
function limits(view){if(S.shell==="sidebar")return '';var r=S.result.restrictions.filter(function(x){return x.view===view;});return r.length?'<h2>Limits of this view</h2>'+r.map(function(x){return '<p class="muted">'+esc(x.text)+'</p>';}).join(""):"";}

function resultText(p){if(p.target_met===null||p.target===null||p.target===undefined)return "—";return p.target_met?"Meets":"Misses by "+durationNumber(Math.abs(p.gap),false)+" "+durationUnitSymbol()+"";}
function limitText(p){var sp=p.specification;if(sp.conforms===null)return "—";return sp.conforms?"Within":(sp.above_upper?"Above upper limit":"Below lower limit");}
function periodLabel(p){return esc(p.first_date)+(p.last_date!==p.first_date?' to '+esc(p.last_date):'');}
function headlineText(R){
  var A=R.target_assessment,t=R.target_value,x=''+ML()+' is '+durationNumber(R.value,false)+' '+durationUnitSymbol()+'';
  if(A){
    if(A.status==="published"){
      if(A.overall&&A.overall.classified&&A.overall.target!==null&&A.overall.target!==undefined&&A.overall.target_met!==null)
        x+=A.overall.target_met?', which meets the '+durationNumber(A.overall.target,true)+' '+durationUnitSymbol()+' target':', which misses the '+durationNumber(A.overall.target,true)+' '+durationUnitSymbol()+' target by '+durationNumber(Math.abs(A.overall.gap),false)+' '+durationUnitSymbol()+'';
      else if(A.multiple_targets)x+='. The target changed during this period, so each period is compared with its own target';
    }
  }else if(R.gap!==null&&R.target_kind==="entered")x+=', '+(R.gap===0?"on target":durationNumber(Math.abs(R.gap),false)+' '+durationUnitSymbol()+' '+(R.gap>0?"above":"below")+' the '+durationNumber(t,true)+' '+durationUnitSymbol()+' target');
  return x+'.';
}
function targetSectionHtml(R){
  var A=R.target_assessment;if(!A)return "";
  if(S.shell==="sidebar"&&A.status==="published"){
    var periods=A.periods,hasTarget=periods.some(function(p){return p.target!==null&&p.target!==undefined;}),hasLower=periods.some(function(p){return p.specification.lower!==null;}),hasUpper=periods.some(function(p){return p.specification.upper!==null;});
    if(!hasTarget&&!hasLower&&!hasUpper)return '';
    var h='<h2>Performance requirements</h2><div class="scroll"><table><thead><tr><th>Period</th><th>'+gCountLabel()+'</th><th>'+ML()+' ('+durationUnitSymbol()+')</th>'+(hasTarget?'<th>Target ('+durationUnitSymbol()+')</th><th>Target result</th>':'')+(hasLower?'<th>Lower limit ('+durationUnitSymbol()+')</th>':'')+(hasUpper?'<th>Upper limit ('+durationUnitSymbol()+')</th>':'')+(hasLower||hasUpper?'<th>Limit result</th>':'')+'</tr></thead><tbody>';
    h+=periods.map(function(p){return '<tr><td>'+periodLabel(p)+'</td><td>'+n0(p.count)+'</td><td>'+durationNumber(p.value,false)+'</td>'+(hasTarget?'<td>'+num(p.target)+'</td><td>'+esc(resultText(p))+'</td>':'')+(hasLower?'<td>'+num(p.specification.lower)+'</td>':'')+(hasUpper?'<td>'+num(p.specification.upper)+'</td>':'')+(hasLower||hasUpper?'<td>'+esc(limitText(p))+'</td>':'')+'</tr>';}).join('')+'</tbody></table></div>';
    if(A.overall&&A.overall.note)h+='<p>'+esc(A.overall.note)+'</p>';
    return h;
  }
  if(A.status!=="published"){var parts=A.reason.split(". ");return '<div class="notice info"><b>'+esc(parts[0])+'.</b>'+esc(parts.slice(1).join(". "))+'</div>';}
  var h='<h2>Against your targets</h2><div class="scroll"><table><thead><tr><th>Period</th><th class="n">Contacts</th><th class="n">Average ('+durationUnitSymbol()+')</th><th class="n">Target ('+durationUnitSymbol()+')</th><th>Target result</th><th class="n">Lower limit ('+durationUnitSymbol()+')</th><th class="n">Upper limit ('+durationUnitSymbol()+')</th><th>Limit result</th></tr></thead><tbody>'
   +A.periods.map(function(p){return '<tr><td class="nw">'+periodLabel(p)+(p.has_target?'':' (no target)')+'</td><td class="n">'+n0(p.count)+'</td><td class="n">'+durationNumber(p.value,false)+'</td><td class="n">'+num(p.target)+'</td><td class="nw '+(p.target_met===false?'over':p.target_met?'under':'')+'">'+esc(resultText(p))+'</td><td class="n">'+num(p.specification.lower)+'</td><td class="n">'+num(p.specification.upper)+'</td><td class="nw '+(p.specification.conforms===false?'over':p.specification.conforms?'under':'')+'">'+esc(limitText(p))+'</td></tr>';}).join("")
   +'</tbody></table></div>';
  if(A.overall&&A.overall.note)h+='<p class="muted">'+esc(A.overall.note)+'</p>';
  h+='<p class="muted">Meeting the target and staying within a specification limit are separate results.</p>';
  A.limitations.forEach(function(l){h+='<p class="muted">'+esc(l.replace('Dates are worked out in UTC until account-local business dates are applied.','Dates use UTC.'))+'</p>';});
  return h;
}
function conditionalHtml(R){
  if(!R.conditional)return "";
  return '<div class="panel" style="border-style:dashed"><strong>'+esc(R.conditional.label)+'</strong><p style="margin:6px 0 0">With a what-if target of '+durationNumber(R.conditional.target_value,true)+' '+durationUnitSymbol()+', the average of '+durationNumber(R.value,false)+' '+durationUnitSymbol()+' is '+gapText(R.conditional.gap)+'. Your official targets are unchanged.</p></div>';
}
function targetFor(R){
  var A=R.target_assessment;if(!A||A.status!=="published")return null;
  return function(d){for(var i=0;i<A.periods.length;i++){var p=A.periods[i];if(p.has_target&&p.effective_start<=d&&(!p.effective_end||d<p.effective_end))return p.target;}return null;};
}
function targetEvidenceHtml(R){
  var A=R.target_assessment,h='';
  if(S.shell==="sidebar"&&A&&A.status==="published"&&!A.periods.some(function(p){return p.has_target||p.specification.lower!==null||p.specification.upper!==null;}))return '';
  if(R.target_kind==="conditional_override")h+='<h3>What-if target</h3><p>'+durationNumber(R.target_value,true)+' '+durationUnitSymbol()+', entered for this session. It is not official target compliance, and your approved targets are unchanged.</p>';
  if(!A)return h;
  h+='<h3>Targets and limits applied</h3>';
  if(A.status!=="published")return h+'<p>'+esc(A.reason)+'</p>';
  h+='<ul class="plain">'+A.periods.map(function(p){var parts=['average '+durationNumber(p.value,false)+' '+durationUnitSymbol()+''];if(p.has_target)parts.push('target '+durationNumber(p.target,true)+' '+durationUnitSymbol()+', '+esc(resultText(p).toLowerCase()));if(p.specification.lower!==null)parts.push('lower limit '+n0(p.specification.lower)+' '+durationUnitSymbol()+'');if(p.specification.upper!==null)parts.push('upper limit '+n0(p.specification.upper)+' '+durationUnitSymbol()+'');if(p.specification.lower!==null||p.specification.upper!==null)parts.push(esc(limitText(p).toLowerCase()));return '<li>'+periodLabel(p)+': '+parts.join('; ')+'.</li>';}).join("")+'</ul>';
  A.limitations.forEach(function(l){h+='<p class="muted">'+esc(l.replace('Dates are worked out in UTC until account-local business dates are applied.','Dates use UTC.'))+'</p>';});
  var ev=R.evidence&&R.evidence[0]&&R.evidence[0].numerical_outputs.configuration_provenance;
  if(R.target_mapping_source==="analysis_setup")h+='<p class="muted">Target mapping supplied during this analysis setup.</p>';
  if(R.configuration&&ev)h+='<p class="muted">Account definitions and coverage: configuration '+esc(R.configuration.configuration_id)+' '+esc(R.configuration.configuration_version)+(R.configuration.confirmed_by?', confirmed by '+esc(R.configuration.confirmed_by):'')+'. Built from '+ev.inputs.map(function(i){return esc(i.kind.replace(/_/g," "))+' ('+esc(i.sha256.slice(0,12))+')';}).join(", ")+'; '+ev.transformations.length+' recorded transformation'+(ev.transformations.length===1?'':'s')+'.</p>';
  return h;
}

function pageInsights(){
  var R=S.result,sc=R.scope,t=R.target_value;
  var h='<h1>'+ML()+'</h1><p class="muted">'+esc(sc.account)+' · '+esc(sc.lines_of_business.join(", "))+' · '+esc(sc.start)+' to '+esc(sc.end)+'</p>';
  if(R.value===null)return h+'<p class="notice" role="alert"><b>No average to show.</b>There are no handled contacts in this selection, so '+ml()+' cannot be calculated.</p><div class="actions"><button class="btn secondary" id="change">Change selection</button></div>';
  h+='<p class="headline">'+headlineText(R)+'</p>';
  h+='<div class="actions"><button class="btn secondary" id="show-evidence">How this was calculated</button><button class="btn secondary" id="show-data">About the data</button><button class="btn secondary" id="change">Change selection</button></div>';
  if(R.population_statement){if(R.population_statement.partial)h+='<div class="notice info"><b>Based on the eligible records.</b>'+esc(R.population_statement.text)+'</div>';}
  else if(R.exclusions)h+='<div class="notice info"><b>'+n0(R.exclusions.excluded_row_count)+' rows were left out of this analysis.</b>Their reasons are in the calculation details.</div>';
  var tabs=[["overview","Overview"]];if(R.views.indexOf("group")!==-1&&R.by_group)tabs.push(["group","By group"]);if(R.views.indexOf("time")!==-1)tabs.push(["time","Over time"]);
  if(!tabs.some(function(x){return x[0]===S.view;}))S.view="overview";
  h+='<div role="tablist" aria-label="Views">'+tabs.map(function(x){return '<button role="tab" data-view="'+x[0]+'" aria-selected="'+(S.view===x[0])+'">'+x[1]+'</button>';}).join("")+'</div><div role="tabpanel">';
  if(S.view==="overview"){
    h+='<div class="kpis"><div class="kpi"><b>'+durationNumber(R.value,false)+' '+durationUnitSymbol()+'</b><span>'+ML()+'</span></div>'
      +(R.target_kind==="entered"&&t!==null?'<div class="kpi"><b>'+durationNumber(t,true)+' '+durationUnitSymbol()+'</b><span>Target</span></div><div class="kpi"><b class="'+gapCls(R.gap)+'">'+(R.gap>0?"+":"")+durationNumber(R.gap,false)+' '+durationUnitSymbol()+'</b><span>Gap to target</span></div>':'')
      +((R.target_assessment&&R.target_assessment.status==="published"&&R.target_assessment.overall&&R.target_assessment.overall.classified&&R.target_assessment.overall.target!==null&&R.target_assessment.overall.target!==undefined)?'<div class="kpi"><b>'+durationNumber(R.target_assessment.overall.target,true)+' '+durationUnitSymbol()+'</b><span>Target</span></div><div class="kpi"><b class="'+(R.target_assessment.overall.target_met?"under":"over")+'">'+(R.target_assessment.overall.gap>0?"+":"")+durationNumber(R.target_assessment.overall.gap,false)+' '+durationUnitSymbol()+'</b><span>Gap to target</span></div>':'')
      +'<div class="kpi"><b>'+n0(R.count)+'</b><span>Handled contacts</span></div></div>'+targetSectionHtml(R)+conditionalHtml(R)+limits("overview");
  }else if(S.view==="group"){
    var g=R.by_group.slice().filter(function(x){return x.value!==null;}).sort(function(a,b){return b.value-a.value;});
    var GA=R.group_assessments?R.group_assessments:null;
    var gaOf=function(k){return GA?GA.filter(function(x){return x.key===k;})[0]:null;};
    var gaCell=function(k){var a=gaOf(k);if(!a)return '—';if(a.status==="no_target_applies")return 'No target applies';if(a.status!=="published")return esc(a.reason.split(". ")[0]);return a.periods.map(function(p){return esc(resultText(p))+(p.has_target?' ('+num(p.target)+' '+durationUnitSymbol()+''+(a.multiple_targets?' from '+esc(p.first_date):'')+')':'');}).join('; ');};
    h+=barChart(g,t)+'<div class="scroll"><table><thead><tr><th>'+esc(sc.group_by==="line_of_business"?"Line of Business":"Contact type")+'</th><th class="n">Average ('+durationUnitSymbol()+')</th><th class="n">Contacts</th>'+(t!==null?'<th class="n">'+(R.target_kind==="conditional_override"?"Versus what-if target":"Versus target")+'</th>':'')+(GA?'<th>Target that applies</th>':'')+'</tr></thead><tbody>'
      +g.map(function(r){return '<tr><td>'+esc(r.key)+'</td><td class="n">'+durationNumber(r.value,false)+'</td><td class="n">'+n0(r.count)+'</td>'+(t!==null?'<td class="n '+gapCls(r.gap)+'">'+gapText(r.gap)+'</td>':'')+(GA?'<td>'+gaCell(r.key)+'</td>':'')+'</tr>';}).join("")+'</tbody></table></div>'+(GA?'<p class="muted">A target applies to a group only when your configuration names that group.</p>':'')+limits("group");
  }else{
    h+=lineChart(R.by_day.filter(function(x){return x.value!==null;}),R.target_kind==="entered"||R.target_kind==="conditional_override"?t:null,targetFor(R))+limits("time");
  }
  return h+'</div>';
}

function evidenceHtml(){
  var R=S.result,sc=R.scope,w=R.weighting_proof;
  var h='<h2>How this was calculated</h2><dl><dt>Calculation</dt><dd>'+(metricKind()==='seconds'?durationNumber(R.total,true)+' '+durationUnitSymbol()+' ÷ '+n0(R.count)+' contacts = '+durationNumber(R.value,false)+' '+durationUnitSymbol():esc(calcText(R)))+'</dd>'
   +'<dt>Scope</dt><dd>'+esc(sc.account)+' · '+esc(sc.lines_of_business.join(", "))+'</dd><dt>Period</dt><dd>'+esc(sc.start)+' to '+esc(sc.end)+'</dd>'
   +(R.target_kind==="entered"&&R.target_value!==null?'<dt>Target</dt><dd>'+durationNumber(R.target_value,true)+' '+durationUnitSymbol()+''+(R.profile?' from '+esc(R.profile.profile_id)+' '+esc(R.profile.profile_version):'')+'</dd>':'')+'</dl>'+targetEvidenceHtml(R)+scopedTargetsHtml(R);
  if(R.population_statement)h+='<h3>Contacts used</h3><p>'+esc(R.population_statement.text)+'</p>';
  if(!w&&R.weighting_proof_unavailable)h+='<h3>Comparison with an average of agent averages</h3><p>'+esc(R.weighting_proof_unavailable.reason)+'</p>';
  if(w){
    h+='<h3>Why this differs from an average of agent averages</h3><div class="scroll"><table><thead><tr><th></th><th>'+esc(w.contact_weighted.label)+'</th><th>'+esc(w.unweighted_agent_mean.label)+'</th></tr></thead><tbody>'
     +'<tr><td class="muted">Result</td><td><strong>'+durationNumber(w.contact_weighted.value,false)+' '+durationUnitSymbol()+'</strong></td><td>'+durationNumber(w.unweighted_agent_mean.value,false)+' '+durationUnitSymbol()+'</td></tr>'
     +'<tr><td class="muted">How</td><td>'+esc(weightingFormula(false))+'</td><td>'+esc(weightingFormula(true))+'</td></tr>'
     +'<tr><td class="muted">Figures</td><td>'+durationNumber(w.contact_weighted.total_handling_seconds,true)+' '+durationUnitSymbol()+' ÷ '+n0(w.contact_weighted.handled_contacts)+'</td><td>'+n0(w.unweighted_agent_mean.agents)+' agent averages</td></tr>'
     +'<tr><td class="muted">What it weighs</td><td>Every contact handled</td><td>Every agent, whatever their volume</td></tr></tbody></table></div>'
     +'<p>'+esc(weightingNarrative(w))+'</p>';
    var top=w.agents.slice(0,8).map(function(a){return {key:a.agent_id,value:a.count,metric:a.value};});
    h+='<h3>Where the contacts went</h3>'+(S.shell==="sidebar"?'':'')+comparisonBars(top,function(a){return n0(a.value)+' · '+fcValue(a.metric);},
      function(v){return v.toLocaleString('en-US',{maximumFractionDigits:2})+' contacts';},"Contact volume by agent")
     +(w.agents.length>top.length?'<p class="muted">Showing the '+top.length+' highest-volume agents of '+n0(w.agents.length)+'.</p>':'');
  }
  var dq=R.data_quality;
  if(dq&&dq.reconciliation){
    var rc=dq.reconciliation;
    h+='<h3>Every row in the file</h3>'+(S.shell==="sidebar"?dsTiles({counts:{source:rc.source_rows,invalid:rc.quarantined,
      identical:rc.collapsed_copies,held:rc.held,valid:rc.canonical_valid}},true):
      '<dl><dt>In the file</dt><dd>'+n0(rc.source_rows)+'</dd><dt>Counted</dt><dd>'+n0(rc.canonical_valid)+'</dd>'
      +'<dt>Repeats counted once</dt><dd>'+n0(rc.collapsed_copies)+'</dd><dt>Set aside as invalid</dt><dd>'+n0(rc.quarantined)+'</dd><dt>Held for a conflict</dt><dd>'+n0(rc.held)+'</dd></dl>');
    if(dq.notices.length)h+='<div class="scroll"><table><thead><tr><th>What happened</th><th class="n">Rows</th></tr></thead><tbody>'
      +dq.notices.map(function(n){return '<tr><td>'+esc(n.problem)+' '+esc(n.effect)+'</td><td class="n">'+n0(n.row_count)+'</td></tr>';}).join("")+'</tbody></table></div>';
    if(dq.groups.length)h+='<p class="muted">'+n0(dq.groups.length)+' group'+(dq.groups.length===1?'':'s')+' of records share an identifier; each is listed in the downloadable file.</p>';
    if(dq.manifest_url)h+='<div class="actions"><a class="btn secondary" href="'+esc(dq.manifest_url)+'" download>Download the rows to correct</a></div>';
  }else if(R.exclusions&&R.exclusions.entries[0]&&R.exclusions.entries[0].problem){
    h+='<h3>Rows left out</h3><div class="scroll"><table><thead><tr><th>Reason</th><th class="n">Rows</th></tr></thead><tbody>'
     +R.exclusions.entries.map(function(e){return '<tr><td>'+esc(e.problem)+' '+esc(e.remedy)+'</td><td class="n">'+n0(e.row_count)+'</td></tr>';}).join("")
     +'</tbody></table></div>'+(S.upload&&S.upload.manifest_url?'<div class="actions"><a class="btn secondary" href="'+esc(S.upload.manifest_url)+'" download>Download the rows to correct</a></div>':'');
  }
  return h;
}
function dataHtml(){
  var u=S.result.summary;
  return '<h2>About the data</h2><dl><dt>File</dt><dd>'+esc(u.file)+'</dd><dt>Rows</dt><dd>'+n0(u.rows)+'</dd><dt>Layout</dt><dd>'+(u.grain==="contact"?"One row per contact":"One row per agent per day")
   +'</dd><dt>Agents</dt><dd>'+n0(u.agents)+'</dd><dt>Time unit</dt><dd>Seconds</dd>'
   +(u.longest_contact_seconds!==null?'<dt>Longest contact</dt><dd>'+n0(u.longest_contact_seconds)+' sec, included in all figures</dd>':'')
   +(u.eligible_records!==undefined?'<dt>Records used</dt><dd>'+n0(u.eligible_records)+' of '+n0(u.rows)+'</dd>':'')
   +'<dt>Missing values</dt><dd>None estimated or filled in</dd><dt>File fingerprint</dt><dd>'+esc(u.fingerprint)+'</dd></dl>';
}

function render(){
  if(S.shell==="sidebar"){renderShell();return;}
  ["start","data","insights"].forEach(function(p){var b=document.getElementById("n-"+p);b.removeAttribute("aria-current");if(S.page===p)b.setAttribute("aria-current","page");
    b.disabled=(p==="data"&&!S.bq)||(p==="insights"&&!S.result);});
  main.innerHTML=S.page==="start"?pageStart():S.page==="data"?pageData():pageInsights();
}
/* ---- carried helpers (report data, preview record, source states) ---- */
var XSTATE={calc:["calculated","Calculated from your data"],na:["unavailable","Planned analytics · not calculated"]};
function xR(){return S.result||(S.updSnap&&S.updSnap.result)||null;}
function withR(R,fn){var s=S.result;S.result=R;try{return fn();}finally{S.result=s;}}
function xb(label,state){S.xblocks.push([label,state]);return ' data-source="'+XSTATE[state][0]+'"';}
function xH(h){return h.replace(/<h2>/g,"<h3>").replace(/<\/h2>/g,"</h3>");}
function xPanel(R,view){return withR(R,function(){var sv=S.view;S.view=view;try{var d=document.createElement("div");d.innerHTML=pageInsights();var p=d.querySelector("[role=tabpanel]");return p?xH(p.innerHTML):"";}finally{S.view=sv;}});}
function xGroups(R){return (R.by_group||[]).filter(function(g){return g.value!==null;}).slice().sort(function(a,b){return b.value-a.value;});}
function xHasTarget(R){var A=R.target_assessment;if(A&&A.status==="published"&&A.overall&&A.overall.classified&&A.overall.target!==null&&A.overall.target!==undefined)return A.overall.target;if(!A&&R.target_kind==="entered"&&R.target_value!==null)return R.target_value;return null;}
function xTitle(R){
  var A=R.target_assessment;
  if(A&&A.status==="published"){
    if(A.overall&&A.overall.classified&&A.overall.target!==null&&A.overall.target!==undefined&&A.overall.target_met!==null)
      return A.overall.target_met?""+ML()+" meets the account target.":(A.overall.gap>0?""+ML()+" is above the account target.":""+ML()+" is below the account target.");
    if(A.multiple_targets)return "The account target changed during this period.";
  }else if(!A&&R.gap!==null&&R.target_kind==="entered"){
    var g=R.gap;return g===0?""+ML()+" is on the account target.":(g>0?""+ML()+" is above the account target.":""+ML()+" is below the account target.");
  }
  return ""+ML()+" is "+durationNumber(R.value,false)+" "+durationUnitName(false)+".";
}
function xFindings(R){
  var f=[],A=R.target_assessment,gs=xGroups(R),views=R.views||[];
  if(A&&A.status==="published"){
    if(A.overall&&A.overall.classified&&A.overall.target!==null&&A.overall.target!==undefined&&A.overall.target_met!==null)
      f.push({h:""+ML()+" "+(A.overall.target_met?"meets":"misses")+" the target.",p:"The average is "+durationNumber(R.value,false)+" "+durationUnitSymbol()+" against a "+durationNumber(A.overall.target,true)+" "+durationUnitSymbol()+" target"+(A.overall.target_met?".":", a gap of "+durationNumber(Math.abs(A.overall.gap),false)+" "+durationUnitSymbol()+".")});
    else if(A.multiple_targets)f.push({h:"The target changed during this period.",p:"Each period is compared with its own target. The periods are listed under Against your targets in chapter 01."});
    var ps=A.periods.filter(function(p){return p.specification&&p.specification.conforms!==null;});
    if(ps.length){var out=ps.filter(function(p){return !p.specification.conforms;}).length;f.push({h:out?"Some periods are outside the specification limits.":"Every period is within the specification limits.",p:out?(out+" of "+ps.length+" period"+(ps.length===1?"":"s")+" fall outside the limits. Meeting the target and staying within limits are separate results."):("All "+ps.length+" period"+(ps.length===1?"":"s")+" with limits are within them. Meeting the target is a separate result.")});}
  }else if(!A&&R.target_kind==="entered"&&R.gap!==null){
    f.push({h:""+ML()+" is "+(R.gap===0?"on":durationNumber(Math.abs(R.gap),false)+" "+durationUnitSymbol()+" "+(R.gap>0?"above":"below"))+" the "+durationNumber(R.target_value,true)+" "+durationUnitSymbol()+" target.",p:"The average is "+durationNumber(R.value,false)+" "+durationUnitSymbol()+" across "+n0(R.count)+" handled contacts. The target is the one entered for this session."});
  }
  if(gs.length>=2){var hi=gs[0],lo=gs[gs.length-1];f.push({h:hi.key+" has the highest "+ml()+".",p:hi.key+" averages "+durationNumber(hi.value,false)+" "+durationUnitSymbol()+" per contact, against "+durationNumber(lo.value,false)+" "+durationUnitSymbol()+" for "+lo.key+"."+(R.target_value!==null&&gapText(hi.gap)?" "+hi.key+" is "+gapText(hi.gap)+".":"")});}
  if(views.indexOf("time")!==-1){var days=(R.by_day||[]).filter(function(d){return d.value!==null;});if(days.length>=7){var mx=days.reduce(function(a,b){return b.value>a.value?b:a;});f.push({h:"Highest day: "+mx.key+".",p:""+ML()+" was "+durationNumber(mx.value,false)+" "+durationUnitSymbol()+" across "+n0(mx.count)+" contacts. This is a description of the day, not a test of whether it is unusual."});}}
  if(R.population_statement&&R.population_statement.partial)f.push({h:"Based on the eligible records.",p:R.population_statement.text});
  else if(R.exclusions&&R.exclusions.excluded_row_count)f.push({h:n0(R.exclusions.excluded_row_count)+" rows were left out.",p:"Their reasons are in the technical evidence."});
  return f;
}
function xSourceTable(){
  var rows=S.xblocks.map(function(b){return '<tr><td>'+esc(b[0])+'</td><td>'+esc(XSTATE[b[1]][1])+'</td></tr>';}).join("");
  return '<h3>Source of each part of this report</h3><div class="scroll"><table><thead><tr><th>Part</th><th>Source</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
}
function xEvidence(){return '<p class="muted">Display: '+esc(durationUnitName())+'.'+(metricKind()==='seconds'?' API numerical evidence remains in canonical seconds.':'')+'</p>'+withR(xR(),function(){return xH(evidenceHtml());})+xSourceTable();}
function xData(){return withR(xR(),function(){return dataHtml();});}
function xCloseDrawer(){var from=S.drawerFrom;closeDrawer();S.drawerFrom=null;if(from&&document.contains(from))from.focus();}
function xFaq(items){return '<div class="x-faq"><h3>Questions you may have</h3>'+items.map(function(q){return '<details open><summary>'+esc(q[0])+'</summary><p>'+esc(q[1])+'</p></details>';}).join("")+'</div>';}
function xUnavail(text){return '<div class="x-card x-unavail" role="note"><span class="g-kpi-badge g-neutral">Planned · Not calculated</span><h3>Pending analytics</h3><p>'+esc(text)+'</p></div>';}
/* ===== Athena executive MVP: Gemini 01.05 shell (sidebar mode) ===== */
/* Owner-supplied light/dark logo assets. */
function gLogo(c){return '<span class="g-logo '+c+'" aria-hidden="true"><picture><source media="(prefers-color-scheme: dark)" srcset="./assets/athena-dark-02.svg"><img src="./assets/athena-light-02.svg" alt="" style="width:100%;height:100%;object-fit:contain"></picture></span>';}
function gIcon(d,w,extra){return '<svg width="'+(w||18)+'" height="'+(w||18)+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="'+d+'"/>'+(extra||'')+'</svg>';}
function gChevron(direction,size){return gIcon(direction<0?'m15 6-6 6 6 6':'m9 6 6 6-6 6',size);}
const RETURN_TO_SLIDE_ICON='m9 6-5 5 5 5M4 11h11a5 5 0 0 1 0 10h-2';
var GI={
 home:"M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6",
 data:"M4 7v10c0 2 1 3 3 3h10c2 0 3-1 3-3V7M4 7c0-2 1-3 3-3h10c2 0 3 1 3 3M4 7h16m-7 4v6m-3-3h6",
 insights:"M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z",
 settings:"M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z",
 plus:"M12 4v16m8-8H4",up:"M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12",dl:"M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4",
 cloud:"M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12",list:"M4 6h16M4 12h16M4 18h7"};
S.displayUnit='seconds';S.cockpit=false;S.modal=null;S.grain=null;S.updSnap=null;S.modalFresh=false;S.analysisMapping=null;S.analysisSetup=null;S.displayUnit='seconds';S.cockpitChosen=false;S.mappingIssues=null;S.workflowStart=false;
function gRoute(p){
 if(p==="cockpit"){S.page="home";S.modal=null;S.cockpit=true;render();window.scrollTo(0,0);(document.getElementById('g-ck-h')||main).focus({preventScroll:true});return true;}
  if(p==="full-insights"&&!canOpenFullInsights())return true;
  if(p==="new"){gStartAnalysis();return true;}
  if(p==="config"){gOpenSettings("wizard");return true;}
  if(p==="guides"){gOpenSettings("guides");return true;}
  if(p==="data"&&!S.config){S.workflowStart=true;gOpenSettings("wizard");return true;}
  return false;
}
function gStartAnalysis(opener){
  if(S.pendingNew)return;
  var model=S.newWizDraft?wJ(S.newWizDraft.m):blankModel();
  S.pendingNew={wizDraft:S.wizDraft,workflowStart:S.workflowStart,initial:JSON.stringify(model)};
  S.workflowStart=true;
  if(!S.modal)gOpenSettings('wizard',opener);
  openWizard(model,1);
}
function closeNewDraft(){
  var old=S.pendingNew,from=S.modal?.from;
  saveWiz();wizardGeneration++;stageOther=false;
  S.newWizDraft=readNewWizardDraft();S.wiz=null;S.wizDraft=old.wizDraft;S.workflowStart=old.workflowStart;S.pendingNew=null;S.modal=null;
  render();(document.getElementById(from)||main).focus({preventScroll:true});
}
function commitNew(){if(!S.pendingNew)return;S.pendingNew=null;delete S.cockpitDatasetsOpen;S.selectorFilters={};clearOptionalInputs();invalidateResult();planGeneration++;updateGeneration++;S.updSnap=null;abandonUpload();S.answers={};S.plan=null;S.analysisMapping=null;S.analysisSetup=null;S.displayUnit='seconds';S.cockpitChosen=false;S.mappingIssues=null;S.bq=S.cfg.business_questions[0].id;clearDraft();}
function beginModification(page){if(!S.updSnap)S.updSnap={answers:wJ(S.answers||{}),analysisSetup:S.analysisSetup?wJ(S.analysisSetup):null,displayUnit:S.displayUnit,cockpitChosen:!!S.cockpitChosen,analysisMapping:S.analysisMapping?wJ(S.analysisMapping):null,plan:S.plan,result:S.result,confirmed:S.confirmed};S.modal=null;S.cockpit=page==='cockpit';S.page=page==='cockpit'?'home':'data';render();}
function cancelModification(){var sn=S.updSnap;if(!sn)return;invalidateResult();planGeneration++;updateGeneration++;S.answers=sn.answers;S.analysisSetup=sn.analysisSetup;S.displayUnit=sn.displayUnit||'seconds';S.analysisMapping=sn.analysisMapping;S.cockpitChosen=sn.cockpitChosen;S.plan=sn.plan;S.result=sn.result;S.confirmed=sn.confirmed;S.updSnap=null;S.mappingIssues=null;S.failed=null;go(S.result?'insights':'data');}
function modificationButton(kind){return '<button type="button" class="g-modify-icon" data-modify="'+kind+'" aria-label="'+(kind==='data'?'Change analyzed datasets':'Change analysis scope')+'" title="'+(kind==='data'?'Change analyzed datasets':'Change analysis scope')+'">'+gIcon('M14.7 6.3a5 5 0 00-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 006.4-6.4l-3 3-3-3z',18)+'</button>';}

function renderSide(){
  var items=[["home","Home"],["data","Data Workspace"],["cockpit","Analysis Cockpit"],["insights","Insights"]];
  document.getElementById("side").innerHTML='<div class="g-brand-header">'+gLogo("g-logo-sm")+'<div><div class="g-brand-title">Athena</div><div class="g-brand-sub">Intelligence</div></div></div>'
   +'<nav aria-label="Primary"><ul class="g-nav-list">'+items.map(function(x){var dis=(x[0]==="data"&&!S.bq)||(x[0]==="cockpit"&&!(S.upload&&S.upload.ok))||(x[0]==="insights"&&!S.result&&!(S.updSnap&&S.updSnap.result));
      return '<li><button class="g-nav-btn" type="button" id="s-'+x[0]+'" data-go="'+x[0]+'"'+((S.cockpit?x[0]==='cockpit':(S.page==='full-insights'?'insights':S.page)===x[0])?' aria-current="page"':'')+(dis?' disabled':'')+'>'+gIcon(GI[x[0]]||GI.data)+'<span>'+esc(x[1])+'</span></button>'+((x[0]==='data'&&S.upload&&S.upload.ok)?modificationButton('data'):'')+((x[0]==='cockpit'&&S.cockpitChosen)?modificationButton('cockpit'):'')+(x[0]==='insights'?'<ul id="g-insights-nav" hidden></ul>':'')+'</li>'+((x[0]==='insights'&&(S.result||(S.updSnap&&S.updSnap.result)))?'<li class="g-nav-sub"><button class="g-nav-btn g-nav-sub-btn" type="button" id="s-datasum" aria-haspopup="dialog" aria-expanded="'+(S.modal&&S.modal.tab==='datasum'?'true':'false')+'">'+gIcon('M5 4h14a1 1 0 011 1v14a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM4 10h16M10 10v10',16)+'<span>Data analyzed</span></button></li>':'');}).join('')
   +'<li><button class="g-nav-btn" type="button" id="s-settings" aria-haspopup="dialog"'+(S.modal?' aria-expanded="true"':' aria-expanded="false"')+'>'+gIcon(GI.settings,18,'<circle cx="12" cy="12" r="3"/>')+'<span>Settings</span></button></li></ul></nav>'
   +'<div class="g-sidebar-footer"><span>Session only</span>'+((S.config||S.bq||S.wiz||S.wizDraft||S.newWizDraft||S.staged||S.sampleSet)?'<button class="btn secondary pill-action" id="s-end" type="button">End session</button>':'')+'</div>';
}
function gDirText(d){return {lower_is_better:"Lower is better",higher_is_better:"Higher is better",within_bounds:"Within bounds",monitor_only:"Monitor only"}[d]||"";}
/* One-word journey status. Exported will be added when an export exists. */
function journeyStatus(){
  if(S.result)return 'Insights';
  if(S.upload&&S.upload.ok)return S.cockpitChosen&&S.plan&&S.plan.complete?'Scoped':'Data added';
  return S.config?'Configured':'Start';
}
function renderTop(){
  var cap='<span class="g-session-badge" id="g-status" role="status"><span class="g-badge-dot"></span><span>'+esc(journeyStatus())+'</span></span>';
  document.getElementById("topbar").innerHTML='<button class="btn secondary" id="menu-toggle" aria-controls="side" aria-expanded="'+document.body.classList.contains("menu-open")+'">Menu</button>'
   +'<div class="g-breadcrumbs"><span>Athena</span><span aria-hidden="true">/</span><strong>'+esc(S.cockpit?'Analysis Cockpit':TITLES[S.page]||"Home")+'</strong></div>'+cap;
}
function gStatusCard(){
  var c=S.configSummary;if(!S.config||!c)return '';
  var ts=(c.targets||[]).filter(function(t){return t.target!==null&&t.target!==undefined;}),tt=ts.length===0?"No target set":(ts.length===1?durationNumber(ts[0].target,true)+" "+durationUnitSymbol()+""+(gDirText(ts[0].direction)?" ("+gDirText(ts[0].direction).toLowerCase()+")":""):"Varies by period");
  return '<section class="g-session-status-card" aria-labelledby="g-st-h"><div class="g-status-card-header"><h2 class="g-status-title" id="g-st-h">Active session configuration</h2><button class="g-status-edit-link" id="g-edit-cfg" type="button">Edit in Settings &rarr;</button></div>'
   +'<div class="g-meta-quad"><div class="g-meta-box"><span class="g-lbl">Account</span><span class="g-val">'+esc(c.account_id)+'</span></div><div class="g-meta-box"><span class="g-lbl">Target</span><span class="g-val">'+esc(tt)+'</span></div>'
   +'<div class="g-meta-box"><span class="g-lbl">Covered Lines of Business</span><span class="g-val">'+esc(c.line_of_business_ids.join(", "))+' ('+c.line_of_business_ids.length+')</span></div><div class="g-meta-box"><span class="g-lbl">Time zone</span><span class="g-val">'+esc(c.business_timezone)+'</span></div></div></section>';
}
function gHome(){
  if(S.cockpit)return '<div class="g-home-wrap">'+gCockpit()+'</div>';
  var st=homeState(),h='<div class="g-home-wrap g-home-landing">';
  if(S.cfgNotice)h+='<div class="notice" role="alert">'+esc(S.cfgNotice)+'</div>';
  if(S.draftNote)h+='<div class="notice" role="alert">'+esc(S.draftNote)+'</div>';if(S.draftRecovery||S.wizRecovery)h+='<button class="btn secondary" id="reset-recovery">Reset saved draft</button>';
  h+='<div class="g-hero-center">'+gLogo("g-logo-hero")+'<h1>Welcome to Athena</h1><p>Understand performance. Find your next step.</p></div>';
  if(st==="results")h+='<section class="g-resume g-resume-panel"><div><strong>Analysis results</strong><p>'+esc(headlineText(S.result))+'</p></div><button class="btn" id="h-view">View Insights</button></section>';
  else if(st==="draft")h+='<section class="g-resume g-resume-panel" aria-label="Analysis in progress"><div><strong>Analysis in progress</strong>'+(S.upload&&S.upload.ok?'<p>'+esc(S.upload.summary.file)+'</p>':'')+'</div><div class="actions"><button class="btn" id="h-continue">Continue analysis</button><button class="btn secondary" id="h-discard">Start over</button></div></section>';
  h+='<div class="g-pathways-grid"><button class="g-path-card'+(st==="results"||st==="draft"?'':' g-path-primary')+'" type="button" id="h-new" data-go="new"><span class="g-path-top"><span class="g-path-icon">'+gIcon(GI.plus,24)+'</span><span><h3>Start New Analysis</h3><p>Set up your account and choose your data.</p></span></span><span class="g-path-cta">Get started &rarr;</span></button>'
    +'<button class="g-path-card" type="button" id="h-file"><span class="g-path-top"><span class="g-path-icon">'+gIcon(GI.up,24)+'</span><span><h3>Continue from a File</h3><p>Import a configuration or download the template.</p></span></span><span class="g-path-cta">File options &rarr;</span></button></div>';
  return h+'</div>';
}
function setupFactCells(rows){return rows.filter(v=>v[1]).map(v=>'<dl><dt>'+esc(v[0])+'</dt><dd>'+(v[2]?v[1]:esc(v[1]))+'</dd></dl>').join('');}
function accountSetupRows(c){return [['Account name',c.account_id],['Project or analysis title',c.operating_profile?.project_name],['Operating hours time zone',c.business_timezone],['Date format',dateFormatText(c.date_format)]];}
function workspaceReviewHtml(id,title,action,c,detail=''){return '<section class="workspace-setup" aria-labelledby="'+id+'"><div class="workspace-setup-heading"><h2 id="'+id+'">'+esc(title)+'</h2>'+action+'</div><div class="workspace-setup-core">'+setupFactCells(accountSetupRows(c))+'</div>'+detail+'</section>';}
function workspaceBusinessProfile(p){
 var rows=profileDetailRows(p);
 var groups=[['Business',rows.slice(0,2)],['Markets and channels',rows.slice(2,4)],['Operating schedule',rows.slice(4)]];
 var detail=groups.filter(g=>g[1].some(row=>row[1])).map(g=>'<section><h3>'+g[0]+'</h3>'+setupFactCells(g[1])+'</section>').join('');
 return detail?'<details class="workspace-setup-detail"><summary>Business profile</summary><div class="workspace-profile-grid">'+detail+'</div></details>':'';
}
function cockpitReviewHtml(){
 var c=S.configSummary||{};
 var files='<details class="cockpit-dataset-disclosure"'+(S.cockpitDatasetsOpen===false?'':' open')+'><summary>Uploaded datasets</summary>'
  +'<ul class="cockpit-loaded-files" aria-label="Loaded datasets" role="list">'+loadedDatasets().map(d=>'<li'+(d.primary?' class="is-primary"':'')+'>'+esc(d.code+' · '+d.file)+'</li>').join('')+'</ul></details>';
 return workspaceReviewHtml('cockpit-review-h','Setup and dataset review','<button type="button" class="selector-utility" id="g-ck-cancel">Edit datasets &rarr;</button>',c,files);
}
document.addEventListener('toggle',function(e){
 if(e.target.isConnected&&e.target.matches('.cockpit-dataset-disclosure'))S.cockpitDatasetsOpen=e.target.open;
},true);
function cockpitReportQuestions(){
  var selected=new Set(S.answers.report_questions||[]);
  var groups=S.plan.cockpit_report_questions||[];
  return '<section aria-labelledby="cockpit-report-questions"><div class="cockpit-question-heading"><div><h3 id="cockpit-report-questions">What do you want to find out?</h3></div>'
    +'<div class="cockpit-question-actions" role="group" aria-label="Question selection"><button type="button" class="selector-utility" id="cockpit-select-questions" aria-label="Select all questions" data-report-bulk="all">Select all</button><button type="button" class="selector-utility" id="cockpit-clear-questions" aria-label="Clear all questions" data-report-bulk="none">Clear all</button></div></div>'
    +'<div class="cockpit-report-groups">'+groups.map((group,index)=>'<div role="group"'+(group.title==='What operational areas should we improve in?'?' class="cockpit-improvement-group"':'')+' aria-labelledby="cockpit-topic-'+index+'"><h4 id="cockpit-topic-'+index+'">'+esc(group.title)+'</h4>'
      +group.options.map(option=>'<label class="opt"><input type="checkbox" data-report-question value="'+esc(option.id)+'"'
        +(selected.has(option.id)?' checked':'')+'><span>'+esc(option.label)+'</span></label>').join('')
      +'</div>').join('')+'</div></section>';
}
function updateCockpitQuestions(form,bulk,selection){
 if(S.analysisBusy||S.updateBusy||!form)return;
 var choices=Array.from(form.querySelectorAll('[data-report-question]'));
 if(bulk)choices.forEach(input=>{input.checked=bulk==='all';});
 var selected=choices.filter(input=>selection?.has(input.value)??input.checked).map(input=>input.value);
 if(selection)selected.push(...Array.from(selection).filter(id=>!choices.some(input=>input.value===id)));
 var previous=S.answers.report_questions;
 if(previous&&previous.length===selected.length&&previous.every((id,i)=>id===selected[i]))return;
 S.answers.report_questions=selected;
 S.cockpitChosen=true;invalidateResult();saveDraft();
 if(bulk)document.getElementById('live').textContent=bulk==='all'?'All questions selected.':'All question selections cleared.';
}
document.addEventListener('click',function(e){var button=e.target.closest('button[data-report-bulk]');if(button)updateCockpitQuestions(button.closest('#cockpit-form'),button.dataset.reportBulk);});

// Preview in the existing controls. Their owners receive a single change on release.
var cockpitDrag=null, cockpitDragClick=null;
var cockpitDragScopes='[data-selector-box="scope_lines_of_business"],[data-selector-box="scope_contact_types"]';

function cockpitDragAvailable(control){
 if(control?.dataset.dailyChoice)return chartFilter?.panel.contains(control)&&!chartFilter.pending;
 return S.shell==='sidebar'&&S.cockpit&&!S.modal&&!S.analysisBusy&&!S.updateBusy;
}

function cockpitDragOption(control,target){
 var option=control.dataset.selectorBox
   ?target?.closest('button[data-selector][data-value]')
   :control.dataset.dailyChoice?target?.closest('label')?.querySelector('input[type=checkbox]')
   :target?.closest('label.opt')?.querySelector('input[data-report-question]');
 return option&&control.contains(option)&&!option.matches(':disabled')&&!option.closest('[hidden]')?option:null;
}

function paintCockpitDragOption(option,checked){
 if(option.matches('input')){option.checked=checked;return;}
 option.setAttribute('aria-checked',String(checked));
 option.setAttribute('aria-pressed',String(checked));
 option.querySelector('.selection-check').textContent=checked?'✓':'';
}

function previewCockpitDragAt(drag,x,y){
 var option=cockpitDragOption(drag.control,document.elementFromPoint(x,y));
 if(!option||drag.changed.has(option))return;
 var id=option.dataset.value??option.value;
 if(drag.initial.has(id)===drag.checked)return;
 drag.changed.set(option,id);
 paintCockpitDragOption(option,drag.checked);
}

function moveCockpitDrag(drag,x,y){
 // Sample the path so a fast sweep across small controls still reaches the intervening options.
 var steps=Math.max(1,Math.ceil(Math.hypot(x-drag.x,y-drag.y)/12));
 for(var step=1;step<=steps;step++){
   previewCockpitDragAt(drag,drag.x+(x-drag.x)*step/steps,drag.y+(y-drag.y)*step/steps);
 }
 drag.x=x;drag.y=y;
}

function cockpitDragScrollStep(y,top,bottom){
 var edge=Math.min(32,(bottom-top)/3);
 if(edge<=0||y<top||y>bottom)return 0;
 if(y<top+edge)return -Math.ceil(12*(top+edge-y)/edge);
 if(y>bottom-edge)return Math.ceil(12*(y-bottom+edge)/edge);
 return 0;
}

function scrollCockpitDrag(drag){
 if(!cockpitDragAvailable(drag.control)||!drag.control.isConnected){finishCockpitDrag(false);return;}
 var box=drag.control.getBoundingClientRect(), form=drag.control.closest('#cockpit-form');
 if(drag.control.dataset.dailyChoice){
   var limits=drag.control.closest('.g-filter-scroll').getBoundingClientRect();
   if(drag.x>=box.left&&drag.x<=box.right){
     drag.control.scrollTop+=cockpitDragScrollStep(drag.y,Math.max(box.top,limits.top),Math.min(box.bottom,limits.bottom));
     previewCockpitDragAt(drag,drag.x,drag.y);
   }
   drag.frame=requestAnimationFrame(()=>scrollCockpitDrag(drag));
   return;
 }
 var top=form.querySelector('.cockpit-jumps').getBoundingClientRect().bottom;
 var bottom=Math.min(window.innerHeight,form.querySelector('.cockpit-actionbar').getBoundingClientRect().top);
 if(drag.x>=box.left&&drag.x<=box.right&&drag.y>=box.top&&drag.y<=box.bottom){
   var previous=drag.control.scrollTop;
   if(drag.control.dataset.selectorBox){
     drag.control.scrollTop+=cockpitDragScrollStep(drag.y,Math.max(box.top,top),Math.min(box.bottom,bottom));
   }
   if(drag.control.scrollTop===previous)document.scrollingElement.scrollTop+=cockpitDragScrollStep(drag.y,top,bottom);
   previewCockpitDragAt(drag,drag.x,drag.y);
 }
 drag.frame=requestAnimationFrame(()=>scrollCockpitDrag(drag));
}

function finishCockpitDrag(commit){
 var drag=cockpitDrag;
 if(!drag)return;
 cockpitDrag=null;
 cancelAnimationFrame(drag.frame);
 if(drag.control.hasPointerCapture(drag.pointer))drag.control.releasePointerCapture(drag.pointer);
 if(!commit||!cockpitDragAvailable(drag.control)||!drag.control.isConnected){
   drag.changed.forEach((id,option)=>paintCockpitDragOption(option,drag.initial.has(id)));
   return;
 }
 if(!drag.changed.size)return;
 if(drag.control.dataset.dailyChoice){readDailyChoices(drag.control);return;}
 var selected=new Set(drag.initial);
 drag.changed.forEach(id=>{if(drag.checked)selected.add(id);else selected.delete(id);});
 if(drag.control.dataset.selectorBox)setAnswer(drag.control.dataset.selectorBox,Array.from(selected));
 else updateCockpitQuestions(drag.control.closest('#cockpit-form'),null,selected);
}

document.addEventListener('pointerdown',function(e){
 if(e.pointerType!=='mouse'||!e.isPrimary||e.button!==0)return;
 finishCockpitDrag(false);
 cockpitDragClick=null;
 var control=e.target.closest('[data-daily-choice],.cockpit-report-groups,'+cockpitDragScopes);
 if(!control||!cockpitDragAvailable(control)||(!control.dataset.dailyChoice&&!control.closest('#cockpit-form')))return;
 var option=cockpitDragOption(control,e.target);
 if(!option)return;
 var scope=control.dataset.selectorBox, question=scope&&S.plan?.questions.find(q=>q.id===scope);
 if(scope&&!question)return;
 var selected=new Set(control.dataset.dailyChoice?chartFilter.draft[control.dataset.dailyChoice]
   :scope?(S.answers[scope]||question.options.map(o=>o.id)):(S.answers.report_questions||[]));
 cockpitDrag={control,pointer:e.pointerId,x:e.clientX,y:e.clientY,initial:selected,
   checked:!selected.has(option.dataset.value??option.value),start:option,changed:new Map(),active:false,frame:0};
},true);

document.addEventListener('pointermove',function(e){
 var drag=cockpitDrag;
 if(!drag||e.pointerId!==drag.pointer)return;
 if(e.buttons!==1||!cockpitDragAvailable(drag.control)||!drag.control.isConnected){finishCockpitDrag(false);return;}
 if(!drag.active){
   if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<5)return;
   if(!cockpitDragOption(drag.control,drag.start)){finishCockpitDrag(false);return;}
   drag.active=true;
   cockpitDragClick=drag.pointer;
   drag.control.setPointerCapture(drag.pointer);
   var id=drag.start.dataset.value??drag.start.value;
   drag.changed.set(drag.start,id);
   paintCockpitDragOption(drag.start,drag.checked);
   drag.frame=requestAnimationFrame(()=>scrollCockpitDrag(drag));
 }
 e.preventDefault();
 moveCockpitDrag(drag,e.clientX,e.clientY);
},true);

document.addEventListener('pointerup',function(e){
 var drag=cockpitDrag;
 if(!drag||e.pointerId!==drag.pointer)return;
 var commit=drag.active&&e.button===0;
 if(commit&&cockpitDragAvailable(drag.control)&&drag.control.isConnected)moveCockpitDrag(drag,e.clientX,e.clientY);
 finishCockpitDrag(commit);
},true);
document.addEventListener('pointercancel',e=>{if(e.pointerId===cockpitDrag?.pointer)finishCockpitDrag(false);},true);
document.addEventListener('lostpointercapture',e=>{
 if(e.target===cockpitDrag?.control&&e.pointerId===cockpitDrag.pointer)finishCockpitDrag(false);
},true);
window.addEventListener('blur',()=>finishCockpitDrag(false));
document.addEventListener('selectstart',e=>{if(cockpitDrag)e.preventDefault();});
document.addEventListener('keydown',function(e){
 if(!cockpitDrag)return;
 if(e.key==='Escape'){
   cockpitDragClick=cockpitDrag.pointer;
   e.preventDefault();
   e.stopImmediatePropagation();
 }
 finishCockpitDrag(false);
},true);
document.addEventListener('click',function(e){
 if(cockpitDragClick===null||!e.detail||(e.pointerType&&e.pointerType!=='mouse'))return;
 if(e.pointerId!==undefined&&e.pointerId!==cockpitDragClick)return;
 cockpitDragClick=null;
 e.preventDefault();
 e.stopImmediatePropagation();
},true);

function cockpitReadinessMessage(targetsReady,stale){
 if(stale)return 'The date format or time zone changed. Add the files again to read them with the new setting.';
 if(S.mappingIssues)return 'Review the setup error in section 1.';
 if(!S.plan)return 'Preparing analysis setup.';
 if(!targetsReady){
   var a=S.analysisSetup;
   if(a&&a.metric_id!=='aht'&&!scoringValid(a.scoring))return 'Complete the scoring in section 1.';
   if(a&&dirRequires(a.direction).includes('lower_specification_limit'))return 'Set both specification limits in section 1.';
   return 'Set a target in section 1.';
 }
 var missing=S.plan.missing||[];
 if(missing.includes('scope_period'))return 'Choose a valid date range in section 3.';
 if(missing.includes('scope_lines_of_business'))return 'Select at least one Line of Business in section 3.';
 if(missing.includes('scope_contact_types'))return 'Select at least one contact driver in section 3.';
 return 'Complete the required choices above.';
}
function gCockpit(){
 if(!S.upload||!S.upload.ok)return '<h1>Analysis Cockpit</h1><button type="button" class="btn" data-go="data">Choose your data</button>';
 var h='<form class="g-cockpit-panel" id="cockpit-form" aria-labelledby="g-ck-h"><div class="g-cockpit-header"><h1 id="g-ck-h" tabindex="-1">Analysis Cockpit</h1><p class="muted">Choose what to review, set any requirements, then run your analysis.</p></div>'+cockpitReviewHtml()+'<div class="cockpit-surface"><nav class="cockpit-jumps" aria-label="Analysis sections">'+[['cockpit-metric','1. Metric &amp; target'],['cockpit-questions','2. Questions'],['cockpit-scope','3. Dates &amp; groups']].map(v=>'<button type="button" class="selector-utility" data-cockpit-jump="'+v[0]+'"'+((S.cockpitJump||'cockpit-metric')===v[0]?' aria-current="true"':'')+'>'+v[1]+'</button>').join('')+'</nav><section class="cockpit-section" id="cockpit-metric"><div class="cockpit-section-title"><h2 id="cockpit-metric-h" tabindex="-1">1. Metric and target</h2></div><div class="cockpit-metric-grid">'+selectorBox('metric','Metric for analysis',metricOptions(),[metricId()],true)+'</div><div class="cockpit-requirements" id="cockpit-targets"><h3>Target and specification limits</h3>'+targetMappingHtml()+(S.mappingIssues?'<div class="notice" role="alert" id="cockpit-errors" tabindex="-1">'+esc(S.mappingIssues)+'</div>':'')+'</div>'+constraintCard()+'</section><section class="cockpit-section cockpit-questions" id="cockpit-questions"><div class="cockpit-section-title"><h2 id="cockpit-questions-h" tabindex="-1">2. Questions</h2></div>'+(S.plan?cockpitReportQuestions()+phaseQs('before_upload').filter(q=>q.id!=='goal').map(qHtml).join(''):'<p role="status">Preparing analysis setup.</p>')+'</section><section class="cockpit-section" id="cockpit-scope"><div class="cockpit-section-title"><h2 id="cockpit-scope-h" tabindex="-1">3. Dates, Lines of Business and contact drivers</h2></div>';
 if(S.plan){var scope=phaseQs('after_upload');h+=dataConfigNotices(S.plan)+scope.filter(q=>q.id==='scope_period').map(qHtml).join('')+'<div class="cockpit-group-grid">'+scope.filter(q=>q.id!=='scope_period').sort((a,b)=>['scope_lines_of_business','scope_contact_types'].indexOf(a.id)-['scope_lines_of_business','scope_contact_types'].indexOf(b.id)).map(qHtml).join('')+'</div>';}
 var tReady=targetReady(),stale=datesStale(),ready=!!(S.plan&&S.plan.complete&&tReady&&!stale&&!S.mappingIssues&&S.plan.configuration_status&&S.plan.configuration_status.applied),busy=S.analysisBusy||S.updateBusy;
 var missing=S.plan?.missing||[],correction=stale?'':(S.mappingIssues||S.plan&&!tReady)?'cockpit-metric':missing.some(id=>['scope_period','scope_lines_of_business','scope_contact_types'].includes(id))?'cockpit-scope':'';
 var readiness=esc(cockpitReadinessMessage(tReady,stale));
 if(correction)readiness='<button type="button" class="selector-utility" data-cockpit-jump="'+correction+'">'+readiness+'</button>';
 h+='</section></div><footer class="cockpit-actionbar"><div><button type="button" class="btn secondary" id="g-ck-cancel2">Back to Data Workspace</button>'+(S.updSnap?' <button type="button" class="btn secondary" id="g-upd-cancel">Cancel changes</button>':'')+'</div><div class="actions">'+(S.analysisBusy?'<span role="status"><span class="analysis-spinner" aria-hidden="true"></span>Analysing your data…</span>':!ready?'<span class="muted" role="status" id="cockpit-readiness">'+readiness+'</span>':'')+'<button type="button" class="btn" id="analyze"'+(!ready&&!S.analysisBusy?' aria-describedby="cockpit-readiness"':'')+(!ready||busy?' disabled':'')+'>Perform analysis &rarr;</button></div>'+(S.failed?'<div class="notice" role="alert">'+esc(S.failed)+'</div>':'')+'</footer></form>';
 return busy?h.replace(/<(input|select|button)\b/g,'<$1 disabled'):h;
}
function cockpitGeometry(){var form=document.getElementById('cockpit-form');if(!form)return;var scale=document.documentElement.getBoundingClientRect().width/document.documentElement.offsetWidth||1;form.style.setProperty('--cockpit-header-clearance',document.getElementById('topbar').getBoundingClientRect().height/scale+'px');form.style.setProperty('--cockpit-footer-clearance',form.querySelector('.cockpit-actionbar').getBoundingClientRect().height/scale+'px');form.style.setProperty('--cockpit-jump-clearance',form.querySelector('.cockpit-jumps').getBoundingClientRect().height/scale+'px');}
document.addEventListener('submit',function(e){if(e.target.id==='cockpit-form')e.preventDefault();});
document.addEventListener('click',function(e){var t=e.target.closest('[data-cockpit-jump]');if(!t||t.disabled)return;var form=document.getElementById('cockpit-form'),el=document.getElementById(t.dataset.cockpitJump+'-h');if(!form||!el)return;S.cockpitJump=t.dataset.cockpitJump;form.querySelectorAll('.cockpit-jumps button').forEach(button=>{if(button.dataset.cockpitJump===S.cockpitJump)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');});var scale=document.documentElement.getBoundingClientRect().width/document.documentElement.offsetWidth||1,offset=document.getElementById('topbar').getBoundingClientRect().height+form.querySelector('.cockpit-jumps').getBoundingClientRect().height+16;el.style.scrollMarginTop=offset/scale+'px';el.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});el.focus({preventScroll:true});});
document.addEventListener('focusin',function(e){if(!S.cockpit||S.modal)return;var form=document.getElementById('cockpit-form'),el=e.target;if(!form||!form.contains(el)||el.closest('.cockpit-actionbar,.cockpit-jumps,.g-cockpit-header,.workspace-setup')||el.hasAttribute('data-cockpit-jump')||el.tagName==='H2')return;var r=el.getBoundingClientRect(),top=document.getElementById('topbar').getBoundingClientRect().bottom+form.querySelector('.cockpit-jumps').getBoundingClientRect().height+10,bottom=form.querySelector('.cockpit-actionbar').getBoundingClientRect().top-12;if(r.top<top)window.scrollBy(0,r.top-top);else if(r.bottom>bottom)window.scrollBy(0,r.bottom-bottom);});
window.addEventListener('resize',cockpitGeometry);
var G_DESC={contact:"One row for every handled contact, with its time and handling seconds. Supports account, Line of Business, agent and day results.",agent_day:"One row for each agent on each working day, with handled contacts and total handling seconds. Supports account, Line of Business and day results."};
function sourceColumnsHtml(u,expanded){if(!u||!Array.isArray(u.source_columns))return '<p class="muted">Column information is unavailable.</p>';var list=u.source_columns,n=u.source_column_count,show=expanded?list:list.slice(0,4);return '<p class="dataset-columns">Columns: '+show.map(esc).join(', ')+(n>show.length?' <span class="muted">+ '+(n-show.length)+' more</span>':'')+'</p>'+(u.source_columns_truncated?'<p class="muted">Column names are shortened or limited for display.</p>':'');}
function gData(){var h='<div class="g-workspace-wrap"><div class="g-workspace-header"><h1>Data Workspace</h1></div>';
 if(S.configSummary){var c=S.configSummary;h+=workspaceReviewHtml('workspace-setup-h','Setup review','<button type="button" class="selector-utility" id="workspace-edit-setup">Edit setup &rarr;</button>',c,workspaceBusinessProfile(c.operating_profile||{}));}
 h+='<section class="workspace-primary" aria-labelledby="workspace-primary-h"><h2 id="workspace-primary-h">Primary dataset</h2><p class="muted">Choose one of these two layouts.</p>';
 if(S.busy)h+='<p class="notice info" role="status">'+busyLabel('Checking '+(S.uploadingFile||'your file')+'…')+'</p>';
 else if(S.uploadingFile&&(!S.upload||!S.upload.ok)){
   if(S.failed||S.upload)h+='<p class="notice" role="alert"><strong>'+esc(S.uploadingFile)+'</strong> could not be loaded.'+(S.failed?' '+esc(S.failed):'')+'</p>';
   if(S.upload)h+=issuesHtml(S.upload.issues,true);
 }
 h+='<div class="g-grain-cards-grid">'+S.cfg.guides.layouts.map(function(l){var v=dsPrimary(l),u=v.u;return '<section class="g-grain-card dataset-card'+(u?' g-selected':'')+'" aria-labelledby="dataset-'+v.code+'"><div class="dataset-card-header"><span class="g-grain-badge">'+dsNum(v.code)+'</span>'+dsState(v)+'</div><h3 id="dataset-'+v.code+'">'+esc(v.label)+'</h3><p>'+esc(v.desc)+'</p>'+dsFile(v)+(v.busy||v.invalid||v.error?'<p class="dataset-attempt"><strong>'+esc(v.pendingFile||'')+'</strong></p>':'')+'<div class="dataset-card-footer">'+(u?'<button type="button" class="selector-utility" id="workspace-details-'+v.code+'" data-dataset-details="'+v.grain+'">Details / remove</button><button type="button" class="btn secondary" id="workspace-upload-'+v.code+'" data-grain="'+v.grain+'">Replace file</button>':'<button type="button" class="btn secondary" id="workspace-upload-'+v.code+'" data-grain="'+v.grain+'"'+(S.busy?' disabled':'')+'>Upload dataset</button>')+'</div></section>';}).join('')+'</div>';
 if(S.upload&&S.upload.ok){if(S.upload.notices?.length&&S.upload.reconciliation){var accepted=dsPrimary(S.cfg.guides.layouts.find(l=>l.grain===S.upload.grain));h+='<div class="notice info"><strong>File checks</strong><p>'+esc(dsSummary(accepted))+'</p><button type="button" class="selector-utility" id="workspace-review-record-details" data-dataset-details="'+accepted.grain+'">Review record details</button></div>';}if(S.plan)h+=(S.plan.dataset_notices||[]).filter(n=>n.code!=='DATASET-ACCOUNT-DIFFERENT').map(function(n){return '<p class="notice info" role="note">'+esc(n.text)+'</p>';}).join('');}
 h+='</section>'+optionalTierHtml();var primaryOk=S.upload&&S.upload.ok;if(S.updSnap||primaryOk)h+='<footer class="cockpit-actionbar workspace-actionbar"><div>'+(S.config?'<button type="button" class="btn secondary" id="workspace-back-config">Back to configuration</button>':'')+(S.updSnap?' <button type="button" class="btn secondary" id="g-upd-cancel">Cancel changes</button>':'')+'</div><div class="actions">'+(primaryOk?'<button type="button" class="btn" id="g-open-ck">Return to Analysis Cockpit &rarr;</button>':'')+'</div></footer>';return h+'</div>';}
function dsPrimary(l){var u=S.upload&&S.upload.ok&&S.upload.grain===l.grain?S.upload:null,rc=u&&u.reconciliation;
 var attempted=S.uploadingGrain===l.grain;
 return {tier:'primary',grain:l.grain,code:l.grain==='contact'?'D01':'D02',label:l.label,desc:G_DESC[l.grain],template:l.template,columns:l.columns,u:u,ok:!!u,file:u&&u.summary.file,rows:u&&u.summary.rows,ncols:u&&u.source_column_count,source:(u&&u.source_columns)||[],truncated:!!(u&&u.source_columns_truncated),
  counts:rc?{source:rc.source_rows,invalid:rc.quarantined,identical:rc.collapsed_copies,held:rc.held,valid:rc.canonical_valid}:null,busy:attempted&&S.busy,pendingFile:S.uploadingFile,invalid:attempted&&!!(S.upload&&!S.upload.ok),error:attempted&&!u&&S.uploadingFile?S.failed:null,input:'file',drop:'drop',browse:'dataset-replace'};}
function dsOptional(m){var slot=optionalSlot(m.id),u=slot.upload,c=u&&u.counts;
 return {tier:'optional',id:m.id,code:m.id,label:m.label,desc:m.description,template:m.template,columns:m.columns,u:u,ok:!!(u&&u.ok),file:u&&u.summary.file,rows:u&&u.summary.rows,ncols:u&&u.summary.columns,source:(u&&u.source_columns)||[],truncated:false,
  counts:c?{source:c.source,invalid:c.invalid,identical:c.identical_copies,held:c.held_conflicts,valid:c.usable}:null,busy:slot.busy,pendingFile:slot.pendingFile,error:slot.error,input:'optional-file',drop:'optional-drop',browse:'optional-browse'};}
function dsNum(code){return String(code).replace(/^D0*/,'')||String(code);}
function loadedDatasets(){var out=[];
 if(S.upload&&S.upload.ok){var l=S.cfg.guides.layouts.find(function(x){return x.grain===S.upload.grain;});if(l){var p=dsPrimary(l);out.push({code:p.code,label:p.label,file:p.file,rows:p.rows,primary:true});}}
 (S.cfg.guides.optional||[]).forEach(function(m){var v=dsOptional(m);if(v.ok)out.push({code:m.id,label:m.label,file:v.file,rows:v.rows,primary:false});});
 return out.sort(function(a,b){return parseInt(dsNum(a.code),10)-parseInt(dsNum(b.code),10)||String(a.code).localeCompare(String(b.code));});}
function dataSummaryHtml(){var R=xR(),datasets=gReportDatasets(R)||loadedDatasets();
 var rows=datasets.map(function(d){
  var definition=d.primary?S.cfg.guides.layouts.find(function(l){return l.grain===(d.code==='D01'?'contact':'agent_day');}):optionalDefinition(d.code);
  var label=(definition&&definition.label)||d.label||d.code;
  var uses=d.uses?.length?d.uses.join(', '):R?'Loaded. No contribution to the displayed results.':'—';
  return '<tr'+(d.primary?' class="is-primary"':'')+'><td>'+esc(dsNum(d.code))+'</td><td>'+esc(label)+'</td><td>'+esc(d.file)+'</td><td>'+n0(d.rows)+'</td><td>'+esc(uses)+'</td></tr>';
 }).join('');
 return '<p class="muted">Files included in this analysis and how they were used.</p><div class="scroll"><table class="ds-sum"><thead><tr><th>No.</th><th>Dataset</th><th>File</th><th>Source rows</th><th>Used in</th></tr></thead><tbody>'+rows+'</tbody></table></div>';}
function dsSummary(v){return n0(v.rows)+' rows · '+v.ncols+' columns'+(v.counts&&v.counts.invalid?' · '+n0(v.counts.invalid)+' invalid':'')+(v.counts&&v.counts.held?' · '+n0(v.counts.held)+' held':'');}
function dsState(v,showEmpty=false){
 var error=!!(v.error||v.invalid||(v.u&&!v.ok));
 if(!v.busy&&!v.ok&&!error&&!showEmpty)return '';
 var label=v.busy?'Checking file':v.ok?'Loaded':error?'File errors':'Not loaded';
 var state=v.busy?' dataset-file-pending':v.ok?'':error?' dataset-file-error':' dataset-file-pending';
 return '<span class="dataset-file-state'+state+'">'+label+'</span>';
}
function dsFile(v){return v.u?'<div class="dataset-file"><strong>'+esc(v.file)+'</strong><p>'+dsSummary(v)+'</p></div>':'';}
function dsTiles(v,includeZero=false){var c=v.counts;if(!c)return '';
 var T=[['Source records',c.source,''],['Passing checks',c.source-c.invalid,'is-healthy'],['Invalid records',c.invalid,'is-caution'],['Identical copies',c.identical,'is-note'],['Conflicting (held)',c.held,'is-caution'],['Distinct valid',c.valid,'is-healthy']];
 var KEEP={'Source records':1,'Passing checks':1,'Distinct valid':1};return '<ul class="ds-tiles" aria-label="File checks">'+T.filter(function(t){return includeZero||KEEP[t[0]]||t[1]>0;}).map(function(t){return '<li class="ds-tile'+(t[1]===0&&t[0]!=='Source records'?' is-zero':(t[2]?' '+t[2]:''))+'"><span class="ds-tile-label">'+t[0]+'</span><span class="ds-tile-value">'+n0(t[1])+'</span></li>';}).join('')+'</ul>';}
function dsFindings(u){var F=(u&&u.findings||[]).filter(function(f){return f.rows_affected>0;});if(!F.length)return '';
 return '<section class="ds-findings ds-types" aria-label="Findings by type"><h3>Findings by type</h3><ul class="ds-type-list">'+F.map(function(f){return '<li><span>'+esc(f.label)+'</span><span class="ds-type-n">'+n0(f.rows_affected)+(f.rows_affected===1?' row':' rows')+'</span></li>';}).join('')+'</ul><p class="muted">A row can appear under more than one type.</p></section>';}
function dsSchema(v){var names=v.columns.map(function(c){return c.name;}),loaded=!!v.u,have=function(n){return v.source.indexOf(n)>=0;},
  req=v.columns.filter(function(c){return !c.optional;}),opt=v.columns.filter(function(c){return c.optional;}),extra=loaded?v.source.filter(function(n){return names.indexOf(n)<0;}):[],
  matched=req.filter(function(c){return have(c.name);}).length,expanded=!!S.datasetExpanded,shown=expanded?extra:extra.slice(0,6);
 var h='<section class="ds-schema" aria-label="Baseline schema and detected columns"><div class="ds-schema-head"><div><h3>Baseline schema &amp; detected columns</h3><p class="muted">Required columns must be present. Optional columns may be omitted. Additional columns are accepted.</p></div><a class="btn secondary ds-template" href="'+esc(v.template)+'" download>Download CSV template</a></div>';
 h+='<div class="ds-group"><p class="ds-group-label">Required baseline'+(loaded?' ('+matched+' of '+req.length+' matched)':'')+'</p><div class="g-pill-cloud">'+req.map(function(c){return !loaded?'<span class="schema-pill is-req">'+esc(c.name)+'</span>':(have(c.name)?'<span class="schema-pill is-matched">✓ '+esc(c.name)+'</span>':'<span class="schema-pill is-missing">✕ '+esc(c.name)+' (missing)</span>');}).join('')+'</div></div>';
 if(opt.length)h+='<div class="ds-group"><p class="ds-group-label">Optional baseline</p><div class="g-pill-cloud">'+opt.map(function(c){return '<span class="schema-pill '+(loaded&&have(c.name)?'is-present':'is-optional')+'">'+(loaded&&have(c.name)?'✓ ':'')+esc(c.name)+'</span>';}).join('')+'</div></div>';
 if(extra.length)h+='<div class="ds-group"><p class="ds-group-label">Additional columns · loaded</p><div class="g-pill-cloud">'+shown.map(function(n){return '<span class="schema-pill is-extra">+ '+esc(n)+'</span>';}).join('')+(extra.length>6?'<button type="button" class="schema-pill is-more" id="dataset-more" aria-expanded="'+expanded+'">'+(expanded?'Show fewer':'+ '+(extra.length-6)+' more columns')+'</button>':'')+'</div></div>';
 if(v.truncated)h+='<p class="muted">Column names are shortened or limited for display.</p>';
 return h+'<p class="ds-pii" role="note"><strong>PII warning:</strong> include columns with personal information only if needed.</p></section>';}
function dsRemoveBtn(v){return v.tier==='primary'?'<button type="button" class="ds-remove" id="dataset-remove">Remove dataset</button>':'<button type="button" class="ds-remove" id="optional-dialog-remove" data-optional-remove="'+v.id+'">Remove dataset</button>';}
function dsFileInput(v){return '<input class="sr" id="'+v.input+'" type="file" accept=".csv,text/csv"'+(v.tier==='optional'?' tabindex="-1" aria-label="Choose '+esc(v.label)+' CSV"':'')+'>';}
function samplePicker(kind,disabled=false){
 const configuration=kind==='cfg',id=kind+'-sample',verb=configuration?'Load':'Upload',noun=configuration?'configuration':'dataset';
 const trigger=configuration?'Load sample configuration':'Upload sample';
 return '<button type="button" class="btn" id="'+id+'-trigger" popovertarget="'+id+'-panel" aria-controls="'+id+'-panel" aria-haspopup="dialog"'+(disabled?' disabled':'')+'>'+trigger+'</button>'
  +'<div class="g-chart-popover ds-sample-panel" id="'+id+'-panel" popover role="dialog" aria-label="'+verb+' sample '+noun+'">'
  +['Happy','Stress'].map(set=>'<button type="button" class="btn" data-'+(configuration?'config':'dataset')+'-sample="'+set.toLowerCase()+'">'+verb+' '+set+' '+noun+'</button>').join('')+'</div>';
}
function dsDropzone(v){
 return '<div class="g-dropzone-container" id="'+v.drop+'"><h3>Drop your CSV here</h3><div class="ds-upload-actions">'
  +'<button type="button" class="btn g-btn-browse-file g-compact-chart-control" id="'+v.browse+'"'+(v.busy?' disabled':'')+'>Choose a file</button>'
  +samplePicker('ds',v.busy)+'</div></div>';
}
function dsDialog(v){var u=v.u,h='';
 if(u){h+='<section class="ds-file-card"><div class="ds-file-top"><div class="ds-file-id"><strong class="ds-filename">'+esc(v.file)+'</strong></div><div class="ds-file-actions"><button type="button" class="ds-replace" id="'+v.browse+'"'+(v.busy?' disabled':'')+'>Replace file</button>'+samplePicker('ds',v.busy)+dsRemoveBtn(v)+'</div></div>'+dsTiles(v)+'</section>'+dsFindings(u);
  if(v.tier==='optional'&&u.diagnostic_count)h+='<section class="ds-findings"><h3>File findings</h3><p class="muted">Showing '+u.diagnostics.length+' of '+n0(u.diagnostic_count)+' findings.'+(u.remaining_examples?' '+n0(u.remaining_examples)+' more are not shown.':'')+'</p><ol class="optional-findings">'+u.diagnostics.map(function(f){return '<li>Record '+n0(f.source_row)+' · '+esc(f.field)+': '+esc(f.message)+'</li>';}).join('')+'</ol></section>';
  if(v.tier==='optional')h+=(u.issues||[]).map(function(i){return '<p class="notice" role="alert">'+esc(i.message)+'</p>';}).join('');}
 else h+=dsDropzone(v);
 h+='<p class="ds-sample-status" id="ds-sample-status" role="status"></p>'+dsSchema(v)+dsFileInput(v);
 if(v.busy)h+='<p role="status">'+busyLabel('Adding and checking '+(v.pendingFile||'your file')+'\u2026')+'</p>';
 if(v.error)h+='<p class="notice'+(v.tier==='optional'?' optional-dialog-error':'')+'" role="alert">'+esc(v.error)+'</p>';
 return h;}
function dsHeader(v){return '<div class="g-modal-header-bar ds-header"><div class="ds-header-main"><div class="ds-header-row"><span class="ds-code'+(v.ok?' is-loaded':'')+'">'+esc(dsNum(v.code))+'</span><h3 id="g-modal-h" tabindex="-1">'+esc(v.label)+'</h3>'+dsState(v,true)+'</div><p class="ds-sub">'+esc(v.desc)+'</p></div><button class="g-modal-close-icon" id="g-modal-close" type="button" aria-label="Close dataset details">×</button></div>';}
function dsFooter(v){return '<div class="ds-footer"><button type="button" class="btn" id="dataset-done">Done</button></div>';}
function dsView(tab){return tab==='dataset'?dsPrimary(S.cfg.guides.layouts.find(function(l){return l.grain===(S.grain||'contact');})):dsOptional(optionalDefinition(S.optionalEditing));}
function datasetDialog(){var view=dsView('dataset'),h=dsDialog(view);if(view.invalid)h+=issuesHtml(S.upload.issues,!S.upload.notices?.length);if(view.invalid||view.ok)h+=setAsideHtml();return h;}


/* One optional-slot map; primary S.upload and its result owners stay independent. */
function optionalDefinition(id){return (S.cfg.guides.optional||[]).find(m=>m.id===id);}
function optionalSlot(id){if(!optionalDefinition(id))return null;return S.optionalUploads[id]||(S.optionalUploads[id]={generation:0,upload:null,retired:null,busy:false,error:null,expanded:false});}
function optionalReferences(){var refs={};Object.keys(S.optionalUploads).forEach(id=>{var slot=S.optionalUploads[id],u=slot.upload;if(u&&u.upload_id&&u.restore_token)refs[id]={id:u.upload_id,token:u.restore_token};else if(slot.retired)refs[id]={id:slot.retired.id,token:slot.retired.token,retired:true};});return refs;}
function validOptionalOwner(o){return keysOnly(o,['owner_id','owner_token'])&&typeof o.owner_id==='string'&&/^[0-9a-f]{16}$/.test(o.owner_id)&&typeof o.owner_token==='string'&&/^[A-Za-z0-9_-]{32}$/.test(o.owner_token);}
function validOptionalDraft(d){if(!(d.optionalOwner===null||validOptionalOwner(d.optionalOwner))||!plainObject(d.optionals)||Object.keys(d.optionals).length>7)return false;return Object.keys(d.optionals).every(id=>{var r=d.optionals[id];return !!optionalDefinition(id)&&d.optionalOwner!==null&&keysOnly(r,['id','token','retired'])&&typeof r.id==='string'&&/^[0-9a-f]{16}$/.test(r.id)&&typeof r.token==='string'&&/^[A-Za-z0-9_-]{32}$/.test(r.token)&&(!('retired'in r)||typeof r.retired==='boolean');});}
function optionalCleanup(owner,refs,close){if(!owner)return Promise.resolve(true);return athenaFetch('/api/end-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({uploads:Object.values(refs||{}).map(r=>({id:r.id,token:r.token})),optional_owner:owner,close_optional_owner:!!close}),keepalive:true}).then(r=>r.status===200||r.status===404).catch(()=>false);}
function clearOptionalInputs(){var owner=S.optionalOwner,refs=optionalReferences();optionalEpoch++;Object.values(S.optionalUploads).forEach(slot=>{slot.generation++;slot.busy=false;});S.optionalUploads={};S.optionalOwner=null;S.optionalOwnerPending=null;optionalCleanup(owner,refs,true);}
function ensureOptionalOwner(){if(S.optionalOwner)return Promise.resolve(S.optionalOwner);if(S.optionalOwnerPending)return S.optionalOwnerPending;var epoch=optionalEpoch,promise=api('/api/upload/session',{}).then(r=>{if(r.status!==200||!validOptionalOwner(r.body))throw Error((r.body&&r.body.message)||'The optional-file session could not be opened. Try again.');if(epoch!==optionalEpoch){optionalCleanup(r.body,{},true);throw Error('This session has ended.');}S.optionalOwner=r.body;return r.body;});S.optionalOwnerPending=promise;promise.then(()=>{if(S.optionalOwnerPending===promise)S.optionalOwnerPending=null;},()=>{if(S.optionalOwnerPending===promise)S.optionalOwnerPending=null;});return promise;}
function expireOptionalOwner(owner){if(!S.optionalOwner||S.optionalOwner.owner_id!==owner.owner_id)return;S.optionalOwner=null;Object.values(S.optionalUploads).forEach(slot=>{slot.upload=null;slot.retired=null;if(!slot.busy)slot.error='That file is no longer available. Upload it again.';});}
function restoreOptionalDraft(d,epoch){if(d.v!==4||epoch!==optionalEpoch)return Promise.resolve();S.optionalOwner=d.optionalOwner;var owner=d.optionalOwner;return Promise.all(Object.entries(d.optionals).map(async function([id,ref]){var slot=optionalSlot(id),generation=++slot.generation;if(ref.retired){slot.retired={id:ref.id,token:ref.token};if(await optionalCleanup(owner,{[id]:ref},false))slot.retired=null;else slot.error='The previous file could not be released. Try again.';return;}try{var r=await api('/api/upload/restore',{upload_id:ref.id,token:ref.token,optional_owner:owner});if(epoch!==optionalEpoch||generation!==slot.generation)return;if(r.status===200&&r.body.role==='optional'&&r.body.module_id===id)slot.upload=r.body;else{slot.error='That file is no longer available. Upload it again.';if(r.body&&r.body.error_code==='OPTIONAL-SESSION')expireOptionalOwner(owner);}}catch(e){if(epoch===optionalEpoch&&generation===slot.generation){slot.retired={id:ref.id,token:ref.token};slot.error='The file could not be restored. Upload it again.';}}}));}
function optionalTierHtml(){
 var modules=S.cfg.guides.optional||[];if(!modules.length)return '';
 return '<section class="optional-tier" aria-labelledby="optional-tier-h"><h2 id="optional-tier-h">Optional datasets</h2><p class="muted">A primary dataset is enough to continue.</p><div class="optional-grid"><div class="optional-row-heading" aria-hidden="true"><span>Dataset</span><span>File</span><span>Status</span><span></span></div>'+modules.map(m=>{
  var v=dsOptional(m),u=v.u;
  return '<section class="optional-card'+(v.ok?' is-loaded':'')+'" data-optional-card="'+m.id+'" aria-labelledby="optional-'+m.id+'"><div class="optional-card-header"><span>'+esc(dsNum(m.id))+'</span><h3 id="optional-'+m.id+'">'+esc(m.label)+'</h3></div>'
   +'<div class="optional-file-meta">'+(u?dsFile(v):'<p class="muted">'+esc(v.pendingFile||m.description)+'</p>')+(v.busy?'<p role="status">'+busyLabel('Checking '+(v.pendingFile||'your file')+'…')+'</p>':'')+(v.error?'<p class="notice" role="alert">'+esc(v.error)+'</p>':'')+'</div>'
   +'<div>'+dsState(v,true)+'</div><div class="dataset-card-footer">'+(u?'<button type="button" class="selector-utility" id="optional-details-'+m.id+'" data-optional-open="'+m.id+'">Details / remove</button>':'')+'<button type="button" class="btn secondary" id="optional-upload-'+m.id+'" data-optional-open="'+m.id+'"'+(v.busy?' disabled':'')+'>'+(u?'Replace file':'Upload dataset')+'</button></div></section>';
 }).join('')+'</div></section>';
}
function optionalDatasetDialog(){return dsDialog(dsView('optional-dataset'));}
function openOptional(id){var slot=optionalSlot(id);if(!slot)return;S.optionalEditing=id;S.datasetExpanded=false;gOpenSettings('optional-dataset');}
function removeOptional(id){var slot=optionalSlot(id);if(!slot)return;slot.generation++;var ref=slot.upload?{id:slot.upload.upload_id,token:slot.upload.restore_token}:slot.retired;slot.upload=null;slot.retired=ref;slot.busy=false;slot.error=null;var owner=S.optionalOwner;render();optionalCleanup(owner,ref?{[id]:ref}:{},false).then(ok=>{if(slot.retired===ref){if(ok)slot.retired=null;else slot.error='The file could not be released. Try again.';saveDraft();render();}});var focus=document.getElementById(S.modal&&S.modal.tab==='optional-dataset'?'optional-browse':'optional-upload-'+id);if(focus)focus.focus({preventScroll:true});}
async function uploadOptional(id,file){
 var slot=optionalSlot(id);if(!slot)return;
 var generation=++slot.generation,epoch=optionalEpoch,owner=null,prior=slot.upload?{id:slot.upload.upload_id,token:slot.upload.restore_token}:slot.retired;
 slot.upload=null;slot.retired=prior;slot.busy=true;slot.pendingFile=file.name;slot.error=null;render();
 try{
  if(prior){if(!await optionalCleanup(S.optionalOwner,{[id]:prior},false))throw Error('The previous file could not be released. Try again.');if(slot.retired===prior)slot.retired=null;}
  if(file.size>S.cfg.guides.optional_max_bytes)throw Error('This optional file exceeds the supported '+Math.round(S.cfg.guides.optional_max_bytes/1048576)+' MiB size.');
  var buffer=await file.arrayBuffer();
  for(var attempt=0;attempt<2;attempt++){
   owner=await ensureOptionalOwner();if(epoch!==optionalEpoch||generation!==slot.generation)return;
   var r=await api('/api/inspect',buffer,{raw:true,headers:Object.assign({'Content-Type':'application/octet-stream','X-Filename':file.name,'X-Dataset-Module':id,'X-Optional-Owner':owner.owner_id,'X-Optional-Token':owner.owner_token},dateHeaders())});
   if(epoch!==optionalEpoch||generation!==slot.generation){if(r.status===200&&r.body.upload_id)optionalCleanup(owner,{[id]:{id:r.body.upload_id,token:r.body.restore_token}},false);return;}
   if(r.status!==200){if(r.body&&r.body.error_code==='OPTIONAL-SESSION'){expireOptionalOwner(owner);if(attempt===0)continue;}throw Error((r.body&&r.body.message)||'The file could not be checked. Try again.');}
   if(r.body.role!=='optional'||r.body.module_id!==id){if(r.body.upload_id)optionalCleanup(owner,{[id]:{id:r.body.upload_id,token:r.body.restore_token}},false);throw Error('The file response did not match this dataset. Try again.');}
   slot.upload=r.body;slot.error=r.body.ok?null:'Review the file findings and replace this file.';break;
  }
 }catch(e){if(epoch===optionalEpoch&&generation===slot.generation)slot.error=e.message||'The connection was lost. Try again.';}
 finally{if(epoch===optionalEpoch&&generation===slot.generation){slot.busy=false;saveDraft();render();}}
}
document.addEventListener('click',function(e){var t=e.target.closest('button');if(!t)return;if(t.dataset.optionalOpen)openOptional(t.dataset.optionalOpen);else if(t.dataset.optionalRemove)removeOptional(t.dataset.optionalRemove);else if(t.id==='optional-browse')document.getElementById('optional-file').click();});
/* No required value, no analysis. What a direction requires comes from the registry: a target (lower, higher), both limits (within bounds), nothing (monitor only). */
function targetReady(){
  if(S.analysisMapping)return ((S.configSummary&&S.configSummary.targets)||[]).some(function(t){return t.target!==null&&t.target!==undefined;});
  var a=S.analysisSetup;if(!a||!setupPeriodsComplete(a))return false;if(a.metric_id&&a.metric_id!=='aht'&&!scoringValid(a.scoring))return false;var need=dirRequires(a.direction);if(!need.length)return true;
  var has=function(v){return need.every(function(k){var x=v[k];return typeof x==='number'&&isFinite(x)&&(k==='target'?x>0:x>=0);});};
  return a.periods&&a.periods.length?a.periods.every(has):has(a);
}
function targetMappingHtml(){if(!S.config)return '';if(S.analysisMapping)return legacyMappingHtml();if(!S.analysisSetup&&(S.config.metrics||[]).length){S.analysisMapping=(S.config.metrics||[]).filter(function(m){return m.metric_id==="aht";}).map(wJ);return legacyMappingHtml();}if(!S.analysisSetup)S.analysisSetup={metric_id:'aht',direction:'lower_is_better'};var a=S.analysisSetup;
 var field=function(v,k,label,i,type){return '<label class="field">'+label+((type==='date'&&k==='effective_start')||dirRequires(a.direction).indexOf(k)>=0?requiredLabel():'')+'<input id="cockpit-requirement-'+k+'-'+(i===null?'all':i)+'" type="'+(type||'number')+'"'+((type==='date'&&k==='effective_start')?' required aria-required="true"':(dirRequires(a.direction).indexOf(k)>=0?' aria-required="true"':''))+' step="any" data-setup-field="'+k+'"'+(type!=='date'&&a.metric_id!=='aht'&&k!=='direction'?' data-requirement-unit="'+metricUnitOf(a.metric_id,a.scoring)+'"':'')+(i===null?'':' data-period="'+i+'"')+' value="'+esc(v[k]===undefined?'':(k==='effective_end'?dayBefore(v[k]):type==='number'||!type?editableDuration(v[k],a.unit):v[k]))+'"></label>';};
 var values=function(v,i){return '<div class="cockpit-thresholds">'+(ruleFor(a.direction)?field(v,'target','Target ('+durationUnitName()+')',i):'')+field(v,'lower_specification_limit','Lower specification limit ('+durationUnitName()+')',i)+field(v,'upper_specification_limit','Upper specification limit ('+durationUnitName()+')',i)+'</div>';};
 var h='<div id="analysis-targets"><label class="field cockpit-direction">Direction'+requiredLabel()+'<select id="cockpit-direction" aria-required="true" data-setup-field="direction">'+WDIRS.filter(function(d){return metricInfo().directions.indexOf(d[0])>=0;}).map(function(d){return '<option value="'+d[0]+'"'+(a.direction===d[0]?' selected':'')+'>'+d[1]+'</option>';}).join('')+'</select></label>';
 if(!a.periods||!a.periods.length)h+='<p class="muted">Applies throughout this analysis.</p>'+values(a,null);
 else {h+='<p class="muted">Only these periods have a target or limit comparison. Other dates remain in the observed analysis.</p>';a.periods.forEach(function(p,i){h+='<section class="cockpit-period" aria-labelledby="target-period-'+i+'"><div class="cockpit-period-header"><h3 id="target-period-'+i+'">Target period '+(i+1)+'</h3><button type="button" class="period-remove" data-period-remove="'+i+'" aria-label="Remove target period '+(i+1)+'">Remove period</button></div><div class="cockpit-dates">'+field(p,'effective_start','From',i,'date')+field(p,'effective_end','Until (last included day)',i,'date')+'</div>'+values(p,i)+'</section>';});}
 return h+'<button type="button" class="btn secondary" id="target-period-add">Add target period coverage</button></div>';}
function legacyMappingHtml(){return '<section class="panel"><h2>Imported target periods</h2>'+targetsTable(S.configSummary.targets||[])+'<p class="muted">Imported dates and scopes are retained.</p><button class="btn secondary" id="target-replace">Edit targets for this analysis</button></section>';}
 document.addEventListener('change',function(e){var t=e.target,k=t.dataset.setupField;if(!k||S.updateBusy)return;var a=S.analysisSetup;
 if(t.dataset.requirementUnit&&t.dataset.requirementUnit!==metricUnitOf(a.metric_id,a.scoring))return;
 var v=t.dataset.period===undefined?a:a.periods[+t.dataset.period];if(t.value==='')delete v[k];else if(k==='effective_end'){if(t.value>='9999-12-31'){S.mappingIssues='Until must be before 9999-12-31.';var generation=++planGeneration;requestAnimationFrame(function(){renderPlan(generation);});return;}v[k]=nextDay(t.value);}else v[k]=t.type==='number'?(metricKind()!=='seconds'?Number(t.value):Number(t.value)*durationFactor()/durationFactor(a.unit||'seconds')):t.value;if(k==='direction'&&!ruleFor(a.direction)){delete a.target;(a.periods||[]).forEach(function(p){delete p.target;});}S.cockpitChosen=true;invalidateResult();replan();});
document.addEventListener('click',function(e){var t=e.target.closest('button');if(!t||S.updateBusy)return;if(t.id==='target-replace'){S.analysisMapping=null;S.analysisSetup={metric_id:'aht',direction:'lower_is_better'};invalidateResult();replan();}if(t.id==='target-period-add'){var a=S.analysisSetup;a.periods=a.periods||[];a.periods.push({});S.cockpitChosen=true;invalidateResult();replan();}if(t.dataset.periodRemove!==undefined){S.analysisSetup.periods.splice(+t.dataset.periodRemove,1);S.cockpitChosen=true;invalidateResult();replan();}});
/* ---- Insights ---- */
function chartMetricAxis(){return ML()+' ('+durationUnitName(true)+')';}
function chartScopeText(R,type,selection={}){
  var scope=R?.scope||{};
  var parts=[selection.line?'Line of Business '+selection.line:null,
    selection.driver?'Contact driver '+selection.driver:null,selection.agentGroup].filter(Boolean);
  var start=selection.start||scope.start,end=selection.end||scope.end;
  var dates=selection.dates||(start&&end?'From '+start+' Until '+end:'');
  if(dates)parts.push(dates);
  return parts.join(' · ');
}
function chartScopeTitle(R,type,selection={}){
  return '<p class="g-chart-scope">'+esc(chartScopeText(R,type,selection))+'</p>';
}
function presentationScopeText(R,selection={}){
  var changed=selection.start&&selection.end&&(selection.start!==R.scope?.start||selection.end!==R.scope?.end);
  var dates=selection.dates||(changed?'From '+selection.start+' Until '+selection.end:'');
  return [selection.line?'Line of Business '+selection.line:'',selection.driver?'Contact driver '+selection.driver:'',selection.agentGroup,dates].filter(Boolean).join(' · ');
}
function presentationScopeTitle(R,selection){
  var text=presentationScopeText(R,selection);
  return text?'<p class="g-chart-scope">'+esc(text)+'</p>':'';
}
function chartLegend(items){
  return '<ul class="g-chart-legend" aria-label="Chart legend">'+items.map(function(item){
    var [mark,label,glyph]=item;
    return '<li>'+(glyph||(['actual','target'].includes(mark)?insightMark(mark):'<i class="g-legend-mark g-legend-'+mark+'" aria-hidden="true"></i>'))+esc(label)+'</li>';
  }).join("")+'</ul>';
}
function insightMark(role){
  return '<i class="g-insight-'+role+'" aria-hidden="true"></i>';
}
function eventBadge(event,x,left,right,laneEnds){
  var labels=event.labels,id=event.id;
  var shortName=labels[0].length>20?labels[0].slice(0,19)+'…':labels[0];
  var longLabel=id+' '+(labels.length===1?shortName:n0(labels.length)+' events');
  for(var label of [longLabel,id]){
    var width=12+label.length*9,start=Math.max(left,Math.min(x-width/2,right-width));
    var lane=laneEnds.findIndex(function(end){return start>=end;});
    if(lane===-1)continue;
    var y=5+lane*22;
    laneEnds[lane]=start+width+4;
    return {bottom:y+18,html:'<g class="gc-event-badge"><title>'+esc(event.date+' · '+labels.join(' · '))+'</title>'
      +'<rect x="'+start+'" y="'+y+'" width="'+width+'" height="18" rx="4"/><text x="'+(start+width/2)+'" y="'+(y+13)+'" text-anchor="middle">'+esc(label)+'</text></g>'};
  }
  return null;
}
function runValueGrid(low,high,y,left,right){
  var step=(high-low)/6,tickLabel=chartTickFormatter(durationFactor(),step);
  return Array.from({length:step?7:1},(_,index)=>{
    var value=index===6?high:low+step*index,at=y(value).toFixed(2);
    return '<line class="gc-grid g-run-grid" x1="'+left+'" x2="'+right+'" y1="'+at+'" y2="'+at+'"/>'
      +'<text class="g-run-tick" x="'+(left-8)+'" y="'+(+at+4)+'" text-anchor="end">'+esc(tickLabel(value))+'</text>';
  }).join('');
}
function runDateTick(at,bottom,label,anchor='middle'){
  return '<path class="g-run-axis" d="M'+at+' '+bottom+'v4"/>'
    +'<text class="g-run-tick" x="'+at+'" y="'+(bottom+20)+'" text-anchor="'+anchor+'">'+esc(label)+'</text>';
}
function gLine(R,events=[],period=null){
  var days=(R.by_day||[]).filter(function(d){return d.value!==null;}),t=xHasTarget(R),datedTarget=targetFor(R);
  if(!days.length)return '<p>No daily values are available for the selected dates.</p>';
  var direction=R.analysis_setup?.direction||R.metric?.direction;
  var cue={lower_is_better:["↓","Lower values are favorable"],higher_is_better:["↑","Higher values are favorable"],
    within_bounds:["↕","Values within the applicable range are favorable"]}[direction];
  var cueHtml=cue?'<p class="muted g-trend-direction"><span aria-hidden="true">'+cue[0]+'</span> '+esc(cue[1])+'.</p>':'';
  if(datedTarget&&days.some(function(d){return datedTarget(d.key)!==t;}))t=null;
  if(days.length===1&&!period)return cueHtml+'<p>One day has an observed value. '+esc(days[0].key)+' · '+durationNumber(days[0].value,false)+' '+durationUnitSymbol()
    +' ('+n0(days[0].count)+' eligible observations).</p>';
 var W=900,H=events.length?306:270,l=78,r=Math.max(84,horizontalTargetGutter(t)),tp=events.length?52:16,b=44,vals=days.map(function(d){return d.value;}).concat(t!==null?[t]:[]);
  var bands=[],assessment=R.target_assessment,firstObserved=days[0].key,lastObserved=days[days.length-1].key;
  if(direction==="within_bounds"&&assessment?.status==="published"){
    assessment.periods.forEach(function(p){
      var spec=p.specification;
      if(!p.effective_start||!Number.isFinite(spec?.lower)||!Number.isFinite(spec?.upper))return;
      var from=p.effective_start>firstObserved?p.effective_start:firstObserved;
      var until=p.effective_end&&p.effective_end<lastObserved?p.effective_end:lastObserved;
      if(from>=until)return;
      bands.push({from:from,until:until,lower:spec.lower,upper:spec.upper});
      vals.push(spec.lower,spec.upper);
    });
  }
  var mn=Math.min.apply(null,vals),mx=Math.max.apply(null,vals),span=Math.max(mx-mn,1),steps=[1,2,5,10,20,25,50,100,200],st=steps[0];
  for(var i=0;i<steps.length;i++){st=steps[i];if(span/st<=5)break;}
  var lo=Math.floor((mn-span*.08)/st)*st,hi=Math.ceil((mx+span*.08)/st)*st;
  var scoring=R.metric?.scoring;
  var scale=scoring?.scoring_type==="scale"?[scoring.scale_start,scoring.scale_end]:metricKind()==="percent"?[0,100]:null;
  if(scale&&Number.isFinite(scale[0])&&Number.isFinite(scale[1])){
    if(mn>=scale[0])lo=Math.max(lo,scale[0]);
    if(mx<=scale[1])hi=Math.min(hi,scale[1]);
  }
  var start=period?.start||days[0].key,end=period?.end||days[days.length-1].key,eventDays=new Map();
  events.forEach(function(event){
    if(event.date<start)start=event.date;
    if(event.date>end)end=event.date;
    if(!eventDays.has(event.date))eventDays.set(event.date,{id:event.id,date:event.date,labels:[]});
    eventDays.get(event.date).labels.push(event.details||event.type);
  });
  var firstDay=Date.parse(start),daySpan=Date.parse(end)-firstDay;
  function sx(day){return l+(W-l-r)*(daySpan?(Date.parse(day)-firstDay)/daySpan:0.5);}function sy(v){return tp+(H-tp-b)*(hi-v)/(hi-lo);}
  var s='<svg class="g-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Daily '+ml()+' in '+durationUnitName(false)+(t!==null?', with the target line':'')+'"><title>Daily '+ml()+'</title>';
  bands.forEach(function(band){
    s+='<rect class="gc-specification-band" x="'+sx(band.from)+'" y="'+sy(band.upper)+'" width="'+(sx(band.until)-sx(band.from))
      +'" height="'+(sy(band.lower)-sy(band.upper))+'" fill="var(--accent-soft)"/>';
  });
  s+=runValueGrid(lo,hi,sy,l,W-r)+'<path class="g-run-axis" d="M'+l+' '+tp+'V'+(H-b)+'H'+(W-r)+'"/>';
  s+='<text class="gc-unit" transform="translate(14 '+((H-b+tp)/2)+') rotate(-90)" text-anchor="middle">'+esc(ML())+'</text>';
  var multipleYears=start.slice(0,4)!==end.slice(0,4);
  var maxLabels=Math.max(2,Math.floor((W-l-r)/(multipleYears?120:96))),step=Math.ceil(days.length/maxLabels);
  if(period){
    const spanDays=daySpan/86400000, intervals=Math.min(spanDays,maxLabels-1);
    for(let index=0;index<=intervals;index++){
      const day=new Date(firstDay+(intervals?Math.round(index*spanDays/intervals)*86400000:0)).toISOString().slice(0,10);
      s+=runDateTick(sx(day).toFixed(1),H-b,multipleYears?day:day.slice(5));
    }
  }else days.forEach(function(d,i){if(i%step===0)s+=runDateTick(sx(d.key).toFixed(1),H-b,multipleYears?d.key:d.key.slice(5));});
  var badges=[],laneEnds=[l,l];
  eventDays.forEach(function(event){
    var x=sx(event.date),badge=eventBadge(event,x,l,W-r,laneEnds);
    if(badge)badges.push(badge.html);
    s+='<g class="gc-event-marker"><title>'+esc(event.id+' · '+event.date+' · '+event.labels.join(' · '))+'</title>'
      +'<line class="gc-event"'+(eventDays.size>20?' style="opacity:.22"':'')+' x1="'+x+'" x2="'+x+'" y1="'+(badge?badge.bottom:tp)+'" y2="'+(H-b)+'"/><circle class="gc-event-dot" cx="'+x+'" cy="'+tp+'" r="4"/></g>';
  });
  if(t!==null)s+='<line class="gc-target" x1="'+l+'" x2="'+(W-r)+'" y1="'+sy(t).toFixed(1)+'" y2="'+sy(t).toFixed(1)+'"/>'+horizontalTargetTag(t,W-r,sy(t),W-r);
  var trace=days.map(function(day,index){
    var connects=index>0&&nextDay(days[index-1].key)===day.key;
    return (connects?'L':'M')+sx(day.key).toFixed(1)+' '+sy(day.value).toFixed(1);
  }).join(' ');
  var dense=(W-l-r)/(daySpan/86400000)<6;
  s+='<path class="gc-line g-run-trace" style="--run-trace-width:'+(dense?2:3)+'px" d="'+trace+'"/>';
  var readings=days.length<=40?days:days.filter((day,index)=>
    (!index||nextDay(days[index-1].key)!==day.key)&&days[index+1]?.key!==nextDay(day.key));
  readings.forEach(function(d){s+='<circle class="gc-actual g-run-actual" cx="'+sx(d.key).toFixed(1)+'" cy="'+sy(d.value).toFixed(1)+'" r="6"><title>'+esc(d.key)+' · '+durationNumber(d.value,false)+' '+durationUnitSymbol()+'</title></circle>';});
  s+=badges.join("")+'</svg>';
  var legend=[["observed","Observed daily "+ml(),readings.length
    ?tracePointKey('<i class="dt-dot g-observed-point-key"></i>','g-observed-trace-key'):null]];
  if(t!==null)legend.push(["target","Target"]);
  if(bands.length)legend.push(["box","Applicable specification range"]);
  if(eventDays.size)legend.push(["event","Calendar event date"]);
  return cueHtml+chartLegend(legend)+s;
}
var OBSERVED_DIMENSIONS={line_of_business:"Line of Business",contact_type:"Contact driver"};
var observedChoices=new WeakMap();
function observedState(R){
  if(!observedChoices.has(R)){
    var questions=R.report_questions||[];
    var people=R.group_comparison?.find(item=>item.id===R.metric?.metric_id)?.groups;
    var distribution=questions.some(id=>id==='team-results'||id==='team-spread')&&people?.team_lead?.length?"team_lead"
      :questions.includes('contact-results')&&R.group_charts?.contact_type?.length?"contact_type":"line_of_business";
    observedChoices.set(R,{distribution,line:"",driver:"",start:R.scope.start,end:R.scope.end,histogram:"overall",events:true,eventType:"",component:"",baselineMovement:R.insights?.component_movement?.selection});
  }
  return observedChoices.get(R);
}
function observedSelect(id,label,options,selected,disabled=false){
  return '<label for="'+id+'">'+esc(label)+' <select id="'+id+'" data-observed-chart'+(disabled?' disabled':'')+'>'+options.map(function(o){
    return '<option value="'+esc(o[0])+'"'+(o[0]===selected?' selected':'')+'>'+esc(o[1])+'</option>';
  }).join("")+'</select></label>';
}
function observedDimensions(R){
  return Object.entries(OBSERVED_DIMENSIONS).filter(function(pair){return (R.group_charts[pair[0]]||[]).length;});
}
function trendFilterFields(R,state){
  var sc=R.scope,groups=R.group_charts||{};
  if(hasRecordedEvents(R)){
    const choices=(key,label,values,format=String)=>'<fieldset class="g-daily-choices"><legend>'+esc(label)+'</legend>'
      +'<div class="g-daily-choice-list" data-daily-choice="'+key+'">'+values.map(value=>
        '<label title="'+esc(format(value))+'"><input type="checkbox" value="'+esc(value)+'"'+(state[key].includes(value)?' checked':'')
        +'><span>'+esc(format(value))+'</span></label>').join('')+'</div></fieldset>';
    const types=dailyEventTypes(dailyEventSourceCurrent(R)?R.calendar_events||[]:[]);
    return '<div class="g-daily-dates">'+chartDateField('g-trend-start','From',state.start,sc.start,sc.end)
      +chartDateField('g-trend-end','Until',state.end,sc.start,sc.end)+'</div>'
      +'<div class="g-daily-checklists">'+choices('dailyLines','Lines of Business',sc.lines_of_business)
      +choices('dailyDrivers','Contact drivers',sc.contact_types)
      +(types.length?choices('eventTypes','Event types',types,dailyEventLabel):'')+'</div>'
      +(types.length?'<label class="g-daily-marker-toggle"><input type="checkbox" id="g-trend-events"'+(state.events?' checked':'')+'> Show event markers on chart</label>':'');
  }
  var combinations=R.combined_daily;
  function groupSelect(id,dimension,all,selected){
    var options=groups[dimension]||[];
    var other=dimension==="line_of_business"?"contact_type":"line_of_business";
    var otherValue=dimension==="line_of_business"?state.driver:state.line;
    var available=otherValue&&combinations?new Set(combinations.filter(function(g){return g[other]===otherValue;}).map(function(g){return g[dimension];})):null;
    var choices=options.filter(function(g){return !available||available.has(g.key)||g.key===selected;});
    return options.length?observedSelect(id,OBSERVED_DIMENSIONS[dimension],[["",all]].concat(choices.map(function(g){return [g.key,g.key];})),selected):'';
  }
  function dateInput(key,label){
    return '<label for="g-trend-'+key+'">'+label+' <input type="date" id="g-trend-'+key+'" required min="'+esc(sc.start)+'" max="'+esc(sc.end)+'" value="'+esc(state[key])+'"></label>';
  }
  var filters=groupSelect("g-trend-line","line_of_business","All lines of business",state.line)
    +groupSelect("g-trend-driver","contact_type","All contact drivers",state.driver)+dateInput("start","From")+dateInput("end","Until");
  if(R.calendar_events?.length&&(!hasRecordedEvents(R)||dailyEventSourceCurrent(R))){
    filters+='<label for="g-trend-events"><input type="checkbox" id="g-trend-events"'+(state.events?' checked':'')+'> '+(hasRecordedEvents(R)?'Show event markers on chart':'Show calendar events')+'</label>';
    var types=[...new Set(R.calendar_events.map(event=>event.type))].sort();
    filters+=observedSelect("g-trend-event-type","Event type",[["","All event types"]]
      .concat(types.map(type=>[type,type.replace(/_/g," ")])),state.eventType,!hasRecordedEvents(R)&&!state.events);
  }
  return filters;
}
function trendSelection(R,state){
  var groups=R.group_charts||{},view={...R},note='',combinations=R.combined_daily;
  var combined=state.line&&state.driver,selected;
  if(state.line||state.driver){
    var dimension=state.line?"line_of_business":"contact_type",key=state.line||state.driver;
    selected=combined?(combinations||[]).find(function(g){return g.line_of_business===state.line&&g.contact_type===state.driver;})
      :(groups[dimension]||[]).find(function(g){return g.key===key;});
    var assessment=combined?null:((R.group_assessments_by_dimension||{})[dimension]||[]).find(function(a){return a.key===key;})||null;
    view={...view,by_day:selected?selected.by_day:[],target_assessment:assessment,target_value:null,target_kind:null};
    var message=combined?"Targets and limits are assessed separately for each named group."
      :assessment?"Group assessment for the full report period. "+scopedAssessmentText(assessment):"No group target or specification limit applies.";
    note='<p class="muted">'+esc(message)+'</p>';
  }
  view.by_day=(view.by_day||[]).filter(function(d){return state.start<=d.key&&d.key<=state.end;});
  var events=trendEvents(R,state).filter(event=>
    (!state.line||event.lines_of_business.includes(state.line))&&(!state.eventType||event.type===state.eventType));
  return {view,events,note,missing:combined&&!selected,combinations};
}
function trendEvents(R,{start,end}){
  var eventIds=new Map();
  return (R.calendar_events||[]).map(function(event){
    if(!eventIds.has(event.date))eventIds.set(event.date,'E'+(eventIds.size+1));
    return {...event,id:eventIds.get(event.date)};
  }).filter(event=>start<=event.date&&event.date<=end);
}
function dailyTrendTable(view){
  var datedTarget=targetFor(view),rows=view.by_day.map(day=>({day,target:datedTarget?datedTarget(day.key):xHasTarget(view)}));
  var hasTarget=rows.some(row=>Number.isFinite(row.target));
  return '<div class="scroll" tabindex="0" aria-label="Daily results"><table><thead><tr><th scope="col">Business date</th><th scope="col">'+esc(ML())+'</th><th scope="col">'+esc(gCountLabel())+'</th>'
    +(hasTarget?'<th scope="col">Target</th><th scope="col">Gap to target</th>':'')+'</tr></thead><tbody>'
    +rows.map(({day:d,target})=>'<tr><th scope="row">'+esc(d.key)+'</th><td>'+esc(d.value===null?'—':fcValue(d.value))+'</td><td>'+n0(d.count)+'</td>'
      +(hasTarget?'<td>'+(Number.isFinite(target)?esc(fcValue(target)):'—')+'</td><td>'+(Number.isFinite(target)&&Number.isFinite(d.value)?esc(insSignedGap(d.value-target)):'—')+'</td>':'')+'</tr>').join('')+'</tbody></table></div>';
}
function trendWeekComparison(view,state){
  if(state.line||state.driver)return '';
  var weeks=(view.forecast?.history||[]).filter(week=>Number.isFinite(week.value)&&week.start>=state.start
    &&Date.parse(week.start)+6*86400000<=Date.parse(state.end));
  if(weeks.length<2)return '';
  var first=weeks[0],last=weeks.at(-1);
  return 'The first complete week ('+first.start+') averaged '+fcValue(first.value)+' across '+n0(first.count)+' '
    +gCountLabel(view).toLowerCase()+'. The final complete week ('+last.start+') averaged '+fcValue(last.value)
    +' across '+n0(last.count)+'.';
}
function dailyTrendTakeaway(days,details,weekly=''){
  var eligible=days.filter(day=>Number.isFinite(day.value)).sort((a,b)=>a.key.localeCompare(b.key));
  if(!eligible.length)return gSlideTakeaway('No daily '+ml()+' result is available for this selection.',details);
  var first=eligible[0],last=eligible.at(-1);
  if(first===last)return gSlideTakeaway('The only daily result in this selection was '+fcValue(first.value)+' on '+first.key+'.',details);
  var delta=last.value-first.value,factor=durationFactor();
  var from=first.value/factor,to=last.value/factor;
  var precision=durationUnit()==='minutes'||durationUnit()==='hours'?2:1;
  while(precision<5){
    var scale=10**precision;
    if(Math.abs(Math.round(to*scale)-Math.round(from*scale))===Math.round(Math.abs(delta/factor)*scale))break;
    precision++;
  }
  var difference=displayNumber(Math.abs(delta/factor),precision)+' '+(metricKind()==='percent'?'percentage points':durationUnitSymbol());
  var change=delta===0?'was unchanged':(delta>0?'was higher':'was lower')+' by '+difference;
  from=displayNumber(from,precision)+' '+durationUnitSymbol();
  to=displayNumber(to,precision)+' '+durationUnitSymbol();
  return gSlideTakeaway(ML()+' '+change+' on '+last.key+' ('+to+') compared with '+first.key+' ('+from+').',
    '<h4>Facts</h4><p>'+n0(eligible.length)+' business dates had eligible results.</p>'+(weekly?'<p>'+esc(weekly)+'</p>':'')
    +details);
}
const historicalDateFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',day:'numeric',month:'short',year:'numeric'});
const historicalDate=date=>historicalDateFormat.format(new Date(date+'T00:00:00Z'));
const historicalValue=value=>displayNumber(value/durationFactor(),2);
const historicalReading=value=>historicalValue(value)+(metricKind()==='percent'?'%':' '+durationUnitSymbol());
const historicalDifference=value=>{
  const shown=Math.abs(value)/durationFactor();
  return shown>0&&shown<.005?'< 0.01':historicalValue(Math.abs(value));
};
const historicalDelta=value=>historicalDifference(value)+' '+dailyGapUnit();
const historicalSign=value=>value<0?'−':value>0?'+':'';
const historicalForms={linear:'Linear',quadratic:'Quadratic',exponential:'Exponential',pearl_reed:'Pearl–Reed S-curve'};
function historicalFitScore(value){
  let digits=2;
  while(digits<16&&Number(value.toFixed(digits))>=.5&&value<.5)digits++;
  return value.toFixed(digits);
}
function historicalFitFinding(R){
  const analysis=R.historical_daily_trend;
  const fit=analysis?.status==='fit'?analysis.fit:null;
  const values=new Map((fit?.values||[]).filter(point=>Number.isFinite(point.value)).map(point=>[point.date,point.value]));
  const score=values.size&&Number.isFinite(fit.r_squared)?historicalFitScore(fit.r_squared):null;
  const qualifies=score!==null&&analysis.reporting?.qualifies===true;
  return {analysis,fit:values.size?fit:null,values,score,qualifies};
}
function baselineDailyResult(R){
  const selected=R.daily_references?.account, refs=dailyReferenceIntervals(selected,R.scope);
  const days=dailyReadingSeries(R.scope,refs,new Map(R.by_day.map(day=>[day.key,day])));
  const observed=days.filter(day=>Number.isFinite(day.value));
  const values=observed.map(day=>day.value), high=Math.max(...values), low=Math.min(...values);
  const direction=R.analysis_setup?.direction||R.metric?.direction;
  let previous=null;
  for(const day of observed){
    day.change=previous===null?null:day.value-previous;
    previous=day.value;
    if(day.value===high&&day.value===low)day.extreme='Highest and lowest observed';
    else if(day.value===high||day.value===low){
      day.extreme=day.value===high?'Highest observed':'Lowest observed';
      if(direction==='lower_is_better'||direction==='higher_is_better')
        day.tone=(day.value===high)===(direction==='higher_is_better')?'favorable':'unfavorable';
    }
  }
  return {days,observed,refs,direction,markers:[],referenceReason:selected?.reason,trend:historicalFitFinding(R)};
}
function baselineDailyDates(R){
  const state=observedState(R);
  return {baselineDailyStart:state.baselineDailyStart??R.scope.start,baselineDailyEnd:state.baselineDailyEnd??R.scope.end};
}
function baselineDailyDateErrors(R,{baselineDailyStart:start,baselineDailyEnd:end}){
  const within=date=>date>=R.scope.start&&date<=R.scope.end;
  return {baselineDailyStart:!within(start),baselineDailyEnd:!within(end)||end<start};
}
function baselineDailyFields(R,draft){
  return [['From','baselineDailyStart'],['Until','baselineDailyEnd']].map(([label,field])=>
    '<label>'+label+'<input type="date" id="g-'+field+'" value="'+esc(draft[field])+'" min="'+esc(R.scope.start)+'" max="'+esc(R.scope.end)+'" aria-describedby="g-trend-preview" required></label>').join('');
}
function baselineDailyPreview(R,draft){
  if(Object.values(baselineDailyDateErrors(R,draft)).some(Boolean))
    return {valid:false,text:'Choose From and Until dates in order within the Cockpit period.'};
  const {baselineDailyStart:start,baselineDailyEnd:end}=draft;
  const rows=1+Math.round((Date.parse(end)-Date.parse(start))/86400000);
  return {valid:true,text:'From '+start+' Until '+end+' · '+n0(rows)+(rows===1?' row':' rows')};
}
function baselineDailyTable(days,R,trend,evidence=false){
  const unit=durationUnitSymbol();
  const showFit=trend.values.size>0&&(evidence||S.page==='full-insights');
  const labels=['Business date','Actual ('+unit+')','Change from previous reading',...(showFit?['Fitted ('+unit+')']:[]),'Target ('+unit+')',
    'Gap to target ('+dailyGapUnit()+')','Specification result'];
  const rows=days.map(day=>{
    const actual=Number.isFinite(day.value), target=Number.isFinite(day.ref?.target), gap=actual&&target?day.value-day.ref.target:null;
    const {lower,upper}=day.ref||{};
    const movement=day.change==null?'—':day.change===0?'No change':(day.change>0?'↑ Up ':'↓ Down ')+historicalDelta(day.change);
    const verdict=actual&&(Number.isFinite(lower)||Number.isFinite(upper))
      ?((Number.isFinite(lower)&&day.value<lower)||(Number.isFinite(upper)&&day.value>upper)?'Outside':'Within')+' specification limits':'';
    let actualText=esc(actual?historicalValue(day.value):'No eligible reading');
    if(evidence&&actual&&Number.isFinite(day.count))
      actualText+='<span class="g-historical-reading-basis">'+esc(n0(day.count)+' '+gCountLabel(R).toLowerCase())+'</span>';
    const fitted=trend.values.get(day.date);
    const cells=[movement,...(showFit?[Number.isFinite(fitted)?historicalValue(fitted):'—']:[]),target?historicalValue(day.ref.target):'—',
      gap===null?'—':historicalSign(gap)+historicalDifference(gap),
      [verdict,day.extreme].filter(Boolean).join(' · ')||'—'];
    return '<tr'+(day.tone?' data-performance="'+day.tone+'"':'')+'><th scope="row">'+historicalDate(day.date)
      +'</th><td>'+actualText+'</td>'+cells.map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>';
  }).join('');
  return '<div class="scroll g-historical-table" role="region" aria-label="Daily readings" tabindex="0"><table>'
    +'<colgroup>'+(showFit?[16,15,15,11,11,12,20]:[18,17,15,13,14,23]).map(width=>'<col style="width:'+width+'%">').join('')+'</colgroup>'
    +'<thead><tr>'+labels.map(label=>'<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
}
function historicalTrendStory({days,direction,trend}){
  const {fit,score,qualifies,values}=trend;
  if(!fit||score===null)return '';
  const subject='AHT';
  const movement=rising=>direction==='lower_is_better'?(rising?'worsened':'improved')
    :direction==='higher_is_better'?(rising?'improved':'worsened'):rising?'rose':'fell';
  const {turn,fastest,leveling}=fit.landmarks||{};
  const fitted=days.filter(day=>values.has(day.date));
  const delta=values.get(fitted.at(-1)?.date)-values.get(fitted[0]?.date);
  let story;
  if(turn){
    const peak=turn.kind==='peak';
    story=movement(peak)+' until around '+historicalDate(turn.date)+' and '+movement(!peak)+' afterward';
  }else if(fastest){
    const rising=fastest.direction==='rising';
    story=movement(rising)+' over the period, with the fastest '+(rising?'rise':'drop')+' around '+historicalDate(fastest.date);
    if(leveling)story+=' and began to level off around '+historicalDate(leveling.date);
  }else if(delta===0){
    story='stayed level on the fitted trend';
  }else{
    story='generally '+movement(delta>0)+' over the period';
    if(fit.form==='exponential'&&fitted.length>2){
      const startStep=Math.abs(values.get(fitted[1].date)-values.get(fitted[0].date));
      const endStep=Math.abs(values.get(fitted.at(-1).date)-values.get(fitted.at(-2).date));
      if(historicalValue(startStep)!==historicalValue(endStep))story+=', at '+(endStep>startStep?'a faster':'a slower')+' pace toward the end';
    }
  }
  return (qualifies?subject+' '+story:'The fitted trend suggests '+subject+' '+story)+'.';
}
function historicalTrendFacts(trend){
  const {fit,score}=trend;
  if(!fit)return [];
  const strength=Number.isFinite(fit.r_squared)?fit.r_squared>=.5?'Strong':fit.r_squared>=.35?'Moderate':'Weak':null;
  return ['Trend form · '+historicalForms[fit.form],strength?'Fit strength · '+strength:'',score===null?'R² is unavailable for the fitted trend.':'']
    .filter(Boolean);
}
function historicalLandmarkFacts(fit){
  const {turn,fastest,leveling}=fit.landmarks||{};
  const facts=[];
  if(turn)facts.push('Trend '+turn.kind+' · AHT was '+historicalReading(turn.value)+' around '+historicalDate(turn.date));
  if(fastest)facts.push('Fastest '+(fastest.direction==='rising'?'rise':'drop')+' · AHT was '+historicalReading(fastest.value)+' around '+historicalDate(fastest.date));
  if(leveling)facts.push('Began to level off · AHT was '+historicalReading(leveling.value)+' around '+historicalDate(leveling.date));
  return facts;
}
function baselineDailyChart(R){
  const state=observedState(R), table=state.baselineDailyView==='table', result=baselineDailyResult(R);
  const {days,observed,trend}=result, [first,last]=[observed[0],observed.at(-1)];
  const change=last?.value-first?.value;
  const takeaway=!first?'No eligible daily '+ml()+' readings are available for this period.'
    :first===last?'The only eligible daily '+ml()+' reading was '+historicalReading(first.value)+' on '+historicalDate(first.date)+'.'
    :(first.date===R.scope.start&&last.date===R.scope.end
      ?'The analysis period started at '+historicalReading(first.value)+' and ended at '+historicalReading(last.value)
      :'The first eligible reading was '+historicalReading(first.value)+' on '+historicalDate(first.date)
        +' and the last was '+historicalReading(last.value)+' on '+historicalDate(last.date))
      +', '+(change===0?'unchanged':historicalDelta(change)+' '+(change>0?'higher':'lower'))+'.';
  const facts='<h4>Facts</h4><ul>'+historicalTrendFacts(trend).map(fact=>'<li>'+esc(fact)+'</li>').join('')
    +(trend.score===null?'':'<li>R² · <strong class="g-takeaway-value">'+esc(trend.score)+'</strong></li>')
    +(trend.fit?historicalLandmarkFacts(trend.fit).map(fact=>'<li>'+esc(fact)+'</li>').join(''):'')
    +'<li>'+n0(observed.length)+' of '+n0(days.length)+' business dates had eligible readings.</li>'
    +chartPeriodFact(R.scope)+'</ul>';
  const {baselineDailyStart:start,baselineDailyEnd:end}=baselineDailyDates(R);
  const visual=reportChartControls('baselineDaily',state,true,false,!table&&result.refs.some(hasBusinessBounds))
    +'<h4 class="g-insights-chart-title" id="g-baseline-daily-title">Daily '+esc(ml())+'</h4>'
    +(table?baselineDailyTable(days.filter(day=>day.date>=start&&day.date<=end),R,trend)
      :'<div class="dt-frame">'+dailyChartLegend(result,showSpecifications(state,'baselineDaily'))+'<div class="dt-plot" data-historical-daily></div>'
        +(!observed.length?'<p class="dt-empty">'+esc(takeaway)+'</p>':'')+'</div>');
  return '<section id="g-baseline-daily-panel" class="g-chart-container-box g-daily-aht" aria-labelledby="g-baseline-daily-title">'
    +gSlideResult(gSlideTakeaway([historicalTrendStory(result),takeaway].filter(Boolean),facts,{title:'Takeaways'}),visual)+'</section>';
}
function baselineDailyEvidence(R){
  const result=baselineDailyResult(R), {start,end}=R.scope;
  const lineage=R.evidence?.[0]?.data_lineage;
  const source=R.metric?.dataset_id||lineage?.dataset_id;
  const dataset={contact:'D01',agent_day:'D02'}[lineage?.grain];
  const requirements=result.refs.map(ref=>{
    const from=ref.start>start?ref.start:start;
    const until=ref.end&&ref.end<=end?new Date(Date.parse(ref.end)-86400000).toISOString().slice(0,10):end;
    return '<tr><th scope="row">'+esc(from+' to '+until)+'</th>'
      +[ref.target,ref.lower,ref.upper].map(value=>'<td>'+esc(Number.isFinite(value)?historicalReading(value):'—')+'</td>').join('')+'</tr>';
  }).join('');
  const {analysis,fit,score,qualifies}=result.trend;
  const candidates=(analysis?.candidates||[]).map(candidate=>
    '<tr><th scope="row">'+esc(historicalForms[candidate.form])+'</th><td>'+esc(historicalValue(candidate.mae))+'</td><td>'
      +esc(Number.isFinite(candidate.r_squared)?historicalFitScore(candidate.r_squared):'Unavailable')+'</td><td>'
      +(candidate.selected?'Selected':'—')+'</td></tr>').join('');
  const diagnostics=analysis?.diagnostics;
  const leveling=fit?.landmarks?.leveling;
  const endTarget=result.days.at(-1)?.ref?.target;
  const threshold=score===null?'R² is unavailable for the fitted trend.'
    :'R² '+score+(qualifies?' meets':' is below')+' the descriptive reporting cutoff of 0.50.';
  const fitEvidence=fit
    ?'<p>'+esc(historicalForms[fit.form]+' was selected. '+threshold)+'</p>'
      +'<p>Model comparison uses mean absolute error on the same eligible dates. Only valid candidates are shown. The trend describes this completed period.</p>'
      +'<p>Prediction and formal significance were not assessed.</p>'
      +'<div class="scroll g-historical-table" role="region" aria-label="Trend comparison" tabindex="0">'
      +'<table><thead><tr><th scope="col">Trend form</th><th scope="col">Mean absolute error ('+esc(durationUnitSymbol())+')'
      +'</th><th scope="col">R²</th><th scope="col">Selected fit</th></tr></thead><tbody>'+candidates+'</tbody></table></div>'
    :'<p>'+esc(analysis?.reason||'No fitted trend is available for this metric and source.')+'</p>';
  const method=analysis?.method_id?[analysis.method_id,analysis.method_version?'version '+analysis.method_version:''].filter(Boolean).join(' · '):'';
  const technical=analysis?'<p>'+esc([method,n0(analysis.observed_days)+' eligible business dates',n0(analysis.missing_days)+' dates without readings'].filter(Boolean).join(' · '))+'.</p>'
    +'<p>Fits use elapsed calendar days and eligible daily readings. Dates without readings retain their calendar spacing and supply no observed value to the fit.</p>'
    +(diagnostics?'<p>'+esc(n0(diagnostics.consecutive_pairs)+' consecutive residual pairs. Lag-one residual correlation '
      +correlationReading(diagnostics.lag_one_residual_correlation,diagnostics.lag_one_residual_strength))+'.</p>':''):'';
  const landmarks=fit&&Object.keys(fit.landmarks||{}).length?'<h4>Historical trend details</h4><ul>'
    +historicalLandmarkFacts(fit).map(fact=>'<li>'+esc(fact)+'</li>').join('')
    +(leveling?'<li>'+esc('The fitted trend averaged '+historicalReading(leveling.average)+' from '+historicalDate(leveling.date)
      +' to '+historicalDate(leveling.until)+(Number.isFinite(endTarget)?', '+(leveling.average===endTarget?'at':leveling.average<endTarget?'below':'above')
      +' the end-of-period target of '+historicalReading(endTarget):''))+'.</li>':'')+'</ul>':'';
  return '<h3>How did '+esc(ml())+' change day to day?</h3>'+chartAppliedScope({},R)
    +(source?'<p>Source: '+esc([dataset,source,durationUnitName()].filter(Boolean).join(' · '))+'.</p>':'')
    +'<p>'+esc(dailyCalculation(R))+'</p><p>Eligible basis in this scope: '+esc(n0(R.count)+' '+gCountLabel(R).toLowerCase())+'.</p>'
    +(Number.isFinite(lineage?.excluded_record_count)?'<p>'+n0(lineage.excluded_record_count)+' source rows were excluded under the analysis data policy.</p>':'')
    +'<h4>Trend comparison</h4>'+fitEvidence+technical+landmarks
    +'<h4>Dated requirements</h4>'+(requirements?'<div class="scroll g-historical-table" role="region" aria-label="Dated requirements" tabindex="0">'
      +'<table><thead><tr><th scope="col">Applied dates</th><th scope="col">Target</th><th scope="col">Lower limit</th>'
      +'<th scope="col">Upper limit</th></tr></thead><tbody>'+requirements+'</tbody></table></div>'
      :'<p>'+esc(result.referenceReason||'No target or business specification limit applies.')+'</p>')
    +'<h4>Daily readings</h4>'+baselineDailyTable(result.days,R,result.trend,true);
}
function gObservedTrend(R){
  if(hasRecordedEvents(R))return gRecordedEvents(R);
  var state=observedState(R),{view,events,note,missing,combinations}=trendSelection(R,state);
  var tableMode=state.trendView==="table";
  var graph=tableMode?dailyTrendTable(view):gLine(view,state.events?events:[]);
  var calendar=R.calendar_events&&state.events?gCalendarEvents(events,state.eventType):'';
  if(missing)graph=combinations
    ?'<p>No eligible observations match this Line of Business and contact driver in the report period.</p>'
    :'<p>Run the analysis again to load the combined trend.</p>';
  var evidence='<button type="button" id="g-trend-evidence-link" class="g-linkbtn" data-chapter="g-trend-evidence">See daily results in Evidence</button>';
  var detailLinks=(gShowsPanel(R,"hourly")&&R.hourly_heatmap?'<button type="button" class="g-linkbtn" data-chapter="g-hourly-evidence">Day and hour grid</button>':'')
    +(Array.isArray(R.report_panels)&&gShowsPanel(R,"volume")?'<button type="button" class="g-linkbtn" data-chapter="g-volume-evidence">Busiest business dates</button>':'');
  var visual=presentationScopeTitle(R,state)
    +reportViewControl("trend",state)
    +'<h4 id="g-observed-trend" data-slide-content-title>Performance over time · '+esc(chartMetricAxis())+'</h4>'
    +'<div class="g-observed-filters">'+reportChartControls("trend",state,false)+'</div>'
    +graph+(calendar?'<div class="g-daily-details">'+calendar+'</div>':'')
    +(detailLinks?'<div class="g-daily-details">'+detailLinks+'</div>':'');
  return '<section id="g-observed-trend-panel" class="g-chart-container-box" aria-labelledby="g-observed-trend">'
    +gSlideResult(dailyTrendTakeaway(view.by_day,note+evidence,trendWeekComparison(view,state)),visual)+'</section>';
}
function trendEvidence(R){
  if(hasRecordedEvents(R))return recordedEventsEvidence(R);
  var state=observedState(R),{view,events,note}=trendSelection(R,state);
  var weekly=trendWeekComparison(view,state);
  return '<h3>Daily performance evidence</h3>'+chartScopeTitle(R,'Daily results',state)
    +'<p>The takeaway compares the first and last eligible dates. The line shows the changes between them.</p>'
    +(weekly?'<p>'+esc(weekly)+'</p>':'')+dailyTrendTable(view)+note+(state.events&&R.calendar_events?gCalendarEvents(events,state.eventType,false):'');
}
const hasRecordedEvents=R=>Boolean(R?.daily_event_comparison);
const DAILY_EVENT_UNAVAILABLE=()=> 'The relationship between recorded events and '+ml()+' could not be assessed within the analysis period.';
const DAILY_TREND_UNASSESSED='A consistent trend could not be assessed for this selection.';
const dailyShortDate=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric'});
const dailyFullDate=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric',year:'numeric'});
const dailyEventLabel=type=>type.replace(/_/g,' ').replace(/^./,letter=>letter.toUpperCase());
const dailyEventDetail=events=>events.map(event=>dailyEventLabel(event.type)+(event.details?' · '+event.details:'')).join(' / ');
const dailyEventTypes=events=>[...new Set(events.map(event=>event.type))].sort();
const dailyValue=value=>durationNumber(value,false)+' '+durationUnitSymbol();
const DAILY_EVENT_MIN_HUE_GAP=45;
// In-gamut lightness for each evenly spaced hue in clockwise order, as [light, dark].
// The two columns are calibrated against the theme-specific Actual blues.
const DAILY_EVENT_LIGHTNESS=[
  [],
  [[0.85,0.806]],
  [[0.736,0.741],[0.86,0.86]],
  [[0.763,0.789],[0.85,0.806],[0.86,0.86]],
  [[0.824,0.84],[0.779,0.766],[0.86,0.86],[0.86,0.86]],
  [[0.843,0.798],[0.762,0.766],[0.86,0.827],[0.86,0.86],[0.86,0.86]],
  [[0.811,0.774],[0.77,0.786],[0.796,0.776],[0.86,0.86],[0.86,0.86],[0.834,0.86]],
  [[0.791,0.759],[0.787,0.811],[0.769,0.762],[0.86,0.827],[0.86,0.86],[0.86,0.86],[0.81,0.858]],
];
function dailyEventPalette(types){
  const hueCount=Math.min(types.length,360/DAILY_EVENT_MIN_HUE_GAP-1);
  const gap=360/(hueCount+1);
  const remaining=Array.from({length:hueCount},(_,index)=>(index+1)*gap);
  const used=[0];
  const distance=(a,b)=>Math.min(Math.abs(a-b),360-Math.abs(a-b));
  while(remaining.length){
    const spacing=hue=>Math.min(...used.map(other=>distance(hue,other)));
    remaining.sort((a,b)=>spacing(b)-spacing(a)||a-b);
    used.push(remaining.shift());
  }
  const chroma=hueCount<=3?.16:.14;
  return new Map(types.map((type,index)=>{
    const offset=used[index%hueCount+1];
    const [light,dark]=DAILY_EVENT_LIGHTNESS[hueCount][Math.round(offset/gap)-1];
    return [type,{offset,light,dark,chroma,cue:types.length>hueCount?String(1+Math.floor(index/hueCount)):''}];
  }));
}
function dailyEventStyle(type){
  const result=xR(),state=observedState(result);
  state.eventPalette??=dailyEventPalette(dailyEventTypes(result.calendar_events||[]));
  const style=state.eventPalette.get(type);
  return style?{cue:style.cue,color:`oklch(from var(--aegean-700) calc(${style.light} * (1 - var(--daily-event-theme)) + ${style.dark} * var(--daily-event-theme)) ${style.chroma} calc(h + ${style.offset}))`}
    :{cue:'',color:'var(--muted)'};
}
const dailyEventColor=type=>dailyEventStyle(type).color;
function dailyEventCue(types){
  const cue=dailyEventStyle(types[0]).cue;
  return cue&&types.length>1?'+':cue;
}
function dailyWorkFilters(R,state){
  const lines=state.dailyLines??R.scope.lines_of_business,drivers=state.dailyDrivers??R.scope.contact_types;
  return {lines:lines.length===R.scope.lines_of_business.length?null:lines,
    drivers:drivers.length===R.scope.contact_types.length?null:drivers};
}
function dailyEventScope(R,state){
  const {start,end}=state,{lines,drivers}=dailyWorkFilters(R,state);
  const pairs=lines||drivers?(R.combined_daily||[]).filter(pair=>
    (!lines||lines.includes(pair.line_of_business))&&(!drivers||drivers.includes(pair.contact_type))
    &&pair.by_day.some(row=>row.count>0)):null;
  return {start,end,pairs,lines_of_business:pairs?[...new Set(pairs.map(pair=>pair.line_of_business))].sort():R.scope.lines_of_business,
    contact_types:pairs?[...new Set(pairs.map(pair=>pair.contact_type))].sort():R.scope.contact_types};
}
function dailyEventSourceCurrent(R){
  const source=R.daily_event_comparison?.source;
  return !observedState(R).eventSourceInvalid&&(!source||source.upload_id===optionalUploadIds().D08);
}
function dailyReferenceIntervals(selected,{start,end}){
  return (selected?.intervals||[]).filter(ref=>ref.effective_start<=end&&(!ref.effective_end||ref.effective_end>start))
    .map(ref=>({start:ref.effective_start,end:ref.effective_end,target:ref.target,rule:ref.target_rule,
      lower:ref.lower_specification_limit,upper:ref.upper_specification_limit}));
}
function dailyReadingSeries({start,end},refs,readings){
  const days=[];
  let refIndex=0;
  for(let date=start;date<=end;date=nextDay(date)){
    while(refs[refIndex]?.end&&refs[refIndex].end<=date)refIndex++;
    const ref=refs[refIndex]?.start<=date?refs[refIndex]:null;
    const reading=readings.get(date);
    days.push({...reading,date,ref,value:Number.isFinite(reading?.value)?reading.value:null});
    if(date===end)break;
  }
  return days;
}
function dailyEventSelection(R,state){
  const recorded=trendEvents(R,state);
  const scope=dailyEventScope(R,state),lines=new Set(scope.lines_of_business);
  const events=dailyEventSourceCurrent(R)?recorded.filter(event=>event.lines_of_business.some(line=>lines.has(line))):[];
  const references=R.daily_references;
  const work=dailyWorkFilters(R,state);
  const selected=!scope.pairs?references?.account
    :work.lines?.length===1&&!work.drivers?references?.line_of_business[work.lines[0]]
    :work.drivers?.length===1&&!work.lines?references?.contact_type[work.drivers[0]]:null;
  const refs=dailyReferenceIntervals(selected,state),readings=new Map();
  const committed=state===observedState(R)&&dailyEventSourceCurrent(R)&&state.eventComparison;
  if(committed){
    for(const rows of Object.values(committed.weekdays))for(const row of rows)readings.set(row.key,row);
  }else if(scope.pairs){
    for(const pair of scope.pairs)for(const row of pair.by_day){
      if(row.key<state.start||row.key>state.end||!row.count)continue;
      const day=readings.get(row.key)||{key:row.key,count:0,total:0};
      day.count+=row.count;
      day.total+=row.total;
      readings.set(row.key,day);
    }
    for(const day of readings.values())day.value=day.total/day.count;
  }else for(const row of R.by_day)readings.set(row.key,row);
  const days=dailyReadingSeries(state,refs,readings);
  const displayEvents=events.filter(event=>!state.eventTypes||state.eventTypes.includes(event.type));
  return {refs,days,observed:days.filter(day=>Number.isFinite(day.value)),events,displayEvents,
    markers:state.events?displayEvents:[],referenceReason:selected?.reason,
    expectsTarget:selected?.intervals.some(ref=>Number.isFinite(ref.target))};
}
function dailyEventCoverage({days,expectsTarget,referenceReason}){
  if(referenceReason)return '<p class="muted">'+esc(referenceReason)+'</p>';
  if(!expectsTarget)return '';
  const gaps=[];
  let gap=null;
  for(const {date,ref} of days){
    if(Number.isFinite(ref?.target)){gap=null;continue;}
    if(gap)gap[1]=date;
    else{gap=[date,date];gaps.push(gap);}
  }
  return gaps.length?'<p class="g-daily-coverage">Target coverage is incomplete. No target covers '
    +esc(gaps.map(([first,last])=>first===last?first:first+' to '+last).join(', '))
    +'. Add coverage for those dates or use Monitor only.</p>':'';
}
function dailySpecification(ref){
  if(Number.isFinite(ref?.lower)&&Number.isFinite(ref.upper))return durationNumber(ref.lower,false)+'–'+dailyValue(ref.upper);
  if(Number.isFinite(ref?.lower))return 'Lower limit '+dailyValue(ref.lower);
  if(Number.isFinite(ref?.upper))return 'Upper limit '+dailyValue(ref.upper);
  return '—';
}
function dailyCalculation(R){
  if(R.metric?.unit==='seconds')return 'Daily average handle time divides eligible handling seconds by eligible handled contacts for each business date.';
  if(R.metric?.percent_basis==='pass_flags')return 'Each daily rate divides passes by contacts with eligible pass outcomes.';
  if(R.metric?.percent_basis==='weighted_period_rates')return 'Each daily rate pools supplied rates using their eligible handled-contact weights.';
  if(R.metric?.percent_basis==='supplied_fraction')return 'Each daily reading pools the supplied scores over eligible observations and expresses the result as a percentage.';
  return 'Each daily reading pools the supplied score points over '+gCountLabel(R).toLowerCase()+'.';
}
function dailyEventsTable(result,evidence=false){
  const events=evidence?result.events:result.displayEvents;
  if(!events.length)return '<p>No recorded events match the selected dates and Lines of Business.</p>';
  const readings=new Map(result.days.map(day=>[day.date,day.value]));
  const dated=new Set();
  return '<section '+(evidence?'':'id="g-calendar-events" ')+'aria-label="Recorded account events"><div class="scroll g-event-table g-daily-event-table" role="region" aria-label="Recorded account events" tabindex="0">'
    +'<table><thead><tr>'+['Event ID','Business date','Event type','Event title','Scope','Daily '+ML()].map(label=>'<th scope="col">'+label+'</th>').join('')
    +'</tr></thead><tbody>'+events.map(event=>{
      const first=!dated.has(event.date);
      dated.add(event.date);
      return '<tr'+(evidence&&first
      ?' id="g-trend-event-'+esc(event.date)+'" tabindex="-1"':'')+'>'
      +'<th scope="row"><span class="g-event-id">'+esc(event.id)+'</span></th>'
      +[event.date,dailyEventLabel(event.type),event.details||'—',(event.recorded_lines_of_business||event.lines_of_business).join(', '),
        Number.isFinite(readings.get(event.date))?dailyValue(readings.get(event.date)):'No eligible reading']
        .map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>';
    }).join('')+'</tbody></table></div></section>';
}
function recordedEventsEvidence(R){
  const state=observedState(R), result=dailyEventSelection(R,state);
  const hasTarget=result.refs.some(ref=>Number.isFinite(ref.target));
  const hasBounds=result.refs.some(ref=>Number.isFinite(ref.lower)||Number.isFinite(ref.upper));
  const unit=durationUnitSymbol();
  const columns=['Business date','Actual ('+unit+')',gCountLabel(R),...(hasTarget?['Target ('+unit+')','Gap ('+dailyGapUnit()+')']:[]),
    ...(hasBounds?['Specification ('+unit+')']:[])];
  const rows=result.days.map(day=>{
    const target=day.ref?.target, gap=Number.isFinite(target)&&Number.isFinite(day.value)?day.value-target:null;
    const values=[day.value===null?'No reading':durationNumber(day.value,false),n0(day.count||0)];
    if(hasTarget)values.push(durationNumber(target,false),gap===null?'—':gap===0?'On target':insSignedGap(gap));
    if(hasBounds)values.push(dailySpecification(day.ref));
    return '<tr id="g-trend-day-'+day.date+'" tabindex="-1"><th scope="row">'+day.date+'</th>'
      +values.map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>';
  }).join('');
  return '<h3>Recorded events · Evidence</h3>'+chartAppliedScope(REPORT_CHART_CONTROLS.trend,R)
    +'<p>'+esc(dailyCalculation(R))+'</p>'
    +(dailyWorkFilters(R,state).drivers?'<p>Contact drivers filter daily readings. Each event retains its recorded Lines of Business.</p>':'')
    +dailyEventCoverage(result)+'<h4>Daily readings</h4><div class="scroll g-daily-readings" role="region" aria-label="Daily readings" tabindex="0"><table><thead><tr>'
    +columns.map(label=>'<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>'
    +'<h4>Recorded account events</h4>'+dailyEventsTable(result,true)
    +dailyComparisonEvidence(dailyComparison(R));
}
const dailyComparison=R=>dailyEventSourceCurrent(R)?observedState(R).eventComparison||R.daily_event_comparison:null;
function dailyGapUnit(long=false){
  return metricKind()==='percent'?(long?'percentage points':'pp'):long?durationUnitName():durationUnitSymbol();
}
function dailyGap(value,long=false){
  return (value<0?'−':value>0?'+':'')+durationNumber(Math.abs(value),false)+' '+dailyGapUnit(long);
}
function dailyImpact(value,long=false){
  if(metricKind()!=='seconds')return dailyGap(value);
  return (value<0?'−':value>0?'+':'')+Math.abs(value).toFixed(1)+(long?' handle hours':' hr');
}
const dailyDateLabel=date=>dailyFullDate.format(new Date(date+'T00:00:00Z'));
const dailyTypeAnchor=index=>'g-trend-event-type-'+index;
const dailyComparisonReason=comparison=>({
  no_matching_events:'No recorded events match the selection.',
  no_weekday_comparison:'No event dates have an eligible same-weekday comparison in this selection.'
})[comparison?.reason]||'Event-log coverage is unknown for this selection.';
function dailyComparisonNarrative(comparison){
  const types=(comparison?.types||[]).filter(type=>type.mean!==null);
  const takeaway=[];
  const name=type=>dailyEventLabel(type.type);
  const scored=type=>({label:name(type),text:' · '+dailyGap(type.mean)});
  const selected=types.filter(type=>comparison.takeaway?.types.includes(type.type));
  if(selected.length){
    const band=comparison.bands.find(item=>item.band===comparison.takeaway.band);
    if(selected.length>1){
      takeaway.push({text:'These event types '+band.wording+' with a difference in '+ml()+'.',items:selected.map(scored)});
    }else{
      const [type]=selected, gap=dailyGap(type.mean,true);
      takeaway.push(band.band==='95%'?name(type)+' events may be associated with a difference in '+ml()+' within the analysis period. The observed difference averaged '+gap+'.'
        :name(type)+' events '+band.wording+' with an average difference of '+gap+' in '+ml()+' within the analysis period.');
    }
  }else takeaway.push(types.length?'No evaluated event type met the reporting threshold for '+ml()+' within the analysis period.':DAILY_EVENT_UNAVAILABLE());

  const facts=types.length?[{text:ML()+' gaps from the same-weekday baseline',items:types.map(scored)}]:[];
  const next=selected.map(type=>{
    const label=name(type);
    return types.some(other=>other.type!==type.type&&name(other)===label)?label+' ('+type.type+')':label;
  });
  return {takeaway,facts,next,labels:types.map(name)};
}
function dailyComparisonTable(label,columns,rows){
  return '<div class="scroll" role="region" aria-label="'+esc(label)+'" tabindex="0"><table aria-label="'+esc(label)+'"><thead><tr>'
    +columns.map(name=>'<th scope="col">'+esc(name)+'</th>').join('')+'</tr></thead><tbody>'
    +rows.map(([first,...values])=>'<tr><th scope="row">'+esc(first)+'</th>'+values.map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>').join('')
    +'</tbody></table></div>';
}
function dailyComparisonEvidence(comparison){
  const heading='<section id="g-trend-comparison-evidence" tabindex="-1"><h4>Event comparison</h4>';
  const source=comparison?.source;
  const span=source?.first_date?'<p>Eligible D08 records for this account span '+dailyDateLabel(source.first_date)+' to '+dailyDateLabel(source.last_date)+'.</p>':'';
  const exclusions=source?.diagnostics?.withheld_rows?'<p>Records withheld for invalid Line of Business flags · '+n0(source.diagnostics.withheld_rows)+'</p>':'';
  if(!comparison?.types.length)return heading+span+exclusions+'<p>'+dailyComparisonReason(comparison)+'</p></section>';
  const rule='<p>The Takeaway and chart highlights use the vital few by absolute magnitude, then the first qualifying band in order: 80%, 90%, 95%. The reference-band cutoffs use unrounded gaps and include equality. Event confidence intervals are unavailable.</p>'
    +dailyComparisonTable('Event Takeaway wording',['Reference band','Entry cutoff (rounded)','Wording'],comparison.bands.map(band=>
      [band.band,(band.cutoff/durationFactor()).toFixed(5)+' '+dailyGapUnit(),band.wording]));
  const selection=comparison.takeaway?.band
    ?'<p>Takeaway reference band: '+esc(comparison.takeaway.band)+' · '+esc(comparison.takeaway.types.map(dailyEventLabel).join(', '))+'</p>'
    :'<p>No event type was selected for the Takeaway.</p>';
  const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const attribution={individual_title:'Individual title',shared_date:'Shared date',title_unavailable:'Title unavailable'};
  const names=events=>[...new Set(events.map(event=>event.details||dailyEventLabel(event.type)))].join(' · ')||'—';
  const recordedNames=Object.fromEntries(Object.entries(comparison.events_by_date).map(([date,events])=>[date,names(events)]));
  const types=comparison.types.map((type,index)=>{
    const {higher,lower,unchanged}=type.direction_counts;
    const heading='<section class="dt-comparison-evidence"><h5 id="'+dailyTypeAnchor(index)+'" tabindex="-1">'+esc(dailyEventLabel(type.type))+'</h5>';
    const gaps=type.gaps.map(gap=>[dailyDateLabel(gap.key),recordedNames[gap.key],dailyValue(gap.value),dailyValue(gap.benchmark),
      dailyGap(gap.difference),n0(gap.count),dailyImpact(gap.impact)+' · '+attribution[gap.attribution]]);
    const exposed=new Set([...type.gaps.map(gap=>gap.key),...type.omitted.map(gap=>gap.date)]);
    const references=Object.keys(type.benchmarks).flatMap(weekday=>comparison.weekdays[weekday].filter(ref=>!exposed.has(ref.key)).map(ref=>
      [dailyDateLabel(ref.key),weekdays[weekday],dailyValue(ref.value),n0(ref.count),recordedNames[ref.key]||'—']));
    const titles=type.titles.map(title=>[title.title,n0(title.dates),n0(title.count),dailyImpact(title.impact)]);
    const omitted=type.omitted.map(day=>[dailyDateLabel(day.date),day.reason==='no_eligible_reading'?'No eligible daily reading.':'No comparison date on this weekday.']);
    const leader=type.leader?'<p>Largest same-direction title gap: '+esc(type.leader.title)+' · '+dailyImpact(type.leader.impact,true)+' across '+n0(type.leader.count)+' '+gCountLabel().toLowerCase()+'.</p>':'';
    return heading+(gaps.length?'<p>Mean difference '+dailyGap(type.mean)+' · Wording reference: '+(type.tier||'Below the wording cutoff')
      +' · '+higher+' higher · '+lower+' lower · '+unchanged+' unchanged</p>'
      +dailyComparisonTable('Compared event dates',['Event date','Recorded titles','Daily '+ML(),'Weekday benchmark','Gap',gCountLabel(),'Volume-weighted contribution'],gaps)
      +dailyComparisonTable('Weekday comparison dates',['Comparison date','Weekday','Daily '+ML(),gCountLabel(),'Other recorded events'],references):'<p>No comparable dates.</p>')
      +leader+(titles.length?dailyComparisonTable('Named event totals',['Event title','Dates',gCountLabel(),'Net volume-weighted contribution'],titles):'')
      +(omitted.length?dailyComparisonTable('Excluded event dates',['Excluded event date','Reason'],omitted):'')+'</section>';
  }).join('');
  return heading+'<p>Daily '+ml()+' is compared with the average for the same weekday on eligible dates without a recorded event of that type. Readings and eligible counts use the applied scope.</p>'
    +(metricKind()!=='seconds'?'<p>Each title’s contribution sums its signed gaps weighted by the day’s share of eligible observations across all comparable event dates of that type.</p>':'')
    +span+exclusions+'<div class="dt-comparison-evidence">'+rule+selection+'</div>'+types+'</section>';
}
function dailyGapDirections(R){
  const direction=R.metric?.direction;
  const lower=direction==='lower_is_better',higher=direction==='higher_is_better';
  return [
    {side:'lower',sign:-1,tone:lower?'favorable':higher?'unfavorable':'neutral',label:lower?'Favorable':higher?'Unfavorable':'Lower'},
    {side:'higher',sign:1,tone:higher?'favorable':lower?'unfavorable':'neutral',label:higher?'Favorable':lower?'Unfavorable':'Higher'}
  ];
}
function dailyComparisonGraphic(R,comparison,eventTypes){
  const types=(comparison?.types||[]).filter(type=>!eventTypes||eventTypes.includes(type.type)).map(type=>({type}));
  const values=types.flatMap(({type})=>type.gaps.length?[type.mean,...type.gaps.map(gap=>gap.difference)]:[]);
  if(!values.length)return '<p class="dt-empty muted">'+(types.length?'No event dates have an eligible same-weekday comparison in this selection.'
    :eventTypes&&comparison?.types.length?'No recorded events match the selection.':dailyComparisonReason(comparison))+'</p>';
  let low=0, high=0;
  for(const value of values){low=Math.min(low,value);high=Math.max(high,value);}
  low*=1.1;
  high*=1.1;
  if(low===high){low=-1;high=1;}
  const position=value=>100*(value-low)/(high-low), zero=position(0);
  const ticks=[...new Set([low,low/2,0,high/2,high])].filter(value=>value===0||Math.abs(position(value)-zero)>=9);
  const axis='<div class="dt-comparison-axis" aria-hidden="true">'+ticks.map(value=>
    `<span class="dt-axis-tick" data-edge="${value===low?'start':value===high?'end':''}" style="--tick-x:${position(value)}%"><span>${esc(signedChartNumber(value))}</span></span>`).join('')+'</div>';
  const key=(text,mark)=>'<li class="dt-key">'+text+mark+'</li>';
  const qualification='Selected for Takeaway';
  const selected=new Set(comparison.takeaway?.types);
  const directions=dailyGapDirections(R);
  const legend='<ul class="dt-legend dt-comparison-legend">'
    +directions.map(({label,tone,sign})=>key(label+' mean gap',arrowKey(tone,sign))).join('')
    +key('Compared date','<i class="dt-dot" aria-hidden="true"></i>')
    +directions.map(({side,label,tone})=>`<li class="dt-key" data-short-key="${side}" hidden>${label} short mean gap<i class="dt-short-key" data-performance="${tone}" aria-hidden="true"></i></li>`).join('')
    +(types.some(({type})=>type.mean===0)?key('No mean gap','<i class="dt-gap-zero" aria-hidden="true"></i>'):'')
    +(types.some(({type})=>selected.has(type.type))?key(qualification,'<i class="dt-qualified-key" aria-hidden="true"></i>'):'')+'</ul>';
  const rows=types.map(({type})=>{
    const title=dailyEventLabel(type.type)+' events';
    const label='<div class="dt-comparison-heading" role="heading" aria-level="5"'
      +(type.gaps.length?' tabindex="0"':'')+' aria-label="'+esc(title+(selected.has(type.type)?' · '+qualification:''))+'">'+esc(title)+'</div>';
    if(!type.gaps.length)return '<div class="dt-comparison-row">'+label+'<p class="dt-comparison-empty">No comparable dates</p></div>';
    const points=new Map();
    for(const gap of type.gaps){
      if(!points.has(gap.difference))points.set(gap.difference,[]);
      points.get(gap.difference).push(dailyDateLabel(gap.key)+' · '+ML()+' '+dailyValue(gap.value)+' · Gap vs. weekday benchmark '+dailyGap(gap.difference));
    }
    const dots=[...points].map(([gap,labels])=>`<span class="dt-gap-point" role="img" tabindex="0" style="--gap-x:${position(gap)}%" ${readingDetailAttributes(labels.join('\n'))}><i class="dt-dot" aria-hidden="true"></i></span>`).join('');
    const end=position(type.mean), {side,sign,tone}=directions[type.mean<0?0:1];
    const arrow=type.mean===0?'<span class="dt-gap-zero" aria-hidden="true"></span>'
      :`<span class="dt-gap-segment" data-performance="${tone}" data-gap-side="${side}" style="--arrow-start:${Math.min(zero,end)}%;--arrow-length:${Math.abs(end-zero)}%;--arrow-direction:${sign}" aria-hidden="true"><i class="dt-gap-arrow"></i><i class="dt-gap-endpoint"></i></span>`;
    return `<div class="dt-comparison-row" style="--gap-mean:${end}%">${label}<div class="dt-gap-track"${selected.has(type.type)?' data-qualifies':''} style="--gap-zero:${zero}%"><span class="dt-gap-mean-line" aria-hidden="true"></span>${arrow}${dots}</div><div class="dt-gap-callout"><span class="dt-gap-label" title="${esc(dailyGap(type.mean))}">Mean gap ${esc(signedChartNumber(type.mean))}</span></div>${axis}</div>`;
  }).join('');
  return '<div class="dt-frame dt-comparison-frame">'+legend+rows
    +'<div class="dt-comparison-unit"><span>Lower '+esc(ml())+'</span><span title="'+esc(ML()+' difference ('+dailyGapUnit(true)+')')+'">'+esc(ML()+' difference')+'</span><span>Higher '+esc(ml())+'</span></div></div>';
}
function dailyEventReadingDot(type){
  const {color,cue}=dailyEventStyle(type);
  return `<i class="dt-dot dt-event-reading-key" style="--event-color:${color}"${cue?' data-event-cue':''} aria-hidden="true">${cue}</i>`;
}
const arrowKey=(performance,direction)=>`<i class="dt-gap-arrow" data-performance="${performance}" style="--arrow-direction:${direction}" aria-hidden="true"></i>`;
function dailySpecificationKey(refs){
 const range=refs.some(ref=>Number.isFinite(ref.lower)&&Number.isFinite(ref.upper));
 return '<svg class="dt-spec" viewBox="0 0 20 10" aria-hidden="true">'
  +(range?'<rect class="dt-band" x="0" y="1" width="20" height="8"/>':'')
  +'<path class="dt-spec-line" d="'+(range?'M0 1H20 M0 9H20':'M0 5H20')+'"/></svg>';
}
function dailyChartLegend(r,showBounds=true){
 const key=(label,glyph)=>`<li class="dt-key">${esc(label)}${glyph}</li>`;
 const keys=[key('Actual',tracePointKey('<i class="dt-dot dt-actual-key"></i>'))];
 if(r.refs.some(ref=>Number.isFinite(ref.target)))keys.push(key('Target','<i class="dt-target" aria-hidden="true"></i>'));
 if(showBounds&&r.refs.some(hasBusinessBounds))keys.push(key('Business specification limits',dailySpecificationKey(r.refs)));
 if(r.trend?.fit)keys.push(key('Fitted trend','<i class="dt-fit-key" aria-hidden="true"></i>'));
 if(Number.isFinite(r.trend?.fit?.terminal_delta))keys.push(key('Illustrative direction',
   '<svg width="24" height="9" viewBox="0 0 24 9" aria-hidden="true"><path class="dt-direction-shaft" d="M0 4.5H20"/><path class="dt-direction-head" d="M18 1L24 4.5L18 8Z"/></svg>'));
 for(const type of dailyEventTypes(r.markers)){
  keys.push(key(dailyEventLabel(type),tracePointKey(dailyEventReadingDot(type))));
 }
 return `<ul class="dt-legend">${keys.join('')}</ul>`;
}
function tracePointKey(point,style=''){
 return '<span class="g-trace-point-key" aria-hidden="true"><i class="dt-actual-trace-key '+style+'"></i>'+point+'</span>';
}
function placeDailyPlotLabels(labels,left,right){
 const rows=[], counts={above:0,below:0};
 const positioned=labels.map(label=>({...label,center:Math.max(left+label.width/2,Math.min(right-label.width/2,label.x))}))
  .sort((a,b)=>a.center-a.width/2-(b.center-b.width/2)).map(label=>{
   let row=rows.find(candidate=>candidate.edge+6<=label.center-label.width/2);
   if(!row){
    const side=counts.below>counts.above?'above':'below';
    row={side,lane:counts[side]++};
    rows.push(row);
   }
   row.edge=label.center+label.width/2;
   return {...label,side:row.side,lane:row.lane};
  });
 return {counts,positioned};
}
const dailyTargetScaleColor=(hue,weight)=>'color-mix(in srgb,var(--'+hue+'-700) '+weight+'%,var(--surface))';
function businessScaleBands({target,rule,lower,upper},low,high){
 const start=lower??low,end=upper??high,inside=[],tails=[];
 const shade=(from,to,good,weights)=>{
  if(from>=to)return;
  weights.forEach((weight,i)=>inside.push({from:from+(to-from)*i/weights.length,
   to:i===weights.length-1?to:from+(to-from)*(i+1)/weights.length,good,color:dailyTargetScaleColor(good?'emerald':'coral',weight)}));
 };
 if(Number.isFinite(target)){
  const split=Math.max(start,Math.min(end,target)),leftGood=rule==='at_or_below';
  shade(start,split,leftGood,[90,60,30]);
  shade(split,end,!leftGood,[30,60,90]);
 }else if(lower!=null||upper!=null)shade(start,end,true,[60]);
 else inside.push({from:start,to:end,color:'var(--slate-400)'});
 const red=dailyTargetScaleColor('coral',30);
 if(start>low)tails.push({from:low,to:start,color:red});
 if(end<high)tails.push({from:end,to:high,color:red});
 return {start,end,inside,tails};
}
function activeScaleBand(value,ref,bands){
 const applicable=bands.filter(part=>value>=part.from&&value<=part.to);
 return value===ref.target?applicable.find(part=>part.good):applicable.at(-1);
}
function scaleArrowVertices(start,end,headStart,headEnd,center,shaftHalf,headHalf){
 const left=center-shaftHalf,right=center+shaftHalf;
 const startEdge=headStart?center+headHalf:right,endEdge=headEnd?center+headHalf:right;
 return [[center,start],[startEdge,start+headStart],[right,start+headStart],
   [right,end-headEnd],[endEdge,end-headEnd],[center,end],[2*center-endEdge,end-headEnd],
   [left,end-headEnd],[left,start+headStart],[2*center-startEdge,start+headStart]];
}
function scaleBandPolygon(vertices,from,to,axis){
 // Clip the painted profile on both sides of the selected color band.
 function cut(points,edge,keep){
  return points.flatMap((point,i)=>{
   const previous=points.at(i-1),here=keep(point[axis]),there=keep(previous[axis]),segment=[];
   if(here!==there){
    const t=(edge-previous[axis])/(point[axis]-previous[axis]);
    segment.push(point.map((value,j)=>j===axis?edge:previous[j]+t*(value-previous[j])));
   }
   if(here)segment.push(point);
   return segment;
  });
 }
 return cut(cut(vertices,from,value=>value>=from),to,value=>value<=to);
}
function runPointBand(value,ref,showBounds,low,high,y,axisX){
 if(!ref||!(Number.isFinite(ref.target)||showBounds&&hasBusinessBounds(ref)))return '';
 const visible=showBounds?ref:{...ref,lower:null,upper:null};
 const {start,end,inside,tails}=businessScaleBands(visible,low,high);
 const insideBand=activeScaleBand(value,visible,inside);
 const tail=value<start||value>end?tails.find(part=>value>=part.from&&value<=part.to):null;
 const band=insideBand||tail;
 return band?' data-point-band="'+[axisX+22,y(band.to),y(band.from),tail?12:0].join(' ')+'"':'';
}
function runReferenceLayers(spans,{id,trace,left,right,top,bottom,low,high,y,width,showLabels=true,dailyScope=null,showBounds=true,railX=0}){
 const defs=[],scales=[],overlays=[],washes=[];
 spans.forEach(({ref,x1,x2},i)=>{
  const gradient=id+'-gradient-'+i,clip=id+'-clip-'+i;
  const visible=showBounds?ref:{...ref,lower:null,upper:null};
  const {start,end,inside,tails}=businessScaleBands(visible,low,high);
  const bands=[...inside,...tails].sort((a,b)=>b.from-a.from);
  const stops=bands.flatMap(({from,to,color})=>[to,from].map(value=>`<stop offset="${(high-value)/(high-low)}" style="stop-color:${color}"/>`)).join('');
  const upper=y(end),lower=y(start),head=Math.min(15,(lower-upper)/2);
  const useBoundHeads=dailyScope&&showBounds;
  const topHead=useBoundHeads&&!Number.isFinite(visible.upper)?0:head;
  const bottomHead=useBoundHeads&&!Number.isFinite(visible.lower)?0:head;
  const vertices=scaleArrowVertices(upper,lower,topHead,bottomHead,18,9.5,14.5);
  const arrow=upper===lower?`<path class="dt-spec-point" d="M8.5 ${upper}H27.5" stroke="var(--emerald-700)" stroke-width="2"/>`
   :`<polygon class="dt-direction-arrow" points="${vertices.map(point=>point.join(',')).join(' ')}" fill="url(#${gradient})"/>`;
  const extensions=tails.map(({from,to,color})=>{
   const first=y(from)+(from===end?topHead:0),last=y(to)-(to===start?bottomHead:0);
   return `<path class="dt-spec-tail" d="M18 ${first}V${last}" stroke="${color}" stroke-width="12"/>`;
  }).join('');
  const target=showLabels&&Number.isFinite(ref.target)?`<g class="dt-target-scale-caption"><rect class="dt-target-midpoint" x="0" y="${y(ref.target)-7}" width="36" height="14" rx="4"/><text class="dt-target-scale-label" x="18" y="${y(ref.target)+3}" text-anchor="middle">${esc(chartNumber(ref.target))}</text></g>`:'';
  defs.push(`<linearGradient id="${gradient}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${top}" y2="${bottom}">${stops}</linearGradient><clipPath id="${clip}"><rect x="${x1}" y="${top-2}" width="${x2-x1}" height="${bottom-top+4}"/></clipPath>`);
  const hasVisibleReference=Number.isFinite(visible.target)||hasBusinessBounds(visible);
  const label=[Number.isFinite(visible.target)?'Target '+dailyValue(visible.target):'',dailySpecification(visible)==='—'?'':'Specification '+dailySpecification(visible)].filter(Boolean).join(' · ');
  const access=dailyScope&&hasVisibleReference?' tabindex="0" '+readingDetailAttributes(historicalReferenceDetail(visible,dailyScope))
    :' aria-label="'+esc(label||'Metric scale')+'"';
  scales.push(`<g class="dt-target-scale" transform="translate(${railX} 0)"${Number.isFinite(ref.target)?` data-target="${ref.target}"`:''} role="img"${access}${i===spans.length-1?'':' hidden'}>${extensions+arrow+target}</g>`);
  washes.push(`<g class="dt-context-wash" aria-hidden="true" hidden><rect x="${left}" y="${top}" width="${Math.max(0,x1-left)}" height="${bottom-top}"/><rect x="${x2}" y="${top}" width="${Math.max(0,right-x2)}" height="${bottom-top}"/></g>`);
  const levels=new Map();
  if(Number.isFinite(visible.lower))levels.set(ref.lower,inside[0]?.color||dailyTargetScaleColor('emerald',60));
  if(Number.isFinite(visible.upper))levels.set(ref.upper,inside.at(-1)?.color||dailyTargetScaleColor('emerald',60));
  if(Number.isFinite(ref.target)&&ref.target>=start&&ref.target<=end)levels.set(ref.target,dailyTargetScaleColor('emerald',30));
  const exact=[...levels].map(([level,color])=>trace(level,color)).join('');
  overlays.push(!showBounds&&!Number.isFinite(ref.target)?'<g class="dt-target-trace" hidden></g>':`<g class="dt-target-trace" style="--trace-width:${width}px" clip-path="url(#${clip})" hidden><use href="#${id}-trace" class="dt-actual" style="--trace-color:url(#${gradient})"/>${exact}</g>`);
 });
 if(spans.length)scales.push(`<g class="dt-target-scale" transform="translate(${railX} 0)" hidden><text class="dt-target-scale-label" transform="translate(18 ${(top+bottom)/2}) rotate(-90)" text-anchor="middle">No target or limits apply</text></g>`);
 return {defs:defs.join(''),scales:scales.join(''),overlays:overlays.join(''),washes:washes.join('')};
}
function bindRunReference(svg,owner,spans,{left,right,top,bottom,width,showBounds=true}){
 const arrows=svg.querySelectorAll('.dt-target-scale');
 const callouts=svg.querySelectorAll('.dt-reference-callouts');
 const overlays=svg.querySelectorAll('.dt-target-trace');
 const washes=svg.querySelectorAll('.dt-context-wash');
 const targetMarks=svg.querySelectorAll('[data-target-period]');
 const fitScore=svg.querySelector('.dt-fit-score'),fitLeader=svg.querySelector('.dt-fit-score-leader');
 let active=null;
 function select(index){
  if(index>=0&&!showBounds&&!Number.isFinite(spans[index]?.ref.target))index=null;
  if(index===active)return;
  active=index;
  const arrowIndex=index??spans.length-1;
  arrows.forEach((arrow,i)=>arrow.toggleAttribute('hidden',i!==(arrowIndex===-1?spans.length:arrowIndex)));
  const calloutIndex=index??spans.length;
  callouts.forEach((group,i)=>group.toggleAttribute('hidden',i!==calloutIndex));
  if(fitScore){
    const y=callouts[calloutIndex]?.dataset.fitY??fitScore.dataset.anchorY;
    fitScore.setAttribute('transform','translate(0 '+y+')');
    fitLeader.setAttribute('y2',y);
  }
  overlays.forEach((overlay,i)=>overlay.toggleAttribute('hidden',i!==index));
  washes.forEach((wash,i)=>wash.toggleAttribute('hidden',i!==index));
  const hasActiveTarget=index!==null&&index>=0;
  svg.toggleAttribute('data-target-active',hasActiveTarget);
  svg.toggleAttribute('data-reference-inspected',index!==null);
  targetMarks.forEach(mark=>mark.toggleAttribute('data-dimmed',hasActiveTarget&&Number(mark.dataset.targetPeriod)!==index));
 }
 owner.runReferenceListeners?.abort();
 const controller=owner.runReferenceListeners=new AbortController();
 const options={signal:controller.signal};
 owner.addEventListener('pointermove',event=>{
  if(event.pointerType==='touch'||owner.hasAttribute('data-point-inspection'))return;
  const box=svg.getBoundingClientRect(), scale=width/box.width;
  const px=(event.clientX-box.left)*scale, py=(event.clientY-box.top)*scale;
  if(event.target.closest?.('.dt-target-scale,.dt-reference-callout,.dt-historical-reference,.dt-fit-score'))return;
  select(px>=left&&px<=right&&py>=top&&py<=bottom
   ?spans.findIndex(({x1,x2})=>px>=x1&&(px<x2||px===right&&x2===right)):null);
 },options);
 owner.addEventListener('pointerleave',()=>{if(!owner.hasAttribute('data-point-inspection'))select(null);},options);
 const focused=point=>{if(point.matches('[data-reference-index]:focus-visible'))select(Number(point.dataset.referenceIndex));};
 owner.addEventListener('focusin',event=>focused(event.target),options);
 owner.addEventListener('focusout',event=>{if(event.target.matches('[data-reference-index]'))select(null);},options);
 owner.addEventListener('keydown',event=>{if(event.key==='Escape')select(null);},options);
 owner.selectRunReference=select;
 owner.resetRunReference=()=>select(null);
 if(owner.contains(document.activeElement))focused(document.activeElement);
}
function runReadingRequirements(value,reference,missing='No target applies',format=dailyValue,formatGap=insSignedGap){
 const target=reference?.target,lower=reference?.lower,upper=reference?.upper;
 const gap=Number.isFinite(target)?value-target:null;
 const targetStatus=gap===null?missing:'Target '+format(target)+' · '+(gap===0?'On target':
  ((reference.rule==='at_or_above'?gap>0:gap<0)?'Meets target':'Misses target')+' · Gap '+formatGap(gap));
 if(lower==null&&upper==null)return targetStatus;
 const outside=(lower!=null&&value<lower)||(upper!=null&&value>upper);
 return [targetStatus,outside?'Outside specification limits':'Within specification limits'].filter(Boolean).join(' · ');
}
function runChartMarkSizes(slot,normalTrace=3){
  const dot=Math.max(3,Math.min(slot/2,10));
  return {dot,event:Math.max(9,Math.min(1.6*dot,16)),trace:slot<6?2:normalTrace};
}
function dailyReferenceCallouts(marks,boxLeft,top,bottom,y){
 const ordered=marks.map(mark=>({...mark,anchorY:y(mark.value)})).sort((a,b)=>a.anchorY-b.anchorY);
 const spacing=22;
 ordered.forEach((mark,i)=>{mark.labelY=Math.max(mark.anchorY,i?ordered[i-1].labelY+spacing:top+9);});
 for(let i=ordered.length-1;i>=0;i--){
  ordered[i].labelY=Math.min(ordered[i].labelY,i===ordered.length-1?bottom-9:ordered[i+1].labelY-spacing);
 }
 const fitY=ordered.find(mark=>mark.kind==='fit-score')?.labelY;
 const html=ordered.filter(mark=>mark.kind!=='fit-score').map(({label,width,kind,anchorY,labelY,edge,detail})=>
  `<g class="dt-reference-callout is-${kind}"${detail?' tabindex="0" role="img" '+readingDetailAttributes(label+' · '+detail):''}><line x1="${edge}" y1="${anchorY}" x2="${boxLeft}" y2="${labelY}" aria-hidden="true"/>`
  +`<rect x="${boxLeft}" y="${labelY-9}" width="${width}" height="18" rx="3"/>`
  +`<text x="${boxLeft+width/2}" y="${labelY+4}" text-anchor="middle">${esc(label)}</text></g>`).join('');
 return {html,fitY};
}
function historicalReferenceDetail(ref,{start,end}){
 const from=ref.start>start?ref.start:start;
 const until=ref.end&&ref.end<=end?new Date(Date.parse(ref.end)-86400000).toISOString().slice(0,10):end;
 return [historicalDate(from)+' to '+historicalDate(until),...[
   ['Target',ref.target],['Lower limit',ref.lower],['Upper limit',ref.upper]
 ].filter(([,value])=>Number.isFinite(value)).map(([label,value])=>label+' '+historicalReading(value))].join(' · ');
}
function historicalFitDetail(point,{fit,score}){
  return historicalDate(point.date)+' · Fitted trend '+historicalReading(point.value)+' · '+historicalForms[fit.form]
    +' · '+(score===null?'R² unavailable':'R² '+score);
}
function dailyPlotLayout(r,clientWidth,historical,showLabels,fontFamily){
 const figures=r.observed.map(d=>d.value).concat(r.refs.flatMap(ref=>[ref.lower,ref.upper,ref.target].filter(Number.isFinite)));
 const fit=r.trend?.fit;
 if(fit)figures.push(...r.trend.values.values());
 const last=r.trend?.values.get(r.days.at(-1)?.date);
 const delta=fit?.terminal_direction==='level'?0:fit?.terminal_delta;
 const direction=historical&&Number.isFinite(last)&&Number.isFinite(delta)&&fit?.terminal_direction
   ?{label:fit.terminal_direction,last,delta}:null;
 if(direction&&Number.isFinite(last+2*delta))figures.push(Math.max(0,last+2*delta));
 const min=Math.min(...figures),max=Math.max(...figures);
 const pad=metricKind()==='seconds'?8:Math.max((max-min)*.08,.01);
 const low=figures.length?(metricKind()==='seconds'?Math.max(0,min-pad):min-pad):0;
 const high=figures.length?max+pad:1;
 const scale=10**Math.floor(Math.log10((high-low)/6));
  const tick=[1,2,2.5,5,10].map(n=>n*scale).find(n=>Math.ceil((high-Math.floor(low/n)*n)/n)<=6)||20*scale;
 const lo=Math.floor(low/tick)*tick, hi=lo+6*tick;
 const gutter=historical||r.refs.length?40:0;
 const context=document.createElement('canvas').getContext('2d');
 context.font='12px '+fontFamily;
 const axisLabel=chartTickFormatter(durationFactor(),tick);
 const axisWidth=Math.max(...Array.from({length:7},(_,i)=>context.measureText(axisLabel(lo+i*tick)).width));
 const left=53+gutter+Math.max(0,Math.ceil(axisWidth)-32);
 context.font='11px '+fontFamily;
 const referenceKinds=[['upper','Upper limit'],['target','Target'],['lower','Lower limit']];
 const references=showLabels?r.refs.map(ref=>referenceKinds
  .filter(([kind])=>Number.isFinite(ref[kind])).map(([kind,name])=>{
   const value=ref[kind], label=name+' '+chartNumber(value);
   return {value,label,kind,width:Math.ceil(context.measureText(label).width)+(historical?10:12)};
  })):[];
 const lastRef=r.refs.at(-1);
 const targetCoversEnd=Number.isFinite(lastRef?.target)&&(!lastRef.end||lastRef.end>r.days.at(-1)?.date);
 const latestPrefixWidth=targetCoversEnd?0:Math.ceil(context.measureText('Latest ').width);
 let scoreLabel=null;
 if(showLabels&&fit&&r.trend.score!=null){
   const compact=fit.r_squared.toFixed(1);
   const label=fit.r_squared<.5&&Number(compact)>=.5?'R² < 0.5':'R² '+compact;
   context.font='700 11px '+fontFamily;
   scoreLabel={label,width:Math.ceil(context.measureText(label).width)+12,kind:'fit-score'};
 }
 const rightGutter=Math.max(scoreLabel?scoreLabel.width+18:23,...references.flat().map(mark=>mark.width+18+(mark.kind==='target'?latestPrefixWidth:0)));
 const W=Math.max(clientWidth,left+64+rightGutter), right=W-rightGutter;
 const room=right-left;
 const extension=direction?Math.max(18,2*room/(r.days.length+2)):0;
 const historyRight=right-extension, step=(historyRight-left)/r.days.length;
 if(direction){
   direction.dx=extension;
   direction.dy=-direction.delta*(extension/step)*204/(hi-lo);
   const length=Math.hypot(direction.dx,direction.dy);
   const headroom=direction.dy>0?(direction.last-lo)*204/(hi-lo):(hi-direction.last)*204/(hi-lo);
   const ratio=direction.dy?Math.max(0,Math.min(1,headroom/Math.abs(direction.dy))):1;
   direction.detached=length*ratio<10;
   const drawnRatio=direction.detached?12/length:ratio;
   direction.dx*=drawnRatio;
   direction.dy*=drawnRatio;
 }
 return {lo,hi,tick,gutter,left,right,historyRight,step,W,references,direction,scoreLabel,latestPrefixWidth};
}
function directionArrow(id,x,y,dx,dy){
 return `<defs><marker id="${id}" viewBox="0 0 8 8" refX="8" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path class="dt-direction-head" d="M0 0L8 4L0 8Z"/></marker></defs>`
   +`<path class="dt-direction-shaft" d="M${x} ${y}l${dx} ${dy}" marker-end="url(#${id})"/>`;
}
function drawDailyPlot(plot,r){
 const historical=plot.hasAttribute('data-historical-daily');
 const state=observedState(xR()),showLabels=historical||chartLabelsShown(state,'trend');
 const showBounds=showSpecifications(state,historical?'baselineDaily':'trend');
 const clientWidth=plot.clientWidth;
 if(!r.days.length||clientWidth<160||plot.dataset.width===String(clientWidth))return;
 resetPointInspection(plot);
 plot.dataset.width=clientWidth;
 const {lo,hi,tick,gutter,left,right,historyRight,step,W,references,direction,scoreLabel,latestPrefixWidth}=dailyPlotLayout(
   r,clientWidth,historical,showLabels,getComputedStyle(plot).fontFamily);
 const x=i=>left+step*(i+.5);
  const fitted=r.trend?.fit?r.days.flatMap((day,i)=>r.trend.values.has(day.date)
    ?[{date:day.date,ref:day.ref,x:x(i),value:r.trend.values.get(day.date)}]:[]):[];
 const spans=r.refs.map(ref=>{
  const offset=date=>Math.round((Date.parse(date)-Date.parse(r.days[0].date))/86400000);
    const until=ref.end?offset(ref.end):r.days.length;
    const x1=left+step*Math.max(0,offset(ref.start));
    const x2=direction?.dx>0&&until>=r.days.length?right:left+step*Math.min(r.days.length,until);
  return {ref,x1,x2};
 });
 const targets=spans.filter(({ref})=>Number.isFinite(ref.target));
 const spec=[];
 for(const range of (showBounds?spans:[]).filter(({ref})=>(Number.isFinite(ref.lower)||Number.isFinite(ref.upper)))){
  const previous=spec.at(-1);
  if(previous&&Math.abs(previous.x2-range.x1)<.01&&previous.ref.lower===range.ref.lower&&previous.ref.upper===range.ref.upper)previous.x2=range.x2;
  else spec.push({...range});
 }
 const eventsByDate=Object.groupBy(r.markers,event=>event.date);
 const eventLabels=Object.values(eventsByDate).map(group=>{
  const event=group[0], index=r.days.findIndex(d=>d.date===event.date);
  return {group,event,reading:r.days[index],x:x(index),width:26};
 });
  const latest=targets.at(-1);
  const {counts,positioned}=showLabels?placeDailyPlotLabels([...eventLabels,...targets.slice(0,-1).map(({ref,x1,x2})=>({ref,x:(x1+x2)/2,width:70}))],left,historyRight)
  :{counts:{above:0,below:0},positioned:eventLabels};
 const top=16+18*counts.above, bottom=top+204, axisY=bottom+18*counts.below+(counts.below?5:0);
 const y=v=>bottom-(v-lo)*(bottom-top)/(hi-lo);
 const scope={start:r.days[0].date,end:r.days.at(-1).date},dailyScope=historical?scope:null;
 const latestMark=latest&&references[spans.indexOf(latest)]?.find(mark=>mark.kind==='target');
 const endFit=fitted.at(-1);
 const score=scoreLabel&&endFit?{...scoreLabel,value:endFit.value}:null;
 const scoreAnchor=score?Math.max(top+9,Math.min(bottom-9,y(score.value))):null;
 const callouts=showLabels&&spans.length?[...spans,spans.at(-1)].map((span,index)=>{
   const resting=index===spans.length;
   const labels=references[resting?index-1:index].filter(mark=>(showBounds||mark.kind==='target')&&(!resting||!latestPrefixWidth||mark.kind!=='target')).map(mark=>({
     ...mark,edge:span.x2,detail:historicalReferenceDetail(span.ref,scope)}));
   if(resting&&latestMark&&latestPrefixWidth)
     labels.push({...latestMark,label:'Latest '+latestMark.label,width:latestMark.width+latestPrefixWidth,
       edge:latest.x2,detail:historicalReferenceDetail(latest.ref,scope)});
   if(score)labels.push(score);
   const {html,fitY}=dailyReferenceCallouts(labels,right+10,top,bottom,y);
   return {html:'<g class="dt-reference-callouts"'+(resting?'':' hidden')+(fitY==null?'':' data-fit-y="'+fitY+'"')+'>'+html+'</g>',fitY};
 }):[];
 const scoreY=callouts.at(-1)?.fitY??scoreAnchor;
 // Let a level cue carry the leader across the extension so its dashes stay clear.
 const leaderOffset=direction?.dy===0&&!direction.detached?direction.dx:0;
 const fitScoreLeader=score?`<line class="dt-fit-score-leader" x1="${endFit.x+leaderOffset}" y1="${y(endFit.value)}" x2="${right+10}" y2="${scoreY}"/>`:'';
 const fitScore=score?`<g class="dt-fit-score" role="img" tabindex="0" ${readingDetailAttributes(historicalFitDetail(endFit,r.trend))}
    data-anchor-y="${scoreAnchor}" transform="translate(0 ${scoreY})"><rect class="dt-fit-score-box" x="${right+10}" y="-9" width="${score.width}" height="18" rx="3"/><text class="dt-fit-score-label" x="${right+10+score.width/2}" y="4" text-anchor="middle">${esc(score.label)}</text></g>`:'';
 const periodIndex=new Map(spans.map(({ref},index)=>[ref,index]));
 const periodAttr=ref=>periodIndex.has(ref)?' data-target-period="'+periodIndex.get(ref)+'"':'';
 const line=(className,x1,x2,y1,y2,ref)=>`<line class="${className}" x1="${x1}" x2="${x2}" y1="${y1}" y2="${y2}"${periodAttr(ref)}/>`;
 const text=(value,x,y,anchor='middle',css='')=>`<text class="${css}" x="${x}" y="${y}" text-anchor="${anchor}">${value}</text>`;
 const rect=(css,x,y,w,h,rx=0)=>`<rect class="${css}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
 const mark=(css,kind,date,label,content,style='',refIndex=null,extra='')=>`<g${extra} class="${css}" role="img" tabindex="0" ${readingDetailAttributes(label)} data-${kind}-date="${date}"${refIndex===null?'':` data-reference-index="${refIndex}"`}${style?' style="'+style+'"':''}>${content}</g>`;
 const cueLabel=(cue,cx,cy)=>cue?`<text class="dt-event-cue" x="${cx}" y="${cy}" dominant-baseline="central" text-anchor="middle" aria-hidden="true"${cue.length>2?' textLength="9" lengthAdjust="spacingAndGlyphs"':''}>${cue}</text>`:'';
 const tickLabel=chartTickFormatter(durationFactor(),tick),axisX=left-gutter;
 const grid=Array.from({length:7},(_,i)=>{const v=lo+i*tick,yy=y(v);return line('dt-grid',left,right,yy,yy)+line('dt-axis',axisX-4,axisX,yy,yy)+text(esc(tickLabel(v)),axisX-8,yy+4,'end','g-point-axis-tick');}).join('');
 const fills=spec.filter(({ref})=>Number.isFinite(ref.lower)&&Number.isFinite(ref.upper)).map(({ref,x1,x2})=>rect('dt-band',x1,y(ref.upper),x2-x1,y(ref.lower)-y(ref.upper))).join('');
 const boundaries=spec.flatMap(({ref,x1,x2})=>[ref.upper,ref.lower].filter(Number.isFinite)
    .map(value=>line('dt-spec-line',x1,x2,y(value),y(value)))).join('');
 const targetLines=targets.map(({ref,x1,x2})=>line('dt-ref gc-target',x1,x2,y(ref.target),y(ref.target),ref)).join('');
 let joined=false;
 const trace=r.days.map((d,i)=>{
  if(d.value===null){joined=false;return '';}
  const cmd=joined?'L':'M';joined=true;
  return `${cmd}${x(i).toFixed(1)} ${y(d.value).toFixed(1)}`;
 }).join(' ');
 const pointGradients=[];
 const plotScope=plot.closest('.g-trend-focus')?'focus':'slide';
 const eventMarks=Object.fromEntries(Object.entries(eventsByDate).map(([date,records])=>{
  const types=dailyEventTypes(records),colors=types.map(dailyEventColor);
  const cue=dailyEventCue(types),shared=colors.length>1;
  if(!shared)return [date,{fill:colors[0],accent:colors[0],cue,shared}];
  const id='dt-event-color-'+plotScope+'-'+date;
  const stops=colors.map((color,index)=>`<stop offset="${index/colors.length}" style="stop-color:${color}"/><stop offset="${(index+1)/colors.length}" style="stop-color:${color}"/>`).join('');
  pointGradients.push(`<linearGradient id="${id}">${stops}</linearGradient>`);
  return [date,{fill:'url(#'+id+')',accent:'var(--muted)',cue,shared}];
 }));
 const sizes=runChartMarkSizes(step);
 const scaleId=(historical?'dt-historical-':'dt-')+plotScope,traceId=scaleId+'-trace',traceWidth=sizes.trace;
 const mid=(top+bottom)/2;
 const layers=runReferenceLayers(spans,{id:scaleId,left,right,top,bottom,low:lo,high:hi,y,width:traceWidth,showLabels,dailyScope,showBounds,railX:axisX+4,
  trace:(value,color)=>runLevelTrace(r.days,value,color,x,y)});
 const marks=r.days.map((d,i)=>{
  if(d.value===null)return '';
  const requirements=historical
    ?runReadingRequirements(d.value,d.ref,'',historicalReading,gap=>historicalSign(gap)+historicalDelta(gap))
    :runReadingRequirements(d.value,d.ref);
  const reference=requirements?' · '+requirements:'';
  const records=eventsByDate[d.date]||[],event=eventMarks[d.date];
  const readingX=x(i), readingY=y(d.value);
  const eventCue=event?.cue||'';
  const radius=Math.max((event?sizes.event:sizes.dot)/2,eventCue?6:0);
  const style=event?' style="fill:'+event.fill+'"':'';
  const details=records.length?' · '+dailyEventDetail(records):'';
  const actual=historical?historicalDate(d.date)+' · Actual '+historicalReading(d.value):dailyFullDate.format(new Date(d.date))+' · Actual '+dailyValue(d.value);
  return mark('dt-point','reading',d.date,actual+reference+details,
   `<circle class="dt-reading dt-reading-${event?'event':'ordinary'}" cx="${readingX}" cy="${readingY}" r="${radius}"${style}${event?'':periodAttr(d.ref)}/>${cueLabel(eventCue,readingX,readingY)}<circle cx="${readingX}" cy="${readingY}" r="${Math.max(4,Math.min(10,step/2))}" fill="transparent"/>`,'',periodIndex.get(d.ref)??-1,pointFocusAttributes(d.value,readingX,readingY,axisX)
    +runPointBand(d.value,d.ref,showBounds,lo,hi,y,axisX));
 }).join('');
  const fitTrace=fitted.map((point,i)=>`${i?'L':'M'}${point.x.toFixed(1)} ${y(point.value).toFixed(1)}`).join(' ');
  const cueX=direction?.detached?historyRight+3:endFit?.x;
  const cueY=direction?.detached?(top+bottom)/2:endFit?y(endFit.value):null;
  const cue=endFit&&direction&&direction.dx>0?mark('dt-direction-cue','direction',endFit.date,
    'Illustrative direction · '+direction.label+' at the end of the fitted trend',
    directionArrow(scaleId+'-direction-head',cueX,cueY,direction.dx,direction.dy)
    +`<path class="dt-fit-hit" d="M${cueX} ${cueY}l${direction.dx} ${direction.dy}"/>`):'';
  const fitMark=endFit?mark('dt-fit-mark','fit',endFit.date,historicalFitDetail(endFit,r.trend),
    `<path class="dt-fit-line" d="${fitTrace}"/><path class="dt-fit-hit" d="${fitTrace}"/>`,'',periodIndex.get(endFit.ref)??-1):'';
  const labelMarks=positioned.map(({group,event,reading,ref,x:anchor,center,width,side,lane})=>{
   const value=reading?.value;
   if(!showLabels&&value!=null)return '';
  const above=side==='above', yy=above?top-18*(lane+1):bottom+3+18*lane;
  const startY=above?yy+15:yy;
   if(ref){
    const tile=line('dt-target-leader',center,anchor,startY,y(ref.target),ref)
      +rect('dt-ref-box',center-width/2,yy,width,15,4)+text('Target '+chartNumber(ref.target),center,yy+11,'middle','dt-target-label');
    return historical?mark('dt-historical-reference','reference',ref.start,historicalReferenceDetail(ref,dailyScope),tile,'',periodIndex.get(ref)):tile;
   }
  const {fill,accent,cue,shared}=eventMarks[event.date];
  const label=`${event.id} · ${dailyFullDate.format(new Date(event.date))} · ${dailyEventDetail(group)} · ${value==null?'No eligible reading':'Daily '+ml()+' '+dailyValue(value)}`;
   const edge=above?top:bottom,markerY=showLabels?edge:top-6;
   const eventDot=`<circle class="dt-marker-dot" cx="${anchor}" cy="${markerY}" r="${cue?6:4}" fill="${fill}"/>${cueLabel(cue,anchor,markerY)}`;
   const content=showLabels
    ?line('',anchor,anchor,edge,value==null?(above?bottom:top):y(value))+line('',center,anchor,startY,edge)
      +rect('dt-marker-chip',center-width/2,yy,width,15,4)+text(event.id,center,yy+11,'middle','dt-event-label')+(value==null&&(cue||shared)?eventDot:'')
    :eventDot;
   return mark('dt-marker gc-event-marker','event',event.date,label,content,
   '--event-color:'+accent,periodIndex.get(reading?.ref)??-1);
 }).join('');
 const every=Math.max(1,Math.ceil((historical?64:67)/step));
 const labels=r.days.map((d,i)=>{
  const last=i===r.days.length-1;
  const clearance=historical?64:50;
  return last||(i%every===0&&(r.days.length-1-i)*step>=clearance)?line('dt-date-axis',x(i),x(i),axisY,axisY+4)
    +text(dailyShortDate.format(new Date(d.date)),x(i),axisY+20,last&&(historical||step<40)?'end':'middle'):'';
 }).join('');
 plot.innerHTML=`<svg viewBox="0 0 ${W} ${axisY+31}" height="${axisY+31}" role="group" aria-label="Daily ${esc(chartMetricAxis())}">
  <defs><path id="${traceId}" d="${trace}"/>${pointGradients.join('')}${layers.defs}</defs>
  ${spans.length?`<rect class="dt-plot-hit" x="${left}" y="${top}" width="${right-left}" height="${bottom-top}" fill="transparent"/>`:''}
  <text class="dt-metric-axis-title" transform="translate(12 ${mid}) rotate(-90)" text-anchor="middle">${esc(ML())}</text>
  ${layers.scales}${fills}${layers.washes}${grid}${line('dt-axis',axisX,axisX,top,bottom)}${boundaries}${targetLines}${line('dt-date-axis dt-date-rule',left,right,axisY,axisY)}${labels}
  <use href="#${traceId}" class="dt-actual dt-context-trace" style="--trace-width:${traceWidth}px"/>${layers.overlays}${fitScoreLeader}${fitMark}${cue}${callouts.map(row=>row.html).join('')}${fitScore}${labelMarks}${marks}</svg>`;
 if(endFit)plot.querySelector('.dt-fit-mark').historicalPointerDetail=event=>{
   const bounds=plot.firstElementChild.getBoundingClientRect();
   const px=(event.clientX-bounds.left)*W/bounds.width;
   const nearest=fitted.reduce((best,point)=>Math.abs(point.x-px)<Math.abs(best.x-px)?point:best);
   return historicalFitDetail(nearest,r.trend);
 };
 if(spans.length)bindRunReference(plot.firstElementChild,plot,spans,{left,right,top,bottom,width:W,showBounds});
}

function runLevelTrace(readings,value,color,x,y){
 const level=y(value);
 const path=readings.flatMap((item,index)=>item.value===value&&readings[index-1]?.value===value
  ?[`M${x(index-1)} ${level}H${x(index)}`]:[]).join(' ');
 return path?`<path class="dt-actual dt-reference-level-trace" style="--trace-color:${color}" d="${path}"/>`:'';
}

function gRecordedEvents(R){
  const state=observedState(R), result=dailyEventSelection(R,state);
  const comparison=dailyComparison(R), narrative=dailyComparisonNarrative(comparison);
  const view=reportViews('trend',state).current[0];
  const title=view==='table'?'Recorded account events':view==='comparison'?ML()+' difference by event type'
    :'Daily '+ml();
  const show=result.observed.length||result.markers.length||result.refs.length;
  const body=view==='comparison'?dailyComparisonGraphic(R,comparison,state.eventTypes)
    :view==='table'?dailyEventsTable(result)
    :'<div class="dt-frame">'+(show?dailyChartLegend(result,showSpecifications(state,'trend'))+'<div class="dt-plot"></div>'
      :'<p class="dt-empty">No eligible readings in this selection.</p>')+'</div>';
  const visual=reportChartControls('trend',state,true,view==='chart'&&(result.refs.length>0||result.markers.length>0),view==='chart'&&result.refs.some(hasBusinessBounds))+'<h4 class="g-insights-chart-title" id="g-observed-trend">'+esc(title)+'</h4>'+body;
  const details='<h4>Facts</h4><ul>'+narrative.facts.map(item=>takeawayListItem(item)).join('')+chartPeriodFact(state)+'</ul>'
    +gNextSteps(narrative.next,'Compare the recorded dates with their same-weekday benchmarks in Evidence before deciding on preventive or corrective actions.')
    +'<button type="button" id="g-trend-evidence-link" class="g-linkbtn" data-chapter="g-trend-comparison-evidence">Evidence</button>';
  return '<section id="g-observed-trend-panel" class="g-chart-container-box g-daily-aht" aria-labelledby="g-observed-trend">'
    +gSlideResult(gSlideTakeaway(narrative.takeaway,details,{labels:narrative.labels}),visual)+'</section>';
}
function dailyGuidePages(R){
  const state=observedState(R), result=dailyEventSelection(R,state);
  const types=dailyEventTypes(result.markers);
  const examples=types.length?'<div class="dt-guide-types"><table><thead><tr><th scope="col">Event type</th><th scope="col">Icon</th></tr></thead><tbody>'
    +types.map(type=>'<tr><th scope="row">'+esc(dailyEventLabel(type))+'</th><td>'+dailyEventReadingDot(type)+'</td></tr>').join('')+'</tbody></table></div>'
    :'<p>'+(result.displayEvents.length?'Event markers are hidden for this chart.':'No recorded events match this selection.')+'</p>';
  const direction=(tone,sign,title,meaning)=>'<div class="dt-guide-direction" data-performance="'+tone+'"><strong>'+title+'</strong>'
    +'<div class="dt-guide-arrow-sample">'+arrowKey(tone,sign)+'</div><span>'+meaning+'</span></div>';
  const directions='<div class="dt-guide-directions">'+dailyGapDirections(R).map(({tone,sign,label,side})=>
    direction(tone,sign,label,(side==='lower'?'Lower ':'Higher ')+ml())).join('')+'</div>';
  const limits=result.refs.some(ref=>Number.isFinite(ref.lower)&&Number.isFinite(ref.upper));
  return ['<h4>Events on the daily chart</h4>'
      +'<p>A boxed code <span class="dt-guide-event-code">E1</span> marks an event date. Hover or focus the code for the event name and any eligible reading.</p>'
      +'<p>The blue series shows Actuals. Colored dot fills identify event types. A split fill marks a date with multiple types.</p>'
      +(types.some(type=>dailyEventStyle(type).cue)?'<p>Match the fill color and number to the key. A plus sign marks multiple types. Hover or focus for their names.</p>':'')+examples
      +'<p>Gaps indicate dates without an eligible reading.</p>'
      +(result.refs.some(ref=>Number.isFinite(ref.target))?'<p class="dt-guide-reference">The amber Target line <i class="dt-target" aria-hidden="true"></i> marks the applicable target. Hover over a target period to see how its readings compare with the target.</p>':'')
      +(limits?'<p class="dt-guide-reference">The green band '+dailySpecificationKey(result.refs)+' spans the business specification limits.</p>'
        :result.refs.some(ref=>Number.isFinite(ref.lower)||Number.isFinite(ref.upper))?'<p class="dt-guide-reference">The green line '+dailySpecificationKey(result.refs)+' marks the applicable business specification limit.</p>':''),
    '<h4>Event comparison</h4>'+directions
      +'<p>Each arrow shows how much '+ml()+' differed on dates with the event type compared with the same weekdays without it. Longer arrows show larger gaps. A very short gap appears as a dot at the mean.</p>'
      +'<p>Hover over or focus an event point to see the date and its actual reading.</p>'];
}
function historicalGuideDial(R){
  const chart=document.getElementById('g-baseline-daily-panel');
  const visual=chart?.querySelector('.g-slide-visual');
  const plot=visual?.querySelector('.dt-plot');
  const width=plot?.clientWidth||(visual?visual.clientWidth-30:0);
  const direction=width>0?dailyPlotLayout(baselineDailyResult(R),width,true,true,getComputedStyle(visual).fontFamily).direction:null;
  const cue=direction?.dx>0?direction:null;
  const preference=R.analysis_setup?.direction||R.metric?.direction;
  const tone=label=>['higher_is_better','lower_is_better'].includes(preference)
    ?(label==='rising')===(preference==='higher_is_better')?'emerald':'coral':'neutral';
  const half=(label,base,sweep)=>{
    const active=cue?.label===label;
    const radius=!cue||cue.label==='level'?58:active?62:34;
    return {label,active,shape:`M${64-radius} ${base} A${radius} ${radius} 0 0 ${sweep} ${64+radius} ${base} Z`};
  };
  const halves=[half('rising',63,1),half('falling',65,0)];
  const selected=halves.find(part=>part.active);
  const outline=selected?`<defs><clipPath id="historical-guide-outline"><path d="${selected.shape}"/></clipPath></defs>
    <path class="g-historical-guide-outline" d="${selected.shape}" clip-path="url(#historical-guide-outline)"/>`:'';
  const length=cue?Math.hypot(cue.dx,cue.dy):0;
  const arrow=length?directionArrow('historical-guide-arrow',64,cue.label==='rising'?54:cue.label==='falling'?74:64,
    47*cue.dx/length,47*cue.dy/length):'';
  return '<svg class="g-historical-guide-dial" viewBox="0 0 128 128" role="img" aria-label="'
    +esc(cue?'Illustrative direction · '+cue.label:'Fitted direction unavailable')+'">'
    +halves.map(({label,shape})=>`<path data-tone="${tone(label)}" d="${shape}"/>`).join('')+outline+arrow+'</svg>';
}
function baselineDailyGuidePages(R){
  const {fit,score,qualifies}=historicalFitFinding(R);
  const band=(threshold,tone,copy,selected)=>'<div class="g-historical-guide-band" data-tone="'+tone+'"'
    +(score!==null&&selected?' data-active aria-current="true"':'')+'><strong>'+threshold+'</strong><span>'+copy+'</span></div>';
  const fitStatus=!fit?'No fitted trend is available.':score===null?'R² is unavailable for the fitted trend.'
    :'The fitted trend '+(qualifies?'meets':'is below')+' the descriptive reporting cutoff of R² 0.50.';
  return [
    '<p>'+fitStatus+'</p><div class="g-historical-guide-bands">'
      +band('&lt; 0.50','coral','Below the descriptive reporting cutoff',!qualifies)
      +band('≥ 0.50','emerald','Meets the descriptive reporting cutoff',qualifies)
      +'</div><p>A higher R² is favorable.</p>',
    historicalGuideDial(R)+(fit?'<p><strong>Illustrative direction.</strong> The arrow extends the last fitted step. R² describes the historical fit. Forecasting and formal significance use separate checks.</p>'
      :'<p>Fitted direction unavailable.</p>')
  ];
}
function trendPreview(R,draft){
  var valid=draft.start&&draft.end&&draft.start>=R.scope.start&&draft.end<=R.scope.end&&draft.start<=draft.end;
  if(!valid)return {valid:false,text:hasRecordedEvents(R)?'Choose an ordered date range within the analysis window.'
    :'Choose an ordered date range within the report period.'};
  if(hasRecordedEvents(R)){
    if(!draft.dailyLines.length||!draft.dailyDrivers.length)
      return {valid:false,text:'Select at least one Line of Business and contact driver.'};
    if(dailyEventScope(R,draft).pairs?.length===0)
      return {valid:false,text:'Choose Lines of Business and contact drivers that occur together.'};
    var result=dailyEventSelection(R,draft);
    return {valid:true,text:result.observed.length+' of '+result.days.length+' dates have eligible readings · '
      +result.displayEvents.length+' recorded events',html:dailyEventCoverage(result)};
  }
  var {view,events}=trendSelection(R,draft),days=view.by_day.filter(day=>Number.isFinite(day.value));
  var count=view.by_day.reduce((total,day)=>total+day.count,0);
  var summary=days.length?n0(days.length)+' business '+(days.length===1?'date':'dates')+' with results · '+n0(count)+' '+gCountLabel().toLowerCase()
    :count?'Daily values are unavailable for the selected observations.':'No eligible observations match this selection.';
  return {valid:true,text:summary+(draft.events&&R.calendar_events?' · '+n0(events.length)+' calendar '+(events.length===1?'event':'events'):'')};
}
function trendDraft(R){
  const state=observedState(R);
  const {start,end,events,line,driver,eventType}=state;
  if(!hasRecordedEvents(R))return {start,end,events,line,driver,eventType};
  return {start,end,events,dailyLines:state.dailyLines??R.scope.lines_of_business,
    dailyDrivers:state.dailyDrivers??R.scope.contact_types,eventTypes:state.eventTypes??dailyEventTypes(R.calendar_events||[])};
}
var REPORT_CHART_CONTROLS={
  baselineDaily:{id:"g-baseline-daily-panel",title:"Daily Trend",view:"baselineDailyView",render:baselineDailyChart,
    editable:R=>observedState(R).baselineDailyView==='table',draft:baselineDailyDates,fields:baselineDailyFields,preview:baselineDailyPreview,
    errors:baselineDailyDateErrors,inputs:{"g-baselineDailyStart":"baselineDailyStart","g-baselineDailyEnd":"baselineDailyEnd"},refresh:[]},
  stability:{id:"g-stability-panel",title:"Stability",view:"stabilityView",render:stabilityPanel,evidence:stabilityEvidence,
    views:R=>[["chart","Individuals"],...(R&&stabilitySelection(R).rangeSignals.length?[["moving-range","Moving Range"]]:[]),
      ["scale","Stability scale"],["out-of-control","Out-of-control points"]],
    scope:stabilityScope,draft:R=>({...stabilityDates(R)}),fields:stabilityFields,preview:stabilityPreview,
    inputs:{"g-stability-start":"stabilityStart","g-stability-end":"stabilityEnd"},refresh:[],
    afterApply:(state,R)=>{if(state.stabilityView==='moving-range'&&!stabilitySelection(R).rangeSignals.length)state.stabilityView='chart';}},
  trend:{id:"g-observed-trend-panel",title:"Daily trend",view:"trendView",render:gObservedTrend,evidence:trendEvidence,
    views:R=>hasRecordedEvents(R)?[["chart","Chart"],
      ...(dailyEventSelection(R,observedState(R)).displayEvents.length?[["table","Event table"]]:[]),
      ["comparison","Event comparison"]]:[["chart","Chart"],["table","Table"]],
    scope:R=>{var {start,end,line,driver}=observedState(R);return {start,end,
      ...(hasRecordedEvents(R)?dailyEventScope(R,observedState(R))
        :{lines_of_business:line?[line]:R.scope.lines_of_business,contact_types:driver?[driver]:R.scope.contact_types})};},
    fields:trendFilterFields,draft:trendDraft,preview:trendPreview,inputs:{"g-trend-line":"line","g-trend-driver":"driver","g-trend-start":"start","g-trend-end":"end","g-trend-events":"events","g-trend-event-type":"eventType"},
    request:(R,draft)=>{
      const run=dailyComparison(R)?.run,current=trendDraft(R);
      if(!hasRecordedEvents(R)||!run||["start","end","dailyLines","dailyDrivers"].every(field=>
        JSON.stringify(current[field])===JSON.stringify(draft[field])))return null;
      const {start,end,dailyLines,dailyDrivers}=draft;
      return {daily_run:run,daily_window:{start,end,lines_of_business:dailyLines,contact_types:dailyDrivers}};
    },
    commit:(R,comparison,draft)=>Object.assign(observedState(R),draft,{eventComparison:comparison}),
    afterReset:state=>{delete state.eventComparison;},
    refresh:["line","driver","eventType"],afterApply:(state,R)=>{
      if(hasRecordedEvents(R)&&state.trendView==="table"&&!dailyEventSelection(R,state).displayEvents.length)state.trendView="chart";
      hourlyTrendChanged(R);
    }},
  box:{id:"g-observed-comparison",title:"Group distributions",view:"boxView",views:()=>GROUP_VIEW_NAMES,
    render:gBreakdowns,evidence:R=>gReportGroups(R,true),scope:groupScope},
  histogram:{id:"g-observed-histogram",title:"Distribution of agent performance",view:"histogramView",render:gHistogram,evidence:R=>gHistogram(R,true),
    draft:R=>{const state=observedState(R);return {histogramType:histogramType(state),histogram:histogramView(R,state).key};},
    fields:histogramFilterFields,preview:histogramPreview,inputs:{"g-histogram-type":"histogramType","g-histogram-cohort":"histogram"},
    refresh:["histogramType"],afterApply:(state,R)=>{state.histogram=histogramView(R,state).key;}},
  hourly:{id:"g-hourly-heatmap",title:"Calendar heatmap",view:"hourlyView",render:gHourlyHeatmap,evidence:R=>gHourlyHeatmap(R,true),
    scope:R=>{var {selection,days}=R.hourly_heatmap;return {start:days[0],end:days.at(-1),
      lines_of_business:selection.line?[selection.line]:R.scope.lines_of_business,
      contact_types:selection.driver?[selection.driver]:R.scope.contact_types,group:selection.lead,shift:selection.shift};},
    fields:hourlyFilterFields,preview:hourlyPreview,draft:hourlyDraft,inputs:{"g-hourly-start":"start","g-hourly-lead":"lead","g-hourly-shift":"shift"},refresh:[],
    filterResult:R=>R.hourly_heatmap,filterSources:()=>['D06'],afterReset:state=>{state.hourlyCockpitScope=true;},
    request:(R,draft)=>({hour_run:R.hourly_heatmap.comparison_key,hour_window:draft}),
    commit:(R,result)=>{R.hourly_heatmap=result;}},
  movement:{id:"g-component-movement",title:"Before and After component movement",view:"movementView",render:componentMovement,
    scope:R=>{var s=R.insights.component_movement.selection;return {periods:[['Before',s.before_start+' to '+s.before_end],
      ['After',s.after_start+' to '+s.after_end]],group:s.group};},
    evidence:R=>componentMovementEvidence(R,R.insights.component_movement),fields:movementFilterFields,preview:movementPreview,
    draft:R=>({...R.insights.component_movement.selection}),sync:syncMovementDates,inputs:{"g-movement-before-start":"before_start","g-movement-before-end":"before_end",
      "g-movement-after-start":"after_start","g-movement-after-end":"after_end","g-movement-group":"group"},refresh:[],
    request:(R,draft)=>({component_run:R.insights.component_movement.comparison_key,component_window:draft}),
    filterResult:R=>R.insights.component_movement,
    filterSources:R=>({csat:['D06','D03'],qa_score:['D06','D04']}[R.metric.metric_id]||['D06']),
    commit:(R,result)=>{R.insights.component_movement=result;},evidenceId:"g-component-movement-evidence"},
  agents:{id:"g-agent-heatmap",title:"Performance by agent and group",view:"agentHeatmapView",render:gAgentHeatmap,evidence:R=>gAgentHeatmap(R,true),
    views:[["chart","Heatmap"],["table","Table"]],
    draft:R=>{const {group,set}=agentHeatmapSelection(R,observedState(R));return {agentHeatmapGroup:group.id,agentHeatmapMeasures:set};},
    fields:agentHeatmapFilterFields,preview:agentHeatmapPreview,inputs:{"g-agent-heatmap-group":"agentHeatmapGroup","g-agent-heatmap-measures":"agentHeatmapMeasures"},
    refresh:[],afterApply:state=>{state.agentHeatmapPage=1;}},
  gaps:{id:"g-factor-segments",title:"Adjusted group comparisons",view:"factorView",render:insSegments,evidence:R=>insSegments(R,true),
    draft:R=>({factorDimension:factorSelection(R,observedState(R)).dim}),
    fields:factorFilterFields,preview:factorPreview,inputs:{"g-factor-dimension":"factorDimension"},refresh:[]},
  directGaps:{id:"g-direct-gap-panel",title:"Group-to-group gaps",view:"directGapView",render:directGapPanel},
  relationship:{id:"g-metric-relationships-card",title:"Weekly metric relationships",view:"relationshipView",render:metricRelationships},
  cart:{id:"g-cart-profiles",title:"Historical CART performance profiles",view:"cartView",render:cartProfiles},
  projection:{id:"g-projection-panel",title:"Conditional projection",view:"projectionView",render:projectionPanel,
    views:[["chart","Chart"],["forecast","Projected weeks"],["history","Observed history"]]},
  volume:{id:"g-volume-by-date",title:"Busiest business dates",view:"volumeView",render:gReportVolume},
  external:{id:"g-external-priorities",title:"External priorities",view:"externalView",render:R=>externalPriorityPanel(R.insights,R)},
  constraints:{id:"g-constraints",title:"Controllable constraints",view:"constraintsView",render:R=>insConstraints(R.insights,R),
    scope:()=>({lines_of_business:[],contact_types:[],periods:[],note:'Recorded constraint counts cover the account. The source has no date or work-type breakdown.'})},
  shortfalls:{id:"g-shortfalls-panel",title:"Component shortfalls",view:"shortfallsView",render:R=>insComponents(R.insights,R)},
  mix:{id:"g-work-mix",title:"Work mix",view:"mixView",render:R=>insMix(R.insights,R),views:[["chart","Chart"],["waterfall","Waterfall"],["table","Table"]]},
  scenario:{id:"g-scenario-panel",title:"Conditional improvement scenario",view:"scenarioView",render:R=>insScenario(R.insights,R),
    views:R=>[["comparison","Comparison"],...(R.insights?.scenario?.glidepath?.weeks?.length?[["glidepath","Glidepath"]]:[]),["table","Table"]]},
  cohorts:{id:"g-cohorts-panel",title:"Ranked agent cohorts",view:"cohortView",render:R=>insCohorts(R.insights,R)},
  components:{id:"g-component-relationships",title:"Weekly component relationships",view:"componentView",render:componentRelationships},
  contact:{id:"g-contact-results",title:"Contact driver performance",view:"contactView",render:gContactSlide,views:contactSlideViews},
  requirements:{id:"g-requirements-panel",title:"Account requirements",view:"requirementsView",render:requirementsPanel,
    scope:R=>R.account_requirements.selection,
    evidence:R=>requirementsPanel(R,true),draft:R=>({...R.account_requirements.selection}),
    fields:requirementsFields,preview:requirementsPreview,sync:syncRequirementsDates,
    inputs:{"g-requirements-mode":"mode","g-requirements-start":"start","g-requirements-end":"end"},refresh:["mode"],
    request:(R,draft)=>({requirements_run:R.account_requirements.run,requirements_window:draft}),
    filterResult:R=>R.account_requirements,
    commit:(R,result)=>{R.account_requirements=result;}}
};
function chartFilterDefaults(key,R){
  const defaults=observedState(R).filterDefaults??={};
  if(!defaults[key]){
    const chart=REPORT_CHART_CONTROLS[key],result=chart.filterResult?.(R);
    defaults[key]={result,selection:result?.selection||chart.draft(R)};
  }
  return defaults[key];
}
function chartHasFilterOverrides(key,R){
  const chart=REPORT_CHART_CONTROLS[key];
  if(key==="box"){
    const G=groupView(R);
    return ["chart","table"].includes(G.view)&&(G.dim!==G.defaultGroup||G.view==="chart"&&G.availableLetters.includes(G.state.groupLetter));
  }
  if(!chart.fields)return false;
  const saved=chartFilterDefaults(key,R);
  const applied=chart.filterResult?.(R)?.selection||chart.draft(R);
  return Object.entries(saved.selection).some(([field,value])=>{
    const current=applied[field];
    return Array.isArray(value)?current.length!==value.length||value.some(item=>!current.includes(item)):current!==value;
  });
}
function reportViews(key,state,R=xR()){
  var chart=REPORT_CHART_CONTROLS[key],views=typeof chart.views==='function'?chart.views(R):chart.views||[["chart","Chart"],["table","Table"]];
  var index=Math.max(0,views.findIndex(view=>view[0]===state[chart.view]));
  return {current:views[index],views,index};
}
function reportViewControl(key,state){
  const {views,index}=reportViews(key,state);
  if(views.length<2)return '';
  const option=([value,label],i)=>'<option value="'+esc(value)+'"'+(i===index?' selected':'')+'>'+esc(label)+'</option>';
  const step=(offset,label,disabled)=>'<button type="button" class="g-compact-chart-control" id="g-'+key+'-view-'+label.toLowerCase()
    +'" data-chart-view-step="'+offset+'"'+(key==='box'?' aria-label="'+label+' view"':'')+(disabled?' disabled':'')+'>'+label+'</button>';
  return '<div class="g-chart-view-group" data-chart-views="'+key+'" role="group" aria-label="Chart view controls">'
    +'<span class="g-chart-view-choice"><select class="g-compact-chart-control" id="g-'+key+'-view" data-chart-view="'+key+'" aria-label="View">'
    +views.map(option).join('')+'</select><i class="g-chart-view-chevron" aria-hidden="true"></i></span>'
    +step(-1,'Previous',index===0)+step(1,'Next',index===views.length-1)+'</div>';
}
function setReportView(key,value){
  const result=xR(),chart=REPORT_CHART_CONTROLS[key],state=observedState(result);
  const {current,views}=reportViews(key,state);
  if(current[0]===value||!views.some(([id])=>id===value))return;
  const guide=document.querySelector('.g-guide.is-open');
  if(guide)gSetGuide(guide,false);
  state[chart.view]=value;
  if(key==="box")closeChartFilter();
  redrawObservedChart(chart.id,chart.render(result));
  if(key==="box")updateChartEvidence(key,result);
}
document.addEventListener('change',event=>{
  const {chartView}=event.target.dataset;
  if(chartView)setReportView(chartView,event.target.value);
  else if(["g-box-dimension","g-box-letter"].includes(event.target.id))groupChangeChoice(event.target);
});
function showSpecifications(state,key){return state.specifications?.[key]===true;}
function hasBusinessBounds(ref){return Number.isFinite(ref?.lower)||Number.isFinite(ref?.upper);}
function chartLabelsShown(state,key){return state.labels?.[key]!==false;}
function reportChartControls(key,state,showView=true,hasLabels=false,hasSpecifications=false,choices=""){
  var chart=REPORT_CHART_CONTROLS[key],[,active]=reportViews(key,state).current;
  var label='Focus mode: '+reportChartTitle(chart)+', '+active;
  var icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/></svg>';
  var specificationLabel="Allowed range";
  return (showView?reportViewControl(key,state):'')+choices
    +'<button type="button" class="btn secondary g-compact-chart-control" id="g-'+key+'-explore" data-chart-explore="'+key+'"'+(key==='box'?'':' aria-haspopup="dialog"')+' aria-expanded="false" aria-controls="g-chart-filter">Explore your data</button>'
    +(chartHasFilterOverrides(key,xR())?'<button type="button" class="btn secondary g-compact-chart-control g-chart-reset" id="g-'+key+'-reset" data-chart-reset="'+key+'">'+gIcon('M3 12a9 9 0 1 1 2.6 6.4M3 5v7h7',14)+'Reset filters</button>':'')
    +(hasLabels?'<button type="button" class="btn secondary g-compact-chart-control" id="g-'+key+'-labels" data-chart-labels="'+key+'" aria-label="Chart labels" aria-pressed="'+chartLabelsShown(state,key)+'">Chart labels · '+(chartLabelsShown(state,key)?'On':'Off')+'</button>':'')
    +(hasSpecifications?'<button type="button" class="btn secondary g-compact-chart-control" id="g-'+key+'-specifications" data-chart-specifications="'+key+'" aria-label="'+specificationLabel+'" aria-pressed="'+showSpecifications(state,key)+'">'+specificationLabel+' · '+(showSpecifications(state,key)?'On':'Off')+'</button>':'')
    +'<button type="button" class="btn secondary g-focus-mode g-compact-chart-control" id="g-'+key+'-expand" data-chart-expand="'+key+'" aria-label="'+esc(label)+'"><span>Focus mode</span>'+icon+'</button>';
}
function reportChartTitle(chart){
  return chart===REPORT_CHART_CONTROLS.trend&&hasRecordedEvents(xR())?'Recorded events':chart.title;
}
function chartDialogFields(modal){return modal.chart.fields(modal.result,modal.draft).replaceAll(' data-observed-chart','');}
function chartDialogHtml(modal){
  var close='<button type="button" id="g-modal-close" class="btn secondary g-compact-chart-control" aria-label="Close Focus mode">Close</button>';
  if([REPORT_CHART_CONTROLS.baselineDaily,REPORT_CHART_CONTROLS.box].includes(modal.chart))close='<div class="g-historical-focus-actions">'+close+'</div>';
  return {className:'g-settings-modal g-trend-focus',html:
    '<div class="g-modal-body-wrap"><div class="g-modal-header-bar"><h3 id="g-modal-h" tabindex="-1">'+esc(modal.card.querySelector('#g-component-movement-title')?.textContent||reportChartTitle(modal.chart))+'</h3>'
    +close+'</div><div class="g-modal-scroll-pane"></div></div>'};
}
var chartFilter=null;
function positionChartPopover(panel,trigger,beside=false){
  var anchor=trigger.getBoundingClientRect(),zoom=panel.currentCSSZoom||1,margin=8;
  if(panel.id==='guide-g-slide-recorded-events'){
    const bounds=panel.getBoundingClientRect(),right=anchor.right+8;
    panel.style.left=Math.max(12,right+bounds.width<=innerWidth-12?right:anchor.left-bounds.width-8)/zoom+'px';
    panel.style.top=Math.max(12,Math.min(anchor.top,innerHeight-bounds.height-12))/zoom+'px';
    return;
  }
  panel.style.maxWidth=(window.innerWidth-2*margin)/zoom+'px';
  var filter=panel.classList.contains('g-filter-popover');
  if(!filter)panel.style.maxHeight=(window.innerHeight-(panel.id==='guide-g-slide-groups'?24:2*margin))/zoom+'px';
  var bounds=panel.getBoundingClientRect();
  var scrollBody=filter&&(panel.querySelector('.g-filter-scroll')||panel);
  var naturalHeight=bounds.height+(scrollBody?(scrollBody.scrollHeight-scrollBody.clientHeight)*zoom:0);
  if(beside){
    var right=anchor.right+margin,left=anchor.left-bounds.width-margin;
    var nextTo=right+bounds.width<=window.innerWidth-margin?right:left>=margin?left:null;
    if(nextTo!==null){
      panel.style.left=nextTo/zoom+'px';
      panel.style.top=Math.max(margin,Math.min(anchor.top,window.innerHeight-bounds.height-margin))/zoom+'px';
      return;
    }
  }
  var anchorBottom=anchor.bottom;
  var below=window.innerHeight-anchorBottom-margin*2,above=anchor.top-margin*2;
  var flip=naturalHeight>below&&above>below;
  var space=Math.max(0,flip?above:below);
  if(panel.matches('.g-historical-explore,.g-group-popover,#guide-g-slide-daily,#guide-g-slide-groups'))space=Math.min(space,innerHeight-24);
  panel.style.maxHeight=space/zoom+'px';
  panel.style.top=(flip?Math.max(margin,anchor.top-panel.getBoundingClientRect().height-margin):anchorBottom+margin)/zoom+'px';
  panel.style.left=Math.max(margin,Math.min(beside?anchor.right-bounds.width:anchor.left,window.innerWidth-bounds.width-margin))/zoom+'px';
}
function closeChartFilter(focus=false){
  if(!chartFilter)return;
  if(cockpitDrag?.control.dataset.dailyChoice)finishCockpitDrag(false);
  var {panel,trigger}=chartFilter;
  chartFilter=null;
  panel.remove();
  trigger.setAttribute("aria-expanded","false");
  if(focus&&trigger.isConnected)trigger.focus({preventScroll:true});
}
function chartAppliedScope(chart,R){
  var scope=R.scope,selected=chart.scope?.(R)||scope,group=chart===REPORT_CHART_CONTROLS.box;
  var groups=[['Account',[scope.account]],[group?'Line of Business':'Lines of Business',selected.lines_of_business??scope.lines_of_business],
    ['Contact drivers',selected.contact_types??scope.contact_types],[group?'Group by':'Group',[selected.group]],['Shift',[selected.shift]]];
  var pills=groups.map(([name,values])=>[name,(values||[]).filter(Boolean)]).filter(([,values])=>values.length)
    .map(([name,values])=>'<dt>'+esc(name)+'</dt><dd>'+values.map(value=>'<span class="g-chart-scope-pill">'+esc(value)+'</span>').join(' ')+'</dd>').join('');
  var periods=(selected.periods||[['From',selected.start],['Until',selected.end]]).filter(([,value])=>value)
    .map(([name,value])=>'<div><dt>'+esc(name)+'</dt><dd>'+esc(value)+'</dd></div>').join('');
  var heading=chart.scope?'Applied analysis scope':'Cockpit scope';
  return '<section class="g-chart-applied-scope" aria-label="'+heading+'">'+(group?'':'<h4>'+heading+'</h4>')
    +(pills?'<dl class="g-chart-scope-groups">'+pills+'</dl>':'')
    +(periods?'<dl class="g-chart-scope-periods">'+periods+'</dl>':'')+(selected.note?'<p>'+esc(selected.note)+'</p>':'')+'</section>';
}
function chartPeriodFact({start,end}){
  return '<li class="g-chart-period-fact">'+esc('From '+start+' Until '+end)+'</li>';
}
function openChartFilter(trigger,key,chart,result){
  if(chartFilter?.trigger===trigger){closeChartFilter(true);return;}
  closeChartFilter();
  var guide=document.querySelector(".g-guide.is-open");
  if(guide)gSetGuide(guide,false);
  var draft=chart.draft?.(result);
  var group=key==='box',historical=key==="baselineDaily",daily=key==="trend"&&hasRecordedEvents(result),scrollFilter=daily||historical;
  var panel=document.createElement("section");
  panel.id="g-chart-filter";
  panel.className="g-chart-popover g-filter-popover"+(group?" g-group-popover":"")+(daily?' g-filter-popover--multi':'')+(historical?' g-historical-explore':'');
  panel.setAttribute("popover","manual");
  panel.setAttribute("role",group?"region":"dialog");
  if(group)panel.setAttribute("aria-labelledby","g-group-explore-title");
  else panel.setAttribute("aria-label","Explore your data");
  chartFilter={chart,key,result,draft,panel,trigger};
  var scope=chartAppliedScope(chart,result);
  if(chart.fields&&chart.editable?.(result)!==false){
    var preview=chart.preview(result,draft);
    var compact=daily?' g-compact-chart-control':'';
    var actions='<div class="g-chart-filter-actions"><button type="button" class="btn secondary'+compact+'" id="g-trend-cancel">Cancel</button>'
      +'<button type="submit" class="btn'+compact+'" id="g-trend-apply"'+(preview.valid?'':' disabled')+'>Apply</button></div>';
    var heading=daily?'<div class="g-daily-explore-heading"><h4 tabindex="-1">Explore your data</h4>'+actions+'</div>':'';
    panel.innerHTML=(scrollFilter?'':scope)+'<form id="g-trend-filter-form">'+heading
    +(scrollFilter?'<div class="g-filter-scroll" role="region" aria-label="Filter options" tabindex="0">'+scope:'')
    +'<div class="g-trend-fields'+(daily?' g-daily-fields':'')+'">'+chartDialogFields(chartFilter)+'</div>'
    +'<aside class="g-trend-preview"><h4>Selection preview</h4><p id="g-trend-preview" role="status">'+esc(preview.text)+'</p>'
    +'<div id="g-trend-preview-detail">'+(preview.html||'')+'</div></aside>'+(scrollFilter?'</div>':'')
    +(daily?'':actions)+'</form>';
  }else panel.innerHTML=(historical?'<div class="g-filter-scroll">'+scope+'</div>':scope)
    +(group?'':'<div class="g-chart-filter-actions"><button type="button" class="btn secondary" id="g-trend-cancel">Close</button></div>');
  if(historical||group)panel.insertAdjacentHTML('afterbegin','<h4'+(group?' id="g-group-explore-title"':'')+' class="g-historical-explore-heading" tabindex="-1">Explore your data</h4>');
  trigger.after(panel);
  trigger.setAttribute("aria-expanded","true");
  panel.showPopover();
  chart.sync?.(chartFilter);
  positionChartPopover(panel,trigger);
  (panel.querySelector(".g-daily-explore-heading h4,.g-historical-explore-heading")||panel.querySelector("input:not(:disabled),select:not(:disabled)")||panel.querySelector("button")).focus({preventScroll:true});
}
function openChartDialog(trigger){
  var key=trigger.dataset.chartExpand||trigger.dataset.chartExplore,chart=REPORT_CHART_CONTROLS[key];
  var R=xR(),current=S.modal,card=document.getElementById(chart.id);
  if(!R||!card||(current&&current.chartMode!=="focus"))return;
  if(trigger.dataset.chartExplore){openChartFilter(trigger,key,chart,R);return;}
  if(current)return;
  closeChartFilter();
  var guide=document.querySelector(".g-guide.is-open");
  if(guide)gSetGuide(guide,false);
  var placeholder=document.createElement('div');
  placeholder.style.height=card.offsetHeight+'px';
  var toolbar=trigger.closest(".g-slide-toolbar");
  var slide=card.closest('.g-question-slide'), toolbarPlaceholder, guidePlaceholder;
  var focusGuide=slide?.querySelector('.g-slide-heading>.g-guide');
  if(focusGuide){
    guidePlaceholder=document.createComment('Threshold Guide');
    focusGuide.before(guidePlaceholder);
  }
  if(card.classList.contains('g-daily-aht')){
    placeholder.className='g-daily-focus-origin';
    if(toolbar){
      toolbarPlaceholder=toolbar.cloneNode(true);
      toolbarPlaceholder.inert=true;
      toolbarPlaceholder.setAttribute('aria-hidden','true');
      toolbarPlaceholder.querySelectorAll('[id]').forEach(control=>control.removeAttribute('id'));
      toolbar.before(toolbarPlaceholder);
    }
    if(slide)gMarkInsightsNav(slide.id);
  }
  if(key==="box")groupScrollPosition(card);
  card.replaceWith(placeholder);
  S.modal={chartMode:"focus",chart,result:R,card,toolbar,toolbarPlaceholder,placeholder,
    guide:focusGuide,guidePlaceholder,slide,from:trigger.id,top:window.scrollY};
  retainFocusedTakeaway(S.modal);
  renderModal();setModalBackground();
  sizeChartTables();
  if(key==='box')restoreGroupScroll(card);
  document.getElementById(key==='baselineDaily'||key==='box'?'g-modal-close':'g-modal-h').focus({preventScroll:true});
}
function closeChartDialog(){
  var modal=S.modal;
  if(!modal?.chartMode)return;
  if(modal.chart===REPORT_CHART_CONTROLS.box)groupScrollPosition(modal.card);
  if(resetPointInspection(modal.card))closeReadingDetail();
  closeChartFilter();
  if(modal.guide){
    if(modal.guide.classList.contains('is-open'))gSetGuide(modal.guide,false);
    modal.guidePlaceholder.replaceWith(modal.guide);
  }
  var slide=modal.placeholder.closest(".g-question-slide");
  var header=slide?.querySelector(".g-slide-heading");
  if(modal.toolbarPlaceholder?.isConnected)modal.toolbarPlaceholder.replaceWith(modal.toolbar);
  else if(header&&modal.toolbar)header.insertBefore(modal.toolbar,modal.chart===REPORT_CHART_CONTROLS.box?null:header.querySelector(".g-guide"));
  if(modal.placeholder.isConnected)modal.placeholder.replaceWith(modal.card);
  if(slide)syncSlideTitle(slide);
  S.modal=null;
  renderModal();setModalBackground();
  window.scrollTo({top:modal.top,behavior:"instant"});
  sizeChartTables();
  if(modal.chart===REPORT_CHART_CONTROLS.box)restoreGroupScroll(modal.card);
  (document.getElementById(modal.from)||modal.toolbar?.querySelector('[data-chart-view],[data-observed-chart]'))?.focus({preventScroll:true});
}
function refreshChartPreview(modal){
  modal.chart.sync?.(modal);
  var preview=modal.chart.preview(modal.result,modal.draft);
  document.getElementById('g-trend-preview').textContent=preview.text;
  document.getElementById('g-trend-preview-detail').innerHTML=preview.html||'';
  document.getElementById('g-trend-apply').disabled=!preview.valid;
  if(modal.chart.errors){
    for(const [field,invalid] of Object.entries(modal.chart.errors(modal.result,modal.draft)))
      modal.panel.querySelector('#g-'+field).setAttribute('aria-invalid',String(invalid));
  }
  positionChartPopover(modal.panel,modal.trigger);
}
function readDailyChoices(control){
  var modal=chartFilter;
  if(!modal||modal.pending||!modal.panel.contains(control))return;
  modal.draft[control.dataset.dailyChoice]=[...control.querySelectorAll('input:checked')].map(option=>option.value);
  refreshChartPreview(modal);
}
document.addEventListener("input",function(e){
  var t=e.target,modal=chartFilter;
  if(t.form?.id!=="g-trend-filter-form"||!modal)return;
  var choices=t.closest('[data-daily-choice]');
  if(choices){readDailyChoices(choices);return;}
  var key=modal.chart.inputs[t.id];
  if(!key)return;
  modal.draft[key]=t.type==='checkbox'?t.checked:t.value;
  if(key==='histogramType')modal.draft.histogram='overall';
  if(modal.chart.refresh.includes(key)){
    t.form.querySelector(".g-trend-fields").innerHTML=chartDialogFields(modal);
    document.getElementById(t.id)?.focus({preventScroll:true});
  }
  refreshChartPreview(modal);
});
document.addEventListener("submit",async function(e){
  if(e.target.id!=="g-trend-filter-form")return;
  e.preventDefault();
  var modal=chartFilter,R=xR();
  if(!modal||modal.result!==R||modal.pending||!modal.chart.preview(R,modal.draft).valid)return;
  var chart=modal.chart,state=observedState(R);
  var scopedRequest=chart.request?.(R,modal.draft);
  if(scopedRequest){
    var status=document.getElementById('g-trend-preview'),apply=document.getElementById('g-trend-apply');
    if(!state.resultRequest){status.textContent='Run the analysis again to apply this selection.';return;}
    var fields=[...e.target.elements].filter(field=>!field.disabled);
    modal.pending=true;
    fields.forEach(field=>field.disabled=true);
    apply.disabled=true;
    status.innerHTML=busyLabel('Updating results…');
    try{
      var response=await api('/api/result',{...JSON.parse(state.resultRequest),...scopedRequest});
      if(chartFilter!==modal||xR()!==R)return;
      if(response.status!==200){
        if(scopedRequest.daily_window&&response.body.error_code==='DAILY-SOURCE-CHANGED'){
          state.eventSourceInvalid=true;
          closeChartFilter(true);
          if(state.trendView==='table')state.trendView='chart';
          redrawObservedChart(chart.id,chart.render(R));
          updateChartEvidence(modal.key,R);
          return;
        }
        status.textContent=response.body.message||'The selection could not be applied.';
        return;
      }
      if(scopedRequest.daily_window&&!dailyEventSourceCurrent(R))return;
      chart.commit(R,response.body,modal.draft);
    }catch(error){
      if(chartFilter===modal)status.textContent='The selection could not be applied. Try again.';
      return;
    }finally{
      modal.pending=false;
      if(chartFilter===modal){fields.forEach(field=>field.disabled=false);apply.disabled=false;}
    }
  }else Object.assign(state,modal.draft);
   const evidence=modal.trigger.closest('#g-report-evidence');
   closeChartFilter(true);
   refreshChartSelection(modal.key,R);
   if(evidence)focusChartExplore(modal.key,evidence);
});
function focusChartExplore(key,evidence){
  const id='g-'+key+'-explore';
  (evidence?evidence.querySelector('#'+id):document.getElementById(id))?.focus({preventScroll:true});
}
function refreshChartSelection(key,R){
  const chart=REPORT_CHART_CONTROLS[key];
  chart.afterApply?.(observedState(R),R);
  redrawObservedChart(chart.id,chart.render(R));
  updateChartEvidence(key,R);
}
function resetChartFilters(trigger){
  const key=trigger.dataset.chartReset,R=xR();
  if(!R||!chartHasFilterOverrides(key,R))return;
  const chart=REPORT_CHART_CONTROLS[key],state=observedState(R);
  const evidence=trigger.closest('#g-report-evidence');
  if(key==="box"){
    closeChartFilter();
    Object.assign(state,{groupDimension:null,groupLetter:"",groupPin:null,groupScroll:null,resetGroupScroll:true});
    refreshChartSelection(key,R);
    focusChartExplore(key,evidence);
    return;
  }
  if(chart.filterSources&&state.resultRequest){
    const before=JSON.parse(state.resultRequest).optional_uploads||{},current=optionalUploadIds();
    if(chart.filterSources(R).some(source=>before[source]!==current[source])){
      let status=trigger.nextElementSibling;
      if(!status?.classList.contains('g-chart-reset-status')){
        status=document.createElement('span');
        status.className='g-chart-reset-status muted';
        status.setAttribute('role','status');
        trigger.after(status);
      }
      status.textContent='A source changed. Run the analysis again to reset these filters.';
      return;
    }
  }
  closeChartFilter();
  const baseline=chartFilterDefaults(key,R);
  if(baseline.result)chart.commit(R,baseline.result);
  else Object.assign(state,baseline.selection);
  chart.afterReset?.(state);
  refreshChartSelection(key,R);
  focusChartExplore(key,evidence);
  document.getElementById('live').textContent='Cockpit scope restored for '+reportChartTitle(chart)+'.';
}
function updateChartEvidence(key,R){
  var chart=REPORT_CHART_CONTROLS[key];
  var id=key==="trend"&&hasRecordedEvents(R)?"g-recorded-events-evidence":chart.evidenceId||"g-"+key+"-evidence";
  var evidence=document.getElementById(id);
  var section=evidence?.closest('.g-evidence-question');
  if(section&&chart.evidence&&(key!=='trend'||dailyEventSourceCurrent(R))){
    var generated=generatedQuestion(R,section.id.slice('evidence-'.length));
    if(!generated.evidence){
      const copy=gEvidenceCopy(evidence);
      copy.querySelectorAll('button').forEach(button=>button.remove());
      generated.evidence={id,copy,text:evidence.textContent};
    }
  }
  var chartCopy=evidence?.querySelector('#'+chart.id);
  if(chartCopy){
    if(chartCopy!==document.getElementById(chart.id))chartCopy.outerHTML=chart.render(R);
    return;
  }
  if(evidence&&chart.evidence){
    if(chart.evidenceId)evidence.outerHTML=chart.evidence(R);
    else evidence.innerHTML=chart.evidence(R);
  }
}
function gCalendarEvents(events,eventType,identify=true){
  if(!events.length)return '<p class="muted">No '+(eventType?'events of this type':'calendar events')+' match the selected dates and Lines of Business.</p>';
  return '<section'+(identify?' id="g-calendar-events" aria-labelledby="g-calendar-events-title"':' aria-label="Account events"')+'><h4'+(identify?' id="g-calendar-events-title"':'')+'>Account events ('+n0(events.length)+')</h4>'
    +'<div class="scroll g-event-table" tabindex="0" aria-label="Account event records"><table><thead><tr><th scope="col">Event ID</th><th scope="col">Business date</th><th scope="col">Account event</th><th scope="col">Scope</th></tr></thead><tbody>'
    +events.map(function(event){
      return '<tr><th scope="row"><span class="g-event-id">'+esc(event.id)+'</span></th><td>'+esc(event.date)+'</td><td>'+esc(event.type.replace(/_/g," "))+(event.details?' · '+esc(event.details):'')+'</td><td>'+esc(event.lines_of_business.join(", "))+'</td></tr>';
    }).join("")+'</tbody></table></div></section>';
}
function heatmapColors(R,maximum){
  var direction=R.analysis_setup?.direction||R.metric.direction,scoring=R.metric.scoring;
  var assessment=R.target_assessment;
  var spec=assessment?.status==='published'&&assessment.overall?.classified?assessment.overall.specification:null;
  if(direction==='within_bounds'){
    if(!Number.isFinite(spec?.lower)||!Number.isFinite(spec?.upper))return null;
    return {score:value=>+(spec.lower<=value&&value<=spec.upper),label:'Red outside the report range. Green from '+fcValue(spec.lower)+' to '+fcValue(spec.upper)+'.'};
  }
  var red,green,lower=direction==='lower_is_better';
  if(direction==='monitor_only'){red=0;green=maximum;}
  else if(metricKind()==='percent'){red=lower?100:0;green=lower?0:100;}
  else if(scoring?.scoring_type==='scale'){red=lower?scoring.scale_end:scoring.scale_start;green=scoring.cutoff;}
  else{red=lower?spec?.upper:spec?.lower;green=xHasTarget(R);}
  if(!Number.isFinite(red)||!Number.isFinite(green)||(direction==='monitor_only'?green<=red:lower?green>=red:green<=red))return null;
  return {score:value=>Math.max(0,Math.min(1,(value-red)/(green-red))),
    label:(direction==='monitor_only'?'Magnitude in the source dataset. ':'Report color references. ')
      +'Red at '+fcValue(red)+'. Green at '+fcValue(green)+'.'};
}
function hourlyCellColor(colors,value){
  const amount=Math.round(colors.score(value)*100);
  if(colors.neutral)return 'color-mix(in srgb,var(--aegean-600) '+Math.round(10+.36*amount)+'%,var(--surface))';
  return 'color-mix(in srgb,color-mix(in srgb,var(--emerald-700) '+amount+'%,var(--coral-700)) 36%,var(--surface))';
}
function hourlyColors(R,map){
  var direction=R.analysis_setup?.direction||R.metric.direction;
  var configured=direction==='monitor_only'?null:heatmapColors(R,map.maximum);
  if(configured)return configured;
  var values=map.cells.map(cell=>cell.value).filter(Number.isFinite);
  if(!values.length)return null;
  var min=Math.min(...values),max=Math.max(...values);
  return {score:value=>min===max?0.5:(value-min)/(max-min),
    neutral:true,label:'Darker blue marks higher observed values, from '+fcValue(min)+' to '+fcValue(max)+'.'};
}
function hourlyDraft(R){
  var applied=R.hourly_heatmap.selection,state=hourlyTrendScope(R);
  if(!state)return {...applied};
  var start=applied.start<state.start||applied.start>state.end?state.start:applied.start;
  return {start,end:state.end,line:state.line,driver:state.driver,lead:applied.lead,shift:applied.shift};
}
function hourlyTrendScope(R){
  const state=observedState(R);
  if(state.hourlyCockpitScope)return {start:R.scope.start,end:R.scope.end,line:'',driver:''};
  if(!hasRecordedEvents(R))return state;
  const {lines,drivers}=dailyWorkFilters(R,state);
  if(lines?.length>1||drivers?.length>1)return null;
  return {start:state.start,end:state.end,line:lines?.[0]||'',driver:drivers?.[0]||''};
}
function chartDateField(id,label,value,min,max){
  return '<label for="'+id+'">'+label+'<input type="date" id="'+id+'" value="'+esc(value)+'" min="'+esc(min)+'" max="'+esc(max)+'" required></label>';
}
function hourlyFilterFields(R,draft){
  var map=R.hourly_heatmap,state=hourlyTrendScope(R)||map.selection;
  function choice(key,label,values){
    return values.length?observedSelect('g-hourly-'+key,label,[['','All']].concat(values.map(value=>[value,value])),draft[key]):'';
  }
  return chartDateField('g-hourly-start','First date',draft.start,state.start,state.end)
    +choice('lead','Agent group by team lead',map.leads)+choice('shift','Configured shift window',map.shifts);
}
function hourlyPreview(R,draft){
  var state=hourlyTrendScope(R)||R.hourly_heatmap.selection;
  if(!draft.start||draft.start<state.start||draft.start>state.end)return {valid:false,text:'Choose a first date within the applicable heatmap dates.'};
  var last=draft.start;
  for(var day=1;day<7&&last<draft.end;day++)last=nextDay(last);
  return {valid:true,text:[draft.start+' to '+last,draft.line||'All Lines of Business',draft.driver||'All contact drivers',
    draft.lead||'All team leads',draft.shift||'All hours'].join(' · ')};
}
function hourlyResultsTable(map){
  return '<div class="scroll" tabindex="0" aria-label="Hourly values"><table><thead><tr><th scope="col">Business date</th><th scope="col">Local hour</th><th scope="col">'+esc(chartMetricAxis())+'</th><th scope="col">'+esc(gCountLabel())+'</th></tr></thead><tbody>'
    +[...map.cells].sort((a,b)=>a.date.localeCompare(b.date)||a.hour-b.hour).map(cell=>'<tr><th scope="row">'+esc(cell.date)+'</th><td>'+String(cell.hour).padStart(2,'0')+':00</td><td>'+esc(cell.value===null?'Unavailable':fcValue(cell.value))+'</td><td>'+n0(cell.count)+'</td></tr>').join('')
    +'</tbody></table></div>';
}
function hourlyScopeNotice(map,R){
  var state=hourlyTrendScope(R);
  if(!state)return 'This heatmap uses its own applied scope because Recorded events has multiple groups selected.';
  var applied=map.selection;
  return applied.line!==state.line||applied.driver!==state.driver||applied.start<state.start||map.days.at(-1)>state.end
    ?'Apply heatmap filters to use the current trend selection.':'';
}
function gHourlyHeatmap(R,evidence=false){
  var map=R.hourly_heatmap;
  var heading='<h3 id="g-hourly-title">Performance by calendar day and hour</h3>';
  if(!map)return gSlideTakeaway('Hourly results require timestamped primary contact records.');
  var s=map.selection,state=observedState(R),colors=hourlyColors(R,map);
  var cells=new Map(map.cells.map(cell=>[cell.date+'-'+cell.hour,cell]));
  var peak=map.cells.reduce((best,cell)=>cell.count>=10&&Number.isFinite(cell.value)&&(!best||cell.value>best.value)?cell:best,null);
  var peaks=peak?map.cells.filter(cell=>cell.count>=10&&cell.value===peak.value):[];
  var takeaway=peaks.length?gSlideTakeaway('The highest observed '+ml()+' among eligible hours was '+fcValue(peak.value)+'.',
    '<h4>Facts</h4><ul><li>Local time · '+esc(map.zone)+'</li>'+peaks.map(cell=>'<li>'+esc(cell.date+' at '+String(cell.hour).padStart(2,'0')+':00 · '+n0(cell.count)+' eligible contacts')+'</li>').join('')+'</ul>'
    +gTakeawayMeaning('An hour needs at least 10 eligible contacts to count toward this peak.'))
    :gSlideTakeaway('No hourly result was available with at least 10 eligible contacts.','<h4>Facts</h4><p>Local time · '+esc(map.zone)+'</p>');
  var selection={...s,agentGroup:s.lead?'Team lead '+s.lead:null,start:map.days[0],end:map.days.at(-1)};
  var scope=evidence?chartScopeTitle(R,'Calendar heatmap',selection):presentationScopeTitle(R,selection);
  if(evidence)return '<h3>Calendar heatmap evidence</h3>'+scope+'<p>Primary contact occurrence time in '+esc(map.zone)
    +'. Repeated clock hours share a cell.</p>'+(colors?'<p>'+esc(colors.label)+'</p>':'')+hourlyResultsTable(map)+takeaway;
  var body=Array.from({length:24},(_,hour)=>{
    var time=String(hour).padStart(2,'0')+':00';
    return '<tr><th scope="row">'+time+'</th>'+map.days.map(day=>{
      var cell=cells.get(day+'-'+hour);
      if(!cell)return '<td class="g-hourly-missing"><span aria-label="No eligible observations">—</span></td>';
      if(cell.value===null)return '<td title="Hourly totals exceed the supported numeric range.">Unavailable<small>n = '+n0(cell.count)+'</small></td>';
      var tone=colors?' style="--heat-color:'+hourlyCellColor(colors,cell.value)+'"':'';
      var exact=String(cell.value/durationFactor())+' '+durationUnitSymbol()+' · '+n0(cell.count)+' observations';
      return '<td'+tone+' title="'+esc(exact)+'" aria-label="'+esc(exact)+'">'+esc(chartNumber(cell.value))+'<small>n = '+n0(cell.count)+'</small></td>';
    }).join('')+'</tr>';
  }).join('');
  var grid='<div class="scroll"><table class="g-hourly-grid"><caption>'+esc(ML()+' and eligible observations by local hour and date')+'</caption>'
    +'<thead><tr><th scope="col">Local hour</th>'+map.days.map(day=>'<th scope="col">'+esc(day)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
  return '<section id="g-hourly-heatmap" class="g-chart-container-box" aria-labelledby="g-hourly-title">'+heading+scope
    +'<div class="g-observed-filters">'+reportChartControls("hourly",state)+'</div>'
    +'<p class="muted" id="g-hourly-status" role="status">'+hourlyScopeNotice(map,R)+'</p>'
    +gSlideResult(takeaway,state.hourlyView==="table"?hourlyResultsTable(map):'<figure class="g-insights-plot-frame">'
      +hourlyScaleLegend(map,colors)+grid+'</figure>')
    +'</section>';
}
function hourlyScaleLegend(map,colors){
  const values=map.cells.map(cell=>cell.value).filter(Number.isFinite);
  if(!colors||!values.length)return '';
  const low=Math.min(...values),high=Math.max(...values);
  const left=38,right=362,center=15,vertices=scaleArrowVertices(left,right,15,15,center,9.5,14.5);
  const marks=Array.from({length:12},(_,i)=>{
    const position=index=>left+(right-left)*index/12;
    const color=hourlyCellColor(colors,low+(high-low)*(i+.5)/12);
    return '<polygon fill="'+color+'" points="'+scaleBandPolygon(vertices,position(i),position(i+1),1).map(([y,x])=>x+','+y).join(' ')+'"/>';
  }).join('');
  return '<svg class="g-hourly-legend" viewBox="0 0 400 47" role="img" aria-label="'+esc(ML()+' color scale')+'">'
    +marks+'<text x="'+left+'" y="44" text-anchor="start">'+esc(fcValue(low))+'</text>'
    +'<text x="'+right+'" y="44" text-anchor="end">'+esc(fcValue(high))+'</text></svg>';
}
function hourlyTrendChanged(R){
  delete observedState(R).hourlyCockpitScope;
  var status=document.getElementById('g-hourly-status');
  if(status)status.textContent=hourlyScopeNotice(R.hourly_heatmap,R);
}
function gArt(id,num,title,desc,body,src){var at=gVisibleChapters().map(function(c){return c[0];}).indexOf(id);if(at>=0)num=at+1;return '<article class="g-chapter-article" id="'+id+'" aria-labelledby="'+id+'-h"'+src+'><header class="g-chapter-heading"><h2 id="'+id+'-h" tabindex="-1">Chapter '+num+': '+esc(title)+'</h2>'+(desc?'<p class="g-ch-desc">'+esc(desc)+'</p>':'')+'</header>'+body+'</article>';}
function gQuestionSlide(id,question,body){
  if(!body)return '';
  var daily=id==="g-slide-recorded-events";
  var guide=gGuideControl(id,question),toolbar='<div class="g-slide-toolbar" role="group" aria-label="Slide controls"></div>';
  return '<section class="g-question-slide g-slide-frame'+(daily?' g-daily-aht-slide':'')+'" id="'+id+'" aria-labelledby="'+id+'-question">'
    +'<header class="g-slide-heading"><h3 class="g-slide-question" id="'+id+'-question">'+esc(question)+'</h3>'
    +(id==='g-slide-groups'?guide+toolbar:toolbar+guide)+'</header>'
    +'<div class="g-slide-content">'+body+'</div></section>';
}
function syncSlideTitle(slide){
  var content=slide.querySelector('.g-slide-content');
  var source=content.querySelector('[data-slide-content-title]')||
    content.querySelector(':scope > .g-chart-container-box > h3:first-child, .g-slide-visual > :is(h3,h4):not(.g-insights-chart-title):first-child');
  var title=source?.textContent.trim()||'';
  var question=slide.querySelector('.g-slide-question').textContent.trim();
  source?.classList.toggle('g-slide-heading-source',title.toLowerCase()===question.toLowerCase());
}
function collectSlideControls(source,toolbar){
  var selectors=[...source.querySelectorAll('select[data-observed-chart]')].map(select=>select.closest('[data-chart-selection]')||select.closest('label')||select);
  var viewGroups=source.querySelectorAll('[data-chart-views]');
  var groups=['[data-chart-explore]','[data-chart-reset]','[data-chart-labels]','[data-chart-specifications]','[data-chart-expand]'];
  toolbar.replaceChildren(...new Set([...viewGroups,...selectors,...groups.flatMap(group=>[...source.querySelectorAll(group)])]));
  for(var wrapper of source.querySelectorAll('.g-observed-filters')){
    if(!wrapper.children.length)wrapper.remove();
  }
}
function retainFocusedTakeaway(modal){
  var takeaway=modal.card.querySelector('.g-slide-takeaway')?.cloneNode(true);
  if(takeaway){
    takeaway.removeAttribute('id');
    for(var node of takeaway.querySelectorAll('[id]'))node.removeAttribute('id');
  }
  modal.placeholder.replaceChildren(...(takeaway?[takeaway]:[]));
}
function takeawayListItem(item,attribute=''){
  if(!Array.isArray(item?.items))return '<li'+attribute+'>'+esc(item)+'</li>';
  return '<li'+attribute+'>'+esc(item.text)+'<ul class="g-takeaway-subitems">'+item.items.map(({label,text})=>
    '<li><strong>'+esc(label)+'</strong>'+esc(text||'')+'</li>').join('')+'</ul></li>';
}
function gNextSteps(categories,action){
  if(!categories.length)return '';
  const items=[...new Set(categories)].map(label=>({label}));
  return '<h4>Next steps</h4><ul class="g-takeaway-next-steps">'+takeawayListItem({text:action,items})+'</ul>';
}
const takeawayNumberFormat=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
function roundTakeawayQuantity(text){
  return text.replace(/([+−–-]?)(\d[\d,]*\.\d{3,})(e[+−-]?\d+)?/gi,(match,sign,decimal,exponent)=>{
    const magnitude=Number((decimal+(exponent||'')).replaceAll(',','').replace('−','-'));
    if(!Number.isFinite(magnitude))return match;
    // Keep a nonzero reading distinguishable from an evaluated zero.
    const formatted=exponent||(magnitude>0&&magnitude<0.005)?magnitude.toExponential(2):takeawayNumberFormat.format(magnitude);
    return (magnitude===0?'':sign)+formatted;
  });
}
function emphasizeTakeaway(content,labels){
  const metrics=Object.values(S.cfg?.metrics||{}).map(metric=>metric.label);
  const terms=[...new Set([...labels,...metrics,ML(),'AHT','CSAT','QA','FCR','Operating hours','Target','Lower limit','Upper limit',
    'Specification limits','Target yield','Specification yield','Sigma level','VSF','Moving Range','Individuals','Median',
    'Lines of Business','Contact drivers','Adoption rate','Highest-ranked','Lowest-ranked'].filter(Boolean))];
  const names=terms.sort((a,b)=>b.length-a.length).map(term=>term.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&')).join('|');
  const measurement=String.raw`[+−–-]?\d+(?:[,.]\d+)*(?:e[+−-]?\d+)?(?:\s*(?:%|(?:(?:percentage |rating )?points?|pp|pts?|sec(?:onds?)?|mins?|minutes?|hrs?|hours?|sigma|contacts?|agents?|weeks?|days?|observations?|surveys?|evaluations?)\b))?`;
  const value=String.raw`\d{4}-\d{2}-\d{2}|\d{1,2}:\d{2}|(?<quantity>${measurement}(?:\s+(?:to|through)\s+${measurement})?)`;
  const pattern=new RegExp('(?<![\\p{L}\\p{N}_])(?:'+names+'|(?<value>'+value+'))(?![\\p{L}\\p{N}_])','giu');
  const walker=document.createTreeWalker(content,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){
    if(node.parentElement?.closest('strong,b,a,button,h4,[aria-hidden=true]'))continue;
    const matches=[...node.data.matchAll(pattern)];
    if(!matches.length)continue;
    const parts=document.createDocumentFragment();
    let end=0;
    for(const match of matches){
      parts.append(node.data.slice(end,match.index));
      const term=document.createElement('strong');
      if(match.groups.value)term.className='g-takeaway-value';
      term.textContent=match.groups.quantity?roundTakeawayQuantity(match[0]):match[0];
      parts.append(term);
      end=match.index+match[0].length;
    }
    parts.append(node.data.slice(end));
    node.replaceWith(parts);
  }
}
function gSlideTakeaway(message,details='',{id='',labels=[],title='Takeaway'}={}){
  var answers=Array.isArray(message)?message:[message];
  var template=document.createElement('template');
  template.innerHTML='<ul class="g-takeaway-answer">'+answers.map(item=>takeawayListItem(item,' data-takeaway-answer')).join('')+'</ul>'+details;
  for(var heading of [...template.content.children]){
    if(!heading.matches('h4')||heading.textContent!=='Facts')continue;
    var list=document.createElement('ul');
    list.className='g-takeaway-facts';
    heading.after(list);
    while(list.nextElementSibling?.matches('p,ul')){
      var fact=list.nextElementSibling;
      if(fact.matches('ul')){
        list.append(...fact.children);
        fact.remove();
      }else if(fact.classList.contains('g-takeaway-meaning')){
        if(!list.lastElementChild)break;
        list.lastElementChild.append(fact);
      }else{
        var item=document.createElement('li');
        for(var attribute of fact.attributes)item.setAttribute(attribute.name,attribute.value);
        item.append(...fact.childNodes);
        fact.replaceWith(item);
        list.append(item);
      }
    }
    if(!list.children.length){list.remove();heading.remove();}
  }
  emphasizeTakeaway(template.content,labels);
  return '<aside class="g-slide-takeaway" aria-label="'+esc(title)+'"'+(id?' id="'+esc(id)+'"':'')+'><h4>'+esc(title)+'</h4>'+template.innerHTML+'</aside>';
}
function gTakeawayMeaning(message){
  return '<p class="g-takeaway-meaning"><span aria-hidden="true">↪</span> '+esc(message)+'</p>';
}
function gSlideResult(takeaway,visual){
  return '<div class="g-slide-result"><div class="g-slide-visual">'+visual+'</div>'+takeaway+'</div>';
}
var INSIGHT_GUIDES={
  "g-slide-requirements":["Target attainment"],
  "g-slide-stability":["Run charts"],
  "g-slide-score-cutoff":["Observation score cutoff"],
  "g-slide-recorded-events":["Event comparison"],
  "g-slide-daily":["Historical daily trend"],
  "g-slide-groups":["Group comparisons"],
  "g-slide-hourly":["Highest eligible hour",[["Below 10","Below takeaway minimum"],["10 or more","Eligible for the takeaway"]],"The highest finite KPI and exact ties are highlighted among qualifying hours. Lower-count cells remain visible."],
  "g-slide-volume":["Busiest dates",[["Ranks 1–5","Most handled contacts"]],"Count ranks describe workload in the selected scope. Equal counts are ordered by date."],
  "g-slide-distribution":["Agent distribution and cohorts",[["30 or more observations","Agent eligible to rank"],["4 or more ranked agents","Quartile cuts"],["20 or more ranked agents","Decile cuts"]],"Exact ties stay together. The histogram offers cohorts with at least two agents."],
  "g-slide-agents":["Heatmap shading",[["Column minimum","Low in this column"],["Column maximum","High in this column"]],"Each column uses its own observed range across all pages. Equal or missing values use neutral shading."],
  "g-slide-relationships":["Weekly relationship strength"],
  "g-factor-comparisons":["Adjusted gap screens",[["30 or more","Group observations"],["90% or more","Group-side shared work"],["5 or more each","Distinct agents"],["5% or more","Gap size relative to overall KPI"]],"Adjusted differences are descriptive. The rest’s overlap is disclosed separately."],
  "g-factor-direct-gaps":["Direct pair coverage",[["30 or more each","Eligible group observations"],["90% or more each","Adjusted descriptive gap available"]],"The comparison uses up to ten eligible groups by volume. With less shared work on either side, use the observed gap."],
  "g-factor-agent-groups":["Cohort cutoffs"],
  "g-factor-period-change":["Work-mix contributions",[["More than 50%","Leading absolute contribution"],["50% each","Equal contributions"],["Both zero","No contribution"]],"The shares use the sum of the two absolute contributions. Use the signed values to see whether each added to or offset movement."],
  "g-factor-driver-impact":["Weighted deviation and priority",[["Below 0","Unfavorable"],["0","Neutral"],["Above 0","Favorable"],["At least half at or below 80%","Within the highlight cutoff"]],"Cumulative share uses absolute volume-weighted deviations. Include a positive row when at least half of its share is at or below the 80% cutoff."],
  "g-factor-constraints":["Recorded controllable constraints",[["At least half at or below 80%","Within the priority set"],["Less than half at or below 80%","Outside the priority set"]],"Include a positive row when at least half of its share is at or below the 80% cutoff. Shares use recorded controllable counts."],
  "g-factor-shortfalls":["Component shortfall shares",[["Total shortfall above 0","Shares can be ranked"],["Total shortfall equals 0","No share to rank"]],"A higher share contributes more to the measured shortfall. Each component uses its highest observed source-file value as its reference."],
  "g-slide-component-movement":["Before and after movement",[["Below 0","Fell"],["0","Unchanged"],["Above 0","Rose"]],"Change compares the two pooled component averages in the applied date and group selection."],
  "g-slide-component-relationships":["Component relationship strength"],
  "g-slide-cart":["Historical CART coverage"],
  "g-slide-projection":["Forecast validation and target margin"],
  "g-slide-scenario":["Scenario adoption and lift",[["50%, 70%, or 80%","Available adoption assumptions"],["Lift above 0","Modeled movement"],["Lift equals 0","No modeled movement"]],"Adoption is the share of the linked modeled opportunity. The endpoint is conditional."],
  "g-slide-actions":["Recommendation priority",[["Ranks 1–3","Primary cards within a category"],["Rank 4 onward","Other recommendations"]],"Read approval status and prerequisites on each card. The rating orders cards within their category."]
};
var GUIDE_BOOK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1v15"/></svg>';
function gGuideControl(id,question){
  if(!Object.hasOwn(INSIGHT_GUIDES,id))return '';
  var R=xR();
  if(id==="g-slide-requirements"&&!R?.account_requirements&&!R?.target_assessment?.periods?.some(p=>typeof p.target_met==="boolean"))return '';
  if(id==="g-slide-hourly"&&!R?.hourly_heatmap)return '';
  if(id==="g-factor-driver-impact"&&(!R?.insights?.contact_driver_impact||!contactSlideViews(R).some(([view])=>view==='impact')))return '';
  if(id==="g-slide-scenario"&&(!R?.insights?.scenario||R.insights.scenario.blocked||!R.insights.constraints))return '';
  if(id==="g-slide-actions"&&!R?.insights?.cards?.length)return '';
  var guide="guide-"+id;
  var name=id==='g-slide-groups'?'role="region" aria-labelledby="'+guide+'-title"':'aria-label="Threshold guide"';
  return '<div class="g-guide"><button type="button" class="g-guide-toggle" data-guide-toggle aria-label="'+esc('Open threshold guide for '+question)+'" aria-expanded="false" aria-controls="'+guide+'">'+GUIDE_BOOK+'</button>'
    +'<aside class="g-chart-popover g-guide-panel" id="'+guide+'" '+name+' popover="manual"></aside></div>';
}
function gGuideContent(slide,R){
  var id=slide.id,[title,ranges,note]=INSIGHT_GUIDES[id],state=observedState(R),result='',active=-1;
  var direction=R.analysis_setup?.direction||R.metric?.direction;
  if(id==="g-slide-requirements"){
    if(R.account_requirements)return requirementsGuide(R);
    var periods=(R.account_requirements?.assessment?.periods||R.target_assessment?.periods||[]).filter(p=>typeof p.target_met==="boolean");
    var rules=new Set(periods.map(p=>p.target_rule));
    ranges=[];
    if(rules.has("at_or_below"))ranges.push(["KPI ≤ target","Meets an at-or-below target","favorable"],["KPI > target","Misses an at-or-below target","adverse"]);
    if(rules.has("at_or_above"))ranges.push(["KPI ≥ target","Meets an at-or-above target","favorable"],["KPI < target","Misses an at-or-above target","adverse"]);
    note='Use the target and its direction for each effective period. An exact match meets the target.';
    if(periods.length===1)result='Applicable target '+durationNumber(periods[0].target,true)+' '+durationUnitSymbol()+'.';
  }else if(id==="g-slide-score-cutoff"){
    var cutoff=R.metric.cutoff_share;
    if(cutoff.basis==="file_cutoff")note='The scored share uses the cutoff supplied with the file.';
    else if(Number.isFinite(cutoff.cutoff)){
      ranges=[["Score < "+cutoff.cutoff,"Below the score cutoff"],["Score ≥ "+cutoff.cutoff,"Qualifies"]];
      note='This is the observation score cutoff. Any target for the pooled share has its own assessment.';
    }
  }else if(id==="g-slide-hourly"&&R.hourly_heatmap){
    var map=R.hourly_heatmap,colors=hourlyColors(R,map);
    note+=' '+(colors?colors.label:'Color references are unavailable for this scope.');
    result='Applied dates '+map.days[0]+' to '+map.days.at(-1)+'. '+n0(map.cells.filter(cell=>cell.count>=10&&Number.isFinite(cell.value)).length)+' hours qualify for the takeaway.';
  }else if(id==="g-slide-groups"){
    return groupGuide(R);
  }else if(id==="g-slide-agents"){
    var agent=agentHeatmapSelection(R,state);
    if(agent)result='Grouped by '+agent.group.label+' · '+n0(agent.columns.length)+' measures.';
  }else if(id==="g-factor-comparisons"){
    var factor=factorSelection(R,state);
    if(factor)result=factorPreview(R,state).text+'.';
  }else if(id==="g-slide-relationships"||id==="g-slide-component-relationships"){
    const descriptions=['Almost no movement together','Very little movement together','Limited movement together',
      'A noticeable pattern','A clear pattern','A very clear pattern'];
    ranges=(R.insights?.correlation_strength_bands||[]).map(([,label],index)=>[label,descriptions[index]]);
    note='The comparison uses complete weeks with eligible values for both measures. Evidence explains which comparisons can support a finding and why.';
    let strength;
    if(id==="g-slide-relationships"){
      const pairs=R.insights?.metric_relationships||[],pair=pairs.find(p=>p.id===state.relationship)||pairs[0];
      if(pair){
        strength=relationshipStrength(pair,R);
        result=relationshipMeasureLabel(pair)+' · '+n0(pair.weeks.length)+' paired weeks. '+metricPairStatus(pair);
      }
    }else{
      const links=R.insights?.component_links;
      const row=links?.rows.find(row=>row.column===state.component)||links?.rows[0];
      if(row){
        strength=row.strength;
        result=row.label+' · '+n0(links.weeks.length)+' paired weeks.'
          +(links.source==='D01'?' Descriptive. This component contributes to AHT.':' Descriptive. A qualified significance result is unavailable.');
      }
    }
    active=ranges.findIndex(([label])=>label===strength);
  }else if(id==="g-slide-cart"){
    ranges=[["Earlier period","Shows how the profile was identified"],["Later period","Shows how the same profile performed on later dates"]];
    note='A profile needs enough eligible work, agents and dates in both periods. The coverage checks are in Evidence.';
    var cart=R.insights?.cart_profiles,path=cart?.paths.find(p=>String(p.id)===state.cartPath)||cart?.paths[0];
    if(path){
      ranges=ranges.concat([["Fit",fcValue(path.fitted)],["Historical check",fcValue(path.later.observed)]]);
      result='Applied path · '+n0(path.fit.cells)+' fit cells and '+n0(path.later.cells)+' later cells.';
      if(Number.isFinite(cart.target)&&typeof path.later.target_met==="boolean"){
        result+=' The check '+(path.later.target_met?'met':'missed')+' the '+fcValue(cart.target)+' target.';
      }
    }else result=cart?.reason||'No eligible historical profile is available.';
  }else if(id==="g-slide-projection"){
    var F=R.forecast;
    ranges=[["Observed weeks","Eligible weekly readings"],["Projected weeks","Estimates if the recent pattern continues"]];
    note='Typical error comes from predicting one week at a time in the observed history. Evidence explains the exact validation checks.';
    if(F?.status==="published"&&fcHasTarget(F))ranges=ranges.concat([["Misses target","Projected result falls short","adverse"],["Reaches within typical error","Projected margin is smaller than the usual one-week error"],["Reaches by typical error or more","Projected margin is at least the usual one-week error","favorable"]]);
    result=F?.status==="published"?fcCallout(F):F?.reason||'Projection unavailable for this selection.';
  }else if(id==="g-slide-component-movement"){
    result=componentMovementTakeaway(R.insights?.component_movement);
  }else if(id==="g-slide-distribution"||id==="g-factor-agent-groups"){
    if(id==="g-factor-agent-groups"){
      var {deciles,chosen}=cohortSelection(R.insights,state);
      ranges=deciles?[["Decile 1","Best-ranked agents"],["Decile 10","Lowest-ranked agents"]]
        :[["Quartile 1","Best-ranked agents"],["Quartile 4","Lowest-ranked agents"]];
      note='Athena ranks eligible agents by the direction of better performance. Ties at a cutoff stay in the better cohort.';
      result=(deciles?'Deciles. ':'Quartiles. ')+cohortTakeaway(chosen);
    }else if(!R.insights?.agent_histogram){
      ranges=[];
      note='';
      result=AGENT_DISTRIBUTION_UNAVAILABLE;
    }else if(direction==="lower_is_better"||direction==="higher_is_better"||direction==="within_bounds"){
      var cuts=direction==="higher_is_better"?["x ≥ P75","P50 ≤ x < P75","P25 ≤ x < P50","x < P25"]
        :["x ≤ P25","P25 < x ≤ P50","P50 < x ≤ P75","x > P75"];
      ranges=(ranges||[]).concat(cuts.map((cut,i)=>[cut,["Q1 · Best","Q2","Q3","Q4 · Worst"][i]]));
      if(direction==="within_bounds")note+=' Here x is distance from the applicable interval, with zero inside.';
    }
    if(id==="g-slide-distribution"&&R.insights?.agent_histogram)result=histogramView(R,state).label+'.';
  }else if(id==="g-slide-scenario"){
    var scenario=R.insights?.scenario;
    if(scenario&&!scenario.blocked){
      result='Applied adoption '+Math.round(scenario.adoption*100)+'%. '+(scenario.target_beyond_modeled_lift
        ?'Required adoption rate: more than 100%.':typeof scenario.target_met==="boolean"
        ?'The endpoint '+(scenario.target_met?'meets':'misses')+' the '+fcValue(scenario.target)+' target.':'No target verdict applies.');
      if(Number.isFinite(scenario.adoption_to_meet_target))result+=' The model reaches the target at about '+Math.round(scenario.adoption_to_meet_target*100)+'% adoption.';
    }
  }
  var scope=slide.querySelector("[data-takeaway-answer]")?.textContent.trim();
  return '<h4 id="guide-'+id+'-title">'+esc(title)+'</h4>'
    +(ranges?.length?'<dl class="g-guide-ranges">'+ranges.map(([range,label,tone],i)=>'<div class="'+(tone?'g-guide-'+tone:'')+(i===active?' g-guide-active':'')+'"><dt>'+esc(range)+'</dt><dd>'+esc(label)+(i===active?' · Applied':'')+'</dd></div>').join("")+'</dl>':'')
    +(note?'<p>'+esc(note)+'</p>':'')+(result||scope?'<p><strong>Applied result</strong> '+esc(result||scope)+'</p>':'');
}
function gGuideSlide(guide){
  return guide.closest(".g-question-slide")||(S.modal?.guide===guide?S.modal.slide:null);
}
function gSetGuide(guide,open,focus=false){
  var toggle=guide.firstElementChild,panel=guide.lastElementChild,slide=gGuideSlide(guide);
  var daily=slide.id==="g-slide-recorded-events",historical=slide.id==="g-slide-daily";
  guide.classList.toggle("is-open",open);
  toggle.setAttribute("aria-expanded",String(open));
  toggle.setAttribute("aria-label",(open?"Close":"Open")+" threshold guide for "+slide.querySelector(".g-slide-question").textContent);
  toggle.innerHTML=open?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>':GUIDE_BOOK;
  if(open){
    closeChartFilter();
    panel.classList.toggle('dt-guide',daily||historical);
    if(daily||historical){panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Threshold Guide');}
    guide.dataset.page=daily&&observedState(xR()).trendView==="comparison"?"1":"0";
    gRenderGuide(guide,slide);
    panel.showPopover();
    positionChartPopover(panel,toggle,true);
  }else if(panel.matches(":popover-open"))panel.hidePopover();
  if(focus)(open?panel.querySelector('.g-guide-heading h4'):toggle).focus({preventScroll:true});
}
function gRenderGuide(guide,slide){
  var panel=guide.lastElementChild,index=Number(guide.dataset.page);
  var body=panel.classList.contains('dt-guide');
  var historical=slide.id==="g-slide-daily", R=xR(),pages=slide.id==="g-slide-requirements"&&R?.account_requirements
    ?requirementsGuidePages(R):slide.id==="g-slide-stability"?stabilityGuidePages(R)
      :slide.id==="g-slide-recorded-events"?dailyGuidePages(R):historical?baselineDailyGuidePages(R):[gGuideContent(slide,R)];
  index=Math.min(index,pages.length-1);
  guide.dataset.page=String(index);
  var content=historical?pages.map((page,i)=>'<div'+(i===index?'':' inert aria-hidden="true"')+'>'+page+'</div>').join(''):pages[index];
  var groupTitle=slide.id==='g-slide-groups'?' id="'+panel.id+'-title"':'';
  panel.innerHTML='<div class="g-guide-heading"><h4'+groupTitle+' tabindex="-1">Threshold Guide</h4></div>'
    +(body?'<div class="dt-guide-body">'+content+'</div>':content)+(pages.length>1?'<div class="g-guide-pages"><button type="button" class="btn secondary" data-guide-page="'+((index+pages.length-1)%pages.length)+'" aria-label="Previous guide">'+gChevron(-1,16)+'</button><span aria-live="polite">'+(index+1)+' of '+pages.length+'</span><button type="button" class="btn secondary" data-guide-page="'+((index+1)%pages.length)+'" aria-label="Next guide">'+gChevron(1,16)+'</button></div>':'');
}
function gRefreshGuide(){
  var guide=document.querySelector(".g-guide.is-open");
  if(guide)gRenderGuide(guide,gGuideSlide(guide));
}
function gCloseGuideOutsideView(dock){
  var guide=document.querySelector("#g-report-presentation .g-guide.is-open");
  if(!guide)return;
  var slide=guide.closest(".g-question-slide"),rect=slide.getBoundingClientRect();
  if(rect.bottom<=dock||rect.top>=window.innerHeight)gSetGuide(guide,false);
  else positionChartPopover(guide.lastElementChild,guide.firstElementChild,true);
}
function gShowsPanel(R,key){
  return S.page==="full-insights"||!Array.isArray(R.report_panels)||R.report_panels.includes(key);
}
function gReportVolume(R){
  var days=(R.handled_contacts_by_day||[]).filter(day=>Number.isFinite(day.count)).slice()
    .sort((a,b)=>b.count-a.count||String(a.key).localeCompare(String(b.key))).slice(0,5);
  if(!days.length)return gSlideTakeaway('Handled contact volume by date is unavailable for this selection.');
  var peak=days[0];
  var tied=R.handled_contacts_by_day.filter(day=>day.count===peak.count).length;
  var takeaway=tied===1?peak.key+' was the busiest date in this scope, with '+n0(peak.count)+' handled contacts.'
    :n0(tied)+' dates tied for the highest volume, with '+n0(peak.count)+' handled contacts each.';
  var state=observedState(R),graphic=volumeChart(days,peak.count);
  return reportCard("g-volume-by-date",gSlideResult(gSlideTakeaway(takeaway),'<div class="g-observed-filters">'+reportChartControls("volume",state)+'</div><h4 data-slide-content-title>Handled contacts by business date</h4>'
    +(state.volumeView==="table"?volumeTable(days):graphic)));
}
function volumeChart(days,peak){
  const left=116,right=524,step=Math.max(1,Math.ceil(peak/6)),count=Math.max(1,Math.ceil(peak/step));
  const bottom=10+days.length*33,toX=value=>left+(right-left)*value/(count*step);
  const ticks=Array.from({length:count+1},(_,i)=>{
    const x=toX(i*step);
    return '<path d="M'+x+' 0 V'+bottom+'" stroke="var(--line)"/><path d="M'+x+' '+bottom+' v4" stroke="var(--slate-400)"/>'
      +'<text x="'+x+'" y="'+(bottom+21)+'" text-anchor="middle">'+n0(i*step)+'</text>';
  }).join('');
  const rows=days.map((day,i)=>{
    const y=10+i*33,x=toX(day.count),label=esc(day.key+' · '+n0(day.count)+' handled contacts');
    return '<text x="'+(left-10)+'" y="'+(y+16)+'" text-anchor="end">'+esc(day.key)+'</text>'
      +'<rect x="'+left+'" y="'+y+'" width="'+(x-left)+'" height="20" rx="4" fill="var(--aegean-500)" aria-label="'+label+'"><title>'+label+'</title></rect>'
      +'<text x="'+(x+8)+'" y="'+(y+16)+'">'+n0(day.count)+'</text>';
  }).join('');
  const rail=scaleArrowVertices(left,right,15,15,bottom+62,9.5,14.5).map(([y,x])=>x+','+y).join(' ');
  return '<figure class="g-insights-plot-frame"><svg viewBox="0 0 600 '+(bottom+78)+'" role="img" aria-label="Handled contact counts by business date">'
    +ticks+rows+'<path d="M'+left+' '+bottom+' H'+right+'" stroke="var(--slate-400)"/>'
    +'<text x="'+(left+right)/2+'" y="'+(bottom+38)+'" text-anchor="middle">Handled contacts</text><polygon fill="var(--slate-400)" points="'+rail+'"/></svg></figure>';
}
function volumeTable(days){
  return '<div class="scroll" tabindex="0" aria-label="Daily handled contact counts"><table><thead><tr><th scope="col">Business date</th><th scope="col">Handled contacts</th></tr></thead><tbody>'
    +days.map(day=>'<tr><th scope="row">'+esc(day.key)+'</th><td>'+n0(day.count)+'</td></tr>').join('')+'</tbody></table></div>';
}
function reportVolumeEvidence(R){
  var days=(R.handled_contacts_by_day||[]).filter(day=>Number.isFinite(day.count))
    .sort((a,b)=>String(a.key).localeCompare(String(b.key)));
  var ranked=[...days].sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key)).slice(0,5);
  return days.length?'<h4>Highest-volume business dates</h4>'+volumeTable(ranked)
    +'<h4>All business dates in chronological order</h4>'+chartScopeTitle(R,'Daily handled volume')+volumeTable(days):'';
}
function reportGroupScope(R){
  var ids=R.report_questions||[],people=R.group_comparison?.find(item=>item.id===R.metric?.metric_id)?.groups;
  var missingTeams=S.page!=="full-insights"&&ids.some(id=>id==="team-results"||id==="team-spread")&&!people?.team_lead?.length;
  return {reason:missingTeams?'Team comparisons need eligible results linked to a team lead.':'',
    showGroups:!missingTeams||ids.includes('contact-results')};
}
function gReportGroups(R,evidence=false){
  return gBreakdowns(R,evidence);
}
function contactPerformanceRows(R){
  const volume=new Map((R.handled_contacts_by_type||[]).map(row=>[row.key,row.count]));
  return (R.by_groups?.contact_type||[])
    .map(row=>({...row,eligible:row.count,count:volume.get(row.key)??(R.metric?.metric_id==="aht"?row.count:null)}))
    .filter(row=>Number.isFinite(row.count)&&row.count>0&&Number.isFinite(row.value));
}
function contactSlideViews(R){
  const panels=R.report_panels||[];
  const showAvailable=S.page==="full-insights"||!Array.isArray(R.report_panels);
  const requestedPerformance=panels.includes('contact-performance'),requestedImpact=panels.includes('driver-impact');
  const canShowPerformance=contactPerformanceRows(R).length>0,canShowImpact=!!R.insights?.contact_driver_impact;
  const performance=requestedPerformance||(showAvailable&&canShowPerformance)
    ?[['chart','Performance by contact type'],...(canShowPerformance?[['table','Performance table']]:[])]:[];
  const impact=requestedImpact||(showAvailable&&canShowImpact)
    ?[['impact','Signed impact'],...(canShowImpact?[['pareto','Pareto'],['impact-table','Impact table']]:[])]:[];
  return requestedPerformance&&!requestedImpact?[...performance,...impact]:[...impact,...performance];
}
function gContactSlide(R){
  const views=contactSlideViews(R);
  if(!views.length)return '';
  const state=observedState(R),[view]=reportViews('contact',state,R).current;
  const performanceView=view==='chart'||view==='table';
  const performance=views.some(([key])=>key==='chart')?gContactPerformance(R):null;
  const impact=views.some(([key])=>key==='impact')?insContactDriverImpact(R.insights?.contact_driver_impact,R):null;
  const selected=performanceView?performance:impact;
  const generated=views[0][0]==='chart'?performance:impact;
  const narrative=generated.takeaway||gSlideTakeaway(generated.reason);
  const availability=!selected.visual&&views.length>1
    ?'<p class="g-contact-availability'+(generated===selected?' is-focus-only':'')+'" role="status">'+esc(selected.reason)+'</p>':'';
  const controls=selected.visual?reportChartControls('contact',state,true,view==='chart'&&selected.labels,view==='chart'&&selected.range)
    :reportViewControl('contact',state);
  return '<section id="g-contact-results" class="g-chart-container-box"><div class="g-observed-filters">'+controls+'</div>'
    +availability+(selected.visual?gSlideResult(narrative,selected.visual):narrative)+'</section>';
}
function gContactPerformance(R,evidence=false){
  var rows=contactPerformanceRows(R);
  var impact=R.insights?.contact_driver_impact;
  var impactByType=new Map((impact?.rows||[]).filter(row=>Number.isFinite(row.impact)).map(row=>[row.key,row]));
  var pooled=impact?.baseline??R.value;
  function impactText(result){
    var value=result?.impact;
    if(!Number.isFinite(value))return '—';
    return insSignedGap(value);
  }
  if(!rows.length){
    const reason='A contact-volume comparison needs eligible handled counts and KPI values by contact type.';
    return evidence?'<h3>Performance by contact type</h3><p>'+reason+'</p>':{reason};
  }
  var requirements=new Map((R.group_assessments_by_dimension?.contact_type||[]).map(row=>[row.key,row]));
  var target=xHasTarget(R),bounds=R.target_assessment?.overall?.classified?R.target_assessment.overall.specification:null;
  var hasScopedReferences=rows.some(row=>requirements.has(row.key));
  if(hasScopedReferences){target=null;bounds=null;}
  var references=[[pooled,'impact-pooled','Scoped pooled '+ml(),'g-contact-pooled'],[target,'target','Target','gc-target'],
    [bounds?.lower,'impact-limit','Lower limit','g-contact-limit'],[bounds?.upper,'impact-limit','Upper limit','g-contact-limit']]
    .filter(([value])=>Number.isFinite(value));
  var impactsShown=rows.some(row=>impactByType.has(row.key));
  var impactNote=impactsShown?'<p class="muted">Weighted impact compares each contact type with scoped pooled '+ml()+' and weights the gap by its share of eligible observations. Positive values are favorable.</p>':'';
  var countBasis=R.metric?.unit!=="seconds"?'<th>'+esc(gCountLabel(R))+'</th>':'';
  var table='<div class="scroll" tabindex="0" aria-label="Contact type volumes and KPI"><table><thead><tr><th>Contact type</th><th>Handled contacts</th>'+countBasis+'<th>'+esc(chartMetricAxis())+'</th><th>Applicable requirements</th>'+(impactsShown?'<th>Signed weighted impact</th>':'')+'</tr></thead><tbody>'
    +rows.map(row=>'<tr><th scope="row">'+esc(row.key)+'</th><td>'+n0(row.count)+'</td>'+(countBasis?'<td>'+n0(row.eligible)+'</td>':'')+'<td>'+esc(fcValue(row.value))+'</td><td>'
    +esc(requirements.has(row.key)?scopedAssessmentText(requirements.get(row.key)):
      [[target,'Target'],[bounds?.lower,'Lower limit'],[bounds?.upper,'Upper limit']].filter(([v])=>Number.isFinite(v)).map(([v,label])=>label+' '+fcValue(v)).join(' · ')||'—')+'</td>'
      +(impactsShown?'<td class="n">'+esc(impactText(impactByType.get(row.key)))+'</td>':'')+'</tr>').join('')+'</tbody></table></div>';
  if(evidence)return '<h3>Contact type volumes and KPI</h3>'+chartAppliedScope({},R)+table+impactNote;
  var max=Math.max(...rows.map(row=>row.count)),values=rows.map(row=>row.value).concat(references.map(([value])=>value));
  var low=Math.min(...rows.map(row=>row.value)),maxValue=Math.max(...rows.map(row=>row.value));
  var min=Math.min(...values),high=Math.max(...values),pad=Math.max((high-min)*0.08,metricKind()==="points"?.05:1);
  var lo=min-pad,hi=high+pad;
  var state=observedState(R),showLabels=chartLabelsShown(state,'contact');
  var right=720-Math.max(44,showLabels?horizontalTargetGutter(target):0);
  var x=n=>72+(right-72)*n/max,y=v=>214-194*(v-lo)/(hi-lo);
  var showBounds=showSpecifications(state,'contact');
  var visibleReferences=showBounds?references:references.filter(([,style])=>style!=='impact-limit');
  var plotLegend=visibleReferences.map(([value,style,label])=>[style,label==='Target'?label:label+' '+chartNumber(value)]);
  var points=[[],[]],highlights=new Set();
  for(var row of rows){
    var result=impactByType.get(row.key),value=result?.impact;
    var highlight=result?.vital_few&&value!==0?(value<0?'adverse':'favorable'):null;
    var px=x(row.count),py=y(row.value);
    var description=row.key+' · '+n0(row.count)+' handled contacts'
      +(R.metric?.unit!=='seconds'?' · '+n0(row.eligible)+' '+gCountLabel(R).toLowerCase():'')+' · '+fcValue(row.value)
      +(Number.isFinite(target)?' · Target '+fcValue(target)+' · Gap '+insSignedGap(row.value-target):'')
      +(result?' · Signed weighted impact '+impactText(result):'');
    var title='<title>'+esc(description)+'</title>';
    if(highlight){
      highlights.add(highlight);
      var shape=highlight==='adverse'?'M0 -7 L7 6 H-7 Z':'M0 -7 L7 0 L0 7 L-7 0 Z';
      points[1].push('<path role="img" tabindex="0"'+readingDetailAttributes(description)+pointFocusAttributes(row.value,px,py,72)+' class="g-contact-impact-point g-contact-impact-'+highlight+'" d="'+shape+'" transform="translate('+px+' '+py+')">'+title+'</path>');
    }else{
      points[0].push('<circle role="img" tabindex="0"'+readingDetailAttributes(description)+pointFocusAttributes(row.value,px,py,72)+' class="gc-component-point" cx="'+px+'" cy="'+py+'" r="5">'+title+'</circle>');
    }
  }
  if(highlights.has('adverse'))plotLegend.push(['impact-adverse','Unfavorable weighted gaps']);
  if(highlights.has('favorable'))plotLegend.push(['impact-favorable','Favorable weighted offsets']);
  const rail=(vertices,vertical=false)=>'<polygon class="g-contact-scale" fill="var(--slate-400)" points="'
    +vertices.map(([a,b])=>vertical?a+','+b:b+','+a).join(' ')+'"/>';
  var graph=(plotLegend.length?chartLegend(plotLegend):'')
    +'<svg class="g-chart" viewBox="0 0 750 296" role="group" aria-label="Handled contacts versus '+esc(ml())+' by contact type">'
    +[0,.25,.5,.75,1].map(f=>{var v=lo+(hi-lo)*f;return '<line class="gc-grid" x1="72" x2="'+right+'" y1="'+y(v)+'" y2="'+y(v)+'"/><text class="g-point-axis-tick" x="64" y="'+(y(v)+4)+'" text-anchor="end">'+esc(chartNumber(v))+'</text><text x="'+x(max*f)+'" y="234" text-anchor="middle">'+n0(max*f)+'</text>';}).join('')
    +'<path class="dt-axis" fill="none" d="M72 20V214H'+right+'"/>'
    +visibleReferences.map(([value,,,className])=>'<line class="'+className+'" x1="72" x2="'+right+'" y1="'+y(value)+'" y2="'+y(value)+'"/>').join('')
    +(showLabels&&Number.isFinite(target)?horizontalTargetTag(target,right,y(target),right):'')
    +points.flat().join('')
    +(!showLabels||low===maxValue?'':rows.filter(row=>row.value===low||row.value===maxValue).map(row=>{
      var at=x(row.count),end=at>510;
      return '<text x="'+(at+(end?-8:8))+'" y="'+Math.max(13,y(row.value)-7)+'" text-anchor="'+(end?'end':'start')+'">'+esc(row.key)+'</text>';
    }).join(''))
    +rail(scaleArrowVertices(72,right,15,15,258,9.5,14.5))+rail(scaleArrowVertices(20,214,15,15,730,9.5,14.5),true)
    +'<text x="374" y="290" text-anchor="middle">Handled contacts</text><text transform="translate(15 117) rotate(-90)" text-anchor="middle">'+esc(chartMetricAxis())+'</text></svg>';
  var names=value=>rows.filter(row=>row.value===value).map(row=>row.key).join(', ');
  var top=rows.reduce((a,b)=>b.count>a.count?b:a),tied=rows.filter(row=>row.count===top.count);
  var takeaway=low===maxValue?'All displayed contact types recorded '+fcValue(low)+'.':
    names(low)+' recorded the lowest result at '+fcValue(low)+', and '+names(maxValue)+' recorded the highest at '+fcValue(maxValue)+'.';
  var priority=rows.filter(row=>impactByType.get(row.key)?.vital_few&&impactByType.get(row.key).impact<0);
  return {
    labels:Number.isFinite(target)||low!==maxValue,
    range:hasBusinessBounds(bounds),
    takeaway:gSlideTakeaway(takeaway,'<h4>Facts</h4><p>'+esc(tied.map(row=>row.key).join(', ')+' had the highest volume at '+n0(top.count)+' handled contacts'+(tied.length>1?' each':'')+'.')+'</p>'
      +(hasScopedReferences?'<p>See the Table for requirements by contact type.</p>':'')
      +gNextSteps(priority.map(row=>row.key),'Review handled volume and the unfavorable weighted gap for each contact type.'),{labels:rows.map(row=>row.key)}),
    visual:'<h4>Contact type volume versus '+esc(ml())+'</h4>'+(state.contactView==="table"?table:'<figure class="g-insights-plot-frame">'+graph+'</figure>')
  };
}
function requirementsFields(R,draft){
  var options=R.account_requirements.periods.map(period=>[period.start,period.start+' to '+period.end]);
  return observedSelect("g-requirements-mode","Effective period",options.concat([["manual","Manual range"]]),draft.mode)
    +chartDateField("g-requirements-start","From",draft.start,R.scope.start,R.scope.end)
    +chartDateField("g-requirements-end","Until",draft.end,R.scope.start,R.scope.end);
}
function syncRequirementsDates(filter){
  var draft=filter.draft,period=filter.result.account_requirements.periods.find(row=>row.start===draft.mode);
  for(var key of ["start","end"]){
    var field=document.getElementById("g-requirements-"+key);
    if(period){draft[key]=period[key];field.value=period[key];}
    field.disabled=draft.mode!=="manual";
  }
}
function requirementsPreview(R,draft){
  var valid=!!(draft.start&&draft.end&&R.scope.start<=draft.start&&draft.start<=draft.end&&draft.end<=R.scope.end);
  return {valid,text:valid?draft.start+' to '+draft.end:'Choose ordered dates within the Cockpit analysis range.'};
}
function requirementsVerdict(period){
  if(!requirementsTarget(period))return "—";
  if(period.gap===0)return "On target";
  return period.target_met?"Meets target":"Misses target";
}
function requirementsTarget(period){
  return Number.isFinite(period?.target)&&typeof period.target_met==='boolean';
}
function lockedGuideCells(cells){
  return '<dl class="g-guide-ranges g-locked-guide-ranges">'+cells.map(([label,tone,description,active])=>
    '<div class="g-guide-'+tone+(active?' g-guide-active':'')+'"><dt>'+label+'</dt>'
    +(description?'<dd>'+description+'</dd>':'')+(active?'<dd>Current result'+(typeof active==='string'?' · '+active:'')+'</dd>':'')
    +'</div>').join('')+'</dl>';
}
function requirementsGuide(R){
  var assessment=R.account_requirements.assessment,periods=assessment.periods;
  var period=assessment.status==='published'&&assessment.overall?.classified?periods[0]:null;
  var rules=new Set(periods.filter(requirementsTarget).map(p=>p.target_rule));
  var actual='<span class="g-guide-mark-label">Actual '+insightMark('actual')+'</span>';
  var target='<span class="g-guide-mark-label">Target '+insightMark('target')+'</span>';
  var targetSection='<p>'+esc(assessment.reason||'No account target applies to these dates.')+'</p>';
  if(rules.size){
    var higher=rules.has('at_or_above'),meets=higher?'right':'left',misses=higher?'left':'right';
    var cells=[
      ['Meets the target','favorable',rules.size===1?'When the '+actual+' is at or to the '+meets+' of the '+target+'.':'An Actual that meets the rule for its period.',requirementsTarget(period)&&period.target_met&&(period.gap===0?'On target':true)],
      ['Misses the target','adverse',rules.size===1?'When the '+actual+' is to the '+misses+' of the '+target+'.':'An Actual that misses the rule for its period.',requirementsTarget(period)&&!period.target_met]
    ];
    targetSection='<p class="g-requirement-guide-key">'+actual+' · '+target+'</p>'+lockedGuideCells(higher&&rules.size===1?cells.reverse():cells)
      +'<p>An exact match is on target.</p>';
  }
  var specification='';
  if(typeof period?.specification?.conforms==='boolean'){
    var status=period.specification.conforms?'Within specification limits':limitText(period);
    specification='<p class="g-requirement-specification g-guide-active"><strong>Specification.</strong> '
      +esc(requirementsLimits(period))+'. '+esc(status)+' · Current result.</p>';
  }
  if(periods.some(p=>Number.isFinite(p.specification?.lower)||Number.isFinite(p.specification?.upper))){
    specification+='<p>'+(!specification?'<strong>Specification.</strong> ':'')+'A value exactly on a supplied limit is within specification.</p>';
  }
  return '<h4>Target attainment and specification limits</h4>'+targetSection+specification
    +(periods.length>1?'<p>See Table for the target and specification limits that apply in each period.</p>':'');
}
function requirementsScoreSpreadFact(spread){
  return Number.isFinite(spread?.value)
    ?'Standard deviation of agent averages was '+displayNumber(spread.value,2,7)+' pts.' : '';
}
function requirementsGuidePages(R){
  var {variation,capability,score_spread:spread}=R.account_requirements.checks;
  var variationGuide=spread
    ?'<h4>Variation · Standard deviation</h4><p>Standard deviation shows how much eligible agents’ average scores vary, in points.</p><p>'
      +esc(requirementsScoreSpreadFact(spread)||'Score variation is unavailable for these dates. See Evidence for coverage.')+'</p>'
    :'<h4>Variation · VSF</h4>'+lockedGuideCells([
      ['1.00 or above','adverse','Excessive variation',variation.rating==='high'],
      ['0.70 to below 1.00','caution','Potential variation issue',variation.rating==='acceptable'],
      ['Below 0.70','favorable','Low measured variation',variation.rating==='low']
    ])+'<p>Lower VSF (Variance Significance Factor) is favorable.</p><p>VSF describes the spread of scores relative to the KPI’s average.</p>';
  return [requirementsGuide(R),variationGuide,
    '<h4>Capability · Sigma level and Yield</h4>'+lockedGuideCells([
      ['− 2.5 sigma','adverse','− 84.1% yield',capability.on_target===false],
      ['<span aria-label="At or above the exact 2.5 sigma cutoff">+ 2.5 sigma</span>','favorable','+ 84.1% yield',capability.on_target===true]
    ])+'<p>A sigma level greater than 2.5 is favorable.</p><p>A yield greater than 84.1% is favorable.</p>'
      +'<p>Exactly 2.5 also meets the guide. The corresponding yield of 84.1% is rounded.</p>'
      +(spread?'<p>Target yield is the share of eligible agents whose average score meets the applicable account Target.</p>':'')
  ];
}
function requirementsTable(periods,evidence=false){
  if(!periods.length)return '';
  var headers=['Period','Actual','Target','Target verdict',...(evidence?['Gap']:[]),'Lower limit','Upper limit','Specification result'];
  if(evidence)headers.push(gCountLabel());
  return '<div class="scroll g-requirements-table" tabindex="0" aria-label="Account requirements by period"><table><thead><tr>'
    +headers.map(label=>'<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'
    +periods.map((p,index)=>'<tr'+(evidence?' id="g-requirement-period-'+index+'"':'')+'><th scope="row">'
      +periodLabel(p)+'</th>'
      +[requirementsValue(p.value,p),requirementsValue(p.target,p),requirementsVerdict(p),
        ...(evidence?[Number.isFinite(p.gap)?insSignedGap(p.gap):'—']:[]),requirementsValue(p.specification?.lower,p),
        requirementsValue(p.specification?.upper,p),p.specification?.conforms===true?'Within specification limits':p.specification?limitText(p):'—',
        ...(evidence?[n0(p.count)]:[])].map(value=>'<td>'+esc(value)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function requirementsLimits(period){
  var {lower,upper}=period.specification;
  if(Number.isFinite(lower)&&Number.isFinite(upper))return requirementsValue(lower,period)+'–'+requirementsValue(upper,period);
  if(Number.isFinite(lower))return 'Lower limit '+requirementsValue(lower,period);
  return 'Upper limit '+requirementsValue(upper,period);
}
function requirementsValue(value,period){
  if(!Number.isFinite(value))return '—';
  var neighbors=[period.value,period.target,period.specification?.lower,period.specification?.upper]
    .filter(other=>Number.isFinite(other)&&other!==value&&fcValue(other)===fcValue(value));
  if(!neighbors.length)return fcValue(value);
  var factor=metricKind()==='seconds'?durationFactor():1,shown=value/factor;
  for(var digits=2;digits<=12;digits++){
    var rounded=shown.toFixed(digits);
    if(neighbors.every(other=>(other/factor).toFixed(digits)!==rounded))
      return displayNumber(shown,digits)+' '+durationUnitSymbol();
  }
  return shown.toString()+' '+durationUnitSymbol();
}
function pointFocusAttributes(value,x,y,axis){
  return ' data-point-focus="'+esc(chartNumber(value))+'"'
    +(Number.isFinite(axis)?' data-point-position="'+[x,y,axis].join(' ')+'"':'');
}
let pointerPoint=null,keyboardPoint=null,activePoint=null;
function clearPointProjection(){
  if(!activePoint)return;
  const {owner,mark,overlay}=activePoint;
  owner.removeAttribute('data-point-inspection');
  mark.removeAttribute('data-inspected-point');
  overlay.remove();
  owner.resetRunReference?.();
  activePoint=null;
}
function requirementPointBand(owner,frame,zoom){
  const shaft=owner.querySelector('.g-requirement-direction-fill'),band=owner.querySelector('.g-requirement-direction .is-current');
  if(!shaft||!band)return [];
  const shape=shaft.getBoundingClientRect(),section=band.getBoundingClientRect();
  if(!shape.width||!section.width)return [];
  const style=getComputedStyle(shaft);
  const start=(shape.left-frame.left)/zoom,end=(shape.right-frame.left)/zoom;
  const half=shape.height/zoom/2,center=(shape.top-frame.top)/zoom+half;
  const head=Math.min(parseFloat(style.getPropertyValue('--max-head')),(end-start)/4);
  const vertices=scaleArrowVertices(start,end,head,head,center,half-parseFloat(style.getPropertyValue('--shaft-inset')),half)
    .map(([y,x])=>[x,y]);
  return scaleBandPolygon(vertices,(section.left-frame.left)/zoom,(section.right-frame.left)/zoom,0);
}
function drawPointProjection(){
  const mark=pointerPoint?.isConnected?pointerPoint:keyboardPoint?.isConnected?keyboardPoint:null;
  if(mark===activePoint?.mark)return;
  clearPointProjection();
  if(!mark)return;
  const horizontal=mark.closest('.g-requirement-plot');
  const owner=horizontal||mark.closest('.g-stability-plot,.dt-plot,svg');
  const namespace='http://www.w3.org/2000/svg';
  const overlay=document.createElementNS(namespace,horizontal?'svg':'g');
  let x,y,endX,endY,labelX,labelY,band=[];
  if(mark.hasAttribute('data-reference-index'))owner.selectRunReference?.(Number(mark.dataset.referenceIndex));
  if(horizontal){
    const frame=owner.getBoundingClientRect(),point=mark.getBoundingClientRect();
    const ruler=owner.querySelector('.g-requirement-scale'),tick=ruler.querySelector('span');
    const ticks=(tick||ruler).getBoundingClientRect();
    const zoom=frame.width/owner.offsetWidth;
    x=(point.left+point.width/2-frame.left)/zoom;
    y=(point.top+point.height/2-frame.top)/zoom;
    endX=x;
    const tickMark=tick&&getComputedStyle(tick,'::before');
    const glyphStart=tickMark?(parseFloat(tickMark.height)+parseFloat(tickMark.marginBottom)):0;
    endY=(ticks.top-frame.top+ticks.height/2)/zoom+glyphStart/2;
    labelX=x;labelY=endY;
    band=requirementPointBand(owner,frame,zoom);
    owner.append(overlay);
  }else{
    if(!mark.dataset.pointPosition)return;
    [x,y,endX]=mark.dataset.pointPosition.split(' ').map(Number);
    const svg=owner.matches('svg')?owner:owner.querySelector('svg');
    const ticks=[...svg.querySelectorAll('.g-point-axis-tick')].map(tick=>tick.getBBox());
    endY=y;labelY=y;
    labelX=ticks.length?(Math.min(...ticks.map(tick=>tick.x))+Math.max(...ticks.map(tick=>tick.x+tick.width)))/2:endX-18;
    if(mark.dataset.pointBand){
      const [rail,top,bottom,tailWidth]=mark.dataset.pointBand.split(' ').map(Number);
      const arrow=svg.querySelector('.dt-target-scale:not([hidden]) .dt-direction-arrow');
      if(tailWidth){
        const left=rail-tailWidth/2,right=rail+tailWidth/2;
        band=[[left,top],[right,top],[right,bottom],[left,bottom]];
      }else if(arrow&&bottom>top){
        const vertices=Array.from(arrow.points,point=>[point.x+rail-18,point.y]);
        band=scaleBandPolygon(vertices,top,bottom,1);
      }
    }
    svg.append(overlay);
  }
  overlay.classList.add('g-point-projection');
  overlay.setAttribute('aria-hidden','true');
  overlay.innerHTML=`<line x1="${x}" y1="${y}" x2="${endX}" y2="${endY}"/>
    <rect class="g-point-value-box" rx="3"/><text x="${labelX}" y="${labelY}" dominant-baseline="central" text-anchor="middle">${esc(mark.dataset.pointFocus)}</text>`;
  const tile=overlay.querySelector('rect'),label=overlay.querySelector('text');
  const box=label.getBBox();
  const clampedX=Math.max(4,Math.min(box.x,owner.clientWidth-box.width-4));
  const adjust=horizontal?clampedX-box.x:0;
  label.setAttribute('x',labelX+adjust);
  for(const [name,value] of Object.entries({x:box.x+adjust-3,y:box.y-2,width:box.width+6,height:box.height+4}))
    tile.setAttribute(name,value);
  if(band.length>=3){
    const points=band.map(point=>point.join(',')).join(' ');
    overlay.insertAdjacentHTML('afterbegin',`<clipPath id="g-point-band-clip"><polygon points="${points}"/></clipPath>
      <polygon class="g-point-band" points="${points}" clip-path="url(#g-point-band-clip)"/>`);
  }
  owner.setAttribute('data-point-inspection','');
  mark.setAttribute('data-inspected-point','');
  activePoint={owner,mark,overlay};
}
function resetPointInspection(owner){
  if(!activePoint||owner&&!owner.contains(activePoint.mark)&&activePoint.mark.isConnected)return false;
  pointerPoint=keyboardPoint=null;
  clearPointProjection();
  return true;
}
var readingDetail=null;
function closeReadingDetail(){
  readingDetail?.remove();
  readingDetail=null;
}
function fitReadingDetail(tip){
  tip.removeAttribute('data-wide');
  const text=document.createRange();
  text.selectNodeContents(tip);
  const lines=new Set(Array.from(text.getClientRects(),box=>box.top));
  if(lines.size>3)tip.setAttribute('data-wide','');
}
function showReadingDetail(mark,event){
  closeReadingDetail();
  var plot=mark.closest('.dt-plot'),chip=mark.querySelector('.dt-marker-chip');
  const group=mark.closest('.g-group-raincloud');
  var tip=document.createElement('span'),anchor=group?groupMarkAnchor(mark):(chip||mark).getBoundingClientRect();
  if(group&&(!groupMarkVisible(mark,anchor)||observedState(xR()).groupPin))return;
  tip.className='g-reading-detail';
  if(plot||mark.matches('.dt-gap-point'))tip.setAttribute('data-daily-detail','');
  const groupLabelPointer=group&&mark.matches('.g-group-label')?mark.dataset.groupBaseDetail:null;
  tip.textContent=(event.type==='pointerover'&&(mark.historicalPointerDetail?.(event)||mark.dataset.readingPointer||groupLabelPointer))||mark.dataset.readingDetail;
  tip.setAttribute('aria-hidden','true');
  tip.setAttribute('popover','manual');
  (plot||mark).after(tip);
  tip.runPlot=mark.closest('.dt-plot,.g-stability-plot');
  tip.showPopover();
  tip.sourceMark=mark;
  tip.readingEvent={type:event.type,clientX:event.clientX,clientY:event.clientY};
  fitReadingDetail(tip);
  readingDetail=tip;
  if(group){
    positionGroupReading(tip,event);
    return;
  }
  var {width,height}=tip.getBoundingClientRect();
  var x=event.type==='pointerover'?event.clientX:anchor.left+anchor.width/2;
  var y=event.type==='pointerover'?event.clientY:anchor.bottom;
  var container=mark.closest('.g-modal-scroll-pane')?.getBoundingClientRect();
  var left=Math.max(0,container?.left??0),right=Math.min(innerWidth,container?.right??innerWidth);
  var top=Math.max(0,container?.top??0),bottom=Math.min(innerHeight,container?.bottom??innerHeight);
  var zoom=tip.currentCSSZoom||1;
  if(plot?.hasAttribute('data-historical-daily')){
    tip.historicalMark=mark;
    const pointer=event.type==='pointerover';
    const anchorX=pointer?x+12:x-width/2;
    const anchorY=pointer?y+12:y+6;
    positionHistoricalReading(tip,{anchorX,anchorY,flipY:pointer?y-12:anchor.top-6,left,right,top,bottom});
    return;
  }
  if(plot||mark.matches('.dt-gap-point')){
    const beside=anchor.right+6+width<=right-8?anchor.right+6:anchor.left-6-width;
    const fits=chip&&beside>=left+8;
    const above=anchor.top-6-height;
    const topY=fits?(anchor.top+anchor.bottom-height)/2:(chip||!plot)&&above>=top+8?above:anchor.bottom+6;
    tip.style.left=Math.max(left+8,Math.min(fits?beside:anchor.left,right-width-8))/zoom+'px';
    tip.style.top=Math.max(top+8,Math.min(topY,bottom-height-8))/zoom+'px';
    return;
  }
  tip.style.left=Math.max(left+8,Math.min(x+12,right-width-8))/zoom+'px';
  tip.style.top=Math.max(top+8,y+12+height<=bottom?y+12:Math.min(anchor.top,y)-height-8)/zoom+'px';
}
function positionHistoricalReading(tip,{anchorX,anchorY,flipY,left,right,top,bottom}){
  const {width,height}=tip.getBoundingClientRect(), zoom=tip.currentCSSZoom||1;
  tip.style.left=Math.max(left+8,Math.min(anchorX,right-width-8))/zoom+'px';
  tip.style.top=Math.max(top+8,Math.min(anchorY+height<=bottom-8?anchorY:flipY-height,bottom-height-8))/zoom+'px';
}
function positionGroupReading(tip,pointerEvent){
  const mark=tip.sourceMark, anchor=groupMarkAnchor(mark);
  const pane=mark.closest('.g-modal-scroll-pane')?.getBoundingClientRect();
  const heading=mark.closest('.g-question-slide')?.querySelector('.g-slide-heading');
  const left=Math.max(0,pane?.left??0), right=Math.min(innerWidth,pane?.right??innerWidth);
  const top=Math.max(0,pane?.top??0,heading?.getBoundingClientRect().bottom??0);
  const bottom=Math.min(innerHeight,pane?.bottom??innerHeight);
  const center=(anchor.top+anchor.bottom)/2;
  if(!groupMarkVisible(mark,anchor)||center<top||center>=bottom){
    closeReadingDetail();
    return;
  }
  const pointer=pointerEvent?.type==='pointerover';
  positionHistoricalReading(tip,{anchorX:pointer?pointerEvent.clientX+12:anchor.right+8,
    anchorY:pointer?pointerEvent.clientY+14:anchor.bottom+8,flipY:pointer?pointerEvent.clientY-8:anchor.top-8,left,right,top,bottom});
}
document.addEventListener('pointermove',event=>{
  const mark=readingDetail?.historicalMark;
  if(!mark?.contains(event.target)||event.pointerType==='touch')return;
  if(mark.historicalPointerDetail){
    const updated=mark.historicalPointerDetail(event);
    if(updated!==readingDetail.textContent){readingDetail.textContent=updated;fitReadingDetail(readingDetail);}
  }
  readingDetail.readingEvent={type:'pointerover',clientX:event.clientX,clientY:event.clientY};
  const pane=mark.closest('.g-modal-scroll-pane')?.getBoundingClientRect();
  positionHistoricalReading(readingDetail,{anchorX:event.clientX+12,anchorY:event.clientY+12,flipY:event.clientY-12,
    left:Math.max(0,pane?.left??0),right:Math.min(innerWidth,pane?.right??innerWidth),
    top:Math.max(0,pane?.top??0),bottom:Math.min(innerHeight,pane?.bottom??innerHeight)});
},{passive:true});
window.addEventListener('resize',()=>{
  const tip=readingDetail;
  if(tip?.sourceMark.isConnected)showReadingDetail(tip.sourceMark,tip.readingEvent);
  else if(tip)closeReadingDetail();
});
for(var name of ['pointerover','focusin','pointerout','focusout']){
  document.addEventListener(name,event=>{
    var mark=event.target.closest?.('[data-reading-detail]');
    if(!mark||mark.contains(event.relatedTarget))return;
    if(mark.hasAttribute('data-point-focus')){
      if(event.type==='pointerover'&&event.pointerType!=='touch')pointerPoint=mark;
      if(event.type==='focusin'){
        pointerPoint=null;
        keyboardPoint=mark;
      }
      if(event.type==='pointerout'&&pointerPoint===mark)pointerPoint=null;
      if(event.type==='focusout'&&keyboardPoint===mark)keyboardPoint=null;
      drawPointProjection();
    }
    if(event.type==='pointerover'||event.type==='focusin')showReadingDetail(mark,event);
    else if(mark===readingDetail?.sourceMark){
      if(activePoint?.mark&&activePoint.mark!==mark)showReadingDetail(activePoint.mark,{type:'focusin'});
      else closeReadingDetail();
    }
  });
}
document.addEventListener('keydown',event=>{
  const observed=event.target.closest?.('[data-projection-observed]');
  if(observed&&['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
    const marks=[...observed.ownerSVGElement.querySelectorAll('[data-projection-observed]')];
    const index=marks.indexOf(observed);
    const next=event.key==='Home'?marks[0]:event.key==='End'?marks.at(-1):marks[index+(event.key==='ArrowLeft'?-1:1)];
    if(next&&next!==observed){observed.setAttribute('tabindex','-1');next.setAttribute('tabindex','0');next.focus();}
    event.stopImmediatePropagation();event.preventDefault();return;
  }
  if(event.key!=='Escape')return;
  if(!chartFilter&&!document.querySelector('.g-guide.is-open')&&clearGroupInspection(document.getElementById('g-observed-comparison'))){
    event.stopImmediatePropagation();event.preventDefault();return;
  }
  const inspected=resetPointInspection();
  if(inspected||readingDetail?.isConnected){
    readingDetail?.runPlot?.resetRunReference?.();
    closeReadingDetail();
    event.stopImmediatePropagation();
    event.preventDefault();
  }else if(!chartFilter&&!document.querySelector('.g-guide.is-open')){
    const active=document.querySelector('svg[data-reference-inspected]');
    if(active){
      active.closest('.dt-plot,.g-stability-plot')?.resetRunReference?.();
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  }
},true);
function readingDetailAttributes(label,pointerLabel){
  return ' aria-label="'+esc(label)+'" data-reading-detail="'+esc(label)+'"'
    +(pointerLabel?' data-reading-pointer="'+esc(pointerLabel)+'"':'');
}
function requirementDirection(period,low,high,pos,showNeutral=false){
  var lower=period.specification?.lower,upper=period.specification?.upper;
  var target=Number.isFinite(period.target)&&typeof period.target_met==="boolean";
  var {start,end,inside:band,tails}=businessScaleBands({lower,upper,target:target?period.target:null,rule:period.target_rule},low,high);
  var current=activeScaleBand(period.value,{target:target?period.target:null},band);
  var span=(from,to)=>'left:'+pos(from)+'%;width:'+(pos(to)-pos(from))+'%';
  var shaft=start===end?'<span class="g-spec-point" style="left:'+pos(start)+'%"></span>'
    :'<div class="g-requirement-direction-fill" style="'+span(start,end)+'">'
      +band.map(part=>'<span style="width:'+((part.to-part.from)/(end-start)*100)+'%;background:'+part.color+'"></span>').join('')+'</div>';
  var head='min(15px, '+((pos(end)-pos(start))/4)+'%)';
  var extensions=tails.map(({from,to,color})=>{
    var left=from===end?'calc('+pos(from)+'% - '+head+')':pos(from)+'%';
    var width='calc('+(pos(to)-pos(from))+'% + '+head+')';
    return '<span class="g-spec-tail" style="left:'+left+';width:'+width+';background:'+color+'"></span>';
  }).join('');
  var chart='<div class="g-requirement-direction" aria-hidden="true">'
    +extensions+shaft
    +(current?.good!==undefined?'<span class="is-current" style="'+span(current.from,current.to)+'"></span>':'')+'</div>';
  if(start===end||!target&&!hasBusinessBounds({lower,upper}))return {chart:start===end||showNeutral?chart:'',key:''};
  var relative=value=>100*(value-start)/(end-start)+'%';
  var stops=band.map(part=>part.color+' '+relative(part.from)+' '+relative(part.to));
  return {chart,key:'<i class="g-requirement-arrow-key" aria-hidden="true" style="background:linear-gradient(90deg,'+stops.join(',')+')"></i>'};
}
function requirementsGraphic(periods,weighted,direction,showLabels=true,showBounds=true){
  var rows=(periods.length?periods:[{value:weighted.value}]).filter(p=>Number.isFinite(p.value));
  var refs=rows.flatMap(p=>[p.value,p.target,p.specification?.lower,p.specification?.upper]).filter(Number.isFinite);
  if(!refs.length)return '<p>No eligible results for the selected dates.</p>';
  var low=Math.min(...refs),high=Math.max(...refs),padding=Math.max((high-low)*.1,Math.abs(high)*.03,.01);
  low=low>=0?Math.max(0,low-padding):low-padding;high+=padding;
  var pos=value=>100*((value-low)/(high-low));
  var factor=durationFactor(),rough=(high-low)/6/factor,scale=10**Math.floor(Math.log10(rough));
  var step=[1,2,5,10].find(multiplier=>multiplier*scale>=rough)*scale*factor;
  var ticks='',tickLabel=chartTickFormatter(factor,step);
  for(var tick=Math.ceil(low/step);tick<=Math.floor(high/step);tick++){
    var reading=tick*step,x=pos(reading);
    if(x>=3&&x<=97)ticks+='<span style="--position:'+x+'%">'+esc(tickLabel(reading))+'</span>';
  }
  var axis='<div class="g-requirement-scale">'+ticks+'</div><span class="g-requirement-axis-unit">'+esc(ML())+'</span>';
  return rows.map(p=>{
    var lower=p.specification?.lower,upper=p.specification?.upper;
    var bounds=hasBusinessBounds(p.specification);
    var value=v=>requirementsValue(v,p);
    var arrow=requirementDirection(showBounds?p:{...p,specification:null},low,high,pos,bounds&&!showBounds),target=requirementsTarget(p);
    var actualDetail='Actual · '+value(p.value)+(rows.length>1?' · '+periodLabel(p):'')
      +(typeof p.specification?.conforms==='boolean'?' · '+(p.specification.conforms?'Within':'Outside')+' specification limits':'');
    var targetDetail=target?'Target · '+value(p.target)+' · effective from '+p.effective_start
      +(p.effective_end?' until '+p.effective_end+' (exclusive)':''):'';
    var directionLabel=(showBounds&&bounds)||target?'Favorable direction':direction==='monitor_only'?'Monitoring only':'';
    var key=(label,mark,detail=label)=>'<li><button type="button" class="g-requirement-key"'
      +readingDetailAttributes(detail)+'>'+esc(label)+mark+'</button></li>';
    var legend='<ul class="g-chart-legend" aria-label="Chart legend">'+key('Actual',insightMark('actual'),actualDetail)
      +(target?key('Target',insightMark('target'),targetDetail):'')
      +(showBounds&&bounds?key('Within specification limits','<i class="g-requirement-band-key" aria-hidden="true"></i>')
        +key('Outside specification limits','<i class="g-requirement-track-key" aria-hidden="true"></i>')
        :!bounds||!arrow.key?key('Displayed scale','<i class="g-requirement-track-key" aria-hidden="true"></i>'):'')
      +(directionLabel&&arrow.key?key(directionLabel,arrow.key):'')+'</ul>';
    var hit=(left,right,label,mark='')=>'<button type="button" class="g-requirement-hit '+mark+'" style="left:'+pos(left)
      +'%;right:'+(100-pos(right))+'%"'+readingDetailAttributes(label)+'></button>';
    var band=showBounds&&bounds?(Number.isFinite(lower)?hit(low,lower,'Outside specification limits'):'')
      +hit(lower??low,upper??high,'Within specification limits','g-requirement-band')
      +(Number.isFinite(upper)?hit(upper,high,'Outside specification limits'):''):hit(low,high,'Displayed scale');
    var references=[['Actual',p.value,'g-insight-actual','var(--insight-actual-color)'],['Target',target?p.target:null,'g-insight-target','var(--amber-600)'],
      ['Lower limit',lower,'g-requirement-limit','var(--teal-600)'],['Upper limit',upper,'g-requirement-limit','var(--teal-600)']]
      .filter(([,value])=>Number.isFinite(value));
    var labels=showLabels?'<div class="g-requirement-labels" aria-hidden="true">'+references.map(([label,reading,mark,color])=>{
      var position=pos(reading),style='--position:'+position+'%;--mark-color:'+color;
      const mask=!showBounds&&mark==='g-requirement-limit'?' data-masked-spec':'';
      const collides=value=>label==='Actual'&&Number.isFinite(value)&&value!==reading&&chartNumber(value)===chartNumber(reading);
      const sameRoundedBound=showBounds&&(collides(lower)||collides(upper));
      const actualStatus=sameRoundedBound&&typeof p.specification?.conforms==='boolean'
        ?p.specification.conforms?' · Within limits':' · Outside limits'
        :target&&collides(p.target)?p.target_met?' · Meets target':' · Misses target':'';
      return '<svg class="g-requirement-leader"'+mask+' style="'+style+'"><line x1="0" x2="0" y1="0" y2="100%"/></svg><span class="g-requirement-label"'+mask+' data-mark="'+mark+'" data-position="'
        +position+'" style="'+style+'">'+esc(label+' '+chartNumber(reading)+actualStatus)+'</span>';
    }).join('')+'</div>':'';
    return '<div class="g-requirement-reading">'+(rows.length>1&&p.first_date?'<h4>'+periodLabel(p)+'</h4>':'')
      +legend+'<div class="g-requirement-plot"><div class="g-requirement-track">'+band
      +references.map(([label,reading,mark])=>{
        var detail=label==='Actual'?actualDetail:label==='Target'?targetDetail:label+' · '+value(reading);
        var overlap=label==='Actual'&&target&&reading===p.target?actualDetail+' · '+targetDetail:null;
        if(mark==='g-requirement-limit')return '<span class="g-requirement-mark'+(showBounds?' '+mark+'" role="img" aria-label="'+esc(detail)+'"':'" data-masked-spec aria-hidden="true"')
          +' style="--position:'+pos(reading)+'%"></span>';
        return '<button type="button" class="g-requirement-mark '+mark+'" style="--position:'+pos(reading)
          +'%;"'+(label==='Actual'?pointFocusAttributes(reading):'')+readingDetailAttributes(detail,overlap)+'></button>';
      }).join('')+'</div>'
      +arrow.chart+labels+axis+'</div></div>';
  }).join('');
}
function placeRequirementLabels(area){
  var width=area.clientWidth;
  if(!width)return;
  var lanes=[],height=0;
  var trackMarks=area.parentElement.querySelectorAll('.g-requirement-track .g-requirement-mark');
  var labels=area.querySelectorAll('.g-requirement-label');
  if(labels.length!==trackMarks.length)return;
  var bounds=area.getBoundingClientRect(),zoom=bounds.width/width;
  for(var [index,label] of labels.entries()){
    var mark=trackMarks[index].getBoundingClientRect(),leader=label.previousElementSibling;
    leader.style.setProperty('--leader-left',(mark.left+mark.width/2-bounds.left)/zoom+'px');
    leader.style.setProperty('--leader-top',(mark.top+mark.height/2-bounds.top)/zoom+'px');
    var center=Number(label.dataset.position)*width/100,size=label.offsetWidth;
    height=Math.max(height,label.offsetHeight);
    var left=Math.max(0,Math.min(center-size/2,width-size)),right=left+size;
    var lane=lanes.findIndex(items=>items.every(item=>right+4<=item.left||left>=item.right+4));
    if(lane===-1){lane=lanes.length;lanes.push([]);}
    lanes[lane].push({left,right});
    label.style.setProperty('--label-left',left+'px');
    label.style.setProperty('--label-lane',lane);
    label.previousElementSibling.style.setProperty('--label-lane',lane);
  }
  area.style.setProperty('--label-step',height+4+'px');
  area.style.setProperty('--label-lanes',lanes.length);
}
function requirementsChecksEvidence(checks,assessment){
  var {variation,capability,coverage,score_spread:spread}=checks;
  var reasons={
    'SCORE-COUNTS-UNAVAILABLE':'The agent-day file does not establish how many scores were observed.',
    'NOT-RATIO-SCALE':'VSF does not apply to this metric.',
    'TOO-FEW':'There are too few qualifying readings for VSF.',
    'NON-POSITIVE-MEAN':'VSF requires a positive mean.',
    'SINGLE-REQUIREMENT-NEEDED':'A single effective requirement must cover the applied dates.',
    'TOO-FEW-AGENTS':'Yield and sigma require at least 12 eligible agents.',
    'SHORT-HISTORY':'Yield and sigma require at least 12 weeks of relevant observed history.',
    'NO-CAPABILITY-COMPARISON':'Yield requires an applicable target or a configured comparison against both bounds.',
    'ALL-MEET':'All eligible agents meet the comparison. There is no finite sigma level.',
    'NONE-MEET':'No eligible agent meets the comparison. There is no finite sigma level.'
  };
  var variationText=variation.reason?(reasons[variation.reason]||'VSF is unavailable for these dates.')
    :'VSF uses '+n0(variation.n)+' weighted '+(variation.basis==='agent'?'agent':'daily')+' readings.';
  if(spread)variationText=Number.isFinite(spread.value)
    ?'Standard deviation uses '+n0(spread.n)+' eligible agent averages. Each average pools that agent’s eligible scores.'
    :spread.reason==='TOO-FEW'?'Standard deviation requires at least two eligible agent averages.':reasons[spread.reason];
  var notes=new Set([variationText]);
  if(capability.reason)notes.add(reasons[capability.reason]||assessment.reason||'Yield and sigma are unavailable for these dates.');
  if(Number.isFinite(coverage.eligible_agents)){
    notes.add(n0(coverage.eligible_agents)+' agents had at least five eligible observations each. '
      +n0(coverage.below_agent_floor)+' were below that floor. The eligible agents’ observations span '
      +n0(coverage.history_days)+' calendar days.');
    if(coverage.unattributed_weight)notes.add(n0(coverage.unattributed_weight)+' eligible observations have no agent attribution and are excluded from agent-based checks.');
  }
  if(variation.rating!=='high'&&capability.on_target!==false)notes.add('An overall capability verdict requires all three checks, including qualified Stability.');
  return '<h4>Coverage and availability</h4>'+[...notes].map(note=>'<p>'+esc(note)+'</p>').join('');
}
function requirementsPanel(R,evidence=false){
  var result=R.account_requirements,weighted=result.weighted,assessment=result.assessment;
  var {variation,capability,score_spread:spread}=result.checks;
  var periods=assessment.periods.length?[...assessment.periods].sort((a,b)=>a.first_date.localeCompare(b.first_date))
    :[{...weighted,first_date:result.selection.start,last_date:result.selection.end}];
  var metric='Weighted '+(metricId()==='aht'?ml():ML());
  var assessments=periods.map(p=>{
    var onTarget=requirementsTarget(p);
    var target=onTarget?(p.gap===0?'is on target':p.target_met?'meets the target':'does not meet the target'):'';
    var spec=p.specification;
    var limit=typeof spec?.conforms==='boolean'?(spec.conforms?'within specification limits':limitText(p).toLowerCase()):'';
    var prefix=periods.length>1?periodLabel(p)+' · ':'';
    if(target&&limit)return prefix+metric+' '+target+(p.target_met===false&&spec.conforms?' but is still ':' and is ')+limit+'.';
    if(target||limit)return prefix+metric+' '+(target||'is '+limit)+'.';
    return prefix?prefix+'No applicable requirement.':'';
  }).filter(Boolean);
  var answers=assessments.length?assessments:[assessment.reason||'No account target or specification limit applies to these dates.'];
  var capabilityMisses=[];
  if(capability.on_target===false)capabilityMisses.push(capability.comparison==='specification'?'low specification yield':'low target yield');
  if(variation.rating==='high')capabilityMisses.push('high variation');
  if(capabilityMisses.length)answers.push('Current performance falls short on capability, with '+capabilityMisses.join(' and ')+'.');
  var periodFacts=periods.map(p=>{
    var facts=[],spec=p.specification,value=v=>requirementsValue(v,p);
    if(requirementsTarget(p)){
      var verdict=p.gap===0?'is on target':p.target_met?'meets the target':'does not meet the target';
      facts.push(metric+' '+verdict+' ('+value(p.target)+') with a gap of '+insSignedGap(p.gap)+'.');
    }
    if(typeof spec?.conforms==='boolean'){
      var conformance=spec.conforms?'within specification limits':limitText(p).toLowerCase();
      facts.push(metric+' is '+conformance+' ('+requirementsLimits(p)+').');
    }
    if(periods.length===1)return facts.map(fact=>'<li>'+esc(fact)+'</li>').join('');
    return '<li>'+esc(periodLabel(p)+' · Actual '+value(p.value))
      +(facts.length?'<ul>'+facts.map(fact=>'<li>'+esc(fact)+'</li>').join('')+'</ul>':'')+'</li>';
  }).join('');
  var checkFacts=[];
  if(Number.isFinite(variation.value)){
    var label={low:'Low',acceptable:'Potential variation issue with',high:'High'}[variation.rating];
    checkFacts.push(label+' VSF at '+displayNumber(variation.value,2,7)+'.');
  }
  if(Number.isFinite(capability.yield)){
    var yieldName=capability.comparison==='specification'?'Specification yield':'Target yield';
    var endpoint=capability.reason==='ALL-MEET'?' · All meet':capability.reason==='NONE-MEET'?' · None meet':'';
    checkFacts.push(yieldName+' at '+displayNumber(capability.yield*100,1,5)+'%'+endpoint+'.');
  }
  if(Number.isFinite(capability.sigma))checkFacts.push('Sigma level at '+displayNumber(capability.sigma,1,7)+'.');
  var spreadFact=requirementsScoreSpreadFact(spread);
  var factsHtml='<h4>Facts</h4><ul>'+(Number.isFinite(weighted.value)?'<li>'
    +esc(metric+' is at '+requirementsValue(weighted.value,periods.length===1?periods[0]:weighted)+'.')
    +(periodFacts?'<ul>'+periodFacts+'</ul>':'')+'</li>':'')
    +(spreadFact?'<li>'+esc(spreadFact)+'</li>':'')
    +(checkFacts.length?'<li>Capability checks for the current period.<ul>'+checkFacts.map(fact=>'<li>'+esc(fact)+'</li>').join('')+'</ul></li>':'')
    +(evidence?'':chartPeriodFact(result.selection))+'</ul>';
  if(evidence)return '<h3>Account requirements</h3>'+chartAppliedScope(REPORT_CHART_CONTROLS.requirements,R)
    +answers.map(answer=>'<p>'+esc(answer)+'</p>').join('')+(Number.isFinite(weighted.value)?factsHtml:'')+'<p>'+n0(weighted.count)+' '
    +esc(gCountLabel(R).toLowerCase())+' in the selected dates.</p>'+requirementsTable(periods,true)
    +(R.configuration||R.target_mapping_source==='analysis_setup'?'<button type="button" class="g-linkbtn" data-chapter="g-evidence-calculation">See requirement definitions and configuration in Technical evidence</button>':'')
    +(assessment.limitations||[]).map(item=>'<p>'+esc(item)+'</p>').join('')+scoreCutoffBasis(R)
    +requirementsChecksEvidence(result.checks,assessment);
  var state=observedState(R);
  var visual='<div class="g-observed-filters">'+reportChartControls("requirements",state,true,state.requirementsView!=="table"&&periods.some(p=>Number.isFinite(p.value)),state.requirementsView!=='table'&&periods.some(p=>Number.isFinite(p.value)&&hasBusinessBounds(p.specification)))+'</div>'
    +'<h4 class="g-insights-chart-title">'+esc(metric+' against account requirements')+'</h4>'
    +'<div class="g-insights-labeled-chart">'
    +(state.requirementsView==="table"?requirementsTable(periods):requirementsGraphic(periods,weighted,R.analysis_setup?.direction||R.metric?.direction,chartLabelsShown(state,'requirements'),showSpecifications(state,'requirements')))+'</div>';
  return '<section id="g-requirements-panel" class="g-chart-container-box">'+gSlideResult(
    gSlideTakeaway(answers,factsHtml+'<button type="button" class="g-linkbtn" data-chapter="g-requirements-evidence">See account requirements in Evidence</button>',{labels:['Standard deviation of agent averages']}),visual)+'</section>';
}
function stabilityDates(R){
  var state=observedState(R);
  return {stabilityStart:state.stabilityStart||R.scope.start,stabilityEnd:state.stabilityEnd||R.scope.end};
}
function stabilityFields(R,draft){
  return chartDateField('g-stability-start','From',draft.stabilityStart,R.scope.start,R.scope.end)
    +chartDateField('g-stability-end','Until',draft.stabilityEnd,R.scope.start,R.scope.end);
}
function stabilityPreview(R,draft){
  var {stabilityStart:start,stabilityEnd:end}=draft;
  var valid=!!(start&&end&&R.scope.start<=start&&start<=end&&end<=R.scope.end);
  if(!valid)return {valid,text:'Choose ordered dates within the Cockpit analysis range.'};
  var weeks=stabilityWeeks(R,draft),eligible=weeks.filter(w=>Number.isFinite(w.value)).length;
  return {valid,text:eligible?eligible+' of '+weeks.length+' complete weeks have eligible readings.'
    :weeks.length?'No eligible readings in these complete weeks.':'No complete Monday–Sunday week falls within these dates.'};
}
function stabilityWeeks(R,dates=stabilityDates(R)){
  var assessment=R.target_assessment;
  var account=R.daily_references?.account;
  var periods=account?account.intervals.map(interval=>({...interval,rule:interval.target_rule,
    lower:interval.lower_specification_limit,upper:interval.upper_specification_limit}))
    :assessment?.status==='published'?assessment.periods.filter(requirementsTarget).map(period=>({...period,rule:period.target_rule})):[];
  return (R.forecast?.history||[]).flatMap((week,index,history)=>{
    var end=stabilityWeekEnd(week.start);
    if(week.start<dates.stabilityStart||end>dates.stabilityEnd)return [];
    var reference=periods.find(p=>p.effective_start<=week.start&&(!p.effective_end||end<p.effective_end));
    var prior=history[index-1],result=R.stability?.readings?.[index];
    var pair=Number.isFinite(prior?.value)&&Number.isFinite(week.value)?[[prior.start,prior.value],[week.start,week.value]]:null;
    return [{...week,end,reference,...(result||{hits:[],range:pair?Math.abs(week.value-prior.value):null,pair})}];
  });
}
function stabilityWeekEnd(start){
  var sunday=new Date(start+'T00:00:00Z');
  sunday.setUTCDate(sunday.getUTCDate()+6);
  return sunday.toISOString().slice(0,10);
}
function stabilitySelection(R){
  var weeks=stabilityWeeks(R),eligible=weeks.filter(w=>Number.isFinite(w.value)),flagged=eligible.filter(w=>w.hits.length);
  return {weeks,eligible,flagged,rangeSignals:flagged.filter(w=>w.hits.some(hit=>hit.chart==='moving_range')),
    rate:R.stability?.status==='assessed'&&eligible.length?flagged.length/eligible.length:null};
}
var STABILITY_TESTS=[['Extreme Outlier / Spike','One plotted value falls outside its applicable limits'],
  ['Sustained Shift','Nine values in a row on one side of the center line'],['Trend / Drift','Six values rising or falling in sequence'],
  ['Oscillation (Sawtooth)','Fourteen values alternating up and down'],['Early Warning Shift','Two of three values beyond 2σ on one side'],
  ['Small Sustained Shift','Four of five values beyond 1σ on one side'],['Stratification (Hugging the Mean)','Fifteen values in a row within 1σ'],
  ['Mixture (Avoiding the Mean)','Eight values in a row more than 1σ from the center line']];
function stabilityPattern(hit){return STABILITY_TESTS[hit.test-1][0];}
function stabilityTest(hit){return (hit.chart==='moving_range'?'Moving Range':'Individuals')+' Test '+hit.test;}
function stabilityPercent(rate){
  var percent=rate*100;
  if(rate===0)return '0%';
  return (percent<5&&Number(percent.toFixed(1))===5?String(percent):displayNumber(percent,1))+'%';
}
function stabilityScope(R){
  var {stabilityStart:start,stabilityEnd:end}=stabilityDates(R);
  return {start,end};
}
function stabilityWeekEvents(R,weeks){
  var byWeek=new Map();
  if(!R.calendar_events?.length||(hasRecordedEvents(R)&&!dailyEventSourceCurrent(R)))return byWeek;
  var lines=new Set(R.scope.lines_of_business);
  for(var event of R.calendar_events){
    if(!event.lines_of_business.some(line=>lines.has(line)))continue;
    var week=weeks.find(reading=>Number.isFinite(reading.value)&&reading.start<=event.date&&event.date<=reading.end);
    if(!week)continue;
    if(!byWeek.has(week.start))byWeek.set(week.start,[]);
    byWeek.get(week.start).push(event);
  }
  return byWeek;
}
function stabilityDot(state=''){
  return '<i class="g-insight-actual g-stability-dot '+state+'" aria-hidden="true"></i>';
}
function stabilityGuidePages(R){
  var {weeks,flagged,rate}=stabilitySelection(R);
  var dot=state=>stabilityDot('g-stability-inline-mark '+state);
  var sample=(label,dot,lines,signal=false)=>'<span class="g-stability-guide-sample" aria-hidden="true">'
    +lines.map(y=>'<i class="g-stability-guide-limit" style="top:'+y+'px"></i>').join('')
    +'<i class="g-insight-actual g-stability-dot'+(signal?' g-stability-guide-signal':'')+'" style="top:'+dot+'px"></i></span>'+label;
  var target=weeks.some(week=>Number.isFinite(week.reference?.target))
    ?'<p>The dashed '+insightMark('target')+' Target is a business reference for its effective dates.</p>':'';
  var specifications=weeks.some(week=>Number.isFinite(week.reference?.lower)||Number.isFinite(week.reference?.upper))
    ?'<p>Solid teal lines show business specification limits on Individuals. Red extensions are outside those requirements. Statistical control limits govern stability signals separately.</p>':'';
  var pages=['<h4>Run charts</h4>'+lockedGuideCells([[sample('Between limits',17,[5,29]),'favorable'],
      [sample('Above upper limit',8,[24],true),'adverse'],[sample('Below lower limit',25,[10],true),'adverse']])
    +'<p>Hollow points '+dot('')+' show readings. A filled point '+dot('is-event')+' on Individuals marks a week with a recorded event.</p>'
    +'<p>A coral ring '+dot('g-stability-guide-signal')+' marks an out-of-control signal on the chart. A point can have both marks.</p>'
    +'<p>Points above the upper limit or below the lower limit exceed the expected range of movement for in-control performance.</p>'
    +'<p>A pattern test can also flag a point between the limits.</p>'+target+specifications,
    '<h4>Stability scale</h4>'+lockedGuideCells([['Less than 5%','favorable','',rate!==null&&rate<.05],['5% or more','adverse','',rate!==null&&rate>=.05]])
    +'<p>Less than 5% out-of-control data points in the analyzed data period is favorable.</p>'
    +'<p>The rate needs eligible evaluations. A qualifying signal can still indicate instability in the favorable rate band.</p>'];
  if(flagged.length){
    var fired=new Set(flagged.flatMap(w=>w.hits.map(hit=>hit.test)));
    var rows=STABILITY_TESTS.filter((_,index)=>fired.has(index+1));
    pages.push('<h4>Out-of-control tests</h4><div class="scroll g-requirements-table g-stability-tested" tabindex="0" role="region" aria-label="Tests with flags"><table><colgroup><col><col></colgroup><thead><tr>'
      +'<th scope="col">Test pattern</th><th scope="col">What it flags</th></tr></thead><tbody>'
      +rows.map(([name,description])=>'<tr><th scope="row">'+esc(name)+'</th><td>'+esc(description)+'</td></tr>').join('')
      +'</tbody></table></div><p>A test flag identifies a week or change to investigate.</p>');
  }
  return pages;
}
function stabilityMetricAxis(){
  return 'Weighted '+(metricId()==='aht'?'AHT':ML())+' ('+(durationUnit()==='points'?'points':durationUnitSymbol())+')';
}
function stabilityMark(kind){return '<i class="g-stability-'+kind+'-key" aria-hidden="true"></i>';}
function stabilityLabel(label,left,centerY,width,kind){
  return '<g class="g-stability-label is-'+kind+'"><rect x="'+left+'" y="'+(centerY-9)+'" width="'+width
    +'" height="18" rx="3"/><text class="gc-tick" x="'+(left+width/2)+'" y="'+(centerY+4)+'" text-anchor="middle">'+esc(label)+'</text></g>';
}
function stabilitySignalLabels(signals){
  var rows=[],lowerLanes=0,upperLanes=0;
  var labels=signals.map(signal=>{
    var row=rows.find(row=>row.edge+6<=signal.boxLeft);
    if(!row){
      var above=lowerLanes>upperLanes;
      row={above,lane:above?upperLanes++:lowerLanes++};
      rows.push(row);
    }
    row.edge=signal.boxLeft+signal.boxWidth;
    return {...signal,lane:row.lane,above:row.above};
  });
  return {labels,lowerLanes,upperLanes};
}
function stabilityPlotContent(R,weeks,moving,width,style){
  const state=observedState(R),showLabels=chartLabelsShown(state,'stability'),showBounds=showSpecifications(state,'stability');
  var key=moving?'range':'value',chart=moving?'moving_range':'individuals';
  var values=weeks.map(week=>week[key]).filter(Number.isFinite);
  if(!values.length)return {markup:'<p>No eligible complete weeks are available for this scope.</p>',spans:[]};
  var useScale=!moving;
  var gutter=useScale&&weeks.some(week=>week.reference)?40:0;
  var top=18,bottom=227,context=document.createElement('canvas').getContext('2d');
  var detailFont=style.getPropertyValue('--font-chart-detail'),axisFont=style.getPropertyValue('--font-size-chart');
  var measure=(text,size)=>{context.font=size+' '+style.fontFamily;return Math.ceil(context.measureText(text).width);};
  var assessment=R.stability,limits=moving?assessment?.moving_range_limits:assessment?.individuals_limits;
  var controls=limits?[[limits[0],'Lo-Ctrl lmt','limit'],[limits[1],'Up-Ctrl lmt','limit'],
    [moving?assessment.baseline.mr_center:assessment.baseline.center,'Center','center']]:[];
  // Each caption follows the last visible span that supplies that reference.
  const businessCaptions=useScale?[
    ['target','Target','target'],['upper','Upper limit','spec'],['lower','Lower limit','spec']
  ].flatMap(([field,name,kind])=>{
    const index=weeks.findLastIndex(({reference})=>Number.isFinite(reference?.[field]));
    return index<0?[]:[{value:weeks[index].reference[field],name,kind,index}];
  }):[];
  var refs=[...controls.map(ref=>ref[0]),...weeks.flatMap(week=>!moving&&week.reference?
    [week.reference.target,week.reference.lower,week.reference.upper].filter(Number.isFinite):[])];
  var min=Math.min(...values,...refs),max=Math.max(...values,...refs),pad=Math.max((max-min)*.12,Math.abs(max)*.015,.01);
  var factor=durationFactor(),rough=(max-min+2*pad)/6/factor;
  var quantum=10**Math.floor(Math.log10(rough/2))*factor;
  var low=moving?0:Math.floor((min-pad)/quantum)*quantum;
  var unitStep=Math.ceil((max+pad-low)/6/quantum)*quantum;
  var high=low+6*unitStep;
  // Reserve the caption gutter when specifications are toggled so the plot stays fixed.
  var referenceWidth=showLabels?Math.max(0,...controls.map(([value,name])=>measure(name+' '+chartNumber(value),detailFont)),
    ...businessCaptions.map(({value,name})=>measure(name+' '+chartNumber(value),detailFont))):0;
  var axisLabels=chartTickFormatter(factor,unitStep);
  var left=gutter+Math.max(52,30+Math.max(...Array.from({length:7},(_,i)=>measure(axisLabels(low+i*unitStep),axisFont))));
  var axisX=left-gutter,right=width-Math.max(22,referenceWidth?referenceWidth+24:26);
  var x=i=>weeks.length===1?(left+right)/2:left+(right-left)*i/(weeks.length-1);
  var spanYears=weeks[0].end.slice(0,4)!==weeks.at(-1).end.slice(0,4);
  var tickDate=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',...(spanYears?{year:'2-digit'}:{}),timeZone:'UTC'});
  var signalDate=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
  var dateSpacing=Math.max(...weeks.map(week=>measure(tickDate.format(new Date(week.end+'T00:00:00Z')),axisFont)))+12;
  var signals=[];
  if(showLabels)weeks.forEach((week,index)=>{
    if(!Number.isFinite(week[key])||!week.hits.some(hit=>hit.chart===chart))return;
    var at=x(index),weekLabel=(signals.length+1)+'. Wk '+signalDate.format(new Date(week.end+'T00:00:00Z'));
    var boxWidth=measure(weekLabel,detailFont)+10,boxLeft=Math.max(left,Math.min(right-boxWidth,at-boxWidth/2));
    signals.push({weekLabel,boxWidth,boxLeft,at,index});
  });
  var {labels,lowerLanes,upperLanes}=stabilitySignalLabels(signals);
  if(upperLanes){var strip=4+upperLanes*22;top+=strip;bottom+=strip;}
  var y=value=>top+(bottom-top)*(high-value)/(high-low);
  var plot='',tickLabel=chartTickFormatter(factor,unitStep);
  for(var i=0;i<7;i++){
    var value=low+i*unitStep;
    plot+='<line class="g-stability-grid" x1="'+left+'" x2="'+right+'" y1="'+y(value)+'" y2="'+y(value)+'"/>'
      +'<line class="dt-axis" x1="'+(axisX-4)+'" x2="'+axisX+'" y1="'+y(value)+'" y2="'+y(value)+'"/>'
      +'<text class="gc-tick g-point-axis-tick" x="'+(axisX-8)+'" y="'+(y(value)+4)+'" text-anchor="end">'+esc(tickLabel(value))+'</text>';
  }
  var path='',previous=false,points=[],segments=[],weekEvents=moving?new Map():stabilityWeekEvents(R,weeks);
  weeks.forEach((week,index)=>{
    var at=x(index);
    if(!moving&&week.reference){
      var segment=segments.at(-1);
      if(segment?.end===index-1&&segment.reference===week.reference)segment.end=index;
      else segments.push({start:index,end:index,reference:week.reference});
    }
    if(!Number.isFinite(week[key])){previous=false;return;}
    var level=y(week[key]),hits=week.hits.filter(hit=>hit.chart===chart),events=weekEvents.get(week.start);
    var label='Week ending '+week.end+' · '+(moving?'Moving range '+fcValue(week.range):'Actual '+fcValue(week.value)
      +(useScale?' · '+runReadingRequirements(week.value,week.reference,'No single target applies to this full week'):''))
      +(events?.length?' · Recorded events: '+dailyEventTypes(events).map(dailyEventLabel).join(', '):'')
      +(hits.length?' · '+[...new Set(hits.map(stabilityPattern))].join(', '):'');
    path+=(previous?' L':' M')+at+' '+level;
    previous=true;
    points.push({at,level,label,week,hits,events});
  });
  var slot=Math.max(1,(right-left)/Math.max(1,weeks.length-1)),halfStep=slot/2;
  var sizes=runChartMarkSizes(slot,4.5);
  var references=segments.map(({start,end,reference})=>({ref:reference,x1:Math.max(left,x(start)-halfStep),x2:Math.min(right,x(end)+halfStep)}));
  var spans=useScale?references:[], geometry={left,right,top,bottom,width,showBounds};
  var id='stability-individuals', layers=runReferenceLayers(spans,{id,...geometry,low,high,y,width:sizes.trace,showLabels,showBounds,railX:axisX+4,
    trace:(value,color)=>runLevelTrace(weeks,value,color,x,y)});
  var fills=(showBounds?spans:[]).filter(({ref})=>Number.isFinite(ref.lower)&&Number.isFinite(ref.upper)).map(({ref,x1,x2})=>
    `<rect class="dt-band" x="${x1}" y="${y(ref.upper)}" width="${x2-x1}" height="${y(ref.lower)-y(ref.upper)}"/>`).join('');
  var axisY=lowerLanes?bottom+12+lowerLanes*22:bottom,height=axisY+55,lastTick=-Infinity;
  plot+='<path class="g-stability-axis" fill="none" stroke="var(--slate-400)" d="M'+axisX+' '+top+'V'+bottom+'M'+left+' '+axisY+'H'+right+'"/>'
    +'<text class="gc-tick" x="'+((left+right)/2)+'" y="'+(height-6)+'" text-anchor="middle">Week ending</text>'
    +'<text class="gc-tick" transform="translate(14 '+((top+bottom)/2)+') rotate(-90)" text-anchor="middle">'
    +esc(moving?'Moving range':ML())+'</text>';
  weeks.forEach((week,index)=>{
    var at=x(index);
    if(index!==0&&index!==weeks.length-1&&(at-lastTick<dateSpacing||right-at<dateSpacing))return;
    lastTick=at;
    var date=tickDate.format(new Date(week.end+'T00:00:00Z'));
    plot+='<line class="g-stability-axis-tick" x1="'+at+'" x2="'+at+'" y1="'+axisY+'" y2="'+(axisY+4)+'"/>'
      +'<text class="gc-tick" x="'+at+'" y="'+(axisY+25)+'" text-anchor="middle">'+esc(date)+'</text>';
  });
  var line=(kind,first,last,value,extra='')=>'<line class="g-stability-'+kind+(kind==='spec'?' dt-spec-line':'')+'" x1="'+first+'" x2="'+last
    +'" y1="'+y(value)+'" y2="'+y(value)+'" data-'+kind+'-value="'+value+'"'+extra+'/>';
  var guides=controls.map(([value,,kind])=>line(kind,left,right,value)).join('');
  guides+=references.map(({ref,x1,x2},index)=>Number.isFinite(ref.target)
    ?line('target',x1,x2,ref.target,useScale?' data-target-period="'+index+'"':''):'').join('');
  guides+=(showBounds?spans:[]).flatMap(({ref,x1,x2})=>[...new Set([ref.lower,ref.upper])]
    .filter(value=>Number.isFinite(value)&&!controls.some(([control])=>control===value))
    .map(value=>line('spec',x1,x2,value))).join('');
  var marks=controls.map(([value,name,kind])=>({value,name,kind,edge:right}));
  marks.push(...businessCaptions.filter(({kind})=>kind!=='spec'||showBounds)
    .map(({value,name,kind,index})=>({value,name,kind,edge:Math.min(right,x(index)+halfStep)})));
  marks.sort((a,b)=>y(a.value)-y(b.value));
  marks.forEach((mark,index)=>{mark.labelY=Math.max(y(mark.value),index?marks[index-1].labelY+22:top);});
  for(var i=marks.length-1;i>=0;i--)marks[i].labelY=Math.min(marks[i].labelY,i===marks.length-1?bottom:marks[i+1].labelY-22);
  if(showLabels)plot+=marks.map(({value,name,kind,edge,labelY})=>{
    var label=name+' '+chartNumber(value),boxWidth=measure(label,detailFont)+10,boxLeft=Math.min(right+10,width-boxWidth-2);
    return (edge===boxLeft&&y(value)===labelY?'':'<path class="g-stability-leader is-'+kind+'" d="M'+edge+' '+y(value)+'L'+boxLeft+' '+labelY+'"/>')
      +stabilityLabel(label,boxLeft,labelY,boxWidth,kind);
  }).join('');
  var labelCenter=({above,lane})=>above?top-16-lane*22:bottom+22+lane*22;
  plot+=labels.map(label=>{
    var {boxWidth,boxLeft,at,index,above}=label;
    var direction=above?-1:1;
    return '<path class="g-stability-week-guide" d="M'+at+' '+(y(weeks[index][key])+direction*8)
      +'V'+(labelCenter(label)-direction*9)+'H'+(boxLeft+boxWidth/2)+'"/>';
  }).join('')+labels.map(label=>
    stabilityLabel(label.weekLabel,label.boxLeft,labelCenter(label),label.boxWidth,'signal '+(label.above?'is-above':'is-below'))).join('');
  var markers=points.map(({at,level,label,week,hits,events})=>'<span role="img" tabindex="0" class="g-insight-actual g-stability-dot g-stability-point'
    +(hits.length?' is-signaled':'')+(events?.length?' is-event':'')+'" style="left:'+(100*at/width)+'%;top:'+(100*level/height)+'%;"'
    +(spans.length?' data-reference-index="'+spans.findIndex(({ref,x1,x2})=>ref===week.reference&&at>=x1&&at<=x2)+'"':'')
    +readingDetailAttributes(label)+pointFocusAttributes(week[key],at,level,axisX)
    +(!moving?runPointBand(week[key],week.reference,showBounds,low,high,y,axisX):'')+' data-week-start="'+week.start+'"></span>').join('');
  var markup='<svg viewBox="0 0 '+width+' '+height+'" role="group" aria-label="'
    +(moving?'Moving Range for weekly ':'Observed weekly ')+esc(ml())+'">';
  if(spans.length)markup+='<defs><path id="'+id+'-trace" d="'+path+'"/>'+layers.defs+'</defs>'+layers.scales+fills+layers.washes;
  markup+=plot+'<path class="g-stability-trace dt-context-trace" d="'+path+'"/>'+layers.overlays+guides+'</svg>'+markers;
  return {markup,spans,geometry,sizes,hitWidth:Math.min(20,slot)};
}
function stabilityChart(R,weeks,moving){
  if(!weeks.some(week=>Number.isFinite(moving?week.range:week.value)))return '<p>No eligible complete weeks are available for this scope.</p>';
  var chart=moving?'moving_range':'individuals',legend=[['actual',moving?'Moving range':'Actual',tracePointKey(stabilityDot(),'g-stability-trace-key')]];
  if(!moving&&stabilityWeekEvents(R,weeks).size)legend.push(['event','Recorded event',tracePointKey(stabilityDot('is-event'),'g-stability-trace-key')]);
  if(R.stability?.status==='assessed')legend.push(['center','Center line',stabilityMark('center')],['limit','Control limits',stabilityMark('limit')]);
  if(!moving&&weeks.some(week=>Number.isFinite(week.reference?.target)))legend.push(['target','Target']);
  if(!moving&&showSpecifications(observedState(R),'stability')&&weeks.some(week=>hasBusinessBounds(week.reference)))
    legend.push(['spec','Business specification limits',dailySpecificationKey(weeks.map(week=>week.reference).filter(Boolean))]);
  if(weeks.some(week=>week.hits.some(hit=>hit.chart===chart)))
    legend.push(['signal','Signal',tracePointKey(stabilityDot('g-stability-signal-key'),'g-stability-trace-key')]);
  return chartLegend(legend)+'<div class="g-stability-plot" data-chart="'+chart+'"></div>';
}
var observedStabilityPlot=null,stabilityPlotWidths=new WeakMap();
var stabilityPlotObserver=new ResizeObserver(entries=>{for(var entry of entries)layoutStabilityPlot(entry.target);});
function layoutStabilityPlot(plot){
  var R=xR(),width=plot.clientWidth;
  if(!R||width<240||stabilityPlotWidths.get(plot)===width)return;
  resetPointInspection(plot);
  stabilityPlotWidths.set(plot,width);
  var {markup,spans,geometry,sizes,hitWidth}=stabilityPlotContent(R,stabilityWeeks(R),plot.dataset.chart==='moving_range',width,getComputedStyle(plot));
  if(sizes){
    const style=plot.style;
    style.setProperty('--stability-trace-width',sizes.trace+'px');
    style.setProperty('--stability-dot-size',sizes.dot+'px');
    style.setProperty('--stability-event-size',sizes.event+'px');
    style.setProperty('--stability-hit-width',hitWidth+'px');
  }
  if(!plot.firstElementChild)plot.innerHTML=markup;
  else{
    var replacement=document.createElement('template');
    replacement.innerHTML=markup;
    var points=replacement.content.querySelectorAll('.g-stability-point');
    plot.firstElementChild.replaceWith(replacement.content.firstElementChild);
    plot.querySelectorAll('.g-stability-point').forEach((point,index)=>{
      const resized=points[index];
      point.style.cssText=resized.style.cssText;
      for(const attribute of ['data-point-position','data-point-band','data-reference-index']){
        const value=resized.getAttribute(attribute);
        if(value===null)point.removeAttribute(attribute);
        else point.setAttribute(attribute,value);
      }
    });
  }
  if(spans.length)bindRunReference(plot.firstElementChild,plot,spans,geometry);
}
function stabilityScale({rate,flagged,eligible},showLabels){
  if(rate===null)return '<p>Stability scale unavailable.</p>';
  var position=rate>.05?92:rate*1680,percent=stabilityPercent(rate);
  var ticks=['0%','1%','2%','3%','4%','5%','>5%'].map((label,index)=>
    '<span style="left:'+(index===6?92:index*16.8)+'%">'+esc(label)+'</span>').join('');
  var labels=[['band','Favorable (<5%)'],['overflow','5% or more'],['rate','Observed rate']];
  return '<div class="g-stability-scale" style="--position:'+position+'%">'
    +chartLegend(labels.map(([kind,label])=>[kind,label,stabilityMark(kind)]))
    +'<div class="g-stability-rail" role="meter" aria-label="Out-of-control points" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+(rate*100)
    +'" aria-valuetext="'+flagged.length+' of '+eligible.length+' evaluated weeks ('+percent+')">'
    +[100,75,50,25,0].map(shade=>'<span class="g-stability-segment" style="--shade:'+shade+'%"></span>').join('')
    +'<span class="g-stability-overflow"></span><span class="g-stability-rate-marker"></span></div>'
    +(showLabels?'<div class="g-stability-scale-labels" aria-hidden="true"><svg class="g-stability-rate-leader" width="1" height="12"><line x1=".5" x2=".5" y1="0" y2="12"/></svg>'
      +'<span class="g-stability-rate" style="--rate-label-width:calc('+percent.length+'ch + 10px)">'+esc(percent)+'</span></div>':'')
    +'<div class="g-stability-scale-ticks" aria-hidden="true">'+ticks+'</div></div>';
}
const stabilityTableDate=new Intl.DateTimeFormat('en-US',{month:'short',day:'2-digit',year:'numeric',timeZone:'UTC'});
const stabilityTableValue=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
function stabilitySignals({rate,flagged}){
  if(rate===null)return '<p>Out-of-control points were not assessed.</p>';
  if(!flagged.length)return '<p>No out-of-control points in the evaluated period.</p>';
  return '<div class="scroll g-requirements-table g-stability-out-of-control" tabindex="0" role="region" aria-label="Out-of-control points"><table><colgroup><col><col><col></colgroup><thead><tr>'
    +'<th scope="col">Week ending</th><th scope="col">Value</th><th scope="col">Test pattern</th>'
    +'</tr></thead><tbody>'+flagged.map(week=>{
      var patterns=[...new Set(week.hits.map(stabilityPattern))].join(', ');
      const date=stabilityTableDate.format(new Date(week.end+'T00:00:00Z'));
      const value=stabilityTableValue.format(week.value/durationFactor())+' '+durationUnitSymbol();
      return '<tr><th scope="row"><time datetime="'+esc(week.end)+'">'+esc(date)+'</time></th><td>'+esc(value)+'</td><td>'+esc(patterns)+'</td></tr>';
    }).join('')+'</tbody></table></div>';
}
function stabilityEvidenceHits(hits){
  if(!hits.length)return '—';
  return '<ul class="g-stability-evidence-hits">'+hits.map(hit=>'<li><details><summary>'+esc(stabilityTest(hit)+' · '+stabilityPattern(hit))
    +'</summary>'+esc(hit.readings.map(([week,value])=>stabilityWeekEnd(week)+' ('+fcValue(value)+')').join(' → '))
    +'</details></li>').join('')+'</ul>';
}
function stabilityTable(R,weeks){
  if(!weeks.length)return '<p>No complete weeks are available for this scope.</p>';
  var assessed=R.stability?.status==='assessed';
  var hasSpecs=weeks.some(week=>Number.isFinite(week.reference?.lower)||Number.isFinite(week.reference?.upper));
  return '<div class="scroll g-requirements-table" tabindex="0" aria-label="Observed weekly results"><table><thead><tr>'
    +'<th scope="col">Week ending</th><th scope="col">'+esc(stabilityMetricAxis())+'</th><th scope="col">Business Target</th>'
    +(hasSpecs?'<th scope="col">Business specification limits</th>':'')
    +'<th scope="col">'+esc(gCountLabel(R))+'</th>'
    +(assessed?'<th scope="col">Individuals tests</th><th scope="col">Moving Range pair</th><th scope="col">Moving Range test</th>':'')
    +'<th scope="col">Change from prior week</th></tr></thead><tbody>'
    +weeks.map(week=>{
      var value=Number.isFinite(week.value),target='g-stability-week-'+week.start;
      var reference=week.reference;
      return '<tr id="'+target+'"><th scope="row">'+esc(week.end)+'</th>'
        +'<td>'+(value?esc(fcValue(week.value)):'No eligible result')+'</td>'
        +'<td>'+(Number.isFinite(reference?.target)?esc(fcValue(reference.target)+' · Effective from '+reference.effective_start
          +(reference.effective_end?' until '+reference.effective_end+' (exclusive)':'')):'—')+'</td>'
        +(hasSpecs?'<td>'+esc(dailySpecification(reference))+'</td>':'')
        +'<td>'+n0(week.count)+'</td>'
        +(assessed?'<td>'+stabilityEvidenceHits(week.hits.filter(hit=>hit.chart==='individuals'))+'</td><td>'
          +(week.pair?esc(week.pair.map(([start,value])=>stabilityWeekEnd(start)+' ('+fcValue(value)+')').join(' → ')):'—')
          +'</td><td>'+stabilityEvidenceHits(week.hits.filter(hit=>hit.chart==='moving_range'))+'</td>':'')
        +'<td>'+(Number.isFinite(week.range)?esc(fcValue(week.range)):'—')+'</td></tr>';
    }).join('')+'</tbody></table></div>';
}
function stabilityEvidence(R){
  var assessment=R.target_assessment,imr=R.stability;
  var {weeks,eligible,flagged,rangeSignals,rate}=stabilitySelection(R);
  var events=[...stabilityWeekEvents(R,weeks).values()].flat();
  var details=imr?.reason?'<p>'+esc(imr.reason)+'</p>':'',coverage='';
  if(imr?.status==='assessed'){
    var [ilo,ihi]=imr.individuals_limits,[mlo,mhi]=imr.moving_range_limits;
    var {center,mr_center,sigma,observations,pairs}=imr.baseline;
    var {first_week,last_week}=imr.estimation_window;
    var countMR=eligible.filter(w=>Number.isFinite(w.range)).length;
    var countI=eligible.filter(w=>w.hits.some(hit=>hit.chart==='individuals')).length;
    details='<p>I-MR limits estimated from the Cockpit run’s complete weeks, '+esc(first_week)+' through '+esc(stabilityWeekEnd(last_week))
      +'. Used '+n0(observations)+' weekly readings and '+n0(pairs)+' consecutive pairs. Filtering dates keeps the limits and test results fixed. '
      +'A test that ends in the selected window can use earlier weeks.</p>'
      +'<p class="g-stability-limits">Within-process standard deviation '+esc(fcValue(sigma))+'. Individuals center '+esc(fcValue(center))
      +', limits '+esc(fcValue(ilo))+' to '+esc(fcValue(ihi))+'. Moving Range center '+esc(fcValue(mr_center))
      +', limits '+esc(fcValue(mlo))+' to '+esc(fcValue(mhi))+'.</p>'
      +(rate===null?'<p>No eligible complete weeks in the selected dates.</p>':'<p class="g-stability-evaluated">Individuals flags '
        +n0(countI)+' of '+n0(eligible.length)+' evaluated weeks. Moving Range flags '+n0(rangeSignals.length)+' of '+n0(countMR)
        +' pairs. Combined '+n0(flagged.length)+' of '+n0(eligible.length)+' evaluated weeks ('+stabilityPercent(rate)+'). '
        +'A pair counts on its later week. Overlapping flags count once.</p>')
      +(!imr.interpret_individuals?'<p>Review the Cockpit run’s Moving Range signals before drawing conclusions from the Individuals limits.</p>':'');
    coverage='<h4>Signal rule coverage</h4><dl>'+STABILITY_TESTS.map(([,description],index)=>{
      var count=eligible.filter(w=>w.eligible_tests.includes(index+1)).length;
      return '<dt>Individuals Test '+(index+1)+'</dt><dd>'+esc(description)+' · '+n0(count)+' evaluated windows</dd>';
    }).join('')+'<dt>Moving Range Test 1</dt><dd>One range beyond its upper limit · '+n0(countMR)+' evaluated pairs</dd></dl>';
  }
  return '<h3>Stability evidence</h3>'+chartAppliedScope(REPORT_CHART_CONTROLS.stability,R)
    +'<p>Each point pools eligible observations for one complete Monday–Sunday week in the Cockpit scope. A week without eligible observations breaks the trace.</p>'
    +'<p>A business Target is shown when one applicable version covers the entire week. A dash means there is no eligible whole-week target.'
    +(assessment?.status!=='published'&&assessment?.reason?' '+esc(assessment.reason):'')+'</p>'
    +details+'<h4>Weekly readings and absolute changes</h4>'+stabilityTable(R,weeks)+coverage
    +(events.length?'<section class="g-stability-recorded-events"><h4>Recorded events in plotted weeks</h4>'+gCalendarEvents(events,null,false)+'</section>':'');
}
function stabilityPanel(R){
  var selection=stabilitySelection(R),{weeks,eligible,flagged,rate}=selection,state=observedState(R);
  var answer=eligible.length?'Stability was not assessed for these dates.'
    :'There are no eligible complete weekly results for this scope.';
  var readings=eligible.map(week=>week.value);
  var facts=readings.length?'<li>'+esc('Observed weekly '+ml()+' ranged from '
    +fcValue(Math.min(...readings))+' to '+fcValue(Math.max(...readings)))+'.</li>':'';
  if(rate!==null){
    answer=flagged.length?'The analyzed period is not stable with '+stabilityPercent(rate)+' of data points identified as out-of-control.'
      :R.stability.interpret_individuals?'The analyzed period is stable with no data points identified as out-of-control.'
      :'No out-of-control points were identified in the selected weeks.';
    var patterns=STABILITY_TESTS.map(([name],index)=>{
      var count=flagged.filter(week=>week.hits.some(hit=>hit.test===index+1)).length;
      return count?'<li>'+esc(name)+' · '+n0(count)+'</li>':'';
    }).join('');
    facts='<li>There are '+n0(flagged.length)+' points identified to be out-of-control within the selected period.'
      +(patterns?'<ul>'+patterns+'</ul>':'')+'</li><li>The analysis period has an identified '+stabilityPercent(rate)
      +' out-of-control across '+n0(eligible.length)+' datapoints.</li>';

  }
  var takeaway=gSlideTakeaway(answer,'<h4>Facts</h4><ul>'+facts+chartPeriodFact(stabilityScope(R))
    +'</ul><button type="button" class="g-linkbtn" data-chapter="g-stability-evidence">See Stability in Evidence</button>',{labels:STABILITY_TESTS.map(([name])=>name)});
  var [view,label]=reportViews("stability",state).current;
  var metric='Weekly weighted '+(metricId()==='aht'?ml():ML());
  if(view==='out-of-control')metric+=' ('+(durationUnit()==='points'?'points':durationUnitSymbol())+')';
  var body=view==='scale'?stabilityScale(selection,chartLabelsShown(state,'stability')):view==='out-of-control'?stabilitySignals(selection):stabilityChart(R,weeks,view==='moving-range');
  var labelView=view==='scale'?rate!==null:(view==='chart'||view==='moving-range')&&eligible.length>0
    &&(rate!==null||weeks.some(week=>Number.isFinite(week.reference?.target)||view==='chart'&&hasBusinessBounds(week.reference)));
  var visual=reportChartControls("stability",state,true,labelView,view==='chart'&&eligible.length>0&&weeks.some(week=>hasBusinessBounds(week.reference)))+'<h4 class="g-insights-chart-title">'+esc(metric+' · '+label)+'</h4>'
    +'<div class="g-insights-labeled-chart">'+body+'</div>';
  return '<section id="g-stability-panel" class="g-chart-container-box">'+gSlideResult(takeaway,visual)+'</section>';
}
function showsStability(R){
  return gReportViews(R).includes("time")&&(gShowsPanel(R,"trend")||gShowsPanel(R,"recorded-events"));
}
function scoreCutoffBasis(R){
  var cutoff=R.metric?.cutoff_share;
  if(!cutoff)return '';
  var base=gCountLabel(R).toLowerCase();
  var basis=cutoff.basis==="file_cutoff"?'the cutoff supplied with the file':'the configured score cutoff of '+cutoff.cutoff;
  return '<h4>Score cutoff for the report period</h4><p>'+esc(percentNumber(cutoff.share*100)+'% across '+n0(cutoff.scored)+' '+base
    +'. This share uses '+basis+'. The account target applies to the weighted KPI.')+'</p>';
}
function gCh1(R){
  var views=gReportViews(R),assessment=R.target_assessment;
  var body='';
  var requirements=R.account_requirements?requirementsPanel(R):withR(R,function(){return xH(targetSectionHtml(R)+conditionalHtml(R));});
  if(R.account_requirements)body+=gQuestionSlide("g-slide-requirements","How did we perform against the account’s requirements?",requirements);
  else if(requirements){
    var assessed=assessment?.periods?.filter(period=>typeof period.target_met==="boolean")||[];
    var latest=assessed.reduce((last,period)=>!last||period.last_date>last.last_date?period:last,null);
    var takeaway=assessment?.status==="published"?(latest
      ?fcValue(latest.value)+' '+(latest.gap===0?'was on':latest.target_met?'met':'missed')+' the '+fcValue(latest.target)+' target from '+latest.first_date+' to '+latest.last_date+'.'
      :'See the table for the applicable specification limits and period results.'):assessment?.reason;
    body+=gQuestionSlide("g-slide-requirements","How did performance compare with the applicable requirements?",
      gSlideResult(gSlideTakeaway(takeaway||'Review the applicable requirements in the table.'),requirements));
  }
  else if(xHasTarget(R)===null&&(!assessment||assessment.status==="published"))body+='<p class="muted">No account target or specification limit applies to this selection.</p>';
  if(showsStability(R)){
    const split=hasRecordedEvents(R);
    const daily=gShowsPanel(R,"trend")
      ?gQuestionSlide("g-slide-daily","How did "+ml()+" change day to day?",baselineDailyChart(R)):'';
    const events=split&&gShowsPanel(R,"recorded-events")
      ?gQuestionSlide("g-slide-recorded-events","How did "+ml()+" differ on days with recorded events?",gObservedTrend(R)):'';
    const stability=gQuestionSlide("g-slide-stability","Was performance stable over time?",stabilityPanel(R));
    body+=split?stability+events+daily:daily+stability;
  }
  if(gShowsPanel(R,"hourly")&&(R.hourly_heatmap||R.report_panels?.includes("hourly")))
    body+=gQuestionSlide("g-slide-hourly","When did performance vary by day and hour?",gHourlyHeatmap(R));
  if(views.includes("time")&&gShowsPanel(R,"volume")&&(R.handled_contacts_by_day?.length||R.report_panels?.includes("volume")))
    body+=gQuestionSlide("g-slide-volume","When did we handle the most work?",gReportVolume(R));
  if(gShowsPanel(R,"groups")&&views.indexOf("group")!==-1&&R.by_group&&!R.by_groups){
    var grouping=R.scope.group_by==="line_of_business"?"Line of Business":"Contact driver";
    body+=gQuestionSlide("g-slide-group-totals","Where did "+ml()+" differ?",
      gSlideResult(gSlideTakeaway('Results are grouped by '+grouping+'.'),xPanel(R,"group")));
  }
  if(gShowsPanel(R,"groups"))body+=gQuestionSlide("g-slide-groups","How did performance compare across groups?",gReportGroups(R));
  if(gShowsPanel(R,"distribution"))body+=gQuestionSlide("g-slide-distribution","How widely did performance vary across agents?",gHistogram(R));
  if(gShowsPanel(R,"agents")&&(R.agent_heatmap||R.report_panels?.includes("agents")))
    body+=gQuestionSlide("g-slide-agents","How do agents and groups perform across the available measures?",
      gAgentHeatmap(R)||gSlideTakeaway('No agent and group results are available for this selection.'));
  var faq=[["How was "+ml()+" calculated?",calcText(R)+"."],["What was left out?",R.population_statement?R.population_statement.text:"Evidence lists the records set aside and their reasons."]];
  if(S.page==="full-insights"||!Array.isArray(R.report_panels)){
    body+=xFaq(faq);
  }
  return gArt("chapter-happened",1,"What Happened","",body,xb("What happened","calc"));
}
function gCountLabel(R=S.result){
  var labels={handled_contacts:'Handled contacts',scored_contacts:'Scored contacts',
    contact_weight:'Handled contacts in eligible periods',contacts_with_pass_outcomes:'Contacts with pass outcomes'};
  return labels[R?.metric?.count_basis]||(metricKind()==='seconds'?'Handled contacts':'Eligible observations');
}
function groupCountLabel(R){
  const metric=R.metric;
  if(!['scored_contacts','contacts_with_pass_outcomes'].includes(metric.count_basis))return gCountLabel(R);
  const noun={csat:'Survey responses',qa_score:'QA evaluations'}[metric.metric_id];
  return noun?noun+(metric.count_basis==='contacts_with_pass_outcomes'?' (contacts with outcomes)':' (scored contacts)'):gCountLabel(R);
}
function groupValue(value){
  return Number.isFinite(value)?groupNumber(value)+' '+durationUnitSymbol():'—';
}
function groupNumber(value){return Number.isFinite(value)?displayNumber(value/durationFactor(),2):'—';}
function groupGap(value){
  const magnitude=metricKind()==='percent'?displayNumber(Math.abs(value),2)+' percentage points':groupValue(Math.abs(value));
  return (value>0?'+':value<0?'−':'')+magnitude;
}
function scopedAssessmentText(a){if(!a)return '';if(a.status==='no_target_applies')return 'No target or limit applies';if(a.status!=='published')return a.reason||'Comparison unavailable';return (a.periods||[]).map(function(p){var lines=[p.first_date+(p.last_date!==p.first_date?' to '+p.last_date:'')];if(Number.isFinite(p.target))lines.push('target '+num(p.target)+' '+durationUnitSymbol()+': '+resultText(p));if(p.specification.lower!==null)lines.push('lower limit '+num(p.specification.lower)+' '+durationUnitSymbol()+'');if(p.specification.upper!==null)lines.push('upper limit '+num(p.specification.upper)+' '+durationUnitSymbol()+'');if(p.specification.lower!==null||p.specification.upper!==null)lines.push(limitText(p));return lines.join('; ');}).join(' | ');}
function scopedTargetsHtml(R){var dimensions=R.group_assessments_by_dimension;if(!dimensions)return '';return '<section class="panel scoped-target-evidence"><h2>Group targets and limits</h2><p class="muted">Each requirement applies only to its named group and dates.</p>'+['line_of_business','contact_type'].map(function(dim){return '<h3>'+esc(dim==='line_of_business'?'Lines of Business':'Contact drivers')+'</h3><div class="scroll"><table><thead><tr><th>Group</th><th>Applicable requirement and result</th></tr></thead><tbody>'+dimensions[dim].map(function(a){return '<tr><td>'+esc(a.key)+'</td><td>'+esc(scopedAssessmentText(a))+'</td></tr>';}).join('')+'</tbody></table></div>';}).join('')+'</section>';}
function gBoxMedianRanks(R,boxes,peer,format,reference){
  var direction=peer?peer.direction:R.analysis_setup?.direction||R.metric?.direction;
  var assessment=peer?null:R.target_assessment;
  var band=reference===undefined?(assessment?.status==="published"&&assessment.overall?.classified?assessment.overall.specification:null):reference;
  var score={lower_is_better:value=>value,higher_is_better:value=>-value}[direction];
  if(direction==="within_bounds"&&Number.isFinite(band?.lower)&&Number.isFinite(band?.upper)){
    score=value=>Math.max(band.lower-value,value-band.upper,0);
  }
  var ranks={best:new Set(),worst:new Set(),note:''};
  if(!score||boxes.length<2)return ranks;
  var scores=boxes.map(group=>score(group.box.median)),best=Math.min(...scores),worst=Math.max(...scores);
  if(best===worst)return {...ranks,note:'All eligible group medians are tied on the favorable-direction ranking.'};
  const extremes=boxes.filter((group,index)=>scores[index]===best||scores[index]===worst);
  if(extremes.every(group=>format(group.box.median)===format(extremes[0].box.median))){
    return {...ranks,note:'The group medians are indistinguishable at the shown precision.'};
  }
  ranks.best=new Set(boxes.filter((group,index)=>scores[index]===best));
  ranks.worst=new Set(boxes.filter((group,index)=>scores[index]===worst));
  return ranks;
}
const GROUP_VIEW_NAMES=[["matrix","Matrix"],["assessment","Matrix details"],["chart","Raincloud"],["table","Raincloud details"]];
const GROUP_NAMES={...OBSERVED_DIMENSIONS,team_lead:"Team lead",manager:"Manager",training_wave:"Training wave",tenure_group:"Tenure group"};
const GROUP_BANDS={
  red:["No clear difference","No lead","#FF9999"],
  yellow:["Possible difference","Consider","#FFE699"],
  green:["Difference found","Investigate","#C6E0B4"],
  unavailable:["Comparison unavailable","—"]
};

function groupView(R,preferredDimension){
  const state=observedState(R), {reason,showGroups}=reportGroupScope(R);
  const presentation=R.group_presentation, metric=R.metric.metric_id;
  const measure=R.group_comparison?.find(item=>item.id===metric);
  const available=showGroups?Object.keys(presentation?.dimensions||{}):["team_lead"];
  const ranked=showGroups?(presentation?.ranked||[]).filter(key=>available.includes(key)):[];
  const dimensions=[...ranked,...available.filter(key=>!ranked.includes(key)).sort((a,b)=>GROUP_NAMES[a].localeCompare(GROUP_NAMES[b]))];
  const chartDimensions=showGroups?dimensions.filter(key=>groupViewFor(R,key).filter(group=>group.agent_readings?.length>=4).length>=2):[];
  const defaultGroup=chartDimensions.find(key=>ranked.includes(key))
    ??(chartDimensions.includes(state.distribution)?state.distribution:chartDimensions[0])??dimensions[0];
  const selection=preferredDimension??state.groupDimension;
  const dim=(preferredDimension==null?chartDimensions:dimensions).includes(selection)?selection:defaultGroup;
  const work=R.by_groups?.[dim]||[];
  const totals=new Map(work.map(group=>[group.key,group]));
  const rows=showGroups?(measure?.groups[dim]||(R.group_charts?.[dim]||[]).map(group=>({...group,...totals.get(group.key)}))):[];
  const ordered=[...rows].sort((a,b)=>b.count-a.count||a.key.localeCompare(b.key));
  const plotted=ordered.filter(group=>group.agent_readings?.length>=4);
  const comparisons=R.group_rank_comparisons?.[metric]||{};
  const comparison=comparisons[dim];
  const letters=new Map(comparison?.status==="qualified"?
    comparison.groups.filter(group=>group.letters.length).map(group=>[group.key,group.letters]):[]);
  const availableLetters=[...new Set(plotted.flatMap(group=>letters.get(group.key)||[]))].sort();
  return {state,presentation,measure,dim,defaultGroup,dimensions,chartDimensions,ranked,ordered,plotted,letters,availableLetters,showGroups,reason,comparisons,
    reference:showGroups?presentation?.dimensions[dim]?.reference:null,view:state.boxView||"matrix"};
}
function groupUnavailable(code){
  return ({
    METHOD_PENDING_ADMISSION:"The formal test is inactive for this grouping. You can still review eligible observed results.",
    TEAM_LEAD_REQUIRED:"Team comparisons need eligible results linked to a team lead.",
    NO_LEAD_LINKED_CONTACTS:"Team comparisons need eligible results linked to a team lead.",
    GROUP_DATA_REQUIRED:"Add an agent roster with this grouping.",
    NO_GROUP_LINKED_CONTACTS:"No eligible results have a recorded value for this grouping.",
    TOO_FEW_GROUPS:"Too few eligible groups to compare.",
    NO_ELIGIBLE_CONTACTS:"There are no eligible results to compare.",
    ALL_TIED:"All eligible readings were the same.",
    UNSUPPORTED_SOURCE:"A formal comparison is unavailable for this metric or source."
  })[code]||"There is no formal comparison for this grouping.";
}
function groupScope(R,selection=groupView(R)){
  const G=selection;
  return {...R.scope,group:["chart","table"].includes(G.view)?GROUP_NAMES[G.dim]:null};
}
function joinedChartChoice(id,label,options,value,subject,stepAttribute){
  const index=options.findIndex(([key])=>key===value);
  const step=(offset,name,disabled)=>'<button type="button" class="g-compact-chart-control" id="'+id+'-'+name.toLowerCase()+'" '+stepAttribute+'="'+offset+'" aria-label="'+name+' '+subject+'"'+(disabled?' disabled':'')+'>'+name+'</button>';
  return '<div class="g-chart-view-group g-group-selector" data-chart-selection role="group" aria-label="'+label+' controls">'
    +'<span class="g-chart-view-choice"><select class="g-compact-chart-control" id="'+id+'" data-observed-chart aria-label="'+label+'">'
    +options.map(([key,name])=>'<option value="'+esc(key)+'"'+(key===value?' selected':'')+'>'+esc(name)+'</option>').join('')
    +'</select><i class="g-chart-view-chevron" aria-hidden="true"></i></span>'
    +step(-1,"Previous",index<=0)+step(1,"Next",index>=options.length-1)+'</div>';
}
function groupChoices(id,label,options,value){
  if(options.length<2)return "";
  return joinedChartChoice(id,label,options,value,id==='g-box-dimension'?'grouping':'comparison group','data-group-step');
}
function groupMatrix(R,G,details=false){
  const {ranked}=G;
  if(!ranked.length)return '';
  if(details){
    return '<h3 class="g-group-title">Action planning details</h3>'
      +'<div class="g-group-table" tabindex="0" aria-label="Matrix details"><table><thead><tr><th scope="col">Grouping</th>'
        +'<th scope="col">Finding</th><th scope="col" class="g-group-count">Fewest agents</th><th scope="col">Action planning</th></tr></thead><tbody>'
        +ranked.map(key=>{
          const item=G.presentation.dimensions[key], band=GROUP_BANDS[item.status];
          return '<tr><th scope="row">'+esc(GROUP_NAMES[key])+'</th><td>'+band[0]+'</td><td class="g-group-count">'
            +(item?.fewest_agents??'—')+'</td><td>'+band[1]+'</td></tr>';
        }).join('')+'</tbody></table></div>';
  }
  const title='Agent-grouping impact-significance matrix';
  return '<h3 class="g-group-title">'+title+'</h3>'
    +'<figure class="g-group-matrix" aria-label="'+title+'"><div class="g-group-bands">'+["red","yellow","green"].map(band=>
      '<div class="g-group-band" style="--group-band:'+GROUP_BANDS[band][2]+'" role="group" aria-label="'+GROUP_BANDS[band][0]+'">'
      +ranked.filter(key=>G.presentation.dimensions[key].status===band).map(key=>{
        const rank=G.presentation.dimensions[key].rank, label=esc(GROUP_NAMES[key]);
        const canPlot=G.chartDimensions.includes(key);
        return '<span class="g-group-rank"><b>'+rank+'</b>'+(canPlot
          ?'<button type="button" class="btn secondary g-compact-chart-control" data-group-open="'+esc(key)+'" aria-label="Open Raincloud for '+label+'">'+label+'</button>'
          :'<span class="g-group-pillar">'+label+'</span>')+'</span>';
      }).join('')+'</div>').join('')+'</div><figcaption aria-label="Evidence of a difference gets stronger from left to right">Evidence of a difference gets stronger</figcaption></figure>';
}
function groupViewFor(R,dimension){
  return R.group_comparison?.find(item=>item.id===R.metric.metric_id)?.groups[dimension]||R.group_charts?.[dimension]||[];
}
function groupMetricShort(R){
  return ({aht:'AHT',csat:'CSAT',qa_score:'QA'})[R.metric.metric_id]||ML();
}
function groupDetails(R,G,rows=G.ordered,peer=null,evidence=false){
  if(!rows.length)return '<p role="status">'+esc(G.reason||"There are no eligible group results.")+'</p>';
  const full=evidence||S.page==="full-insights", label=peer?.label||(evidence?ML():groupMetricShort(R)), unit=peer?.unit||durationUnitSymbol();
  const grouping=evidence?'Group':GROUP_NAMES[G.dim];
  const format=peer?value=>Number.isFinite(value)?displayNumber(value,2):'—':groupNumber;
  const columns=[grouping,'Overall '+label+' ('+unit+')',peer?'Eligible observations':groupCountLabel(R),'Agents included','Typical '+label+' ('+unit+')','Middle half ('+unit+')'];
  if(full)columns.push('Range without unusual results ('+unit+')','Unusually high or low results ('+unit+')');
  const showLetters=!peer&&G.letters.size>0;
  if(showLetters)columns.push('Comparison group');
  return '<div class="g-group-table g-group-reading-table" tabindex="0" aria-label="Group values and counts"><table><thead><tr>'
    +columns.map((name,index)=>'<th scope="col"'+([2,3].includes(index)?' class="g-group-count"':'')+'>'+esc(name)+'</th>').join('')
    +'</tr></thead><tbody>'+rows.map(row=>{
      const box=row.box;
      return '<tr><th scope="row">'+esc(row.key)+'</th><td>'+esc(format(row.value))+'</td><td class="g-group-count">'+n0(row.count)
        +'</td><td class="g-group-count">'+n0(row.agent_count)+'</td>'
        +(box?'<td>'+esc(format(box.median))+'</td><td>'+esc(format(box.q1)+'–'+format(box.q3))+'</td>'
          +(full?'<td>'+esc(format(box.lower)+'–'+format(box.upper))+'</td><td>'+esc(box.outliers.map(format).join(', ')||'—')+'</td>':'')
          :'<td colspan="'+(full?4:2)+'">'+esc(row.box_reason||"Too few agents to show typical "+label)+'</td>')
        +(showLetters?'<td>'+esc(G.letters.get(row.key)?.join(' ')||'—')+'</td>':'')+'</tr>';
    }).join('')+'</tbody></table></div>';
}
function groupTakeaway(R,G){
  const {presentation:P,ranked}=G;
  const leads=(P?.leads||[]).filter(key=>G.dimensions.includes(key)&&G.showGroups);
  const lead=leads[0], fact=P?.lead_facts[lead];
  let message=G.reason||"A formal group comparison was unavailable.", detail="", action="";
  if(lead){
    const names=leads.slice(0,3).map(key=>GROUP_NAMES[key]);
    message=new Intl.ListFormat('en').format(names)+(names.length===1?' is an action-planning lead.':' are action-planning leads.');
    const target=P.dimensions[lead].reference?.target;
    const direction=R.analysis_setup?.direction||R.metric.direction;
    const pair=fact?.pair;
    const smaller=pair?.median_gap<0?pair.first:pair?.second, larger=smaller===pair?.first?pair?.second:pair?.first;
    const testedOnly=pair&&G.comparisons[lead]?.groups?.some(group=>[pair.first,pair.second].includes(group.key)&&group.excluded_overlap_agents>0);
    const measuredSubject=testedOnly?'Among agents included in the comparison, typical ':'Typical ';
    const targetCount=(key,side)=>{
      const count=fact.counts[key];
      return n0(count[side])+' of '+n0(count.agents)+' agents in '+key+' '+(side==="met"?'met':'missed')+' the '+groupValue(target)+' target';
    };
    if(fact?.kind==="target_pair"){
      detail=targetCount(fact.adverse,"missed")+'. '+targetCount(fact.favorable,"met")+'.';
      const agrees=pair.median_gap!==0&&(direction==='lower_is_better'&&fact.adverse===larger||direction==='higher_is_better'&&fact.adverse===smaller);
      message+=agrees?' '+measuredSubject+ml()+' was '+(metricKind()==='seconds'?'longer':'higher')+' in '+larger+' than in '+smaller+'.'
        :' Most agents in '+fact.adverse+' missed the target, while most in '+fact.favorable+' met it.';
      action='Review where '+fact.adverse+' missed the target and compare how it and '+fact.favorable+' handled similar contacts.';
    }else if(fact?.kind==="pair_gap"){
      message+=' '+measuredSubject+ml()+' was '+(metricKind()==='seconds'?'longer':'higher')+' in '+larger+' than in '+smaller+'.';
      detail=measuredSubject+ml()+' in '+larger+' was '+groupGap(Math.abs(pair.median_gap)).slice(1)+' '+(metricKind()==='seconds'?'longer':'higher')+' than in '+smaller+'.';
      action=direction==='lower_is_better'?(metricKind()==='seconds'?'Review where the extra time occurs in '+larger+'.':'Review where the higher readings occur in '+larger+'.')
        :direction==='higher_is_better'?'Review where '+smaller+' scores lower and compare it with '+larger+'.'
        :'Review the observed gap between '+smaller+' and '+larger+'.';
    }else if(fact?.kind==="target_group"){
      detail=targetCount(fact.group,fact.outcome)+'.';
      message+=' Most agents in '+fact.group+' '+(fact.outcome==='missed'?'missed':'met')+' the target.';
      action=fact.outcome==='missed'?'Review where '+fact.group+' missed the target.':'Review what helped '+fact.group+' meet the target.';
    }else action='Review the differences across '+GROUP_NAMES[lead]+' groups.';
  }else if(ranked.length){
    const key=ranked.find(key=>P.dimensions[key].status==="yellow")||ranked[0];
    const item=P.dimensions[key];
    if(item.status==="yellow"){
      message=GROUP_NAMES[key]+' showed a possible difference'+(item.enough_agents?'.':', with too few agents to be sure.');
    }else{
      message='No clear difference was found across '+GROUP_NAMES[key]+' groups.';
    }
  }
  const dates=G.showGroups?'<ul>'+chartPeriodFact(R.scope)+'</ul>':'';
  const labels=[...leads.slice(0,3).map(key=>GROUP_NAMES[key]),fact?.pair?.first,fact?.pair?.second,fact?.group].filter(Boolean);
  return gSlideTakeaway(message,(detail||dates?'<h4>Facts</h4>'+(detail?'<p>'+esc(detail)+'</p>':'')+dates:'')
    +(action?'<h4>Next Steps</h4><p>'+esc(action)+'</p>':''),{labels});
}
function groupEvidenceProbability(value, logValue){
  if(!Number.isFinite(logValue))return String(value);
  const power=Math.floor(logValue/Math.LN10);
  return Math.exp(logValue-power*Math.LN10).toPrecision(4)+' × 10^'+power;
}
function groupEvidence(R,G,generated=false){
  if(!G.showGroups)return '<p>'+esc(G.reason)+'</p>';
  const P=G.presentation;
  if(!P)return '<p>No group evidence is available for this result.</p>';
  const leads=P.leads.filter(key=>G.dimensions.includes(key)), lead=leads[0];
  const assessmentKeys=[...new Set([...G.dimensions,...Object.keys(G.comparisons)])];
  const assessment=assessmentKeys.map(key=>{
    const result=G.comparisons[key], coverage=result?.coverage;
    const item=P.dimensions[key]??{status:"unavailable",p:null,reason_code:result?.reason_code};
    const people=!Object.hasOwn(OBSERVED_DIMENSIONS,key);
    const pairs=result?.pairs||[];
    const omnibus=result?.omnibus||result?.screening?.omnibus;
    return '<details><summary>'+esc(GROUP_NAMES[key])+' · '+GROUP_BANDS[item.status][0]+'</summary>'
      +(item.p===null?'<p>'+esc(result?.reason||groupUnavailable(item.reason_code))+'</p>':
        '<p>Kruskal–Wallis '+(result.screening?'exploratory screen':'omnibus')+' · p = '+groupEvidenceProbability(item.p,omnibus?.log_p)
          +(omnibus?' · H = '+omnibus.h+' · Degrees of freedom: '+omnibus.df:'')+' · Fewest tested agents: '+n0(item.fewest_agents)+'</p>')
      +(result&&!pairs.length?'<p>Pairs were withheld. '+esc(result.reason||'This result did not qualify for pairwise tests.')+'</p>':'')
      +(result?.omnibus_assessment?.interpretation?'<p>Technical interpretation: '+esc(result.omnibus_assessment.interpretation)+'</p>':'')
      +(result?.provenance?.p_basis?'<p>Probability calculation: '+esc(result.provenance.p_basis)+'</p>':'')
      +(result?.provenance?.independence_assumption?'<p>'+esc(result.provenance.independence_assumption)+'</p>':'')
      +(coverage?'<p>'+(item.p===null?'Eligible comparison population: ':'Test family: ')+n0(coverage.family_agents)+' distinct agents · '+n0(coverage.agents_in_multiple_groups)
        +' agents across multiple groups. '+(people?'Agents in multiple groups remain in the descriptive groups and are excluded from the candidate test family.':'The rank inputs use one pooled reading per agent and work group.')+'</p>':'')
      +(coverage?'<p>'+[Number.isFinite(coverage.family_agent_observations)?n0(coverage.family_agent_observations)+' agent-by-group readings':'',
        n0(coverage.family_contacts)+' eligible source observations in the family',n0(coverage.contacts_from_agents_in_multiple_groups)+' source observations from agents in multiple groups'].filter(Boolean).join(' · ')+'</p>':'')
      +(result?.provenance?.source_revision?'<p>Source revision '+esc(result.provenance.source_revision)
        +(result.provenance.roster_revision?' · Roster revision '+esc(result.provenance.roster_revision):'')+'</p>':'')
      +(result?.groups?.length?'<ul>'+result.groups.map(group=>'<li>'+esc(group.key)+' · '+n0(group.agent_count)
        +(group.status==='excluded'?' agents outside the tested family':item.p===null?' eligible agents before assessment':result.screening?' screened agents':' tested agents')
        +(group.median===null?'':' · Median '+esc(groupValue(group.median)))
        +' · '+n0(group.observation_count)+' eligible observations'+(Number.isFinite(group.mean_rank)?' · Mean rank '+displayNumber(group.mean_rank,2):'')
        +(group.excluded_overlap_agents?' · '+n0(group.excluded_overlap_agents)+' overlapping agents excluded':'')
        +(group.reason?' · '+esc(group.reason):'')+'</li>').join('')+'</ul>':'')
      +(pairs.length?'<ul>'+pairs.map(pair=>'<li>'+esc(pair.first)+' versus '+esc(pair.second)
        +(Number.isFinite(pair.p_adjusted)?' · Median gap '+esc(groupGap(pair.median_gap))+' · Dunn z = '+pair.z
          +' · Raw p = '+groupEvidenceProbability(pair.p,pair.log_p)+' · Holm p = '+groupEvidenceProbability(pair.p_adjusted,pair.log_p_adjusted)+' · '+(pair.status==="different"?'Difference detected':'No difference detected')
          :' · '+esc(pair.reason||'Pair unavailable'))+'</li>').join('')+'</ul>':'')
      +'</details>';
  }).join('');
  const leadFact=P.lead_facts[lead];
  const selected=P.dimensions[G.dim];
  const counts=new Map(Object.entries(selected?.target_counts||{})), selectionCounts=[...counts.values()];
  const reference=selected?.reference;
  const targetRule={at_or_below:'at or below',at_or_above:'at or above'}[reference?.rule];
  const commonTarget=Number.isFinite(reference?.target)&&targetRule;
  const references=reference?[['Target '+(targetRule||''),reference.target],['Inclusive lower limit',reference.lower],['Inclusive upper limit',reference.upper]]
    .filter(([,value])=>Number.isFinite(value)).map(([label,value])=>label+' '+groupValue(value)):[];
  const peerGaps=new Map((selected?.peer_gaps||[]).map(row=>[row.key,row]));
  const majority=selectionCounts.filter(count=>count.missed*2>count.agents).length;
  const missShare=(n,total)=>displayNumber(100*n/total,1)+'%';
  const selectedMajority=leadFact?.kind==='target_group'?leadFact.counts[leadFact.group]:null;
  const contrastCount=leadFact?.kind==='target_pair'?(G.comparisons[lead]?.pairs||[]).filter(({first,second,status})=>{
    if(status!=='different')return false;
    if(!Object.hasOwn(leadFact.counts,first)||!Object.hasOwn(leadFact.counts,second))return false;
    const a=leadFact.counts[first], b=leadFact.counts[second];
    return a.missed*2>a.agents&&b.met*2>b.agents||b.missed*2>b.agents&&a.met*2>a.agents;
  }).length:0;
  const namedRefs=R.group_assessments_by_dimension?.[G.dim]||[];
  const peers=(R.group_comparison||[]).filter(item=>item.id!==R.metric.metric_id);
  const rationale={target_pair:'A detected pair had opposite strict target majorities. The pair was chosen by number missing target, missed share, met share and sorted pair key.',
    pair_gap:'The detected pair has the largest nonzero observed median gap. Equal gaps favor the larger smaller-group population, then the sorted pair key.',
    target_group:selectedMajority?'Selected '+leadFact.group+' from groups with a strict target majority. '+n0(selectedMajority[leadFact.outcome])+' of '+n0(selectedMajority.agents)+' agents '+(leadFact.outcome==='missed'?'missed':'met')+' the target.':null,
    grouping:'No pair gap or target majority supported a more specific fact.'}[leadFact?.kind];
  const unit=durationUnitSymbol(), gapUnit=metricKind()==='percent'?'percentage points':unit;
  return '<h3>Group performance evidence</h3>'+chartAppliedScope({scope:()=>groupScope(R,G)},R)
    +(lead?'<h4>Generated lead</h4><p>'+esc(GROUP_NAMES[lead])+' · '+'First qualifying grouping in Matrix order.'+'</p>':'')
    +(rationale?'<p>'+esc(rationale)+(leadFact.pair?' Selected pair: '+esc(leadFact.pair.first)+' and '+esc(leadFact.pair.second)+'.':'')
      +(contrastCount?' Eligible target contrasts: '+n0(contrastCount)+'.':'')+'</p>':'')
    +'<h4>'+(generated?'Generated grouping':'Current grouping')+' · '+esc(GROUP_NAMES[G.dim])+'</h4>'
    +(selected?.reference_reason?'<p>'+esc(selected.reference_reason)+'</p>':'')
    +(references.length?'<p>'+esc(references.join(' · ')+(reference.version?' · Version '+reference.version:'')
      +(reference.start?' · Effective from '+reference.start:'')+(reference.end?' · Until '+reference.end+' (exclusive)':''))+'</p>':'')
    +'<h4>Target attainment and group gaps by '+esc(GROUP_NAMES[G.dim])+'</h4>'
    +(!commonTarget?'<p>No applicable common target for this grouping.</p>':selectionCounts.length?'<p>'+n0(majority)+' of '+n0(selectionCounts.length)
      +' eligible groups ('+missShare(majority,selectionCounts.length)+') had most agents miss the '+esc(groupValue(reference.target))+' target.</p>':'')
    +(G.plotted.length?'<div class="g-group-table" tabindex="0" aria-label="All eligible target and peer comparisons"><table><thead><tr>'
      +['Group','Eligible agents','Met target','Missed target','Observed median ('+unit+')','Readings in other groups','Median of other groups ('+unit+')','Group minus others ('+gapUnit+')']
        .map((label,i)=>'<th scope="col"'+([1,2,3,5].includes(i)?' class="g-group-count"':'')+'>'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'
      +G.plotted.map(row=>{
        const count=counts.get(row.key), peer=peerGaps.get(row.key);
        return '<tr><th scope="row">'+esc(row.key)+'</th><td class="g-group-count">'+n0(row.agent_count)+'</td><td class="g-group-count">'+(count?n0(count.met):'—')
          +'</td><td class="g-group-count">'+(count?n0(count.missed)+' ('+missShare(count.missed,count.agents)+')':'—')+'</td><td>'+esc(groupNumber(row.box.median))
          +'</td><td class="g-group-count">'+n0(peer?.peer_count??0)+'</td><td>'+esc(groupNumber(peer?.peer_typical))+'</td><td>'+esc(groupNumber(peer?.gap))+'</td></tr>';
      }).join('')+'</tbody></table></div><p>Observed gaps versus the other groups use the pooled agent-by-group readings in the other eligible groups. An agent can contribute to several work groups.</p>'
      :'<p>No group met the four-agent chart minimum.</p>')
    +'<h4>Comparison qualification</h4><p>Formal results require a qualified test and at least five tested agents per group. The primary cutoff is p ≤ .05 and the exploratory entry uses p ≤ .10. Letters summarize the complete Holm-adjusted family when it detects a difference.</p>'+assessment
    +'<details><summary>Interpretation of test results</summary><div class="g-group-table"><table><thead><tr><th scope="col">Technical interpretation</th><th scope="col">Action planning</th></tr></thead><tbody>'
    +[['Significant','Investigate'],['Significant (at 90% confidence)','Consider'],['Significant - Inconclusive impact','Consider'],
      ['Significant (at 90% confidence) - Inconclusive impact','Consider'],['Not significant','No lead'],['Not significant - No Impact','No lead']]
      .map(([label,action])=>'<tr><th scope="row">'+label+'</th><td>'+action+'</td></tr>').join('')+'</tbody></table></div></details>'
    +'<h4>Group values and counts</h4>'+groupDetails(R,G,G.ordered,null,true)
    +'<h4>How the comparison was worked out</h4><p>Each eligible agent contributes one pooled result per group. Every cloud uses the same smoothing and height scales. The pooled group result weights by the eligible observations shown in the table.</p>'
    +'<p>Whiskers reach the outermost observed values within 1.5 times the interquartile range from the first and third quartiles. Readings outside the whiskers stay in the group calculations.</p>'
    +(namedRefs.length?'<h4>Group references</h4><ul>'+namedRefs.map(item=>'<li>'+esc(item.key)+' · '+esc(scopedAssessmentText(item))+'</li>').join('')+'</ul>':'')
    +(peers.length?'<details><summary>Other supplied measures</summary>'+peers.map(peer=>'<h4>'+esc(peer.label)+'</h4>'
      +Object.entries(peer.groups).map(([key,rows])=>'<details><summary>'+esc(GROUP_NAMES[key])+'</summary>'+groupDetails(R,G,rows,peer,true)+'</details>').join('')).join('')+'</details>':'');
}

function groupGuide(R){
  const G=groupView(R);
  if(!G.showGroups)return '<p>'+esc(G.reason)+'</p>';
  const planning={red:'Not usable for action planning',yellow:'Can be considered for action planning',green:'Should be investigated for action planning'};
  const card=(title,body,tone='')=>'<div'+(tone?' class="g-guide-'+tone+'"':'')+'><dt>'+title+'</dt><dd>'+body+'</dd></div>';
  const pair='<dl class="g-guide-ranges g-locked-guide-ranges g-group-guide-questions">';
  if(G.view==="matrix"){
    return '<div class="g-group-guide-bands">'+["red","yellow","green"].map(key=>'<div style="--group-band:'
      +GROUP_BANDS[key][2]+'"><strong>'+key[0].toUpperCase()+key.slice(1)+'</strong><br>'+planning[key]+'</div>').join('')+'</div>'
      +(!G.ranked.length?'<p>No formal group comparison is available for the current result.</p>':'');
  }
  if(G.view==="assessment")return '<h5>Did the groups look different?</h5>'+pair
    +card('Clear difference','The groups are worth investigating.','favorable')+card('Possible or no clear difference','Check the action planning column.')+'</dl>'
    +'<h5>Were there enough agents?</h5>'+pair
    +card('Enough agents','Check what the comparison found.','favorable')+card('Too few agents','Be careful drawing a conclusion.')+'</dl>'
    +'<div class="g-group-table g-group-guide-results"><table><thead><tr><th scope="col">Result</th><th scope="col">Action planning</th></tr></thead><tbody>'
    +[['green','favorable'],['yellow','caution'],['red','adverse']].map(([key,tone])=>'<tr><th scope="row">'+GROUP_BANDS[key][0]
      +'</th><td class="g-guide-'+tone+'">'+planning[key]+'</td></tr>').join('')+'</tbody></table></div>';
  if(G.view==="table")return '<p>When two groups have letters and none match, a difference was found.</p>';
  const direction=R.analysis_setup?.direction||R.metric.direction, lower=direction==='lower_is_better';
  const directional=lower||direction==='higher_is_better';
  const cloud=(x,y,dots=false)=>'<g transform="translate('+x+' '+y+')"><path class="g-group-guide-cloud" d="M-31 0C-22 0-17-4-11-11S1-23 9-14 16-4 24-2L31 0Z"/>'
    +(dots?[-21,-12,-5,6,17].map(dot=>'<circle cx="'+dot+'" cy="8" r="2"/>').join(''):'')+'</g>';
  const art=(height,content)=>'<svg class="g-group-guide-art" width="144" height="'+height+'" viewBox="0 0 144 '+height+'" aria-hidden="true" focusable="false">'+content+'</svg>';
  const side=x=>art(49,(directional?'<line class="g-group-reference target" x1="72" y1="3" x2="72" y2="46"/>'
    :direction==='within_bounds'?'<path class="g-group-reference" d="M52 3V46M92 3V46"/>':'')+cloud(x,31,true));
  const peers=standout=>art(79,cloud(54,21)+cloud(standout?106:58,47)+cloud(49,73)
    +(standout?'<rect x="3" y="24" width="138" height="28" rx="5"/>':''));
  return '<h5>'+ (directional?'Which way is better?':'How do the readings compare?')+'</h5>'+pair
    +card(directional?'Favorable':'Lower readings',side(directional&&!lower?101:43),directional?'favorable':'')
    +card(directional?'Unfavorable':'Higher readings',side(directional&&!lower?43:101),directional?'adverse':'')+'</dl>'
    +'<p>'+(directional?'For '+esc(ml())+', '+(lower?'lower':'higher')+' is better. If there is a target line, look for where most of the cloud sits. The green side shows better results.'
      :direction==='within_bounds'?'When an allowed range applies, compare the readings with its applicable limits.':'This metric is monitored without a favorable direction.')+'</p>'
    +'<h5>Which group stands apart?</h5>'+pair+card('Looks similar to peers',peers(false))+card('Stands apart',peers(true))+'</dl>'
    +'<p>'+(directional?'If a group stands apart with worse results, look for ways to help it improve. If it stands apart with better results, look for practices it could share.':'Use the position of each cloud to compare groups.')+'</p>';
}
function groupDensityScale(values,reference){
  const sorted=values.slice().sort((a,b)=>a-b), n=sorted.length;
  const sample=p=>{
    const rank=p*(n-1), at=Math.floor(rank);
    return sorted[at]+(sorted[Math.min(at+1,n-1)]-sorted[at])*(rank-at);
  };
  const first=sorted[0], last=sorted[n-1], span=last-first;
  const center=sample(.5), offset=span||Math.abs(center)||1;
  const normalized=sorted.map(value=>(value-center)/offset);
  const mean=normalized.reduce((sum,n)=>sum+n,0)/n;
  const deviation=Math.sqrt(normalized.reduce((sum,n)=>sum+(n-mean)**2,0)/Math.max(1,n-1))*offset;
  const quartiles=(sample(.75)-sample(.25))/1.34;
  const bandwidth=Math.max(.9*(Math.min(deviation,quartiles)||deviation||offset*.025)*n**(-.2),offset*1e-6);
  const extent=[first,last,...[reference?.target,reference?.lower,reference?.upper].filter(Number.isFinite)];
  let min=Math.min(...extent),max=Math.max(...extent);
  const lo=Math.min(min,Math.max(0,first-3*bandwidth)), hi=Math.max(max,last+3*bandwidth);
  return {lo,hi,bandwidth};
}
function groupReadingLanes(values,x,numbered){
  const repetitions=new Map();
  values.forEach(value=>repetitions.set(value,(repetitions.get(value)||0)+1));
  const ends=[];
  return [...repetitions].map(([value,count])=>{
    const px=x(value), margin=(count>1?27:13)+(numbered?5:0);
    let lane=ends.findIndex(last=>last<=px);
    if(lane<0)lane=ends.length;
    ends[lane]=px+margin;
    return {value,count,x:px,lane};
  });
}
function groupReferenceStatus(value,reference,bounds){
  const target=Number.isFinite(reference?.target)&&['at_or_below','at_or_above'].includes(reference.rule);
  const range=bounds&&hasBusinessBounds(reference);
  if(!target&&!range)return hasBusinessBounds(reference)?'Allowed range hidden':'No target or allowed range applies';
  const applied={target:target?reference.target:null,rule:reference.rule,lower:range?reference.lower:null,upper:range?reference.upper:null};
  return runReadingRequirements(value,applied,'',groupValue,groupGap).replace('specification limits','the allowed range');
}
function groupChartTitle(G){return ML()+' by '+GROUP_NAMES[G.dim];}
function wrapGroupName(name,width,measure){
  const lines=[];
  let line='';
  for(const word of name.trim().split(/\s+/)){
    const next=line?line+' '+word:word;
    if(measure(next)<=width){line=next;continue;}
    if(line)lines.push(line);
    line='';
    for(const char of word){
      if(line&&measure(line+char)>width){lines.push(line);line='';}
      line+=char;
    }
  }
  if(line)lines.push(line);
  return lines;
}
function groupRaincloud(R,G,trackWidth=640){
  const chartTitle=groupChartTitle(G);
  if(G.plotted.length<2)return '';
  const {reference}=G, labels=chartLabelsShown(G.state,"box"), bounds=showSpecifications(G.state,"box");
  const shorthand=groupMetricShort(R);
  const font=getComputedStyle(document.documentElement).getPropertyValue('--font-family').trim()||'sans-serif';
  const measure=document.createElement('canvas').getContext('2d');
  const labelText=row=>row.key+(palette.get(row.key).cue?' · '+palette.get(row.key).cue:'');
  const palette=groupRaincloudPalette(G.plotted.map(row=>row.key));
  measure.font='700 12px '+font;
  const nameWidth=G.plotted.reduce((width,row)=>Math.max(width,measure.measureText(labelText(row)).width+14),100);
  let labelWidth=Math.min(156,Math.floor(trackWidth*.24),nameWidth);
  for(const row of G.plotted){
    measure.font='12px '+font;
    labelWidth=Math.max(labelWidth,measure.measureText(n0(row.agent_count)+' agents').width+14);
    if(labels){
      measure.font='700 11px '+font;
      labelWidth=Math.max(labelWidth,measure.measureText((G.letters.get(row.key)||[]).join(' ')).width+26);
    }
  }
  labelWidth=Math.ceil(labelWidth);
  const W=Math.max(60,trackWidth-labelWidth), left=12, right=W-32;
  const scale=groupDensityScale(G.plotted.flatMap(row=>row.agent_readings),reference);
  if(!Number.isFinite(scale.hi-scale.lo)||scale.hi<=scale.lo)return '<h3 class="g-group-title">'+esc(chartTitle)+'</h3><p>The readings exceed the chart’s numeric range. See Raincloud details.</p>';
  const x=value=>left+(right-left)*(value-scale.lo)/(scale.hi-scale.lo);
  const at=f=>scale.lo+(scale.hi-scale.lo)*f;
  const ticks=Array.from({length:7},(_,i)=>at(i/6));
  const samples=Array.from({length:101},(_,i)=>at(i/100));
  const density=rows=>samples.map(value=>rows.reduce((sum,reading)=>sum+Math.exp(-.5*((value-reading)/scale.bandwidth)**2),0)/rows.length);
  const densities=G.plotted.map(row=>density(row.agent_readings));
  const peak=densities.reduce((peak,series)=>Math.max(peak,...series),Number.MIN_VALUE);
  const coincident=bounds&&hasBusinessBounds(reference)&&reference.lower===reference.upper;
  const limitMarks=coincident?[["Lower / upper limit","limit",reference.lower]]:[["Lower limit","limit",reference?.lower],["Upper limit","limit",reference?.upper]];
  const referenceMarks=[...(bounds?limitMarks:[]),["Target","target",reference?.target]]
    .filter(entry=>Number.isFinite(entry[2]));
  const grid=height=>ticks.map(value=>'<line class="g-group-grid" x1="'+x(value)+'" x2="'+x(value)+'" y2="'+height+'"/>').join('');
  const marks=height=>referenceMarks.map(([name,type,value])=>'<line class="g-group-reference '+type+'" x1="'+x(value)+'" x2="'+x(value)+'" y2="'+height+'"/>').join('');
  const band=height=>bounds&&hasBusinessBounds(reference)?'<rect class="g-group-allowed" x="'+x(reference.lower??scale.lo)+'" y="0" width="'+Math.max(0,x(reference.upper??scale.hi)-x(reference.lower??scale.lo))+'" height="'+height+'"/>':'';
  const ranks=gBoxMedianRanks(R,G.plotted,null,groupValue,reference);
  const picked=G.availableLetters.includes(G.state.groupLetter)?G.state.groupLetter:"";
  const rows=G.plotted.map((row,index)=>{
    const {median,q1,q3}=row.box, members=G.letters.get(row.key)||[];
    const name=esc(row.key), rowKey=esc(row.key), tone=palette.get(row.key);
    measure.font='700 12px '+font;
    const lines=wrapGroupName(labelText(row),labelWidth-14,text=>measure.measureText(text).width);
    const dots=groupReadingLanes(row.agent_readings,x,Boolean(tone.cue));
    const height=Math.max(20+18*(lines.length+1+Number(labels&&members.length>0)),72+14*dots.reduce((lane,dot)=>Math.max(lane,dot.lane),0));
    const rank=ranks.best.has(row)?'Most favorable observed median':ranks.worst.has(row)?'Least favorable observed median':'';
    const detail=[row.key,n0(row.agent_count)+' agents','Observed median '+groupValue(median),'Middle half '+groupValue(q1)+' to '+groupValue(q3),
      rank,members.length?'Comparison '+(members.length===1?'group ':'groups ')+members.join(' '):''].filter(Boolean).join(' · ');
    const points=samples.map((sample,i)=>[x(sample),44-31*densities[index][i]/peak]);
    const path='M'+left+' 44V'+points[0][1]+points.slice(1).map(([px,py],i)=>{
      const [previousX,previousY]=points[i];
      return 'Q'+previousX.toFixed(2)+' '+previousY.toFixed(2)+' '+((previousX+px)/2).toFixed(2)+' '+((previousY+py)/2).toFixed(2);
    }).join('')+'L'+right+' '+points.at(-1)[1]+'V44Z';
    const mask='g-group-wash-'+index;
    const color=ranks.best.has(row)?" favorable":ranks.worst.has(row)?" adverse":"";
    const letterStyle=picked&&members.length?(members.includes(picked)?" match":" miss"):"";
    return '<div class="g-group-row'+letterStyle+'" data-group-row="'+rowKey+'" data-group-members="'+esc(members.join(' '))+'" data-group-peers="'+esc(JSON.stringify(groupReviewPeers(G,row.key)))+'" style="--group-tone:'+tone.color+'">'
      +'<div class="g-group-label'+color+'" tabindex="0" role="button" aria-pressed="false" data-group-mark="cloud" data-group-base-detail="'+esc(detail)+'"'+readingDetailAttributes(detail)+'><strong>'+lines.map(esc).join('<br>')+'</strong>'
      +'<span>'+n0(row.agent_count)+' agents</span>'+(labels&&members.length?'<span class="g-group-letter">'+esc(members.join(' '))+'</span>':'')+'</div>'
      +'<svg viewBox="0 0 '+W+' '+height+'" style="height:'+height+'px" preserveAspectRatio="none" aria-label="'+name+' distribution ('+esc(durationUnitSymbol())+')">'
      +'<defs><clipPath id="g-group-track-'+index+'"><rect width="'+(right+.5)+'" height="'+height+'" rx="4"/></clipPath>'
      +'<mask id="'+mask+'"><rect width="'+W+'" height="'+height+'" fill="white"/><path d="'+path+'" fill="black"/></mask></defs>'
      +'<g clip-path="url(#g-group-track-'+index+')"><g mask="url(#'+mask+')">'+band(height)+'</g>'+grid(height)+marks(height)+'</g>'
      +'<path class="g-group-cloud" data-group-cloud data-group-base-detail="'+esc(detail)+'"'+readingDetailAttributes(detail)+' d="'+path+'"/>'
      +'<line class="g-group-middle" x1="'+x(q1)+'" x2="'+x(q3)+'" y1="44" y2="44"/>'
      +groupPlotMark("typical",row.key,x(median),41,row.key+' · Typical '+shorthand+' '+groupValue(median)+' across '+n0(row.agent_count)+' agents · '+groupReferenceStatus(median,reference,bounds),'<line class="g-group-middle" x1="0" x2="0" y1="-6" y2="6"/><rect class="g-group-hit" x="-7" y="-8.5" width="14" height="17"/>',median,tone.cue)
      +dots.map(({value,count,x:px,lane},i)=>groupPlotMark("dot",row.key,px,56+14*lane,
        row.key+' · '+(count===1?'Agent result':n0(count)+' agents at')+' '+groupValue(value)+' · '+groupReferenceStatus(value,reference,bounds),
        '<circle class="g-group-hit" r="8"/><circle class="g-group-dot-ring" r="'+(tone.cue?8.25:5.75)+'"/><circle class="g-group-dot" r="'+(tone.cue?6:3.5)+'"/>'
        +(tone.cue?'<text class="g-group-cue" y="2.8" text-anchor="middle">'+tone.cue+'</text>':'')
        +(count>1?'<text class="g-group-repeat" x="8" y="3">×'+count+'</text>':''),value,tone.cue,i)).join('')
      +'</svg></div>';
  });
  const scaleRail=groupScaleRail(reference,bounds,x,left,right);
  const lanes=[], scaleBottom=scaleRail?34:0;
  measure.font='600 11px '+font;
  const captions=labels?referenceMarks.map(([label,type,value])=>{
    label+=' '+chartNumber(value);
    const size=Math.ceil(measure.measureText(label).width)+12;
    const center=Math.max(size/2+4-labelWidth,Math.min(W-size/2-4,x(value))), start=center-size/2;
    return {label,type,value,size,center,start};
  }).sort((a,b)=>a.start-b.start):[];
  const callouts=captions.map(({label,type,value,size,center,start})=>{
    let lane=lanes.findIndex(end=>end+6<=start);
    if(lane<0)lane=lanes.length;
    lanes[lane]=start+size;
    const y=scaleBottom+5+lane*21;
    return '<g class="g-group-caption '+type+'" data-group-reference-x="'+x(value)+'"><path d="M'+x(value)+' 0V'+(y-3)+'L'+center+' '+y
      +'"/><rect x="'+start+'" y="'+y+'" width="'+size+'" height="17" rx="3"/><text x="'+center+'" y="'+(y+12)+'" text-anchor="middle">'+label+'</text></g>';
  }).join('');
  const axisTop=scaleBottom+(lanes.length?10+lanes.length*21:5);
  const footer='<svg viewBox="0 0 '+W+' '+(axisTop+44)+'" style="height:'+(axisTop+44)+'px" preserveAspectRatio="none" aria-label="'+esc(ML()+' scale ('+durationUnitSymbol()+')')+'">'
    +scaleRail+callouts+'<line class="g-group-axis" x1="'+left+'" x2="'+right+'" y1="'+axisTop+'" y2="'+axisTop+'"/>'
    +ticks.map(value=>'<g><line class="g-group-axis" x1="'+x(value)+'" x2="'+x(value)+'" y1="'+axisTop+'" y2="'+(axisTop+4)+'"/>'
      +'<text data-group-tick="'+x(value)+'" x="'+x(value)+'" y="'+(axisTop+18)+'" text-anchor="middle">'+chartNumber(value)+'</text></g>').join('')
    +'<text class="g-group-axis-title" x="'+((left+right)/2)+'" y="'+(axisTop+38)+'" text-anchor="middle">'+esc(ML())+'</text><g class="g-group-axis-inspection" data-axis-y="'+(axisTop+18)+'"></g></svg>';
  return '<h3 class="g-group-title" id="g-box-chart-heading" tabindex="-1">'+esc(chartTitle)+'</h3>'
    +'<figure class="g-group-raincloud" data-group-width="'+trackWidth+'" style="--group-label-width:'+labelWidth+'px"><ul class="g-group-legend" aria-label="Chart key"><li>Where most results sit <svg class="g-group-key-cloud" viewBox="0 0 24 13" aria-hidden="true"><path d="M1 11C7 11 7 2 12 2S18 11 23 11Z"/></svg></li><li>Agent results <i class="g-group-key-dot" aria-hidden="true"></i></li>'
    +'<li>Typical '+esc(shorthand)+' and middle half <svg class="g-group-key-middle" viewBox="0 0 20 13" aria-hidden="true"><path d="M1 10h18M10 2v10"/></svg></li>'
    +(Number.isFinite(reference?.target)?'<li>Target <i class="g-group-key-target"></i></li>':'')
    +(bounds&&hasBusinessBounds(reference)?'<li>Allowed range <i class="g-group-key-limits"></i></li>':'')+'</ul>'
    +'<div class="g-group-rows" tabindex="-1" role="region" aria-label="Group distributions">'+rows.join('')+'</div>'
    +'<div class="g-group-footer"><span></span>'+footer+'</div></figure>';
}
function groupReviewPeers(G,key){
  const result=G.comparisons[G.dim];
  if(result?.status!=="qualified")return {};
  const related=[];
  for(const pair of result.pairs){
    if(!Number.isFinite(pair.p_adjusted)||(pair.first!==key&&pair.second!==key))continue;
    const other=pair.first===key?pair.second:pair.first;
    if(pair.status==="different")related.push([other,"different"]);
    else if(G.letters.get(key)?.some(letter=>G.letters.get(other)?.includes(letter)))related.push([other,"shared"]);
  }
  return Object.fromEntries(related);
}
function groupRaincloudPalette(names){
  const palette=new Map(), ordered=[...names].sort((a,b)=>a.localeCompare(b));
  const hues=dailyEventPalette(ordered);
  ordered.forEach(name=>{
    const {cue,light,dark,chroma,offset}=hues.get(name);
    palette.set(name,{cue,color:`oklch(from var(--aegean-700) calc(${light} * (1 - var(--daily-event-theme,0)) + ${dark} * var(--daily-event-theme,0)) ${chroma} calc(h + ${offset}))`});
  });
  return palette;
}
function groupPlotMark(kind,key,x,y,detail,mark,value,cue,index=0){
  return '<g class="g-group-mark" tabindex="'+(index===0?0:-1)+'" role="button" aria-pressed="false" data-group-mark="'+kind+':'+index
    +'" data-group-x="'+x+'" data-group-reading="'+chartNumber(value)+'" transform="translate('+x+' '+y+')"'+readingDetailAttributes(detail)+'>'+mark+'</g>';
}
function groupScaleRail(reference,bounds,x,left,right){
  const target=reference?.target, direction=reference?.rule;
  const low=bounds&&Number.isFinite(reference?.lower)?x(reference.lower):left;
  const high=bounds&&Number.isFinite(reference?.upper)?x(reference.upper):right;
  if(!reference||(!Number.isFinite(target)&&!bounds))return "";
  const segment=(a,b,tone,role="inside",contour=null,paintStart=a,paintEnd=b)=>{
    if(b<=a)return "";
    const y=role==="outside"?13.5:10, height=role==="outside"?12:19;
    const path=contour?groupRailSlice(contour,a,b):'M'+paintStart+' '+y+'H'+paintEnd+'v'+height+'H'+paintStart+'Z';
    return '<path data-group-rail="'+role+'" data-rail-from="'+a+'" data-rail-to="'+b+'" d="'+path+'" fill="'+tone+'"/>';
  };
  const directional=Number.isFinite(target)&&['at_or_above','at_or_below'].includes(direction);
  const depth=directional?Math.min(15,(high-low)/4):0;
  const tailTone='color-mix(in srgb,var(--coral-700) 32%,var(--surface))';
  const tails=segment(left,low,tailTone,"outside",null,left,low+depth)+segment(high,right,tailTone,"outside",null,high-depth,right);
  if(bounds&&low===high)return tails+'<line class="g-group-reference limit" x1="'+low+'" x2="'+low+'" y1="8" y2="31" data-group-rail-exact="'+low+'"/>';
  if(!directional){
    return tails+segment(low,high,"var(--teal-600)");
  }
  const split=Math.max(low,Math.min(high,x(target)));
  const favor=direction==="at_or_below", leftTone=favor?"--emerald-700":"--coral-700", rightTone=favor?"--coral-700":"--emerald-700";
  const a=low+depth,b=high-depth;
  const contour=[[low,19.5],[a,5],[a,10],[b,10],[b,5],[high,19.5],[b,34],[b,29],[a,29],[a,34]];
  const palette=(a,b,tone,reverse,role)=>[0,1,2].map(i=>segment(a+(b-a)*i/3,a+(b-a)*(i+1)/3,
    'color-mix(in srgb,var('+tone+') '+(reverse?[30,60,90]:[90,60,30])[i]+'%,var(--surface))',role,contour)).join('');
  return tails+palette(low,split,leftTone,false,favor?"meets":"misses")+palette(split,high,rightTone,true,favor?"misses":"meets");
}
function groupRailSlice(points,low,high){
  for(const [bound,keep] of [[low,x=>x>=low],[high,x=>x<=high]]){
    const outline=[];
    for(let i=0;i<points.length;i++){
      const [x,y]=points[i], [previousX,previousY]=points.at(i-1);
      if(keep(x)!==keep(previousX))outline.push([bound,previousY+(y-previousY)*(bound-previousX)/(x-previousX)]);
      if(keep(x))outline.push([x,y]);
    }
    points=outline;
  }
  return 'M'+points.map(point=>point.join(' ')).join('L')+'Z';
}
function gBreakdowns(R,evidence=false){
  const G=groupView(R);
  if(evidence)return groupEvidence(R,G);
  const distribution=G.view==="chart"||G.view==="table";
  const canPlot=G.chartDimensions.includes(G.dim), chart=G.view==="chart"&&canPlot;
  const controls=distribution?groupChoices("g-box-dimension","Group by",G.chartDimensions.map(key=>[key,GROUP_NAMES[key]]),G.dim)
    +(G.view==="chart"&&G.availableLetters.length?groupChoices("g-box-letter","Comparison group",[["","All comparison groups"],...G.availableLetters.map(letter=>[letter,"Comparison group "+letter])],G.state.groupLetter||""):""):"";
  const content=distribution?(canPlot?(chart?groupRaincloud(R,G):'<h3 class="g-group-title">'+esc(groupChartTitle(G))+'</h3>'+groupDetails(R,G)):'')
    :groupMatrix(R,G,G.view==="assessment");
  return '<section id="g-observed-comparison" class="g-group-panel" aria-label="Group performance comparison">'
    +'<div class="g-observed-filters">'+reportChartControls("box",G.state,true,chart,chart&&hasBusinessBounds(G.reference),controls)+'</div>'
    +gSlideResult(groupTakeaway(R,G),content)+'</section>';
}
function groupChangeChoice(select){
  const R=xR(), G=groupView(R);
  closeChartFilter();
  const guide=document.querySelector(".g-guide.is-open");
  if(guide)gSetGuide(guide,false);
  clearGroupInspection(select.closest('.g-question-slide,.g-trend-focus')?.querySelector('.g-group-panel'));
  G.state.groupPin=null;
  if(select.id==="g-box-dimension"){
    G.state.groupDimension=select.value;
    G.state.groupLetter="";
    G.state.groupScroll=null;
    G.state.resetGroupScroll=true;
  }else G.state.groupLetter=select.value;
  refreshChartSelection("box",R);
}
function groupScrollPosition(card){
  const pane=card?.querySelector('.g-group-rows');
  if(!pane)return;
  const state=observedState(xR()), row=[...pane.children].find(row=>row.offsetTop+row.offsetHeight>pane.scrollTop);
  if(row)state.groupScroll={dimension:groupView(xR()).dim,key:row.dataset.groupRow,offset:pane.scrollTop-row.offsetTop};
}
function restoreGroupScroll(card){
  let pane=card?.querySelector('.g-group-rows');
  if(!pane?.clientWidth)return;
  const R=xR(), G=groupView(R), state=G.state;
  const width=pane.firstElementChild?.clientWidth-2;
  const figure=pane.closest('.g-group-raincloud');
  if(width&&width!==Number(figure.dataset.groupWidth)){
    const focused=pane.contains(document.activeElement)?document.activeElement:null;
    const active=focused?.closest('[data-group-mark]');
    const rowKey=active?.closest('[data-group-row]').dataset.groupRow;
    if(pane.contains(readingDetail?.sourceMark))closeReadingDetail();
    const replacement=document.createElement('template');
    replacement.innerHTML=groupRaincloud(R,G,width);
    figure.replaceWith(replacement.content.querySelector('.g-group-raincloud'));
    pane=card.querySelector('.g-group-rows');
    if(focused===figure.querySelector('.g-group-rows'))pane.focus({preventScroll:true});
    else if(active){
      const row=[...pane.children].find(item=>item.dataset.groupRow===rowKey);
      const mark=row?.querySelector('[data-group-mark="'+active.dataset.groupMark+'"]');
      if(mark){
        if(mark.dataset.groupMark.startsWith('dot:'))row.querySelector('[data-group-mark^="dot:"]').tabIndex=-1;
        mark.tabIndex=0;
        mark.focus({preventScroll:true});
      }
    }
  }
  const rows=[...pane.children];
  const sixth=rows[Math.min(5,rows.length-1)];
  if(sixth){
    const chart=pane.closest('.g-group-raincloud');
    const focus=card.closest('.g-modal-scroll-pane');
    const dialog=focus?.closest('.g-trend-focus');
    let available;
    if(dialog){
      const style=getComputedStyle(dialog);
      const rect=dialog.getBoundingClientRect();
      // Use the dialog's height limit and undo its opening animation's scale when measuring the controls.
      const scale=rect.height/parseFloat(style.height);
      const preceding=(pane.getBoundingClientRect().top-rect.top)/scale+focus.scrollTop+dialog.scrollTop;
      const following=(chart.getBoundingClientRect().bottom-pane.getBoundingClientRect().bottom)/scale;
      available=parseFloat(style.maxHeight)-preceding-following-parseFloat(style.paddingBottom)-parseFloat(style.borderBottomWidth);
    }else{
      const slide=card.closest('.g-question-slide');
      gMeasureReportTopbar(slide.closest('#g-report-presentation'));
      const zoom=pane.currentCSSZoom||1, bounds=pane.getBoundingClientRect();
      const dock=parseFloat(getComputedStyle(slide).scrollMarginTop);
      const preceding=(bounds.top-slide.getBoundingClientRect().top)/zoom;
      const following=(chart.getBoundingClientRect().bottom-bounds.bottom)/zoom;
      const bottomInset=parseFloat(getComputedStyle(slide.querySelector('.g-slide-content')).paddingBottom);
      available=innerHeight/zoom-dock-preceding-following-bottomInset;
    }
    pane.style.maxHeight=Math.min(sixth.offsetTop+sixth.offsetHeight+4,Math.max(84,Math.floor(available)))+'px';
  }
  const saved=state.groupScroll, row=saved?.dimension===G.dim&&[...pane.children].find(item=>item.dataset.groupRow===saved.key);
  if(row)pane.scrollTop=row.offsetTop+Math.min(saved.offset,row.offsetHeight-1);
  pane.tabIndex=pane.scrollHeight>pane.clientHeight?0:-1;
  groupPaintInspection(card,pane.groupPointerMark||pane.groupFocusMark);
}
function clearGroupInspection(card){
  const pane=card?.querySelector('.g-group-rows');
  if(!pane?.clientWidth||!xR())return false;
  const state=observedState(xR());
  if(!state.groupPin&&!pane.groupPointerMark&&!pane.groupFocusMark)return false;
  state.groupPin=null;
  pane.groupPointerMark=pane.groupFocusMark=null;
  if(pane.contains(readingDetail?.sourceMark))closeReadingDetail();
  groupPaintInspection(card);
  return true;
}
function groupMarkAnchor(mark){return (mark.querySelector('.g-group-dot,.g-group-middle,strong')||mark).getBoundingClientRect();}
function groupMarkVisible(mark,anchor=groupMarkAnchor(mark)){
  const pane=mark.closest('.g-group-rows'), top=pane.getBoundingClientRect().top, center=(anchor.top+anchor.bottom)/2;
  return center>=top&&center<top+pane.clientHeight;
}
function groupPaintInspection(card,hover=null){
  const pane=card?.querySelector('.g-group-rows');
  if(!pane)return;
  const state=observedState(xR());
  const pin=state.groupPin;
  const pinned=pin&&[...pane.querySelectorAll('[data-group-mark]')].find(mark=>mark.dataset.groupMark===pin.mark&&mark.closest('[data-group-row]').dataset.groupRow===pin.row);
  const mark=pinned||hover, activeRow=mark?.closest('[data-group-row]');
  const visible=mark&&groupMarkVisible(mark);
  pane.classList.toggle('g-group-pin-visible',Boolean(pinned&&visible));
  const isCloud=mark?.matches('[data-group-cloud]')||(mark?.matches('.g-group-label')&&(pinned||mark!==pane.groupPointerMark));
  const px=Number(mark?.dataset.groupX);
  pane.classList.toggle('g-group-point-inspected',Boolean(visible&&Number.isFinite(px)));
  const peers=visible&&isCloud?new Map(Object.entries(JSON.parse(activeRow.dataset.groupPeers))):null;
  if(visible&&isCloud){
    const names=[...pane.children].filter(row=>row!==activeRow&&groupMarkVisible(row.querySelector('.g-group-label')))
      .map(row=>row.dataset.groupRow+' · '+({different:'Difference detected',shared:'No difference detected'}[peers.get(row.dataset.groupRow)]||'Comparison unavailable'));
    const detail=[mark.dataset.groupBaseDetail,...names].join(' · ');
    mark.setAttribute('aria-label',detail);
    mark.dataset.readingDetail=detail;
    if(readingDetail?.sourceMark===mark&&readingDetail.textContent!==detail){
      readingDetail.textContent=detail;
      fitReadingDetail(readingDetail);
      positionGroupReading(readingDetail,readingDetail.readingEvent);
    }
  }
  for(const row of pane.children){
    row.classList.toggle('g-group-active',row===activeRow&&Boolean(visible));
    const cloud=row.querySelector('[data-group-cloud]');
    cloud.classList.toggle('g-group-active-mark',row===activeRow&&Boolean(visible)&&Boolean(isCloud));
    if(cloud!==mark)restoreGroupReadingText(cloud);
    if(peers&&row!==activeRow)row.dataset.groupPeer=peers.get(row.dataset.groupRow)||"untested";
    else delete row.dataset.groupPeer;
    row.querySelector('.g-group-projection')?.remove();
    for(const point of row.querySelectorAll('[data-group-mark]')){
      point.classList.toggle('g-group-active-mark',point===mark&&Boolean(visible));
      point.setAttribute('aria-pressed',String(point===pinned));
      if(point.dataset.groupBaseDetail&&(point!==mark||!visible||!isCloud))restoreGroupReadingText(point);
    }
  }
  const axis=card.querySelector('.g-group-axis-inspection');
  axis.replaceChildren();
  const figure=pane.closest('.g-group-raincloud');
  figure.querySelector('.g-group-cross-rows')?.remove();
  card.querySelectorAll('[data-group-tick]').forEach(tick=>tick.classList.remove('g-group-reading-selected'));
  card.querySelectorAll('[data-group-projected]').forEach(reference=>reference.removeAttribute('data-group-projected'));
  if(visible&&Number.isFinite(px)){
    const y=Number(axis.dataset.axisY), value=mark.dataset.groupReading, width=Math.max(42,value.length*8+10);
    const svg=mark.ownerSVGElement, svgBox=svg.getBoundingClientRect(), paneBox=pane.getBoundingClientRect(), frame=figure.getBoundingClientRect();
    const point=groupMarkAnchor(mark), start=Math.max(paneBox.top,point.top+point.height/2);
    const line=document.createElement('span');
    line.className='g-group-cross-rows';line.setAttribute('aria-hidden','true');
    line.style.left=(svgBox.left-frame.left+svgBox.width*px/svg.viewBox.baseVal.width)+'px';
    line.style.top=(start-frame.top)+'px';line.style.height=Math.max(0,paneBox.bottom-start)+'px';
    figure.append(line);
    axis.innerHTML='<line class="g-group-projection" x1="'+px+'" x2="'+px+'" y2="'+y+'"/><rect class="g-group-reading-tag" x="'+(px-width/2)+'" y="'+(y-14)
      +'" width="'+width+'" height="19" rx="3"/><text x="'+px+'" y="'+y+'" text-anchor="middle">'+esc(value)+'</text>';
    card.querySelectorAll('[data-group-tick]').forEach(tick=>tick.classList.toggle('g-group-reading-selected',Math.abs(Number(tick.dataset.groupTick)-px)<width/2+3+tick.getComputedTextLength()/2));
    card.querySelectorAll('[data-group-reference-x]').forEach(reference=>reference.toggleAttribute('data-group-projected',Math.abs(Number(reference.dataset.groupReferenceX)-px)<=2));
    const segments=[...axis.ownerSVGElement.querySelectorAll('[data-group-rail]')].filter(segment=>{
      return px>=Number(segment.dataset.railFrom)-1e-8&&px<=Number(segment.dataset.railTo)+1e-8;
    });
    const exact=axis.ownerSVGElement.querySelector('[data-group-rail-exact]');
    const onExact=exact&&Math.abs(Number(exact.dataset.groupRailExact)-px)<1e-8;
    const highlight=!onExact&&(segments.find(segment=>segment.dataset.groupRail==='meets')||segments.find(segment=>segment.dataset.groupRail!=='outside')||segments[0]);
    if(highlight){
      const {groupRail,railFrom,railTo}=highlight.dataset;
      const shape=groupRail==='outside'?'M'+railFrom+' 13.5H'+railTo+'v12H'+railFrom+'Z':highlight.getAttribute('d');
      axis.insertAdjacentHTML('afterbegin','<clipPath id="g-group-selected-rail-clip"><path d="'+shape+'"/></clipPath>'
        +'<path d="'+shape+'" clip-path="url(#g-group-selected-rail-clip)" class="g-group-rail-selected"/>');
    }
  }
}
function restoreGroupReadingText(mark){
  const detail=mark.dataset.groupBaseDetail;
  if(mark.dataset.readingDetail===detail)return;
  mark.dataset.readingDetail=detail;
  mark.setAttribute('aria-label',detail);
}
function groupPinMark(mark,event){
  const card=mark.closest('.g-group-panel'), state=observedState(xR()), row=mark.closest('[data-group-row]').dataset.groupRow;
  if(state.groupPin?.row===row&&state.groupPin.mark===mark.dataset.groupMark)return;
  const wasPinned=Boolean(state.groupPin);
  const pane=card.querySelector('.g-group-rows');
  pane.groupPointerMark=wasPinned&&event.type!=='focusin'?mark:null;
  pane.groupFocusMark=wasPinned&&event.type==='focusin'?mark:null;
  state.groupPin=wasPinned?null:{row,mark:mark.dataset.groupMark};
  closeReadingDetail();
  groupPaintInspection(card,wasPinned?mark:null);
  if(wasPinned)showReadingDetail(mark,event);
}
document.addEventListener('scroll',event=>{
  const pane=event.target;
  if(pane.matches?.('.g-group-rows')){
    const card=pane.closest('.g-group-panel');
    groupScrollPosition(card);
    groupPaintInspection(card,pane.groupPointerMark||pane.groupFocusMark);
  }
  const tip=readingDetail, mark=tip?.sourceMark;
  if(mark?.closest('.g-group-raincloud')&&pane.contains?.(mark))positionGroupReading(tip);
},true);
window.addEventListener('resize',()=>restoreGroupScroll(document.getElementById('g-observed-comparison')));
for(const type of ["pointerover","pointerout","focusin","focusout"]){
  document.addEventListener(type,event=>{
    const mark=event.target.closest?.('[data-group-mark],[data-group-cloud]');
    if(!mark||mark.contains(event.relatedTarget))return;
    const state=observedState(xR());
    if(state.groupPin){closeReadingDetail();return;}
    const pane=mark.closest('.g-group-rows');
    if(type==='pointerover'||type==='pointerout')pane.groupPointerMark=type==='pointerover'?mark:null;
    else if(type==='focusin'){pane.groupFocusMark=mark;pane.groupPointerMark=null;}
    else pane.groupFocusMark=null;
    const current=pane.groupPointerMark||pane.groupFocusMark;
    groupPaintInspection(mark.closest('.g-group-panel'),current);
    if(type==='pointerout'&&current===pane.groupFocusMark&&current?.closest('.g-group-active'))showReadingDetail(current,{type:'focusin'});
  });
}
document.addEventListener('keydown',event=>{
  const mark=event.target.closest?.('[data-group-mark]');
  if(!mark)return;
  if(event.key==="Enter"||event.key===" "){
    event.preventDefault();if(!event.repeat)groupPinMark(mark,{type:'focusin'});
  }
  if(mark.dataset.groupMark.startsWith("dot:")&&["ArrowLeft","ArrowRight"].includes(event.key)){
    const dots=[...mark.parentNode.querySelectorAll('[data-group-mark^="dot:"]')];
    const next=dots[dots.indexOf(mark)+(event.key==="ArrowLeft"?-1:1)];
    if(next){mark.tabIndex=-1;next.tabIndex=0;next.focus();}
    event.preventDefault();
  }
},true);
document.addEventListener('click',event=>{
  const cloud=event.target.closest?.('[data-group-cloud]');
  const mark=cloud?.closest('[data-group-row]').querySelector('.g-group-label')||event.target.closest?.(event.detail?'[data-group-mark]:not(.g-group-label)':'[data-group-mark]');
  if(mark){groupPinMark(mark,event.detail?event:{type:'focusin'});return;}
  const card=document.getElementById('g-observed-comparison');
  if(card&&xR()&&observedState(xR()).groupPin)clearGroupInspection(card);
},true);
const chartNumberFormat=new Intl.NumberFormat('en-US',{minimumFractionDigits:1,maximumFractionDigits:1});
function chartNumber(value,factor=durationFactor()){
  if(!Number.isFinite(value))return '—';
  const shown=value/factor;
  if(!Number.isFinite(shown))return '—';
  if(shown!==0&&Math.abs(shown)<.05)return (shown<0?'−':'')+'<0.1';
  return Math.abs(shown)>=1e12?shown.toExponential(1):chartNumberFormat.format(shown);
}
function signedChartNumber(value,factor=durationFactor()){
  return (value<0?'−':value>0?'+':'')+chartNumber(Math.abs(value),factor);
}
function horizontalTargetGutter(value,unit=''){
  return Number.isFinite(value)?Math.max(72,54+6*(chartNumber(value)+unit).length):14;
}
function chartTickFormatter(factor=durationFactor(),spacing=0){
  const drawn=new Set();
  const exponent=spacing>0?Math.max(0,Math.ceil(-Math.log10(spacing/factor))-1):0;
  return value=>{
    const scaledFactor=factor*10**(-exponent);
    const scaled=exponent&&value!==0&&Math.abs(value/scaledFactor)<1e12;
    const label=scaled?chartNumber(value,scaledFactor)+'e−'+exponent:chartNumber(value,factor);
    if(drawn.has(label))return '';
    drawn.add(label);
    return label;
  };
}
function horizontalTargetTag(value,edge,y,right,unit=''){
  const detail='Target '+durationNumber(value,false)+' '+durationUnitSymbol();
  return '<g class="g-chart-target-tag"><title>'+esc(detail)+'</title><path d="M'+edge+' '+y+' H'+(right+5)+'"/>'
    +'<text x="'+(right+8)+'" y="'+(y+4)+'">'+esc('Target '+chartNumber(value)+unit)+'</text></g>';
}
function chartRangeValue(value,spacing,factor=durationFactor()){
  var shown=value/factor;
  var digits=Math.max(0,Math.min(12,1-Math.floor(Math.log10(spacing/factor))));
  return shown.toLocaleString('en-US',{maximumFractionDigits:digits});
}

function histogramType(state){return state.histogramType==='decile'?'decile':'quartile';}
function histogramCohorts(R,state){
  const direction=R.analysis_setup?.direction||R.metric?.direction;
  const type=histogramType(state);
  return ['lower_is_better','higher_is_better'].includes(direction)
    ?R.insights.agent_histogram.views.filter(view=>view.key.startsWith(type+'-')):[];
}
function histogramView(R,state){
  return histogramCohorts(R,state).find(view=>view.key===state.histogram)||R.insights.agent_histogram.views[0];
}
function histogramFilterFields(R,state){
  const type=histogramType(state),options=histogramCohorts(R,state).map(view=>[view.key,view.label]);
  return observedSelect('g-histogram-type','Cohort type',[['quartile','Quartiles'],['decile','Deciles']],type)
    +observedSelect('g-histogram-cohort','Cohort',[['overall','All agents'],...options],histogramView(R,state).key);
}
function histogramPreview(R,state){
  var view=histogramView(R,state);
  const type=histogramType(state),hasCohorts=histogramCohorts(R,state).length>0;
  return {valid:true,text:(view.key==='overall'?'All agents':view.label)+' · '+n0(view.counts.reduce((total,count)=>total+count,0))+' agents'
    +(hasCohorts?'':' · No '+type+' cohort is available for these results.')};
}
const AGENT_DISTRIBUTION_UNAVAILABLE='No eligible results could be linked to an agent in this analysis.';
function gHistogram(R,evidence=false){
  var H=R.insights&&R.insights.agent_histogram;
  if(!H){
    if(!R.report_panels?.includes("distribution"))return '';
    return evidence?'<h3>Agent distribution evidence</h3>'+chartAppliedScope({},R)+'<p>'+esc(AGENT_DISTRIBUTION_UNAVAILABLE)+'</p>'
      :gSlideTakeaway(AGENT_DISTRIBUTION_UNAVAILABLE);
  }
  var state=observedState(R),overall=H.views[0],view=histogramView(R,state);
  var cohort=view!==overall;
  var bins=view.counts.length,target=xHasTarget(R),low=H.edges[0],high=H.edges[bins];
  var W=720,L=58,T=20,P=640,B=168;
  var direction=R.analysis_setup?.direction||R.metric?.direction;
  var lowerBetter=direction==='lower_is_better',higherBetter=direction==='higher_is_better';
  const assessment=R.target_assessment;
  const applicableRange=assessment?.status==='published'&&assessment.overall?.classified?assessment.overall.specification:null;
  const specification=showSpecifications(state,'histogram')?applicableRange:null;
  const limits=[[applicableRange?.lower,'Lower limit'],[applicableRange?.upper,'Upper limit']].filter(([value])=>Number.isFinite(value));
  const visibleLimits=specification?limits:[];
  var type=histogramType(state),typeLabel=type==='decile'?'Decile':'Quartile';
  var cuts=lowerBetter||higherBetter?[...new Set(H[type+'_cuts']||[])].filter(cut=>cut>low&&cut<high):[];
  var legend=[["hist-actual",cohort?view.label:'All agents'],["median","Overall agent median: "+chartNumber(H.median)+' '+durationUnitSymbol()]];
  if(cohort)legend.push(["hist-overall","All agents"]);
  if(cuts.length)legend.push(["hist-cut",typeLabel+' cut lines']);
  if(target!==null)legend.push(["target","Target: "+chartNumber(target)+' '+durationUnitSymbol()]);
  visibleLimits.forEach(([value,label])=>legend.push(['hist-limit',label+' '+fcValue(value)]));
  var peak=Math.max(...overall.counts),step=Math.max(1,Math.ceil(peak/5)),top=Math.max(step,step*Math.ceil(peak/step));
  var spacing=(high-low)/bins||1;
  function label(v){return esc(chartRangeValue(v,spacing));}
  function y(n){return B-(B-T)*n/top;}
  function x(value){return low===high?L+P/2:L+P*(value-low)/(high-low);}
  var description=(cohort?view.label:'All agents')+' counts by '+ml();
  var graph='<svg class="g-chart" viewBox="0 0 '+W+' 258" role="group" aria-label="'+esc(description)+'">';
  for(var n=0;n<=top;n+=step)graph+='<line class="gc-grid" x1="'+L+'" x2="'+(L+P)+'" y1="'+y(n)+'" y2="'+y(n)+'"/><text x="'+(L-8)+'" y="'+(y(n)+4)+'" text-anchor="end">'+n0(n)+'</text>';
  graph+='<text x="'+L+'" y="10">Agents</text>';
  var rows=overall.counts.map(function(count,i){
    var lower=label(H.edges[i]),upper=label(H.edges[i+1]);
    var range=lower===upper?lower:lower+' to '+upper;
    var width=H.edges[i]===H.edges[i+1]?16:x(H.edges[i+1])-x(H.edges[i]);
    var left=H.edges[i]===H.edges[i+1]?x(H.edges[i])-width/2:x(H.edges[i]);
    var gap=Math.min(1,width/4);
    var exactLow=H.edges[i]/durationFactor(),exactHigh=H.edges[i+1]/durationFactor();
    var exact=exactLow===exactHigh?String(exactLow):exactLow+' to '+exactHigh+(i===bins-1?' (upper edge included)':' (upper edge excluded)');
    const selected=view.counts[i];
    var detail=exact+' · '+durationUnitSymbol()+' · '+(cohort?view.label:'All agents')+' · '+n0(selected)+' agents';
    if(cohort)detail+=' · All agents: '+n0(count);
    graph+='<rect role="img" tabindex="0"'+readingDetailAttributes(detail)+' class="g-hist-bar'+(cohort?' g-hist-cohort':'')+'" x="'+(left+gap)+'" y="'+y(selected)+'" width="'+(width-2*gap)+'" height="'+(B-y(selected))+'"/>';
    return '<tr><th scope="row">'+(evidence?esc(exact):range)+'</th><td>'+n0(count)+'</td>'+(cohort?'<td>'+n0(view.counts[i])+'</td>':'')+'</tr>';
  }).join("");
  if(cohort){
    const start=low===high?x(low)-8:L,end=low===high?x(high)+8:L+P;
    const outline=overall.counts.map((count,i)=>' V'+y(count)+' H'+(low===high?end:x(H.edges[i+1]))).join('');
    graph+='<path class="g-hist-overall" aria-hidden="true" d="M'+start+' '+B+outline+' V'+B+'"/>';
  }
  function reference(kind,value){
    return '<line class="g-hist-'+kind+'" x1="'+x(value)+'" x2="'+x(value)+'" y1="'+T+'" y2="'+B+'"/>';
  }
  graph+=cuts.map(cut=>'<g data-hist-cut="'+cut+'"><title>'+esc(typeLabel+' cut '+fcValue(cut))+'</title>'+reference('cut',cut)+'</g>').join('');
  graph+=reference('median',H.median);
  graph+=visibleLimits.filter(([value])=>value>=low&&value<=high).map(([value])=>reference('limit',value)).join('');
  if(target!==null){
    if(target>=low&&target<=high)graph+=reference('target',target);
    else{
      var side=target<low?-1:1,edge=side<0?L:L+P,ay=T+8;
      graph+='<g class="g-hist-target" aria-label="'+esc('Target '+fcValue(target)+' lies '+(side<0?'below':'above')+' the displayed range')+'"><title>'+esc('Target '+fcValue(target))+'</title>'
        +'<path class="g-hist-target-arrow" style="stroke-dasharray:none" d="M '+(edge-10*side)+' '+ay+' H '+(edge+8*side)
        +' m '+(-5*side)+' -5 l '+(5*side)+' 5 l '+(-5*side)+' 5"/></g>';
    }
  }
  var tickLabel=chartTickFormatter(durationFactor(),spacing);
  var ticks=low===high?[low]:H.edges.filter((_,i)=>i%2===0||i===bins);
  graph+='<path d="M'+L+' '+T+' V'+B+' H'+(L+P)+'" stroke="var(--slate-400)" fill="none"/>';
  ticks.forEach(function(v){
    graph+='<path d="M'+x(v)+' '+B+' v4" stroke="var(--slate-400)"/><text x="'+x(v)+'" y="'+(B+18)+'" text-anchor="middle">'+esc(tickLabel(v))+'</text>';
  });
  const directionLabel=lowerBetter?'Lower values are favorable':higherBetter?'Higher values are favorable':'Metric scale';
  const center=219, rule=assessment?.periods?.[0]?.target_rule||(lowerBetter?'at_or_below':'at_or_above');
  const directional=Number.isFinite(target)&&['at_or_below','at_or_above'].includes(rule)&&(lowerBetter||higherBetter);
  const clamp=value=>Math.min(high,Math.max(low,value));
  const {start,end,inside,tails}=businessScaleBands({target:directional?target:null,rule,
    lower:Number.isFinite(specification?.lower)?clamp(specification.lower):null,
    upper:Number.isFinite(specification?.upper)?clamp(specification.upper):null},low,high);
  const left=x(start),right=x(end),head=Math.min(15,(right-left)/2);
  const vertices=scaleArrowVertices(left,right,head,head,center,9.5,14.5);
  const paint=(points,fill)=>'<polygon fill="'+fill+'" points="'+points.map(([y,x])=>x+','+y).join(' ')+'"/>';
  const tailPaths=tails.map(({from,to,color})=>'<path class="g-hist-scale-tail" d="M'+(x(from)-(from===end?head:0))+' '+center+' H'+(x(to)+(to===start?head:0))+'" stroke="'+color+'" stroke-width="12"/>').join('');
  const exactLimit=visibleLimits.some(([value])=>value===start&&value===end)?'<path class="g-hist-limit" d="M'+left+' '+(center-10)+' v20"/>':'';
  const relative=target===null&&!visibleLimits.length&&low<high&&(lowerBetter||higherBetter);
  const segments=relative?(lowerBetter?[['emerald',90],['emerald',60],['emerald',30],['coral',30],['coral',60],['coral',90]]:
    [['coral',90],['coral',60],['coral',30],['emerald',30],['emerald',60],['emerald',90]])
    .map(([hue,weight],i)=>({from:i===0?low:low+(high-low)*i/6,to:i===5?high:low+(high-low)*(i+1)/6,color:dailyTargetScaleColor(hue,weight)})):inside;
  if(relative)legend.push(['hist-relative','Relative scale across observed results','<i class="g-legend-mark g-legend-hist-relative'+(higherBetter?' is-higher':'')+'" aria-hidden="true"></i>']);
  const outside=low!==high&&visibleLimits.length&&!segments.length&&!exactLimit;
  const scale=low===high||outside?paint(scaleArrowVertices(L,L+P,15,15,center,9.5,14.5),outside?dailyTargetScaleColor('coral',30):'var(--slate-400)')
    :tailPaths+(segments.length?segments.map(band=>paint(scaleBandPolygon(vertices,x(band.from),x(band.to),1),band.color)).join(''):exactLimit);
  graph+='<text x="'+(L+P/2)+'" y="'+(B+35)+'" text-anchor="middle">'+esc(ML())+'</text>'
    +'<g class="g-hist-scale" role="img" aria-label="'+directionLabel+'">'+scale+'</g>'
    +(directionLabel==='Metric scale'?'':'<text x="'+(lowerBetter?L:L+P)+'" y="248" text-anchor="'+(lowerBetter?'start':'end')+'">'+directionLabel+'</text>')+'</svg>';
  var values='<div class="scroll" tabindex="0" aria-label="Histogram counts"><table><thead><tr><th scope="col">'+esc(ML()+' ('+durationUnitSymbol()+')')+'</th><th scope="col">All agents</th>'+(cohort?'<th scope="col">'+esc(view.label)+'</th>':'')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
  var selection={agentGroup:cohort?view.label:null};
  var scope=evidence?chartScopeTitle(R,'Agent histogram',selection):presentationScopeTitle(R,selection);
  if(evidence)return '<h3>Agent distribution evidence</h3>'+scope
    +'<p>Each agent contributes one pooled '+esc(ml())+' value.'
    +(lowerBetter||higherBetter?' Quartile and decile filters start with the strongest performers and require at least '+n0(H.cohort_floor)+' eligible observations per agent. Cohorts with fewer than two agents are omitted.':'')+'</p>'
    +(cuts.length?'<p>'+typeLabel+' cuts shown ('+esc(durationUnitSymbol())+') · '+cuts.map(cut=>esc(String(cut/durationFactor()))).join(', ')+'</p>':'')
    +'<p>A range includes its lower edge. The upper edge belongs to the next range, except that the final range includes its upper edge.</p>'+values;
  var most=Math.max(...view.counts),topBins=view.counts.reduce((indices,count,index)=>{
    if(count===most)indices.push(index);
    return indices;
  },[]);
  var total=view.counts.reduce((sum,count)=>sum+count,0);
  var leadingRanges=topBins.map(index=>chartRangeValue(H.edges[index],spacing)+'–'+chartRangeValue(H.edges[index+1],spacing));
  var population=cohort?view.label:'the overall distribution';
  var takeaway='In '+population+', '+n0(most)+' of '+n0(total)+' agents fell in each of the '+n0(topBins.length)+' most populated ranges.';
  var facts='<h4>Facts</h4><p>'+n0(total)+' eligible agents. '+(topBins.length>1?'Tied ranges: '+esc(leadingRanges.join(', ')+' '+durationUnitSymbol())+'.':'')+'</p>';
  if(low===high){
    takeaway='All '+n0(total)+' agents'+(cohort?' in '+view.label:'')+' recorded '+fcValue(low)+'.';
  }else if(topBins.length===1){
    var topBin=topBins[0],lower=H.edges[topBin],upper=H.edges[topBin+1];
    var range=chartRangeValue(lower,spacing)+'–'+chartRangeValue(upper,spacing)+' '+durationUnitSymbol();
    takeaway='In '+population+', '+n0(most)+' of '+n0(total)+' agents fell in the most populated range, '+range+'.';
  }
  if(target!==null)facts+='<p>'+esc('The overall agent median was '+fcValue(H.median)+', against a target of '+fcValue(target)+'.')+'</p>';
  if(limits.length){
    const insideLimits=limits.every(([value,label])=>label==='Lower limit'?H.median>=value:H.median<=value);
    facts+='<p>'+esc('The overall agent median of '+fcValue(H.median)+' was '+(insideLimits?'within':'outside')+' specification. '
      +limits.map(([value,label])=>label+' '+fcValue(value)).join(' · ')+'.')+'</p>';
  }
  const populated=view.counts.flatMap((count,index)=>count>0?[index]:[]);
  const tail=lowerBetter?populated.at(-1):higherBetter?populated[0]:undefined;
  if(tail!==undefined&&!topBins.includes(tail)){
    const range=chartRangeValue(H.edges[tail],spacing)+'–'+chartRangeValue(H.edges[tail+1],spacing)+' '+durationUnitSymbol();
    facts+='<p>'+esc('At the less favorable end, '+n0(view.counts[tail])+' agents recorded '+range+'.')+'</p>'
      +'<h4>Next Steps</h4><p>Check whether agents at the less favorable end handled a different mix of contacts from agents in the most populated ranges.</p>';
  }
  return '<section id="g-observed-histogram" class="g-chart-container-box g-observed-comparison" aria-labelledby="g-observed-histogram-title"><h3 id="g-observed-histogram-title">'+esc(ML()+' by agent')+'</h3>'
    +scope
    +'<div class="g-observed-filters">'+reportChartControls("histogram",state,true,false,state.histogramView!=="table"&&limits.length>0)+'</div>'
    +gSlideResult(gSlideTakeaway(takeaway,facts,{labels:[population]}),state.histogramView==="table"?values:'<figure class="g-insights-plot-frame g-histogram-legend">'+chartLegend(legend)+graph+'</figure>')
    +'<button type="button" id="g-histogram-evidence-link" class="g-linkbtn" data-chapter="g-histogram-evidence">See histogram counts in Evidence</button></section>';
}
function redrawObservedChart(id,html){
  var chart=document.getElementById(id);
  var modal=S.modal?.chartMode==="focus"?S.modal:null;
  var slide=(modal?.card===chart?modal.placeholder:chart).closest(".g-question-slide");
  var toolbar=(modal?.card===chart?modal.toolbar:null)||slide?.querySelector(".g-slide-toolbar");
  var active=document.activeElement;
  var focused=chart.contains(active)||toolbar?.contains(active)?active.id:null;
  var toolbarGuide=modal?.card===chart&&modal.guide?.parentElement===toolbar?modal.guide:null;
  if(id==="g-observed-comparison"){
    const state=observedState(xR());
    if(!state.resetGroupScroll)groupScrollPosition(chart);
    delete state.resetGroupScroll;
  }
  var collapsed=[...chart.querySelectorAll('details[id]:not([open])')].map(function(detail){return detail.id;});
  if(resetPointInspection(chart))closeReadingDetail();
  chart.outerHTML=html;
  var replacement=document.getElementById(id);
  if(toolbar&&replacement.querySelector('[data-observed-chart],[data-chart-view],[data-chart-expand]')){
    collectSlideControls(replacement,toolbar);
    if(toolbarGuide)toolbar.append(toolbarGuide);
  }
  if(modal?.card===chart){
    modal.card=replacement;
    var movementTitle=replacement.querySelector('#g-component-movement-title');
    if(movementTitle)document.getElementById('g-modal-h').textContent=movementTitle.textContent;
    syncTakeawayEvidence(slide,replacement);
    retainFocusedTakeaway(modal);
  }else if(slide){
    syncSlideTitle(slide);
    syncTakeawayEvidence(slide);
  }
  collapsed.forEach(function(id){var detail=document.getElementById(id);if(detail)detail.open=false;});
  if(focused){
    const previous=document.getElementById(focused);
    const fallback=toolbar?.querySelector('[data-chart-view]')||toolbar?.querySelector('[data-chart-explore]');
    (previous&&!previous.disabled?previous:fallback)?.focus({preventScroll:true});
  }
  if(id==="g-observed-comparison")restoreGroupScroll(replacement);
  gRefreshGuide();
  sizeChartTables();
}
function redrawDailyPlot(plot,R){
  drawDailyPlot(plot,plot.hasAttribute('data-historical-daily')?baselineDailyResult(R):dailyEventSelection(R,observedState(R)));
}
const dailyAhtPlotObserver=new ResizeObserver(entries=>{
  const R=xR();
  if(R)for(const entry of entries)redrawDailyPlot(entry.target,R);
});
let observedDailyAhtPlots=new Set();
function sizeChartTables(){
  document.querySelectorAll('#g-requirements-panel .g-requirement-labels').forEach(placeRequirementLabels);
  for(const frame of document.querySelectorAll('.dt-comparison-frame')){
    if(!frame.offsetWidth)continue;
    const short=new Set();
    for(const row of frame.querySelectorAll('.dt-comparison-row')){
      const callout=row.querySelector('.dt-gap-callout'), label=row.querySelector('.dt-gap-label');
      if(!label)continue;
      const mean=parseFloat(row.style.getPropertyValue('--gap-mean'))/100*callout.clientWidth;
      label.style.left=Math.max(0,Math.min(callout.clientWidth-label.offsetWidth,mean-label.offsetWidth/2))+'px';
      const segment=row.querySelector('.dt-gap-segment');
      if(segment&&getComputedStyle(segment.lastElementChild).display!=='none')short.add(segment.dataset.gapSide);
    }
    for(const item of frame.querySelectorAll('[data-short-key]'))item.hidden=!short.has(item.dataset.shortKey);
  }
  var plot=document.querySelector('.g-stability-plot');
  if(plot!==observedStabilityPlot){
    stabilityPlotObserver.disconnect();
    observedStabilityPlot=plot;
    if(plot)stabilityPlotObserver.observe(plot);
  }
  if(plot)layoutStabilityPlot(plot);
  const dailyPlots=new Set(document.querySelectorAll('.g-daily-aht .dt-plot'));
  for(const plot of observedDailyAhtPlots)if(!dailyPlots.has(plot))dailyAhtPlotObserver.unobserve(plot);
  for(const plot of dailyPlots){
    if(!observedDailyAhtPlots.has(plot))dailyAhtPlotObserver.observe(plot);
    if(xR())redrawDailyPlot(plot,xR());
  }
  observedDailyAhtPlots=dailyPlots;
  const dial=document.querySelector('#guide-g-slide-daily:popover-open .g-historical-guide-dial');
  if(dial&&xR())dial.outerHTML=historicalGuideDial(xR());
  var expanded=document.querySelector(".g-trend-focus .g-modal-scroll-pane");
  var root=document.getElementById("g-report-presentation");
  if(root&&!root.hidden||expanded){
    for(var pane of document.querySelectorAll('#g-report-presentation .g-slide-content .scroll:not(.g-historical-table):has(>table), .g-trend-focus :is(.g-daily-event-table,.g-relationship-values)')){
      var rows=pane.querySelector(':scope > table').tBodies[0]?.rows;
      if(!rows||rows.length<=7||!pane.getClientRects().length)continue;
      var last=rows[6].getBoundingClientRect(),bounds=pane.getBoundingClientRect(),zoom=pane.currentCSSZoom||1;
      var scrollbar=Math.max(0,pane.offsetHeight-pane.clientHeight);
      pane.style.setProperty('--table-preview-height',Math.ceil((last.bottom-bounds.top)/zoom+pane.scrollTop+scrollbar)+'px');
      pane.classList.add('g-table-preview');
    }
  }
  if(expanded)expanded.style.setProperty("--chart-table-space",Math.max(120,expanded.clientHeight-180)+"px");
}
document.addEventListener("toggle",function(e){
  if(e.target.matches?.("#g-report-presentation details[open]"))sizeChartTables();
},true);
function agentHeatmapSelection(R,state){
  var map=R.agent_heatmap;
  if(!map?.groupings.length)return null;
  var group=map.groupings.find(item=>item.id===state.agentHeatmapGroup)||map.groupings[0];
  var set=state.agentHeatmapMeasures||'components';
  var columns=map.columns.filter(column=>column.kind==='selected'||column.kind===(set==='peers'?'peer':'component'));
  return {map,group,set,columns};
}
function agentHeatmapFilterFields(R,state){
  var {map,group,set}=agentHeatmapSelection(R,state);
  return observedSelect('g-agent-heatmap-group','Group by',map.groupings.map(item=>[item.id,item.label]),group.id)
    +observedSelect('g-agent-heatmap-measures','Measures',[["components","KPI and components"],["peers","KPI and other measures"]],set);
}
function agentHeatmapPreview(R,state){
  var {group,columns}=agentHeatmapSelection(R,state);
  return {valid:true,text:group.label+' · '+n0(group.rows.length)+' rows · '+n0(columns.length)+' measures'};
}
function gAgentHeatmap(R,evidence=false,complete=false){
  var state=observedState(R),selection=agentHeatmapSelection(R,state);
  if(!selection)return '';
  var {map,group,set,columns}=selection,page=state.agentHeatmapPage||1,pageSize=25,shaded=!evidence&&state.agentHeatmapView!=="table";
  var pages=Array.from({length:Math.ceil(group.rows.length/pageSize)},(_,i)=>[String(i+1),String(i+1)]);
  var first=(page-1)*pageSize,rows=group.rows.slice(first,first+pageSize);
  var ranges=new Map(columns.map(column=>{
    var low=Infinity,high=-Infinity;
    for(var row of group.rows){
      var value=row.cells[column.id]?.value;
      if(Number.isFinite(value)){low=Math.min(low,value);high=Math.max(high,value);}
    }
    return [column.id,[low,high]];
  }));
  function tint(id,value){
    var [low,high]=ranges.get(id);
    if(low===high)return '';
    var scale=Math.max(Math.abs(low),Math.abs(high))||1;
    var span=high/scale-low/scale;
    if(!Number.isFinite(span)||span<=0)return '';
    var weight=Math.round((value/scale-low/scale)/span*46);
    return ' style="--heat-color:color-mix(in srgb,var(--aegean-600) '+weight+'%,var(--surface))"';
  }
  function unit(column){
    if(column.unit==='seconds'&&metricKind()==='seconds')return durationUnitSymbol();
    return {seconds:'sec',points:'pts',percent:'%',fraction:'0–1 score',rating:'rating'}[column.unit];
  }
  function source(column){
    var dataset=(gReportDatasets(R)||[]).find(item=>item.code===column.source);
    return column.source+(dataset?.file?' · '+dataset.file:'');
  }
  var header=columns.map(column=>{
    var coverage=group.coverage[column.id]||0,total=map.totals[column.id]||0;
    return '<th scope="col" title="'+esc(evidence?source(column):column.label+' ('+unit(column)+')')+'">'+esc(column.label)
      +(shaded&&columns.length===1?'':'<small>'+esc(unit(column)+(evidence?' · '+column.source:''))+'</small>')
      +(coverage<total?'<small>'+n0(coverage)+' of '+n0(total)+' attributed</small>':'')+'</th>';
  }).join('');
  function tableRows(items){return items.map(row=>'<tr><th scope="row">'+esc(row.group)+'</th>'+columns.map(column=>{
    var cell=row.cells[column.id];
    if(!cell)return '<td class="g-hourly-missing"><span aria-label="No eligible observations">—</span></td>';
    if(cell.value===null)return '<td title="The pooled total exceeds the supported numeric range.">Unavailable<small>n = '+n0(cell.count)+'</small></td>';
    var value=column.unit==='seconds'&&metricKind()==='seconds'?cell.value/durationFactor():cell.value;
    var exact=String(value)+' '+unit(column)+' · '+n0(cell.count)+' observations'+(evidence?' · '+source(column):'');
    return '<td'+(shaded?tint(column.id,cell.value):'')+' title="'+esc(exact)+'" aria-label="'+esc(exact)+'">'
      +esc(shaded?chartNumber(value,1):componentStat(value))+'<small>n = '+n0(cell.count)+'</small></td>';
  }).join('')+'</tr>').join('');}
  var scope=evidence?chartScopeTitle(R,'Heatmap by '+group.label):presentationScopeTitle(R,{agentGroup:group.label});
  function table(items,label){return '<div class="scroll" tabindex="0" aria-label="'+label+'"><table class="g-agent-heatmap-grid'+(shaded?' g-hourly-grid':'')+'"><caption>'+esc(group.label)+' results and eligible observation counts</caption>'
    +'<thead><tr><th scope="col">'+esc(group.label)+'</th>'+header+'</tr></thead><tbody>'+tableRows(items)+'</tbody></table></div>';}
  if(complete)return table(group.rows,'Complete agent and group values');
  var completeControl=evidence&&pages.length>1?'<details data-complete-agent-results><summary>Show all '+n0(group.rows.length)+' results for this grouping</summary></details>':'';
  if(evidence)return '<h3>Agent and group Evidence</h3>'+scope
    +'<p>Survey and audit component counts reflect the eligible records in each source. A dash marks no eligible observations.</p>'
    +table(rows,'Agent and group values')+completeControl;
  var takeaway=gSlideTakeaway(group.label+' results include '+n0(group.rows.length)+' rows and '+n0(columns.length)+' measures.',
    shaded?gTakeawayMeaning('Stronger blue marks higher values within each measure. The scale stays the same across pages.'):'',{labels:[group.label]});
  return '<section id="g-agent-heatmap" class="g-chart-container-box" aria-labelledby="g-agent-heatmap-title"><h3 id="g-agent-heatmap-title">Performance by agent and group</h3>'
    +scope+'<div class="g-agent-heatmap-controls"><div class="g-observed-filters">'+reportChartControls("agents",state)
    +(pages.length>1?observedSelect('g-agent-heatmap-page','Page',pages,String(page)):'')+'</div>'
    +'</div>'+gSlideResult(takeaway,shaded?'<figure class="g-insights-plot-frame"><span class="g-agent-heatmap-key" aria-hidden="true"></span>'
      +table(rows,'Agent and group values')+'</figure>':table(rows,'Agent and group values'))+'</section>';
}
document.addEventListener("toggle",function(event){
  var details=event.target;
  if(details.open&&details.hasAttribute("data-complete-agent-results")&&details.children.length===1){
    details.insertAdjacentHTML("beforeend",gAgentHeatmap(xR(),true,true));
  }
},true);
document.addEventListener("change",function(e){
  var t=e.target;if(t.dataset.observedChart===undefined)return;
  var R=xR(),state=observedState(R),id=t.id;
  if(id==="g-component-choice"){
    selectComponentRelationship(R,t.value);
  }
  else if(id==="g-metric-choice"){
    selectMetricRelationship(R,t.value);
  }
  else if(id==="g-cart-path"){
    selectCartPath(R,t.value);
  }
  else if(id==="g-agent-heatmap-page"){
    state.agentHeatmapPage=Number(t.value);
    redrawObservedChart("g-agent-heatmap",gAgentHeatmap(R));
    updateChartEvidence("agents",R);
  }
  else if(id==="g-cohort-kind"){
    state.cohortKind=t.value;
    redrawObservedChart("g-cohorts-panel",insCohorts(R.insights,R));
  }
  else if(id==="g-direct-gap-dimension"||id==="g-direct-gap-pair"){
    if(id==="g-direct-gap-dimension"){
      state.directGapDimension=t.value;
      delete state.directGapPair;
    }else state.directGapPair=t.value;
    redrawObservedChart("g-direct-gap-panel",directGapPanel(R));
  }
  else return;
  document.getElementById(id).focus({preventScroll:true});
});
function fcValue(v){return durationNumber(v,false)+' '+durationUnitSymbol();}
function fcHasTarget(F){return F.forecast.some(week=>Number.isFinite(week.target));}
function fcTrajectory(F){
  var weeks=F.forecast,first=weeks[0],last=weeks.at(-1);
  var flat=weeks.every(week=>week.value===first.value);
  var rising=weeks.every((week,i)=>!i||week.value>=weeks[i-1].value);
  var falling=weeks.every((week,i)=>!i||week.value<=weeks[i-1].value);
  var shape=flat?'stays flat':rising?'rises':falling?'falls':'changes direction';
  return 'The conditional projection '+shape+' from '+fcValue(first.value)+' in the week of '+first.start
    +' to '+fcValue(last.value)+' in the week of '+last.start+'.';
}
function fcChart(F,showLabels=true){
  var lastTarget=F.forecast.findLastIndex(week=>Number.isFinite(week.target));
  var target=F.forecast[lastTarget]?.target;
  var hist=F.history.map(function(w){return {s:w.start,v:w.value};}),fut=F.forecast.map(function(w){return {s:w.start,v:w.value};}),all=hist.concat(fut),W=640,H=270,L=100,T=22,B=34,Rr=horizontalTargetGutter(showLabels?target:null);
  var vals=all.map(function(p){return p.v;}).filter(Number.isFinite).concat(F.forecast.map(week=>week.target).filter(Number.isFinite));
  var lo=Math.min.apply(null,vals),hi=Math.max.apply(null,vals),pad=(hi-lo||1)*0.08;lo-=pad;hi+=pad;
  if(!Number.isFinite(hi-lo)||hi<=lo)return '<p>The projection chart cannot display this value range. Use Projected weeks or Observed history to inspect the values.</p>';
  var x=function(i){return L+(W-L-Rr)*i/Math.max(all.length-1,1);},y=function(v){return T+(H-T-B)*(1-(v-lo)/(hi-lo));};
  var line=function(a,off){return a.map(function(p,i){return x(i+off).toFixed(1)+','+y(p.v).toFixed(1);}).join(' ');};
  var joined=[hist[hist.length-1],...fut];
  var split=(x(hist.length-1)+x(hist.length))/2;
  var step=x(1)-x(0);
  var tgt=F.forecast.map((week,i)=>{
    if(!Number.isFinite(week.target))return '';
    var mark=x(hist.length+i),level=y(week.target);
    return '<line role="img" tabindex="0"'+readingDetailAttributes(week.start+' · Target '+fcValue(week.target))
      +' class="gc-target" x1="'+(mark-step/2)+'" x2="'+Math.min(W-Rr,mark+step/2)+'" y1="'+level+'" y2="'+level+'"/>';
  }).join('');
  var legend=[["observed","Observed weekly "+ml()],["projected","13-week conditional projection",
    tracePointKey('<i class="dt-dot g-projected-point-key"></i>','g-projected-trace-key')]];
  if(fcHasTarget(F))legend.push(["target","Applicable target"]);
  const firstObserved=hist.findIndex(week=>Number.isFinite(week.v));
  const observedPoints=hist.map((week,i)=>Number.isFinite(week.v)?'<circle role="img" fill="var(--aegean-500)" r="2.5" data-projection-observed'
    +' tabindex="'+(i===firstObserved?'0':'-1')+'"'+readingDetailAttributes(week.s+' · Observed '+fcValue(week.v))
    +' cx="'+x(i)+'" cy="'+y(week.v)+'"/>':'').join('');
  const rail=scaleArrowVertices(T,H-B,15,15,39,9.5,14.5).map(point=>point.join(',')).join(' ');
  return '<figure class="g-insights-plot-frame">'+chartLegend(legend)+'<svg class="fc-chart" viewBox="0 0 '+W+' '+H+'" role="group" aria-label="Weekly '+ml()+' with the 13-week conditional projection" style="width:100%;height:auto">'
   +'<rect x="'+split.toFixed(1)+'" y="'+T+'" width="'+(W-Rr-split).toFixed(1)+'" height="'+(H-B-T)+'" fill="var(--slate-200)" fill-opacity=".35"/>'
   +runValueGrid(lo,hi,y,L,W-Rr)+tgt+'<path class="g-run-axis" d="M'+L+' '+T+'V'+(H-B)+'H'+(W-Rr)+'"/>'
   +'<polygon class="g-forecast-scale" fill="var(--slate-400)" points="'+rail+'"/>'
   +'<text class="g-run-tick" transform="translate(14 '+((H-B+T)/2)+') rotate(-90)" text-anchor="middle">'+esc(ML())+'</text>'
   +(showLabels&&lastTarget>=0?horizontalTargetTag(target,Math.min(W-Rr,x(hist.length+lastTarget)+step/2),y(target),W-Rr):'')
   +'<line class="g-forecast-boundary" x1="'+split.toFixed(1)+'" x2="'+split.toFixed(1)+'" y1="'+T+'" y2="'+(H-B)+'" stroke="currentColor" opacity=".3"/>'
   +'<polyline class="g-run-trace" points="'+line(hist,0)+'"/>'
   +observedPoints
   +'<polyline fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="6 4" points="'+line(joined,hist.length-1)+'"/>'
   +'<text x="'+split+'" y="'+(T+10)+'" text-anchor="end" font-size="10">Observed · </text>'
   +'<text x="'+split+'" y="'+(T+10)+'" font-size="10">Projected</text>'
   +[0,fut.length-1].map(i=>'<circle role="img" tabindex="0"'+readingDetailAttributes(fut[i].s+' · Projected '+fcValue(fut[i].v))
     +' class="gc-pt" cx="'+x(hist.length+i)+'" cy="'+y(fut[i].v)+'" r="3"/>').join('')
   +(showLabels?[0,fut.length-1].map(i=>{
     const mark=x(hist.length+i),level=y(fut[i].v),end=i===fut.length-1;
     return '<text class="g-forecast-endpoint" x="'+(mark+(end?-8:8))+'" y="'+Math.max(T+24,level-8)+'" text-anchor="'+(end?'end':'start')+'">'+esc(chartNumber(fut[i].v))+'</text>';
   }).join(''):'')+runDateTick(L,H-B,'Week of '+all[0].s,'start')+runDateTick(W-Rr,H-B,'Week of '+all[all.length-1].s,'end')+'</svg></figure>';
}
function fcCallout(F){
  var assessed=F.forecast.filter(week=>typeof week.target_met==='boolean');
  if(!assessed.length)return 'No account target applies across any complete projected week.';
  var passed=assessed.filter(week=>week.target_met).length;
  var changes=F.forecast.flatMap((week,i)=>{
    var previous=F.forecast[i-1];
    if(!previous||typeof previous.target_met!=='boolean'||typeof week.target_met!=='boolean'||week.target_met===previous.target_met)return [];
    return [week.start+': '+(week.target_met?'meets':'misses')+' '+fcValue(week.target)];
  });
  var reference=Number.isFinite(F.target)?' '+fcValue(F.target):' applicable';
  return n0(passed)+' of '+n0(assessed.length)+' projected weeks with a target meet the'+reference+' target.'
    +(changes.length?' The projected comparison changes in these weeks ('+changes.join(', ')+').':'')
    +(assessed.length<F.forecast.length?' The other projected weeks have no full-week target comparison.':'');
}
function gCh2(R){
  var F=R&&R.forecast;
  var question="What does the conditional forecast show?";
  if(!F||F.status!=='published'){
    var reason=F?.reason?gQuestionSlide("g-slide-projection",question,gSlideTakeaway(F.reason)):'';
    return gArt("chapter-ahead",3,"What's Ahead","Conditional projection unavailable for this selection.",reason,xb("What's ahead","na"));
  }
  return gArt("chapter-ahead",3,"What's Ahead","If the recent pattern continues, this is where "+ml()+" is headed over the next 13 weeks.",
    gQuestionSlide("g-slide-projection",question,projectionPanel(R)),xb("What's ahead","calc"));
}
function projectionPanel(R){
  var F=R.forecast,state=observedState(R),mode=reportViews("projection",state).current[0];
  var flat=F.forecast.every(week=>week.value===F.forecast[0].value);
  var explanation=flat?({"Last value":"The selected method carries the latest observed weekly result forward.",
    "Simple smoothing":"The selected method carries its smoothed weekly level forward."})[F.model.label]:null;
  var takeaway=gSlideTakeaway(fcTrajectory(F),'<h4>Facts</h4>'
    +'<p id="g-forecast-target">'+esc(fcCallout(F))+'</p>'+(explanation?gTakeawayMeaning(explanation):'')
    +'<p>Typical error was '+esc(insDifferenceSize(F.model.mad))+' in one-week tests. The full 13-week path has no separate validation.</p>'
    +projectionScaleSummary(F)+'<p>Prediction ranges and the chance of reaching the target are unavailable.</p>'
    +'<h4>Next step</h4><p>When the next complete week closes, compare its actual result with that week’s projection and any applicable target.</p>',{id:'g-forecast-first',labels:[F.model.label]});
  var title={chart:'Weekly '+ml()+' and the next 13 weeks',forecast:'Projected weekly '+ml(),history:'Observed weekly '+ml()}[mode];
  var visual='<div class="g-observed-filters">'+reportChartControls("projection",state,true,mode==='chart'&&fcHasTarget(F))+'</div>'
   +'<h4 id="g-forecast-trend" data-slide-content-title>'+esc(title)+'</h4>'
   +(mode==="chart"?fcChart(F,chartLabelsShown(state,'projection')):forecastValuesTable(F,mode==="history"));
  return '<section id="g-projection-panel" class="g-chart-container-box" aria-labelledby="g-forecast-trend">'+gSlideResult(takeaway,visual)
   +'<button type="button" class="g-linkbtn" data-chapter="g-evidence-projection">See how the forecast was built in Evidence</button></section>';
}
function projectionScaleNote(value){
  const scoring=metricScoring(), kind=metricKind();
  const limits=kind==='percent'?[0,100]:kind==='points'?[scoring?.scale_start,scoring?.scale_end]:[];
  const [lower,upper]=limits;
  if(value<lower)return 'Conditional extrapolation below the '+fcValue(lower)+' scale limit.';
  if(value>upper)return 'Conditional extrapolation above the '+fcValue(upper)+' scale limit.';
  return '';
}
function projectionScaleSummary(F){
  const notes=[...new Set(F.forecast.map(week=>projectionScaleNote(week.value)).filter(Boolean))];
  return notes.length?'<p class="muted">'+esc(notes.join(' '))+'</p>':'';
}
function forecastValuesTable(F,history=false){
  var label=history?"Observed":"Projected";
  var requirements=!history&&fcHasTarget(F);
  var notes=!history&&F.forecast.some(w=>projectionScaleNote(w.value));
  var exact=value=>relationshipReading(value/durationFactor(),21)+' '+durationUnitSymbol();
  function comparison(week){
    if(typeof week.target_met!=='boolean')return 'Unavailable';
    var verdict=week.target_met?'Meets target':'Misses target';
    if(week.value!==week.target&&fcValue(week.value)===fcValue(week.target)){
      verdict+=' · '+insDifferenceSize(week.value-week.target)+(week.value>week.target?' above':' below');
    }
    return esc(verdict);
  }
  return '<div class="scroll" tabindex="0" aria-label="'+label+' weekly values"><table><thead><tr><th scope="col">Week of</th><th scope="col" class="n">'+label+' ('+durationUnitSymbol()+')</th>'
    +(requirements?'<th scope="col">Applicable target</th><th scope="col">Projected comparison</th>':'')+(notes?'<th scope="col">Scale note</th>':'')+'</tr></thead><tbody>'
    +(history?F.history:F.forecast).map(w=>'<tr><th scope="row">'+esc(w.start)+'</th><td class="n">'+esc(exact(w.value))+'</td>'
      +(requirements?'<td>'+(Number.isFinite(w.target)?esc(exact(w.target)):'—')+'</td><td>'+comparison(w)+'</td>':'')+(notes?'<td>'+esc(projectionScaleNote(w.value)||'—')+'</td>':'')+'</tr>').join('')+'</tbody></table></div>';
}
function fcEvidence(R){
  var F=R&&R.forecast;if(!F)return '';
  if(F.status!=='published')return '<h3>How the forecast was built</h3>'+chartAppliedScope({},R)+'<p>'+esc(F.reason)+'</p>';
  var m=F.model,b=F.benchmark,pct=function(x){return x===null||x===undefined?'':x.toFixed(1)+'%';};
  return '<h3>How the forecast was built</h3>'+chartAppliedScope({},R)+'<p>'+esc(fcTrajectory(F))+'</p><p>'+esc(fcCallout(F))+'</p><p class="muted">Weekly values use complete Monday to Sunday weeks inside the chosen dates ('+n0(F.history.length)+' weeks). Each method was scored on its one-step-ahead errors for '+n0(F.scored_origins)+' weeks it had not seen. Mean absolute deviation is the main measure. The other measures are shown for information. A method replaces carrying the last week forward only if its main error is more than '+Math.round(F.improvement_required*100)+'% lower.</p>'
   +'<p class="muted">The 13-week forecast has no separate holdout check. The typical error in the target outlook comes from the one-week comparisons.</p>'
   +'<div class="scroll"><table><thead><tr><th>Method</th><th class="n">Mean absolute deviation</th><th class="n">Mean absolute percentage error</th><th class="n">Mean squared deviation</th></tr></thead><tbody>'
   +'<tr><td>'+esc(m.label)+' (used)</td><td class="n">'+fcValue(m.mad)+'</td><td class="n">'+pct(m.mape)+'</td><td class="n">'+m.msd.toFixed(1)+'</td></tr>'
   +(m.beat_benchmark?'<tr><td>'+esc(b.label)+' (benchmark)</td><td class="n">'+fcValue(b.mad)+'</td><td class="n">'+pct(b.mape)+'</td><td class="n">'+b.msd.toFixed(1)+'</td></tr>':'')+'</tbody></table></div>'
   +'<h4>Projected weeks</h4>'+forecastValuesTable(F)+'<h4>Observed weekly history</h4>'+forecastValuesTable(F,true);
}
var INS_DIMENSIONS={line_of_business:'Line of Business',contact_type:'Contact type',tenure_group:'Tenure group',training_wave:'Training wave',team_lead:'Team lead',manager:'Manager'};
function insDifferenceSize(value){return durationNumber(Math.abs(value),false)+' '+(metricKind()==='percent'?'percentage points':durationUnitSymbol());}
function insSignedGap(value){return (value>0?'+':value<0?'−':'')+insDifferenceSize(value);}
function signedComparisonBars(rows,label,inspect=false){
  if(!rows.length)return '';
  var bound=Math.max(...rows.map(row=>Math.abs(row.value)))||1;
  var displayedBound=chartNumber(bound);
  var unit=metricKind()==='percent'?'percentage points':durationUnitSymbol();
  return '<div class="g-signed-plot" role="group" aria-label="'+esc(label+' ('+unit+')')+'">'+rows.map(function(row){
    var offset=50*(row.value/bound);
    const focus=inspect?' tabindex="0"'+readingDetailAttributes(row.key+' · '+insSignedGap(row.value)):'';
    return '<div class="g-signed-row"'+focus+'><div class="g-signed-label"><strong>'+esc(row.key)+'</strong>'
      +(row.status?'<small class="muted">'+esc(row.status)+'</small>':'')
      +'<span title="'+esc(insSignedGap(row.value))+'">'+esc(signedChartNumber(row.value))+'</span></div>'
      +'<div class="g-signed-track" aria-hidden="true"><i class="'+(row.value===0?'is-zero':row.unconfirmed?'is-unconfirmed':'')+'"'
      +' style="left:'+(50+Math.min(0,offset))+'%;width:'+Math.abs(offset)+'%"></i></div></div>';
  }).join('')+'<div class="g-signed-axis" aria-hidden="true"><span>−'+esc(displayedBound)+'</span><span>0.0'
    +'</span><span>+'+esc(displayedBound)+'</span></div>'+(inspect?'<svg width="100%" height="29" viewBox="0 0 640 29" preserveAspectRatio="none" role="img" aria-label="Signed gap scale"><polygon fill="var(--slate-400)" points="'
      +scaleArrowVertices(0,640,15,15,14.5,9.5,14.5).map(([y,x])=>x+','+y).join(' ')+'"/></svg>':'')+'</div>';
}
function factorSelection(R,state){
  var segments=R.insights?.segments||{};
  var options=Object.keys(segments).filter(dim=>segments[dim].length);
  if(!options.length)return null;
  var dim=options.includes(state.factorDimension)?state.factorDimension:options[0];
  return {options,dim,rows:segments[dim],label:INS_DIMENSIONS[dim]||dim};
}
function factorFilterFields(R,state){
  var {options,dim}=factorSelection(R,state);
  return observedSelect('g-factor-dimension','Group by',options.map(key=>[key,INS_DIMENSIONS[key]||key]),dim);
}
function factorPreview(R,state){
  var {rows,label}=factorSelection(R,state);
  return {valid:true,text:label+' · '+n0(rows.filter(row=>Number.isFinite(row.gap)).length)+' of '+n0(rows.length)+' groups with an adjusted comparison'};
}
function insSegments(R,evidence=false){
  var state=observedState(R),selection=factorSelection(R,state);
  if(!selection)return '';
  var {rows,label}=selection,scope='';
  var gaps=rows.filter(g=>Number.isFinite(g.gap)).map(g=>({key:g.key,value:g.gap,status:"Descriptive only",unconfirmed:true}));
  var values='<div class="scroll" tabindex="0" aria-label="Adjusted group values"><table><thead><tr><th scope="col">Group</th><th scope="col" class="n">'+gCountLabel()+'</th><th scope="col" class="n">'+ML()+'</th><th scope="col" class="n">Adjusted difference from the rest</th><th scope="col">Result</th></tr></thead><tbody>'
    +rows.map(function(g){var verdict=Number.isFinite(g.gap)?"Descriptive only":"Unavailable";
      return '<tr><th scope="row">'+esc(g.key)+'</th><td class="n">'+n0(g.contacts)+'</td><td class="n">'+(g.value===null?'':fcValue(g.value))+'</td><td class="n">'+(g.gap===null?'':insSignedGap(g.gap))+'</td><td>'+verdict+'</td></tr>';}).join('')+'</tbody></table></div>';
  if(evidence)return '<h3>Adjusted group comparison evidence</h3>'+chartAppliedScope({},R)+values;
  var cleared=rows.filter(g=>g.checks?.some(check=>check.check==="Gap large enough"&&check.outcome==="pass")).length;
  var priority=rows.filter(row=>Number.isFinite(row.gap)&&row.adverse
    &&['Enough contacts','Mix held constant','Enough agents','Gap large enough'].every(name=>
      row.checks?.some(check=>check.check===name&&check.outcome==='pass')));
  var takeaway=cleared?n0(cleared)+(cleared===1?' group cleared':' groups cleared')+' the descriptive 5% gap screen. Adjusted differences remain descriptive.'
    :gaps.length?'No group cleared all the coverage and descriptive size screens. Adjusted differences shown here describe the observed shared work.'
    :'No adjusted differences are available for this grouping.';
  var chart=gaps.length?'<figure class="g-insights-plot-frame">'+signedComparisonBars(gaps,label+" adjusted differences from the rest",true)+'</figure>':'';
  return '<div id="g-factor-segments"><div class="g-observed-filters">'+reportChartControls("gaps",state)+'</div>'+scope
    +'<h4>'+esc(label)+'</h4>'+gSlideResult(gSlideTakeaway(takeaway,gNextSteps(priority.map(row=>row.key),
      'Review the adjusted gap and eligible observation count for each group in Evidence.')),state.factorView==="table"?values:chart)
    +'<button type="button" id="g-gaps-evidence-link" class="g-linkbtn" data-chapter="g-gaps-evidence">See adjusted group values in Evidence</button></div>';
}
function insPairwise(I,selected,evidence=false){
  if(!I.pairwise)return '';
  function gapText(pair,gap){
    if(gap===0)return "Same observed value";
    return esc(insDifferenceSize(gap)+" higher in "+(gap>0?pair.first:pair.second));
  }
  var comparisons=Object.entries(I.pairwise).filter(([dim])=>!selected||dim===selected).map(function([dim,view]){
    var title='<section id="'+(evidence?'g-evidence-direct-pairs-':'g-direct-pairs-')+esc(dim)+'"><h4>'+esc(OBSERVED_DIMENSIONS[dim])+'</h4>';
    if(!view.pairs.length)return evidence?title+'<p>At least two groups with '+n0(I.assumptions.min_contacts)+' eligible observations each are needed.</p></section>':'';
    var note=evidence&&view.shown_groups<view.groups?'<p class="muted">Showing '+n0(view.shown_groups)+' of '+n0(view.groups)+' groups. Groups below '+n0(I.assumptions.min_contacts)+' eligible observations are left out. If more than ten qualify, the ten with the most observations are shown.</p>':'';
    return title+note+'<div class="scroll"><table><thead><tr><th scope="col">Pair</th><th scope="col">Observed gap</th><th scope="col">Gap at the same work mix</th><th scope="col">Shared work mix</th></tr></thead><tbody>'
      +view.pairs.map(function(pair){
        var coverage=pair.counts.map(function(count,i){return n0(pair.shared_counts[i])+' of '+n0(count);}).join(' · ');
        return '<tr><th scope="row">'+esc(pair.first+' and '+pair.second)+'</th><td>'+gapText(pair,pair.observed_gap)+'</td><td>'
          +(pair.mix_gap===null?'Too little overlap':gapText(pair,pair.mix_gap))+'</td><td>'+coverage+'</td></tr>';
      }).join("")+'</tbody></table></div></section>';
  }).join("");
  if(!evidence)return comparisons;
  return '<details open class="g-values"><summary>Compare two groups directly</summary>'
    +'<p>Observed gaps use each group’s eligible results. Where both groups have at least 90% of their observations in categories they share, Athena also shows the gap at the pair’s combined work mix. For Lines of Business, the shared categories are contact drivers. For contact drivers, they are Lines of Business.</p>'
    +'<p class="muted">These are descriptive comparisons. Uncertainty intervals and statistical verdicts require a qualified pairwise method.</p>'+comparisons+'</details>';
}
function directGapPanel(R){
  var dims=Object.keys(R.insights.pairwise||{});
  if(!dims.length)return '';
  var state=observedState(R),selected=dims.includes(state.directGapDimension)?state.directGapDimension:dims[0];
  var pairs=R.insights.pairwise[selected].pairs;
  var lead=[...pairs].sort((a,b)=>Math.abs(b.observed_gap)-Math.abs(a.observed_gap))[0];
  var picked=pairs[state.directGapPair]||lead;
  var answer=!lead?'At least two eligible groups are needed to compare this dimension.'
    :lead.observed_gap===0?'The displayed groups shared the same observed result.'
    :'The largest observed gap was '+insDifferenceSize(lead.observed_gap)+' between '+lead.first+' and '+lead.second+'.';
  var coverage=lead?'<h4>Facts</h4><p>'+esc(lead.mix_gap===null
    ?'The two groups shared too little work for an adjusted comparison.'
    :'The shared-work comparison gave a gap of '+insDifferenceSize(lead.mix_gap)+'.')+'</p>':'';
  var controls=observedSelect("g-direct-gap-dimension","Compare by",dims.map(dim=>[dim,OBSERVED_DIMENSIONS[dim]]),selected)
    +(pairs.length>1?observedSelect("g-direct-gap-pair","Pair",pairs.map((pair,i)=>[String(i),pair.first+' and '+pair.second]),String(pairs.indexOf(picked))):'');
  var chart='';
  if(picked){
    var caption=picked.first+' − '+picked.second;
    var differences=[{key:"Observed gap",value:picked.observed_gap}];
    if(Number.isFinite(picked.mix_gap))differences.push({key:"Gap at the same work mix",value:picked.mix_gap});
    chart='<h4>'+esc(caption)+'</h4><figure class="g-insights-plot-frame">'+signedComparisonBars(differences,caption,true)+'</figure>';
  }
  return '<div id="g-direct-gap-panel"><div class="g-observed-filters">'+reportChartControls("directGaps",state,true,false,false,controls)+'</div>'
    +gSlideResult(gSlideTakeaway(answer,coverage,{labels:[lead?.first,lead?.second]}),state.directGapView==="table"?insPairwise(R.insights,selected):chart)
    +'<button type="button" class="g-linkbtn" data-chapter="g-evidence-direct-pairs-'+esc(selected)+'">See this group comparison in Evidence</button></div>';
}
function cldEvidence(I,showFactors){
  if(!I?.pairwise)return '';
  return Object.entries(I.pairwise).map(function([dimension,view]){
    var adjusted=view.pairs.filter(pair=>pair.mix_gap!==null).length;
    return '<section id="g-cld-evidence-'+esc(dimension)+'"><h4>'+esc(OBSERVED_DIMENSIONS[dimension])+' pairwise coverage</h4>'
      +'<p>The full pairwise table has '+n0(view.pairs.length)+' descriptive pairs across '+n0(view.shown_groups)+' of '+n0(view.groups)+' groups. '
      +n0(adjusted)+' pairs have at least 90% shared work mix on both sides. The work-mix-adjusted gaps are descriptive.</p>'
      +'<button type="button" class="g-linkbtn" data-chapter="g-evidence-direct-pairs-'+esc(dimension)+'">See the direct gaps</button></section>';
  }).join('')+(showFactors?'':insPairwise(I,null,true));
}
function cohortBandName(cohort,kind){
  const label=cohort.label;
  return kind+' '+cohort.position+(label==='best'||label==='worst'||kind==='Quartile'?' ('+label+')':'');
}
function insCohortTable(c,title,kind){
  if(!c)return '';
  if(c.blocked)return '<h3>'+title+'</h3><p>'+esc((c.blocked[0]||{}).reason||'Not available for this selection.')+'</p>';
  return '<h3>'+title+'</h3><div class="scroll"><table><thead><tr><th>Group</th><th>Agents</th><th>'+gCountLabel()+'</th><th>'+ML()+'</th></tr></thead><tbody>'
    +c.cohorts.map(function(q){return '<tr><th scope="row">'+esc(cohortBandName(q,kind))+'</th><td>'+n0(q.n_agents)+'</td><td>'+n0(q.observations)+'</td><td>'+(q.value===null?'':fcValue(q.value))+'</td></tr>';}).join('')+'</tbody></table></div>';
}
function insCohortPlot(cohorts,title,kind){
  const rows=cohorts.filter(cohort=>Number.isFinite(cohort.value));
  if(!rows.length)return '';
  const values=rows.map(cohort=>cohort.value),low=Math.min(...values),high=Math.max(...values);
  const left=148,right=576,first=left+12,last=right-12,bottom=rows.length*26+8;
  const x=value=>low===high?(first+last)/2:first+(last-first)*((value-low)/(high-low));
  const step=(high-low)/4,tickLabel=chartTickFormatter(durationFactor(),step);
  const ticks=step?Array.from({length:5},(_,index)=>index===4?high:low+step*index):[low];
  const axis=ticks.map(value=>{
    const at=x(value);
    return '<line class="gc-grid" x1="'+at+'" x2="'+at+'" y1="6" y2="'+bottom+'"/>'
      +runDateTick(at,bottom,tickLabel(value));
  }).join('');
  const marks=rows.map((cohort,index)=>{
    const name=cohortBandName(cohort,kind),y=18+index*26;
    return '<text x="'+(left-9)+'" y="'+(y+4)+'" text-anchor="end">'+esc(name)+'</text>'
      +'<circle class="g-cohort-kpi-dot" fill="var(--aegean-700)" cx="'+x(cohort.value)+'" cy="'+y+'" r="5" role="img" tabindex="0"'
      +readingDetailAttributes(name+' · '+fcValue(cohort.value)+' · '+n0(cohort.n_agents)+' agents')+'/>';
  }).join('');
  const rail=scaleArrowVertices(left,right,15,15,bottom+38,9.5,14.5).map(([y,x])=>x+','+y).join(' ');
  return '<h3>'+title+'</h3><figure class="g-insights-plot-frame"><svg class="g-chart" viewBox="0 0 612 '+(bottom+70)
    +'" role="group" aria-label="'+esc(chartMetricAxis()+' by '+title.toLowerCase())+'">'
    +axis+'<path class="g-run-axis" d="M'+left+' '+bottom+' H'+right+'"/>'+marks
    +'<polygon fill="var(--slate-400)" points="'+rail+'"/><text x="'+((left+right)/2)+'" y="'+(bottom+64)
    +'" text-anchor="middle">'+esc(ML())+'</text></svg></figure>';
}
function cohortSelection(I,state){
  var deciles=!!I.deciles&&(!I.cohorts||state.cohortKind==="deciles");
  return {deciles,chosen:deciles?I.deciles:I.cohorts};
}
function cohortTakeaway(chosen){
  if(!chosen||chosen.blocked)return chosen?.blocked?.[0]?.reason||'This cohort grouping is unavailable.';
  var values=(chosen.cohorts||[]).filter(cohort=>Number.isFinite(cohort.value)),best=values[0],worst=values.at(-1);
  return best&&best!==worst
    ?'The highest-ranked '+n0(best.n_agents)+' agents recorded '+fcValue(best.value)+' versus '+fcValue(worst.value)
      +' among the lowest-ranked '+n0(worst.n_agents)+'.'
    :'The selected bands do not have two distinct pooled results to compare.';
}
function insCohorts(I,R,evidence=false){
  var c=I.cohorts,d=I.deciles;
  if(!c&&!d)return '';
  if(evidence)return reportCard('g-cohort-evidence-quartiles',insCohortTable(c,'Quartiles','Quartile'))
    +reportCard('g-cohort-evidence-deciles',insCohortTable(d,'Deciles','Decile'));
  var state=observedState(R),{deciles,chosen}=cohortSelection(I,state);
  var title=deciles?'Deciles':'Quartiles',kind=deciles?'Decile':'Quartile';
  var takeaway=gSlideTakeaway(cohortTakeaway(chosen),chosen.blocked?'':'<h4>Facts</h4><p>'+n0(chosen.n_ranked)
    +' agents met the minimum of '+n0(chosen.floor)+' eligible observations per agent. Exact ties stay in the same band.</p>');
  var hasCohortView=(c&&!c.blocked)||(d&&!d.blocked);
  var availability=hasCohortView&&chosen.blocked?'<p class="g-cohort-availability" role="status">'+esc(cohortTakeaway(chosen))+'</p>':'';
  var visual=chosen.blocked?'':state.cohortView==="table"?insCohortTable(chosen,title,kind):insCohortPlot(chosen.cohorts,title,kind);
  return '<section id="g-cohorts-panel" class="g-chart-container-box"><div class="g-observed-filters">'+(visual?reportChartControls("cohorts",state):'')
    +(c&&d&&hasCohortView?observedSelect("g-cohort-kind","Cohort bands",[["quartiles","Quartiles"],["deciles","Deciles"]],deciles?"deciles":"quartiles"):'')+'</div>'
    +availability+(visual?gSlideResult(takeaway,visual):takeaway)+'</section>';
}
function matchEvidence(R){var d=R&&R.match_disclosure;if(!d||!d.length)return '';
  return '<h3>How surveys and audits match the main file</h3><p class="muted">A survey or audit may name an interaction that is not in the main file, and many contacts have neither. Rows are kept either way. What matters is that the dates overlap the analysis period.</p>'
   +'<div class="scroll"><table><thead><tr><th>File</th><th class="n">Rows</th><th class="n">Found in the main file</th><th class="n">Not in the main file</th><th class="n">Matched in the analysis dates</th><th>Dates in the file</th></tr></thead><tbody>'
   +d.map(function(x){return '<tr><td>'+esc(x.label)+'</td><td class="n">'+n0(x.rows)+'</td><td class="n">'+(x.checkable?n0(x.matched):'—')+'</td><td class="n">'+(x.checkable?n0(x.not_in_main):'—')+'</td><td class="n">'+(x.checkable?n0(x.matched_in_period):'—')+'</td><td>'+esc((x.date_min||'')+' to '+(x.date_max||''))+(x.overlaps_period===false?' (does not overlap the analysis dates)':'')+(x.checkable?'':' (an agent-day main file has no interaction IDs, so the match cannot be checked)')+'</td></tr>';}).join('')+'</tbody></table></div>';}
function insEvidence(I){
  var names=INS_DIMENSIONS;
  function share(value){return Number.isFinite(value)?Math.round(value*100)+'%':'—';}
  var seg=Object.keys(I.segments||{}).map(function(dim){return (I.segments[dim]||[]).map(function(g){
    var shown=Number.isFinite(g.gap);
    return '<tr><td>'+esc(names[dim]||dim)+'</td><td>'+esc(g.key)+'</td><td class="n">'+n0(g.contacts)+'</td><td class="n">'+(g.agents===null?'—':n0(g.agents))+'</td><td class="n">'+(g.agents_rest===null?'—':n0(g.agents_rest))+'</td><td class="n">'+share(g.held_constant_share)+'</td><td class="n">'+share(g.rest_held_constant_share)+'</td><td class="n">'+(shown?insSignedGap(g.gap):'—')+'</td><td>'+esc((g.checks||[]).map(c=>c.check+' ('+c.outcome+')').join(', '))+'</td><td>'+(shown?'Descriptive only':'Unavailable')+(g.reason?': '+esc(g.reason):'')+'</td></tr>';
  }).join('');}).join('');
  var m=I.roster_match,rm=m?'<p>Agent roster: '+n0(m.agents_in_roster)+' of '+n0(m.agents_in_data)+' agents in the data were found in the roster, covering '+(m.contacts_with_agent?Math.round(100*m.contacts_matched/m.contacts_with_agent):0)+'% of the contacts that have an agent. Tenure is counted from the hire date to the day of the work. Agents not in the roster stay in every total but are not placed in a tenure, wave, team lead or manager group.</p>':'<p>No agent roster was supplied, so tenure, training wave, team lead and manager groups were not assessed.</p>';
  var co=(I.cohorts&&!I.cohorts.blocked)?'<p>Agent groups: '+n0(I.cohorts.n_ranked)+' agents ranked with at least '+n0(I.cohorts.floor)+' eligible observations each; '+n0(I.cohorts.n_unranked)+' agents below that are not ranked.</p>':'';
  return '<h3>How group differences were calculated</h3><p class="muted">Athena compares the group with all remaining eligible observations, including observations without a group label. It weights both sides by the remaining observations in the categories shared by both sides. The coverage columns show what share of each side’s observations falls in those categories. The checks describe coverage, size and how large the gap is. The adjusted difference is descriptive because it requires its own qualified confirmation test.</p>'
   +'<div class="scroll"><table><thead><tr><th>Dimension</th><th>Group</th><th class="n">Group observations</th><th class="n">Agents in group</th><th class="n">Agents in the rest</th><th class="n">Group coverage</th><th class="n">Rest coverage</th><th class="n">Adjusted difference</th><th>Checks</th><th>Result</th></tr></thead><tbody>'+seg+'</tbody></table></div>'+co+rm;}

function mixWaterfall(m,rows){
  const first=m.value_baseline,last=m.value_evaluated,middle=first+m.rate_effect;
  const steps=[['First half',first,first],['Within each line',first,middle],['Work share',middle,middle+m.mix_effect],['Second half',last,last]];
  const values=[first,middle,last],lo=Math.min(...values),hi=Math.max(...values);
  const padding=(hi-lo)*.08||Math.max(Math.abs(lo)*.01,.1);
  const min=lo-padding,max=hi+padding,left=150,right=602,bottom=160;
  const x=value=>left+(right-left)*(value-min)/(max-min);
  const ticks=Array.from({length:5},(_,i)=>min+(max-min)*i/4).map(value=>{
    const at=x(value);
    return '<path d="M'+at+' 5 V'+bottom+'" stroke="var(--line)"/><path d="M'+at+' '+bottom+' v4" stroke="var(--slate-400)"/>'
      +'<text x="'+at+'" y="181" text-anchor="middle">'+esc(chartRangeValue(value,(max-min)/4))+'</text>';
  }).join('');
  const marks=steps.map(([key,from,to],index)=>{
    const y=23+index*38,source=rows[index-1],end=index===0||index===3;
    const detail=end?key+' · '+fcValue(to):source.key+' · '+insSignedGap(source.value)+' · '+fcValue(from)+' to '+fcValue(to);
    const connector=index<3?'<path d="M'+x(to)+' '+y+' v38" stroke="var(--slate-400)" stroke-dasharray="4 3"/>':'';
    const bar=end||from===to?'<circle cx="'+x(to)+'" cy="'+y+'" r="5" fill="var(--aegean-500)"/>'
      :'<path d="M'+x(from)+' '+y+' H'+x(to)+'" stroke="var(--aegean-500)" stroke-width="12" stroke-linecap="round"/>';
    const reading=end?chartNumber(to):signedChartNumber(source.value);
    return connector+'<g class="g-mix-waterfall-reading" role="img" tabindex="0" data-endpoint="'+to+'"'+readingDetailAttributes(detail)+'>'
      +'<text x="138" y="'+(y+4)+'" text-anchor="end">'+key+'</text>'+bar
      +'<text x="690" y="'+(y+4)+'" text-anchor="end">'+esc(reading)+'</text></g>';
  }).join('');
  const rail=scaleArrowVertices(left,right,15,15,208,9.5,14.5).map(([y,x])=>x+','+y).join(' ');
  return '<figure class="g-insights-plot-frame"><svg viewBox="0 0 706 247" role="group" aria-label="Work mix Waterfall">'
    +ticks+'<path d="M'+left+' '+bottom+' H'+right+'" stroke="var(--slate-400)"/>'+marks+'<polygon fill="var(--slate-400)" points="'+rail+'"/>'
    +'<text x="'+((left+right)/2)+'" y="242" text-anchor="middle">'+esc(ML())+'</text></svg></figure>';
}
function insMix(I,R,evidence=false){
  var m=I.mix;if(!m)return '';
  var title='<h3>What contributed to the change in '+esc(ml())+'</h3>';
  if(m.blocked){
    var reason=(m.blocked[0]||{}).reason||'Not available.';
    return title+(evidence?'<p>'+esc(reason)+'</p>':gSlideTakeaway(reason));
  }
  function movement(v){return v===0?'had no net effect':(v<0?'lowered':'raised')+' the result by '+amount(v);}
  function amount(v){
    var shown=Math.abs(v)/durationFactor(),unit=metricKind()==='percent'?'percentage points':durationUnitSymbol();
    return (shown<.01?'less than 0.01':shown.toLocaleString('en-US',{maximumFractionDigits:shown>=1?1:2}))+' '+unit;
  }
  var overall=m.change===0?'stayed the same':(m.change<0?'fell by ':'rose by ')+amount(m.change);
  var volume=gCountLabel(R).toLowerCase();
  var comparison=m.baseline_dates&&m.evaluated_dates
    ?'First half From '+m.baseline_dates[0]+' Until '+m.baseline_dates[1]+' ('+fcValue(m.value_baseline)+', '+n0(m.contacts.baseline)+' '+volume+'). '
      +'Second half From '+m.evaluated_dates[0]+' Until '+m.evaluated_dates[1]+' ('+fcValue(m.value_evaluated)+', '+n0(m.contacts.evaluated)+' '+volume+').':'';
  var endpoints=Number.isFinite(m.value_baseline)&&Number.isFinite(m.value_evaluated)
    ?'<ul class="g-mix-endpoints" aria-label="Observed performance and change">'
      +[['First half',m.value_baseline,m.baseline_dates],['Second half',m.value_evaluated,m.evaluated_dates],['Overall change',m.change]].map(([label,value,dates],i)=>
        '<li><span>'+label+'</span><strong>'+esc(i===2?insSignedGap(value):fcValue(value))+'</strong>'
        +(dates?'<span>'+esc(dates.join(' to '))+'</span>':'')+'</li>').join('')+'</ul>':'';
  var rate=Math.abs(m.rate_effect),mix=Math.abs(m.mix_effect);
  var contribution=rate===mix?(rate===0?'Neither component contributed to a change.':'The two contributions were equal in size.')
    :rate>mix?'Changes within Lines of Business made the larger contribution.':'The shift in work share across Lines of Business made the larger contribution.';
  var state=observedState(R),rows=[{key:"Performance within Lines of Business",value:m.rate_effect},{key:"Share of "+volume+" by Line of Business",value:m.mix_effect}];
  const factor=durationFactor(), changeUnit=metricKind()==='percent'?'percentage points':durationUnitSymbol();
  const table='<div class="scroll" tabindex="0" aria-label="Work mix periods and contributions"><table><thead><tr><th>Reading</th><th>Period</th><th>Value</th></tr></thead><tbody>'
    +[['First half average',m.value_baseline,m.baseline_dates],...rows.map(row=>[row.key,row.value]),
      ['Second half average',m.value_evaluated,m.evaluated_dates],['Overall change',m.change]].map(([label,value,dates])=>{
        const formatted=(dates||value<=0?'':'+')+relationshipReading(value/factor,21)+' '+(dates?durationUnitSymbol():changeUnit);
        return '<tr><th scope="row">'+esc(label)+'</th><td>'+esc(dates?.join(' to ')||'—')+'</td><td>'+esc(formatted)+'</td></tr>';
      }).join('')+'</tbody></table></div>';
  if(evidence)return title+chartAppliedScope({},R)+(comparison?'<p>'+esc(comparison)+'</p>':'')+table+'<p>The breakdown compares changes in each line’s performance and changes in its share of eligible volume. The contributions add up to the overall change.</p>';
  return '<section id="g-work-mix" class="g-chart-container-box"><div class="g-observed-filters">'+reportChartControls("mix",state)+'</div>'
    +gSlideResult(gSlideTakeaway(ML()+' '+overall+' between the first and second halves of the observed dates. '+contribution,
      '<h4>Facts</h4><ul>'+rows.map(row=>'<li>'+esc(row.key+' '+movement(row.value)+'.')+'</li>').join('')+'</ul>'
      +(comparison?'<p>'+esc(comparison)+'</p>':''),{labels:rows.map(row=>row.key)}),
      title+endpoints+(state.mixView==="table"?table:state.mixView==="waterfall"?mixWaterfall(m,rows):
        '<div class="g-mix-signed">'+signedComparisonBars(rows,"Contributions to the overall change",true)+'</div>'))+'</section>';
}
function insConstraints(I,R,evidence=false){var c=I.constraints;if(!c||!c.pools.length)return '';
  var rows=c.pools.filter(function(p){return p.share>0;});if(!rows.length)return '';
  var un=c.pools.filter(function(p){return p.unclassified;}).reduce(function(a,p){return a+p.share;},0);
  var highest=Math.max(...rows.map(p=>p.controllable));
  var leaders=rows.filter(p=>p.controllable===highest);
  var share=percentNumber(leaders[0].share*100)+'%';
  var occurrenceCount=value=>displayNumber(value,0,12);
  var countFacts=occurrenceCount(leaders[0].controllable)+' of '+occurrenceCount(c.total_controllable)+' recorded controllable occurrences'+(leaders.length>1?' per leading label':'')+'.';
  var sourceFacts='Counts come from the selected account’s rows in the uploaded constraint table. The table supplies no dates or contact types for these counts.';
  var cutoffFacts='A label is included when at least half of its positive share falls at or below the 80% cutoff.';
  var takeaway=leaders.length===1
    ?leaders[0].level2+' had the largest share of recorded controllable occurrences at '+share+'.'
    :n0(leaders.length)+' labels tied for the largest share of recorded controllable occurrences at '+share+' each.';
  var table='<div class="scroll"><table><thead><tr><th>Rank</th><th>Constraint category</th><th>Constraint</th><th>Occurrences</th><th>Share</th><th>Cumulative</th><th>Category</th></tr></thead><tbody>'
   +rows.map(function(p,i){return '<tr><td>'+(i+1)+'</td><td>'+esc(p.level1)+'</td><th scope="row">'+esc(p.level2)+'</th><td>'+occurrenceCount(p.controllable)+'</td><td>'+percentNumber(p.share*100)+'%</td><td>'+percentNumber(p.cumulative*100)+'%</td><td>'+(p.vital_few?'Priority':'Not-priority')+'</td></tr>';}).join('')+'</tbody></table></div>';
  var state=observedState(R);
  if(evidence)return '<h3>Share of controllable constraints by label</h3><p>'+esc(countFacts)+'</p><p>'+sourceFacts+'</p>'+table
    +'<p>'+cutoffFacts+'</p>'
    +(un>0?'<p>'+percentNumber(un*100)+'% of recorded controllable counts had unclassified labels.</p>':'');
  return '<section id="g-constraints" class="g-chart-container-box"><div class="g-observed-filters">'+reportChartControls("constraints",state)+'</div>'
    +gSlideResult(gSlideTakeaway(takeaway,'<h4>Facts</h4><p>'+esc(countFacts)+'</p><p>'+sourceFacts+'</p><p>'+cutoffFacts+'</p>'
      +(un>0?'<p>'+Math.round(un*100)+'% had unclassified labels.</p>':'')
      +gNextSteps(rows.filter(row=>row.vital_few&&!row.unclassified).map(row=>row.level1+' · '+row.level2),
        'Check the recorded controllable occurrences for each constraint before choosing an action.'),{labels:rows.flatMap(row=>[row.level1,row.level2])}),
      '<h3>Share of controllable constraints by label</h3>'+(state.constraintsView==="table"?table:
      paretoChart(rows.map(p=>({...p,key:p.level2})),"Share of controllable constraints","Share of recorded controllable counts (%)","Labels within the 80% cutoff")))+'</section>';
}
function paretoChart(rows,label,axisLabel,highlightLabel){
  var width=1000,rowHeight=42,barHeight=rowHeight/1.05,height=rowHeight*rows.length,ticks=[0,.2,.4,.6,.8,1];
  function x(share){return share*width;}
  function y(i){return rowHeight*(i+.5);}
  function pct(share){return n1(share*100)+'%';}
  const detail=row=>row.key+' · '+pct(row.share)+' share · '+pct(row.cumulative)+' cumulative';
  var grid=ticks.map(function(share){
    return '<line x1="'+x(share)+'" x2="'+x(share)+'" y1="0" y2="'+height+'" vector-effect="non-scaling-stroke" stroke="var('+(share===.8?'--accent':'--line')+')"'+(share===.8?' stroke-dasharray="5 4"':'')+'/>';
  }).join('');
  var bars=rows.map(function(row,i){
    return '<rect'+readingDetailAttributes(detail(row))+' x="0" y="'+(y(i)-barHeight/2)+'" width="'+x(row.share)+'" height="'+barHeight+'" fill="var('+(row.vital_few?'--accent':'--bar')+')"'+(row.vital_few?'':' opacity=".45"')+'/>';
  }).join('');
  var line=rows.map(function(row,i){return x(row.cumulative)+','+y(i);}).join(' ');
  var labels=rows.map(function(row){
    var name=esc(row.key);
    return '<div class="g-pareto-label" tabindex="0"'+readingDetailAttributes(detail(row))+'><span class="g-pareto-label-text">'+name+'</span></div>';
  }).join('');
  var legend=[];
  if(rows.some(function(row){return row.vital_few;}))legend.push(["highlight",highlightLabel]);
  if(rows.some(function(row){return !row.vital_few;}))legend.push(["rest",legend.length?"Other categories":"Category share"]);
  if(rows.length>1)legend.push(["cumulative","Cumulative share"]);
  legend.push(["threshold","80% cutoff"]);
  return '<div class="g-pareto-frame" role="group" aria-label="'+esc(label)+'">'+chartLegend(legend)+'<div class="scroll" tabindex="0" aria-label="'+esc(label)+'"><div class="g-pareto" style="--pareto-row:'+rowHeight+'px"><div>'+labels+'</div><div>'
    +'<svg viewBox="0 0 '+width+' '+height+'" height="'+height+'" preserveAspectRatio="none" role="img" aria-label="'+esc(label)+' in descending order">'
    +grid+bars+(rows.length>1?'<polyline fill="none" stroke="var(--ink)" stroke-width="2" vector-effect="non-scaling-stroke" points="'+line+'"/>':'')+'</svg>'
    +'<div class="g-pareto-axis">'+ticks.map(tick=>'<span>'+chartNumber(tick*100,1)+'</span>').join("")+'</div>'
    +'<svg viewBox="0 0 640 29" height="29" preserveAspectRatio="none" aria-hidden="true"><polygon fill="var(--slate-400)" points="'
    +scaleArrowVertices(0,640,15,15,14.5,9.5,14.5).map(([y,x])=>x+','+y).join(' ')+'"/></svg>'
    +'<p class="g-pareto-unit" title="'+esc(axisLabel)+'">'+esc(axisLabel.replace(/ \(%\)$/,''))+'</p></div></div></div></div>';
}
function insContactDriverImpact(impact,R,evidence=false){
  if(!impact){
    const unavailable='There are no volume-weighted contact driver gaps to report for this selection.';
    return evidence?'<h3>Contact driver impact</h3><p>'+unavailable+'</p>':{reason:unavailable};
  }
  var kpi={aht:'AHT',csat:'CSAT',qa_score:'QA'}[metricId()];
  function amount(value){
    var v=Math.abs(value),unit=durationUnitSymbol();
    if(metricKind()==='seconds')v/=durationFactor();
    if(metricKind()==='percent')unit='percentage points';
    return v.toLocaleString('en-US',{maximumSignificantDigits:3})+' '+unit;
  }
  var adverse=impact.adverse.length?'<h4>Largest unfavorable gaps</h4><ol>'+impact.adverse.map(function(row){
    var move=impact.direction==='lower_is_better'?'above':'below';
    return '<li><strong>'+esc(row.key)+'</strong> was '+move+' the selected '+kpi+' average, with a volume-weighted difference of '+esc(amount(row.impact))+'.</li>';
  }).join('')+'</ol>':'';
  const factor=durationFactor(),impactUnit=metricKind()==='percent'?'percentage points':durationUnitSymbol();
  var detail=impact.rows.map(function(row,i){
    var signed=(row.impact>0?'+':'')+relationshipReading(row.impact/factor,21)+' '+impactUnit;
    return '<tr><td>'+(i+1)+'</td><th scope="row">'+esc(row.key)+'</th><td class="n">'+n0(row.count)+'</td><td class="n">'+esc(relationshipReading(row.value/factor,21)+' '+durationUnitSymbol())+'</td>'
      +'<td class="n">'+esc(signed)+'</td><td class="n">'+relationshipReading(row.share*100,21)+'%</td><td class="n">'+relationshipReading(row.cumulative*100,21)+'%</td><td>'+(row.vital_few?'Vital few':'')+'</td></tr>';
  }).join('');
  var table='<div class="scroll" tabindex="0" aria-label="Contact driver impact values"><table><thead><tr><th>Rank</th><th>Contact driver</th><th>'+esc(gCountLabel(R))+'</th><th>'+kpi+'</th><th>Signed impact</th><th>Share of impact</th><th>Cumulative</th><th>Pareto group</th></tr></thead><tbody>'
    +detail+'</tbody></table></div>';
  var state=observedState(R);
  if(evidence)return '<h3>Contact driver impact</h3>'+chartAppliedScope({},R)+table+adverse
    +'<p>Impact weights the difference from the selected average by eligible volume. Positive impact is favorable. A row is in the priority set when it has a nonzero share and at least half of that share falls at or below the 80% cutoff.</p>';
  var leader=impact.adverse[0],leaders=leader?impact.rows.filter(row=>row.impact===leader.impact):[];
  var answer=leader?leaders.map(row=>row.key).join(', ')+(leaders.length>1?' tied for':' had')+' the largest unfavorable volume-weighted gap of '+amount(leader.impact)+'.'
    :'The selected work mix has no unfavorable driver gap to rank.';
  const signedRows=impact.rows.map(row=>({key:row.key,value:row.impact,status:row.impact===0?'Neutral':row.impact>0?'Favorable':'Unfavorable'}));
  const chart=state.contactView==="impact-table"?table:state.contactView==="pareto"?
    paretoChart(impact.rows,"Contact driver impact","Share of absolute impact (%)","Drivers within the 80% cutoff"):
    '<figure class="g-insights-plot-frame">'+signedComparisonBars(signedRows,"Volume-weighted differences",true)+'</figure>';
  return {
    takeaway:gSlideTakeaway(answer,
      '<h4>Facts</h4><p>The selected '+kpi+' average was '+esc(fcValue(impact.baseline))+'. Impact combines each driver’s difference with eligible volume.</p>'+adverse
      +gNextSteps(impact.rows.filter(row=>row.vital_few&&row.impact<0).map(row=>row.key),
        'Review eligible volume and the contribution to the unfavorable gap for each contact driver.'),{labels:impact.rows.map(row=>row.key)}),
    visual:'<h3>Contact driver impact</h3>'+chart
  };
}
function componentStat(value){
  return value!==0&&(Math.abs(value)<.001||Math.abs(value)>=1e6)?value.toExponential(2)
    :value.toLocaleString('en-US',{maximumSignificantDigits:4});
}
function correlationReading(coefficient,strength){
  if(!Number.isFinite(coefficient))return 'unavailable';
  return String(coefficient)+(strength?' ('+strength+')':'');
}
function relationshipReading(value,precision=8){
  return value.toLocaleString('en-US',{maximumSignificantDigits:precision});
}
function relationshipMeasureLabel(pair){return pair.label.replace(/^Supplied /i,'');}
function relationshipMeasureTitle(pair){return relationshipMeasureLabel(pair)+' ('+pair.unit.replace(/^Supplied /i,'')+')';}
function componentOutcomeTitle(links){
  if(links.source==='D01')return chartMetricAxis();
  if(links.outcome==='pass_rate')return links.source==='D03'?'Customer satisfaction rate (Percent)':'Quality assurance pass rate (Percent)';
  return links.source==='D03'?'Customer satisfaction (Score)':'Quality assurance (Score)';
}
function estimatedRangeText(fit,xTitle,yTitle){
  if(fit?.length!==2||!fit.every(point=>point.every(Number.isFinite)))return '';
  return 'Across the observed range, the analysis estimates '+yTitle+' at '+componentStat(fit[0][1])
    +' when '+xTitle+' is '+componentStat(fit[0][0])+' and '+componentStat(fit[1][1])+' when it is '+componentStat(fit[1][0])+'.';
}
function componentPlot(links,row,relationship,evidence=false){
  var factor=links.source==='D01'?durationFactor():1;
  var xFactor=relationship?1:factor;
  var yFactor=relationship?durationFactor():factor;
  var points=relationship?relationship.weeks.map(function(week){
    return {date:week.start,x:week.measure/xFactor,y:week.outcome/yFactor,
      counts:n0(week.measure_count)+' measure observations · '+n0(week.outcome_count)+' KPI observations'};
  }):links.weeks.map(function(week,i){
    return {date:week.start,count:week.count,x:row.weekly_values[i]/factor,y:links.outcome_values[i]/factor};
  });
  var fit=(row.fit||[]).map(function(pair){return {x:pair[0]/xFactor,y:pair[1]/yFactor};});
  var W=740,H=322,L=120,T=14,P=574,B=240;
  function axis(values,start,span){
    var min=Infinity,max=-Infinity;
    for(var value of values){min=Math.min(min,value);max=Math.max(max,value);}
    var norm=Math.max(Math.abs(min),Math.abs(max))||1;
    var low=min/norm,high=max/norm;
    if(low===high)return {at:function(){return start+span/2;},ticks:[{at:start+span/2,label:relationship?relationshipReading(min):chartNumber(min,1)}]};
    var position=function(value){return start+span*(.04+.92*(value-low)/(high-low));};
    const spacing=(high-low)*norm/4;
    const precision=spacing>0?Math.min(21,Math.max(2,2+Math.ceil(Math.log10(norm)-Math.log10(spacing)))):21;
    const tickLabel=relationship?value=>relationshipReading(value,precision):chartTickFormatter(1,spacing);
    return {at:function(value){return position(value/norm);},ticks:Array.from({length:5},function(_,i){
      var value=low+(high-low)*i/4;
      return {at:position(value),label:tickLabel(value*norm)};
    })};
  }
  var all=points.concat(fit);
  var x=axis(all.map(function(p){return p.x;}),L,P),y=axis(all.map(function(p){return p.y;}),B,T-B);
  var unit={D01:durationUnitName(true),D03:'Rating points',D04:'Points'}[links.source];
  var xTitle=relationship?relationshipMeasureTitle(relationship):row.label+' ('+unit+')';
  var yTitle=relationship?ML()+' ('+durationUnitName(true)+')':componentOutcomeTitle(links);
  var chart='<svg class="g-chart" viewBox="0 0 '+W+' '+H+'" role="group" aria-label="'+esc(yTitle+' by '+xTitle+' across '+n0(points.length)+' comparable weeks')+'">';
  y.ticks.forEach(function(t){chart+='<line class="gc-grid" x1="'+L+'" x2="'+(L+P)+'" y1="'+t.at+'" y2="'+t.at+'"/><text x="'+(L-7)+'" y="'+(t.at+4)+'" text-anchor="end">'+esc(t.label)+'</text>';});
  x.ticks.forEach(function(t){chart+='<line class="gc-grid" x1="'+t.at+'" x2="'+t.at+'" y1="'+T+'" y2="'+B+'"/><text x="'+t.at+'" y="'+(B+18)+'" text-anchor="middle">'+esc(t.label)+'</text>';});
  const rail=(vertices,vertical)=>'<polygon fill="var(--slate-400)" points="'+vertices.map(([a,b])=>vertical?a+','+b:b+','+a).join(' ')+'"/>';
  chart+='<path d="M'+L+' '+T+' V'+B+' H'+(L+P)+'" stroke="var(--slate-400)" fill="none"/>'
    +rail(scaleArrowVertices(L,L+P,15,15,B+46,9.5,14.5),false)+rail(scaleArrowVertices(T,B,15,15,W-18,9.5,14.5),true);
  chart+='<text x="'+(L+P/2)+'" y="'+(H-10)+'" text-anchor="middle">'+esc(xTitle)+'</text>'
    +'<text transform="translate(14 '+((B+T)/2)+') rotate(-90)" text-anchor="middle">'+esc(yTitle)+'</text>';
  if(fit.length)chart+='<line class="gc-component-fit" x1="'+x.at(fit[0].x)+'" y1="'+y.at(fit[0].y)+'" x2="'+x.at(fit[1].x)+'" y2="'+y.at(fit[1].y)+'"/>';
  chart+=points.map(function(p){
    const format=relationship?relationshipReading:componentStat;
    var detail=p.date+' · '+xTitle+' '+format(p.x)+' · '+yTitle+' '+format(p.y)+' · '+(p.counts||n0(p.count)+' observations');
    return '<circle role="img" tabindex="0"'+readingDetailAttributes(detail)+' class="gc-component-point" cx="'+x.at(p.x)+'" cy="'+y.at(p.y)+'" r="3"/>';
  }).join("")+'</svg>';
  var legend=[["week","One comparable week"]];
  if(fit.length)legend.push(["fit","Estimated pattern"]);
  const visual='<figure class="g-insights-plot-frame">'+chartLegend(legend)+chart+'</figure>';
  if(relationship)return visual;
  var direction=Math.abs(row.r)<1e-12?'The paired weeks show no clear direction for '+row.label+'.'
    :'Weeks with higher '+row.label+' tended to have '+(row.r>0?'higher ':'lower ')+yTitle+'.';
  var meaning=links.source==="D01"?row.label+' is included in total handling time, so some of this association comes from how AHT is calculated.'
    :'These are paired weekly observations. A rating or factor included in the total can partly explain the association.';
  var values='<div class="scroll"><table><thead><tr><th scope="col">Week of</th><th scope="col">'+esc(xTitle)+'</th><th scope="col">'+esc(yTitle)+'</th><th scope="col">Observations</th></tr></thead><tbody>'
    +points.map(function(p){return '<tr><th scope="row">'+esc(p.date)+'</th><td>'+esc(componentStat(p.x))+'</td><td>'+esc(componentStat(p.y))+'</td><td>'+n0(p.count)+'</td></tr>';}).join("")
    +'</tbody></table></div>';
  if(evidence)return values;
  var context=links.source==='D01'?'Qualification is held for these component relationships because the components contribute to AHT.'
    :'A component included in the reported outcome can partly explain its association. Significance is unavailable for these comparisons.';
  var overview=relationshipOverview(links.rows,item=>Number.isFinite(item.r)?'Descriptive comparisons':'Unavailable',context);
  return '<div id="g-component-plot"><h4>'+esc(row.label+' and '+yTitle)+'</h4>'
    +gSlideResult(gSlideTakeaway(direction,overview+'<h4>Facts</h4><p>'+n0(points.length)+' comparable weeks.</p>'
      +(row.strength?'<p>Observed relationship strength is <strong>'+esc(row.strength)+'</strong>.</p>':'')+gTakeawayMeaning(meaning)+
      '<button type="button" class="g-linkbtn" data-chapter="g-component-evidence-'+esc(row.column)+'">See this component in Evidence</button>',{labels:[yTitle,...links.rows.map(item=>item.label)]}),
      observedState(xR()).componentView==="table"?values:visual)+'</div>';
}
var LEVEL_TEST_METHODS={pearson:"Pearson",spearman:"Spearman",kendall_tau_b:"Kendall’s tau-b"};
const CORRELATION_CONFIRMATORY_P=.05;
const CORRELATION_EXPLORATORY_P=.10;
function relationshipVariablePicker(id,options,value){
  return joinedChartChoice(id,'Variable',options,value,'variable','data-relationship-step');
}
function setRelationshipVariable(id,value){
  var choice=document.getElementById(id);
  choice.value=value;
  var picker=choice.closest('[data-chart-selection]');
  picker.querySelector('[data-relationship-step="-1"]').disabled=choice.selectedIndex<=0;
  picker.querySelector('[data-relationship-step="1"]').disabled=choice.selectedIndex>=choice.options.length-1;
}
function relationshipOverview(rows,categoryFor,note=''){
  var categories=['Significant qualified results','Inconclusive','Descriptive comparisons','Qualification held','Unavailable'];
  var items=categories.map(category=>{
    var matches=rows.filter(row=>categoryFor(row)===category);
    if(!matches.length)return '';
    var labels=matches.slice(0,3).map(relationshipMeasureLabel).join(', ');
    return '<li><strong>'+category+'</strong> · '+esc(labels)+(matches.length>3?' · '+n0(matches.length-3)+' more in Evidence':'')+'</li>';
  }).join('');
  return '<h4>Across variables</h4><ul class="g-relationship-overview">'+items+'</ul>'+(note?'<p>'+esc(note)+'</p>':'');
}
function qualifiedLevelTest(pair){
  var test=pair.level_test;
  return pair.status==='descriptive'&&test?.status==='qualified'&&Object.hasOwn(LEVEL_TEST_METHODS,test.method)
    &&Number.isFinite(test.coefficient)&&Math.abs(test.coefficient)<=1
    &&Number.isFinite(test.adjusted_p)&&test.adjusted_p>=0&&test.adjusted_p<=1?test:null;
}
function relationshipStrength(pair,R){
  const test=qualifiedLevelTest(pair);
  if(!test)return pair.strength;
  return R?.insights?.correlation_strength_bands?.findLast(([minimum])=>Math.abs(test.coefficient)>=minimum)?.[1];
}
function metricRelationshipCategory(pair){
  var test=qualifiedLevelTest(pair);
  if(test)return test.adjusted_p<=CORRELATION_CONFIRMATORY_P?'Significant qualified results':'Inconclusive';
  if(pair.status!=='descriptive'||!Number.isFinite(pair.r))return 'Unavailable';
  return pair.level_test?.status==='withheld'?'Qualification held':'Descriptive comparisons';
}
function correlationEvidenceTier(test){
  if(test.adjusted_p<=CORRELATION_CONFIRMATORY_P)return 'Significant';
  if(test.adjusted_p<=CORRELATION_EXPLORATORY_P)return 'Significant @ 90% (exploratory)';
  return 'Not significant';
}
function metricQualificationText(pair){
  var category=metricRelationshipCategory(pair);
  if(category==='Significant qualified results')return 'The weekly relationship met the significance cutoff.';
  if(category==='Inconclusive')return 'The weekly relationship did not meet the significance cutoff.';
  if(category==='Qualification held')return 'Qualification is on hold.'+(pair.level_test.reason?' '+pair.level_test.reason:' Descriptive results are available.');
  return category==='Descriptive comparisons'?'The results show how the measures moved together. Statistical significance is unavailable.':'';
}
function metricPairStatus(pair,evidence=false){
  var qualified=qualifiedLevelTest(pair);
  if(pair.status==="descriptive"&&(qualified||Number.isFinite(pair.r))){
    var r=qualified?.coefficient??pair.r;
    var size=Math.abs(r);
    if(size<1e-12)return 'These weeks show no clear direction between the two measures.';
    const xLabel=metricSentenceCase(relationshipMeasureLabel(pair));
    const fit=!qualified||qualified.method==='pearson'?pair.fit?.map(([x,y])=>[x,y/durationFactor()]):null;
    const R=xR(),strength=relationshipStrength(pair,R);
    const direction=({higher_is_better:1,lower_is_better:-1})[R?.analysis_setup?.direction||R?.metric?.direction];
    const y=r>0?'higher':'lower';
    const interpretation=direction?' '+(r>0?'Higher':'Lower')+' '+ml()+' is '+(Math.sign(r)===direction?'favorable':'unfavorable')+' in this analysis.':'';
    return 'Weeks with higher '+xLabel+' tended to have '+y+' '+ml()+'.'
      +(strength?' The relationship was '+strength.toLowerCase()+'.':'')+interpretation
      +(evidence&&fit?' '+estimatedRangeText(fit,relationshipMeasureTitle(pair),chartMetricAxis()):'');
  }
  return {constant:"At least one measure stayed constant across the comparable weeks.",
    insufficient_weeks:"Fewer than eight complete weeks had both measures.",
    no_overlap:"No eligible observations shared an agent, business date and work scope.",
    unavailable:"No eligible source values were available."}[pair.status]||"No usable result is available for this comparison.";
}
function metricPair(R,pair){
  var level=qualifiedLevelTest(pair);
  var scatter=level&&level.method!=='pearson'?{...pair,fit:null}:pair;
  var qualification=metricQualificationText(pair);
  const selectedTest=level?'<div class="scroll"><table aria-label="Significance for selected relationship"><thead><tr><th>Adjusted p-value</th><th>Significance</th></tr></thead>'
    +'<tbody><tr><td>'+esc(String(level.adjusted_p))+'</td><td>'+esc(correlationEvidenceTier(level))+'</td></tr></tbody></table></div>':'';
  var details=relationshipOverview(R.insights.metric_relationships,metricRelationshipCategory)
    +'<h4>Facts</h4><p>'+n0(pair.weeks.length)+' comparable weeks.</p>'+(qualification?'<p>'+esc(qualification)+'</p>':'')
    +(pair.status==='descriptive'?'<h4>Next step</h4><p>Check whether the pattern also appears within individual Lines of Business.</p>':'');
  return '<div id="g-metric-pair"><h4>'+esc(ML()+' and '+relationshipMeasureLabel(pair))+'</h4>'
    +gSlideResult(gSlideTakeaway(metricPairStatus(pair),details,{labels:R.insights.metric_relationships.map(relationshipMeasureLabel)}),
      pair.weeks.length?(observedState(R).relationshipView==="table"?selectedTest+pairedWeeklyTable(pair):componentPlot({},scatter,pair)):'')
    +'</div>';
}
function selectMetricRelationship(R,id){
  var pair=R.insights.metric_relationships.find(function(candidate){return candidate.id===id;});
  if(!pair)return;
  observedState(R).relationship=pair.id;
  setRelationshipVariable("g-metric-choice",pair.id);
  document.getElementById("g-metric-pair").outerHTML=metricPair(R,pair);
  var chart=document.getElementById("g-metric-relationships-card");
  chart.querySelectorAll("[data-metric-relationship]").forEach(function(button){
    button.setAttribute("aria-pressed",String(button.dataset.metricRelationship===pair.id));
  });
  updateSelectedTakeaway(chart);
  gRefreshGuide();
  sizeChartTables();
}
function selectComponentRelationship(R,id){
  var links=R.insights.component_links,row=links?.rows.find(candidate=>candidate.column===id);
  if(!row)return;
  observedState(R).component=id;
  setRelationshipVariable("g-component-choice",id);
  document.getElementById("g-component-plot").outerHTML=componentPlot(links,row);
  updateSelectedTakeaway(document.getElementById("g-component-relationships"));
  gRefreshGuide();
  sizeChartTables();
}
function gSignificanceMatrix(pairs,chosen){
  var points=pairs.map(pair=>[pair,qualifiedLevelTest(pair)]).filter(([,test])=>test);
  var descriptive=pairs.filter(pair=>pair.status==='descriptive'&&!qualifiedLevelTest(pair));
  var head='<section id="g-significance-matrix" class="g-significance-matrix" aria-labelledby="g-matrix-title"><h4 id="g-matrix-title">Relationship strength and significance</h4>';
  return head+(points.length?'<p>Choose a measure to see its scatterplot. Position shows strength and significance. The arrow shows direction.</p>'
    :'<p>No comparison has qualified significance for this selection.</p>')
    +'<div class="g-matrix-layout"><span class="g-matrix-y">Relationship strength ↑</span><div class="g-matrix-y-ticks"><div class="g-matrix-y-scale">'
    +'<span style="--tick:0%">1</span><span style="--tick:35.7%">0.50</span><span style="--tick:50%">0.30</span><span style="--tick:83.3%">0.10</span><span style="--tick:100%">0</span></div></div><div class="g-matrix-plot">'
    +'<div class="g-matrix-quadrants" aria-hidden="true"><span>Stronger · inconclusive</span><span>Stronger · significant</span>'
    +'<span>Smaller · inconclusive</span><span>Smaller · significant</span></div><div class="g-matrix-points">'
    +points.map(function([pair,test]){
      var p=test.adjusted_p,mag=Math.abs(test.coefficient),significant=p<=.05,stronger=mag>=.30;
      var x=significant?50+50*(.05-p)/.05:50*(1-p)/.95;
      var y=stronger?50+50*(mag-.30)/.70:50*mag/.30;
      var direction=test.coefficient<0?'negative':test.coefficient>0?'positive':'zero';
      var label=[pair.label,direction+' direction',stronger?'stronger':'smaller',significant?'significant':'inconclusive'].join(', ');
      return '<button type="button" class="g-matrix-point'+(x>=50?' g-matrix-point-end':'')+(significant?' g-matrix-significant':'')+(significant&&stronger?' g-matrix-priority':'')+'" data-metric-relationship="'+esc(pair.id)
        +'" aria-controls="g-metric-pair" aria-pressed="'+String(chosen.id===pair.id)+'" aria-label="'+esc(label)+'" style="--point-x:'+x+'%;--point-y:'+y+'%">'
        +'<span aria-hidden="true">'+(direction==='negative'?'↓':direction==='positive'?'↑':'—')+'</span><span class="g-matrix-label">'+esc(pair.label)+(significant?'':' · Inconclusive')+'</span></button>';
    }).join('')+'</div></div><div class="g-matrix-x"><span>1</span><span>0.05</span><span>0</span></div><div class="g-matrix-axes">Significance →</div></div>'
    +'<p class="muted">Axis spacing changes at the quadrant boundaries.</p>'
    +(descriptive.length?'<p class="muted">Descriptive comparisons</p><div class="g-matrix-descriptive">'+descriptive.map(pair=>
      '<button type="button" class="btn secondary" data-metric-relationship="'+esc(pair.id)+'" aria-controls="g-metric-pair" aria-pressed="'+String(chosen.id===pair.id)+'">'
      +esc(pair.label)+'</button>').join('')+'</div>':'')+'</section>';
}
function metricRelationships(R){
  var pairs=R.insights.metric_relationships;
  if(!pairs||!pairs.length)return '';
  var chosen=pairs.find(function(pair){return pair.id===observedState(R).relationship;})||pairs[0];
  return '<section id="g-metric-relationships-card" class="g-chart-container-box">'
    +'<div class="g-observed-filters">'+relationshipVariablePicker("g-metric-choice",pairs.map(pair=>[pair.id,relationshipMeasureLabel(pair)]),chosen.id)
    +reportChartControls("relationship",observedState(R))+'</div>'+metricPair(R,chosen)+'</section>';
}
function metricRelationshipChanges(pair){
  var changes=pair.changes||[];
  if(!changes.length)return pair.weeks.length?'<p class="muted">No consecutive weeks have both measures.</p>':'';
  var outcomeUnit=metricKind()==="percent"?"percentage points":durationUnitName(false);
  var direction='A correlation summary is unavailable for these changes.';
  if(Number.isFinite(pair.change_r)){
    direction='Observed Pearson correlation across '+n0(changes.length)+' changes was '
      +correlationReading(pair.change_r,pair.change_strength)+'.';
    if(Number.isFinite(pair.r)&&Math.abs(pair.r)>=1e-12&&Math.abs(pair.change_r)>=1e-12){
      direction+=' The direction '+(Math.sign(pair.r)===Math.sign(pair.change_r)?'matched':'differed from')
        +' the descriptive Pearson correlation across '+n0(pair.weeks.length)+' weekly levels, '
        +correlationReading(pair.r,pair.strength)+'.';
    }
  }
  var effect=pair.change_effect, slope='';
  if(effect){
    var incrementUnit=pair.unit==="supplied score"?"score units":pair.unit;
    if(effect.increment===1)incrementUnit=({contacts:"contact",surveys:"survey",seconds:"second","score units":"score unit"})[incrementUnit]||incrementUnit;
    var estimate=effect.estimate/durationFactor();
    slope='<p><strong>Descriptive slope.</strong> '+esc('A weekly change in '+metricSentenceCase(relationshipMeasureLabel(pair))+' that was '
      +relationshipReading(effect.increment)+' '+incrementUnit+' higher was associated with an estimated '
      +(estimate>0?'+':'')+relationshipReading(estimate)+' '+outcomeUnit+' difference in the weekly change in '+ml()+'.')+'</p>';
  }
  return '<details open class="g-values"><summary>Show consecutive-week changes ('+n0(changes.length)+')</summary>'
    +'<p>Each row compares two consecutive weeks with values for both measures. These are observed changes.</p>'
    +'<p>'+esc(direction)+'</p>'+slope
    +'<div class="scroll"><table><thead><tr><th scope="col">From week</th><th scope="col">To week</th>'
    +'<th scope="col">'+esc('Change in '+relationshipMeasureTitle(pair))+'</th>'
    +'<th scope="col">'+esc('Change in '+ML()+' ('+outcomeUnit+')')+'</th></tr></thead><tbody>'
    +changes.map(function(change){
      return '<tr><th scope="row">'+esc(change.from_week)+'</th><td>'+esc(change.to_week)+'</td>'
        +'<td>'+esc(relationshipReading(change.measure,21))+'</td><td>'+esc(relationshipReading(change.outcome/durationFactor(),21))+'</td></tr>';
    }).join('')+'</tbody></table></div></details>';
}
function pairedWeeklyTable(pair){
  return '<div class="scroll g-relationship-values" tabindex="0" aria-label="Paired weekly values"><table><thead><tr><th scope="col">Week of</th><th scope="col">'+esc(relationshipMeasureTitle(pair))+'</th><th scope="col">'+esc(ML()+' ('+durationUnitName(true)+')')+'</th><th scope="col">Measure observations</th><th scope="col">KPI observations</th></tr></thead><tbody>'
      +pair.weeks.map(function(week){return '<tr><th scope="row">'+esc(week.start)+'</th><td>'+esc(relationshipReading(week.measure,21))+'</td><td>'+esc(relationshipReading(week.outcome/durationFactor(),21))+'</td><td>'+n0(week.measure_count)+'</td><td>'+n0(week.outcome_count)+'</td></tr>';}).join('')
      +'</tbody></table></div>';
}
function metricRelationshipEvidence(pairs,R){
  if(!pairs||!pairs.length)return '';
  const showTests=pairs.some(qualifiedLevelTest);
  var summary='<div class="scroll"><table aria-label="Weekly relationship results"><thead><tr><th>Measure</th><th>Strength</th><th>Status</th>'
    +(showTests?'<th>Adjusted p-value</th>':'')+'<th>Comparable weeks</th><th>Ranking share</th><th>Cumulative</th></tr></thead><tbody>'
    +pairs.map(pair=>{const priority=pair.strength_priority,test=qualifiedLevelTest(pair);
      return '<tr><th scope="row">'+esc(relationshipMeasureLabel(pair))+'</th><td>'+esc(relationshipStrength(pair,R)||'—')+'</td><td>'
        +esc(test?correlationEvidenceTier(test):metricRelationshipCategory(pair))+'</td>'
        +(showTests?'<td>'+(test?esc(String(test.adjusted_p)):'—')+'</td>':'')+'<td>'+n0(pair.weeks.length)+'</td><td>'
        +(priority?n1(priority.share*100)+'%':'—')+'</td><td>'+(priority?n1(priority.cumulative*100)+'%':'—')+'</td></tr>';}).join('')+'</tbody></table></div>';
  return '<h3>Weekly metric relationship evidence</h3>'+chartAppliedScope({},R)
    +'<p>Each point represents one comparable week. The estimated pattern summarizes how the measures moved together across the observed range.</p>'+summary+pairs.map(function(pair){
    var stat=pair.status==="descriptive"?' Pearson correlation '+correlationReading(pair.r,pair.strength)+'.':'';
    var qualified=qualifiedLevelTest(pair);
    if(qualified)stat=' Qualified weekly-level test: '+LEVEL_TEST_METHODS[qualified.method]+'. Signed coefficient '
      +correlationReading(qualified.coefficient,relationshipStrength(pair,R))
      +'. Adjusted p-value '+String(qualified.adjusted_p)+'. '+correlationEvidenceTier(qualified)+'.';
    else if(pair.status==='descriptive')stat+=' '+metricQualificationText(pair);
    var priority=pair.strength_priority;
    var ranking=priority?' Share of the descriptive Pearson strength ranking score '+n1(priority.share*100)+'%. Cumulative share '+n1(priority.cumulative*100)+'%.'
      +(priority.within_cutoff?' This row falls within the 80% ranking cutoff.':''):'';
    var basis=pair.matched?(pair.source==="D03"?" Survey response business dates.":" Quality evaluation business dates.")
      +" Only agent-days with matching Line of Business and contact driver contribute on either side."
      :" Complete business weeks from the active primary data.";
    return '<section class="g-relationship-evidence" id="g-metric-evidence-'+esc(pair.id)+'"><h4>'+esc(relationshipMeasureLabel(pair))+'</h4><p>'
      +esc(metricPairStatus(pair,true)+stat+ranking+(pair.file?' KPI source: '+pair.outcome_file+'. Measure source: '+pair.file+'.'+basis:''))
        +'</p>'+(pair.weeks.length?'<details open class="g-values"><summary>Show paired weekly values</summary>'+pairedWeeklyTable(pair)+'</details>':'')+metricRelationshipChanges(pair)+'</section>';
  }).join('');
}
function componentRelationships(R){
  var links=R.insights.component_links;
  if(!links?.rows.length)return '';
  var selected=observedState(R).component;
  var chosen=links.rows.find(function(row){return row.column===selected;})||links.rows[0];
  return '<section id="g-component-relationships" class="g-chart-container-box" aria-labelledby="g-component-title"><h3 id="g-component-title">How components move with weekly performance</h3>'
    +'<div class="g-observed-filters">'+relationshipVariablePicker("g-component-choice",links.rows.map(row=>[row.column,row.label]),chosen.column)
    +reportChartControls("components",observedState(R))+'</div>'
    +componentPlot(links,chosen)+'</section>';
}
function componentLinkEvidence(links,R){
  if(!links)return '';
  var sources={D01:'Contact records with talk, hold and after-call work recorded',D03:'Customer surveys with a CSAT score and all compared ratings',D04:'Quality audits with a QA score and all compared factors'};
  if(links.outcome==='pass_rate')sources[links.source]=links.source==='D03'
    ?'Customer surveys with a satisfaction outcome and all compared ratings'
    :'Quality audits with a pass outcome and all compared factors';
  return '<section id="g-component-relationship-evidence"><h3>Weekly component relationships</h3>'+chartAppliedScope({},R)
    +'<p>'+esc(sources[links.source])+'. Each point pairs the component and outcome averages for one complete week. The estimated pattern shows how those values moved together. When a component contributes to the outcome, part of the relationship follows from how the outcome is calculated.</p>'
    +'<details class="g-values"><summary>How the estimated pattern was calculated</summary><p>The straight-line model requires eight complete paired weeks with variation. R² below 0.20 is a weak fit, 0.20 to 0.50 inclusive is intermediate, and above 0.50 is more pronounced.</p></details>'
    +'<div class="scroll"><table><thead><tr><th>Component</th><th class="n">Correlation</th><th>Strength</th><th class="n">R squared</th><th class="n">Slope</th></tr></thead><tbody>'
    +links.rows.map(function(row){return '<tr><td>'+esc(row.label)+'</td><td class="n">'+esc(correlationReading(row.r))+'</td><td>'+esc(row.strength||'—')+'</td><td class="n">'+componentStat(row.r_squared)+'</td><td class="n">'+componentStat(row.slope)+'</td></tr>';}).join('')
    +'</tbody></table></div><details open><summary>'+n0(links.weeks.length)+' weeks compared</summary><p class="muted">Week start and observations used</p><ul>'
    +links.weeks.map(function(week){return '<li>'+esc(week.start)+' · '+n0(week.count)+'</li>';}).join('')+'</ul></details>'
    +links.rows.map(row=>'<section id="g-component-evidence-'+esc(row.column)+'"><h4>'+esc(row.label)+' weekly pairs</h4>'
      +componentPlot(links,row,null,true)+'</section>').join('')+'</section>';
}
function insComponents(I,R,evidence=false){
  var c=I.components,rows=c?.rows.filter(row=>Number.isFinite(row.lost)&&row.lost>0)||[];
  if(!rows.length)return '';
  var qa=c.kind==='qa';
  var largest=Math.max(...rows.map(row=>row.share));
  var leaders=rows.filter(row=>row.share===largest);
  var message=leaders.length===1
    ?leaders[0].label+' accounted for '+n1(largest*100)+'% of the measured shortfall from the highest scores observed in the source file.'
    :n0(leaders.length)+' components tied for the largest share of the measured shortfall at '+n1(largest*100)+'% each.';
  var title='<h3>Measured component shortfalls</h3>'+(evidence?chartScopeTitle(R,'Component shortfall'):'');
  var noun=qa?'evaluations':'surveys',unit=qa?'points':'rating points';
  var basis='Each eligible record is compared with the highest value observed for that component in the source file.';
  var table='<div class="scroll"><table><thead><tr><th>Component</th><th>Eligible '+noun+'</th><th>Average</th><th>Observed source maximum</th><th>Shortfall ('+unit+')</th><th>Share</th></tr></thead><tbody>'
   +rows.map(p=>'<tr><th scope="row">'+esc(p.label)+'</th><td>'+n0(p.n)+'</td><td>'+relationshipReading(p.mean,21)+'</td><td>'+relationshipReading(p.full,21)
     +'</td><td>'+relationshipReading(p.lost,21)+'</td><td>'+relationshipReading(p.share*100,21)+'%</td></tr>').join('')+'</tbody></table></div>';
  if(evidence)return title+'<p>'+esc(message)+' '+basis+'</p>'+table;
  var state=observedState(R),maxLoss=Math.max(...rows.map(row=>row.lost));
  const axis=scaleArrowVertices(0,640,15,15,14.5,9.5,14.5).map(([y,x])=>x+','+y).join(' ');
  const graphic='<figure class="g-insights-plot-frame g-shortfall-plot" aria-label="Shortfalls by component">'
    +'<div class="g-shortfall-rows">'+rows.map(row=>'<div class="barrow" tabindex="0"'
      +readingDetailAttributes(row.label+' · '+relationshipReading(row.lost,21)+' '+unit+' lost · '+n0(row.n)+' eligible '+noun)
      +'><span>'+esc(row.label)+'</span><i aria-hidden="true" style="width:'+row.lost/maxLoss*100+'%"></i><span>'+esc(relationshipReading(row.lost))+'</span></div>').join('')
    +'<div class="barrow"><div class="g-shortfall-axis"><span>0</span><span>'+esc(relationshipReading(maxLoss))+'</span>'
    +'<svg viewBox="0 0 640 29" preserveAspectRatio="none" role="img" aria-label="Shortfall scale in '+unit+'"><polygon fill="var(--slate-400)" points="'+axis+'"/></svg></div></div></div></figure>';
  var facts='<h4>Facts</h4><p>'+esc(basis)+'</p>'+leaders.map(row=>'<p>'+esc(row.label+': '+displayNumber(row.lost,1)+' '+unit
    +' across '+n0(row.n)+' eligible '+noun+'.')+'</p>').join('');
  return '<section id="g-shortfalls-panel">'+reportChartControls("shortfalls",state)
    +gSlideResult(gSlideTakeaway(message,facts,{labels:leaders.map(row=>row.label)}),title+(state.shortfallsView==="table"?table:graphic))+'</section>';
}
function componentMovementValue(value,source,exact=false){
  if(value===null)return '—';
  if(!exact&&source==='D01')return fcValue(value);
  const unit={D01:durationUnitSymbol(),D03:'rating points',D04:'pts'}[source];
  return (exact?relationshipReading(source==='D01'?value/durationFactor():value,21):componentStat(value))+' '+unit;
}
function componentMovementScope(m){
  var s=m.selection;
  return '<p class="g-movement-scope">'+esc(s.group?'Team lead '+s.group:'All eligible agents and observations')
    +' · Before From '+esc(s.before_start)+' Until '+esc(s.before_end)+' ('+n0(m.counts[0])+' observations)'
    +' · After From '+esc(s.after_start)+' Until '+esc(s.after_end)+' ('+n0(m.counts[1])+' observations)</p>';
}
function componentMovementUnavailable(m){
  return m.reason||(m.counts.some(count=>!count)
    ?'At least one period has no eligible component observations. Try another date range or team lead.':'');
}
function componentMovementChart(m,title){
  var reason=componentMovementUnavailable(m);
  if(reason)return '';
  var values=m.rows.flatMap(row=>[row.before,row.after]),low=Math.min(...values),high=Math.max(...values);
  var left=238,right=640,bottom=m.rows.length*30+8;
  var minimumSpan={D01:Math.max(1,.1*durationFactor()),D03:.1,D04:1}[m.source];
  var scale=Math.max(Math.abs(low),Math.abs(high),minimumSpan);
  var lo=low/scale,hi=high/scale,midpoint=(lo+hi)/2;
  var span=Math.max((hi-lo)*1.16,minimumSpan/scale);
  lo=Math.max(-Number.MAX_VALUE/scale,midpoint-span/2);
  hi=Math.min(Number.MAX_VALUE/scale,midpoint+span/2);
  if(m.source==='D01'&&lo<0){hi=Math.min(Number.MAX_VALUE/scale,hi-lo);lo=0;}
  function x(value){return lo===hi?(left+right)/2:left+(right-left)*(value/scale-lo)/(hi-lo);}
  var chart='<svg class="g-chart" viewBox="0 0 760 '+(bottom+72)+'" role="group" aria-label="'+esc(title)+'">';
  var ticks=lo===hi?[low]:Array.from({length:5},(_,i)=>(lo+(hi-lo)*i/4)*scale);
  ticks.forEach(function(value){
    var at=x(value);
    chart+='<line class="gc-grid" x1="'+at+'" x2="'+at+'" y1="5" y2="'+bottom+'"/>'
      +'<text x="'+at+'" y="'+(bottom+15)+'" text-anchor="middle">'+esc(chartNumber(value,m.source==='D01'?durationFactor():1))+'</text>';
  });
  m.rows.forEach(function(row,i){
    var y=20+i*30,before=x(row.before),after=x(row.after),sign=Math.sign(after-before),tail=after-sign*Math.min(7,Math.abs(after-before));
    var change=row.change;
    var delta=change===null?'—':(change>0?'+':'')+(m.source==='D01'?componentStat(change/durationFactor())+' '+durationUnitSymbol():componentMovementValue(change,m.source));
    var title=row.label+' · Before '+componentMovementValue(row.before,m.source)+' · After '+componentMovementValue(row.after,m.source)+' · Change '+delta;
    chart+='<g class="g-movement-row" role="img" tabindex="0"'+readingDetailAttributes(title)+'><text x="224" y="'+(y+4)+'" text-anchor="end">'+esc(row.label)+'</text>'
      +'<rect class="g-movement-track" x="'+left+'" y="'+(y-9)+'" width="'+(right-left)+'" height="18" rx="4"/>'
      +'<line class="g-movement-line" x1="'+before+'" x2="'+after+'" y1="'+y+'" y2="'+y+'"/>'
      +'<circle class="g-movement-before" cx="'+before+'" cy="'+y+'" r="4"/>'
      +(sign?'<polygon class="g-movement-after" points="'+after+','+y+' '+tail+','+(y-4)+' '+tail+','+(y+4)+'"/>':'')
      +'<text class="g-movement-delta" x="746" y="'+(y+4)+'" text-anchor="end">'+esc(signedChartNumber(change,m.source==='D01'?durationFactor():1))+'</text></g>';
  });
  var axis={D01:'Component duration',D03:'Component rating',D04:'Component score'};
  const rail=scaleArrowVertices(left,right,15,15,bottom+36,9.5,14.5).map(([y,x])=>x+','+y).join(' ');
  return '<figure class="g-insights-plot-frame">'+chart+'<polygon fill="var(--slate-400)" points="'+rail+'"/>'
    +'<text x="'+((left+right)/2)+'" y="'+(bottom+66)+'" text-anchor="middle">'+esc(axis[m.source])+'</text></svg></figure>';
}
function componentMovementTable(m,title){
  var reason=componentMovementUnavailable(m);
  return (reason?'<p>'+esc(reason)+'</p>':'')
    +'<div class="scroll" tabindex="0" aria-label="'+esc(title)+'"><table><thead><tr><th scope="col">Component</th><th scope="col">Before average</th><th scope="col">After average</th><th scope="col">Change</th></tr></thead><tbody>'
    +m.rows.map(function(row){return '<tr><th scope="row">'+esc(row.label)+'</th>'+[row.before,row.after,row.change].map(value=>'<td class="n">'+esc(componentMovementValue(value,m.source,true))+'</td>').join('')+'</tr>';}).join('')
    +'</tbody></table></div>';
}
function componentMovementEvidence(R,m){
  if(!m)return gShowsPanel(R,"component-movement")
    ?'<section id="g-component-movement-evidence">'+chartScopeTitle(R,'Applied comparison scope')+'</section>':'';
  var source=(gReportDatasets(R)||[]).find(item=>item.code===m.source);
  return '<section id="g-component-movement-evidence"><h4>Before and After component evidence</h4>'
    +'<p>Source '+esc(source?.file||m.source)+'. Each average pools eligible observations with component values in its date range. Where shown, the circle marks Before and the arrowhead marks After.</p>'
    +componentMovementScope(m)+componentMovementTable(m,componentMovementTitle(R))+'</section>';
}
function movementFilterFields(R,draft){
  var m=R.insights.component_movement,start=R.scope.start,end=R.scope.end;
  return chartDateField('g-movement-before-start','Before From',draft.before_start,start,dayBefore(end))
    +chartDateField('g-movement-before-end','Before Until',draft.before_end,start,dayBefore(end))
    +chartDateField('g-movement-after-start','After From',draft.after_start,nextDay(draft.before_end),end)
    +chartDateField('g-movement-after-end','After Until',draft.after_end,nextDay(draft.before_end),end)
    +(m.groups.length?observedSelect('g-movement-group','Agent group by team lead',[['','All groups']].concat(m.groups.map(name=>[name,name])),draft.group):'');
}
function syncMovementDates(modal){
  var {before_start:start,before_end:end}=modal.draft,scope=modal.result.scope;
  var beforeValid=!!(start&&end&&scope.start<=start&&start<=end&&end<scope.end);
  for(var id of ['g-movement-after-start','g-movement-after-end']){
    var input=document.getElementById(id);
    input.disabled=!beforeValid;
    if(beforeValid)input.min=nextDay(end);
  }
}
function movementPreview(R,draft){
  var {before_start, before_end, after_start, after_end, group}=draft;
  var valid=!!(before_start&&before_end&&after_start&&after_end&&R.scope.start<=before_start&&before_start<=before_end
    &&before_end<after_start&&after_start<=after_end&&after_end<=R.scope.end);
  return {valid,text:valid?'Before '+before_start+' to '+before_end+' · After '+after_start+' to '+after_end+' · '+(group||'All groups')
    :'Choose two ordered, non-overlapping ranges within the report period.'};
}
function componentMovementTitle(R){
  var cut=observedState(R).baselineMovement,selected=R.insights?.component_movement?.selection;
  return cut&&selected&&['before_start','before_end','after_start','after_end'].every(key=>selected[key]===cut[key])
    ?'Performance comparison between the 1st and 2nd half of the baseline period'
    :'Performance comparison between the selected periods';
}
function componentMovementTakeaway(m){
  if(!m)return 'Choose at least two report dates with an eligible component source to compare periods.';
  var reason=componentMovementUnavailable(m);
  if(reason)return reason;
  var comparable=m.rows.filter(row=>Number.isFinite(row.change)&&Number.isFinite(row.before)&&Number.isFinite(row.after));
  if(!comparable.length)return 'No component had eligible values in both periods.';
  var greatest=Math.max(...comparable.map(row=>Math.abs(row.change)));
  if(greatest===0)return 'The compared component averages stayed the same across the two selected periods.';
  var leaders=comparable.filter(row=>Math.abs(row.change)===greatest);
  if(leaders.length>1)return n0(leaders.length)+' components tied for the largest change in either direction.';
  var row=leaders[0],before=componentMovementValue(row.before,m.source),after=componentMovementValue(row.after,m.source);
  return before===after?row.label+' had the largest measured change. Both values display as '+after+'.'
    :row.label+' had the largest change, from '+before+' in the first period to '+after+' in the second.';
}
function componentMovement(R){
  var m=R.insights.component_movement,state=observedState(R),title=componentMovementTitle(R);
  var takeaway=componentMovementTakeaway(m);
  if(!m)return gSlideTakeaway(takeaway);
  const reason=componentMovementUnavailable(m);
  return '<section id="g-component-movement" class="g-chart-container-box" aria-labelledby="g-component-movement-title"><h3 id="g-component-movement-title" data-slide-content-title>'+esc(title)+'</h3>'
    +'<div class="g-observed-filters">'+reportChartControls("movement",state)+'</div>'
    +componentMovementScope(m)+(reason?'<p class="g-movement-scope" role="status">'+esc(reason)+'</p>':'')
    +gSlideResult(gSlideTakeaway(takeaway,'',{labels:m.rows.map(row=>row.label)}),
      state.movementView==="table"?(reason?'':componentMovementTable(m,title))
      :componentMovementChart(m,title))
    +'<button type="button" id="g-movement-evidence-link" class="g-linkbtn" data-chapter="g-component-movement-evidence">See comparison in Evidence</button></section>';
}
function cartCondition(cart,step){
  var feature=cart.features[step.feature];
  if(step.threshold===null)return step.accepts_missing?'No value recorded':'Value recorded';
  var operator={"<=":"at or below","≤":"at or below",">":"above","<":"below",">=":"at or above","≥":"at or above"}[step.operator]||step.operator;
  return operator+' '+relationshipReading(step.threshold,21)+' '+reportUnitSymbol(feature.unit).replace(/^Supplied /i,'')
    +(step.accepts_missing&&step.has_missing?' or no value recorded':'');
}
function cartConditions(cart,path,showFitValues){
  return '<ol>'+path.conditions.map(function(step){
    var feature=cart.features[step.feature];
    var value=showFitValues&&Number.isFinite(step.fit_value)?' · Fit '+fcValue(step.fit_value):'';
    return '<li>'+esc(relationshipMeasureLabel(feature)+' ('+feature.source+') · '+cartCondition(cart,step)+value)+'</li>';
  }).join('')+'</ol>';
}
function cartWaterfall(cart,path,compact=false,showLabels=true){
  var fitValues=[cart.fit_baseline,...path.conditions.map(step=>step.fit_value)];
  var values=[...fitValues,path.later.observed];
  var missing=!Number.isFinite(cart.fit_baseline)?'The fit baseline is missing.'
    :!path.conditions.every(step=>Number.isFinite(step.fit_value))?'One or more fitted steps are missing.'
    :!Number.isFinite(path.later.observed)?'The historical check result is missing.':'';
  if(missing)return cartPeriodTable(path);
  var comparable=[cart.fit_baseline,...cart.paths.flatMap(item=>[...item.conditions.map(step=>step.fit_value),item.later.observed])]
    .filter(Number.isFinite);
  if(Number.isFinite(cart.target))comparable.push(cart.target);
  var low=Math.min(...comparable),high=Math.max(...comparable);
  var width=640,height=compact?112:150,gutter=showLabels&&Number.isFinite(cart.target)?horizontalTargetGutter(cart.target):0;
  var left=36,edge=width-gutter,slot=(edge-left)/values.length,inset=' style="padding-inline:'+(100*left/width)+'% '+(100*gutter/width)+'%"';
  var x=index=>left+slot*(index+.5);
  var y=value=>high===low?height/2:height-15-(height-30)*(value-low)/(high-low);
  const rail=scaleArrowVertices(15,height-15,15,15,16,9.5,14.5).map(([x,y])=>x+','+y).join(' ');
  var graph='<polygon class="g-cart-scale" fill="var(--slate-400)" points="'+rail+'"/>'
    +(Number.isFinite(cart.target)?'<line class="gc-target" x1="'+left+'" x2="'+edge+'" y1="'+y(cart.target)+'" y2="'+y(cart.target)+'"/>'+(showLabels?horizontalTargetTag(cart.target,edge,y(cart.target),edge):''):'');
  graph+='<line class="gc-line" x1="'+(x(0)-slot*.28)+'" x2="'+(x(0)+slot*.28)+'" y1="'+y(fitValues[0])+'" y2="'+y(fitValues[0])+'"/>';
  for(var i=1;i<fitValues.length;i++){
    var start=y(fitValues[i-1]),end=y(fitValues[i]),barLeft=x(i)-slot*.28;
    graph+='<line class="g-cart-connector" x1="'+(x(i-1)+slot*.28)+'" x2="'+barLeft+'" y1="'+start+'" y2="'+start+'"/>';
    graph+=start===end?'<line class="gc-line" x1="'+barLeft+'" x2="'+(x(i)+slot*.28)+'" y1="'+end+'" y2="'+end+'"/>'
      :'<rect class="g-cart-bar" x="'+barLeft+'" width="'+slot*.56+'" y="'+Math.min(start,end)+'" height="'+Math.abs(end-start)+'"/>';
  }
  var checkX=x(values.length-1),checkY=y(path.later.observed);
  graph+='<path class="g-cart-check" d="M '+checkX+' '+(checkY-6)+' l 6 6 -6 6 -6 -6 Z"/>';
  return '<div class="scroll" tabindex="0" aria-label="Historical path waterfall"><figure class="g-cart-stage'+(compact?' g-cart-compact':'')
    +'" style="margin:0;--cart-columns:'+values.length+';--cart-steps:'+path.conditions.length+'">'
    +'<div class="g-cart-labels"'+inset+'><strong>Fit baseline</strong><ol aria-label="Path conditions">'+path.conditions.map(function(step){
      var label=relationshipMeasureLabel(cart.features[step.feature]);
      return '<li><strong>'+esc(label)+'</strong><span>'+esc(cartCondition(cart,step))+'</span></li>';
    }).join('')+'</ol><strong>Historical check</strong></div>'
    +'<svg class="g-cart-plot" viewBox="0 0 '+width+' '+height+'" preserveAspectRatio="none" aria-hidden="true">'+graph+'</svg>'
    +'<div class="g-cart-values"'+inset+'>'+values.map(value=>'<strong tabindex="0"'+readingDetailAttributes(fcValue(value))+'>'+esc(chartNumber(value))+'</strong>').join('')+'</div>'
    +'</figure></div>';
}
function cartPeriodTable(path){
  var fit=path.fit,later=path.later;
  var result=value=>Number.isFinite(value)?esc(fcValue(value)):'Unavailable';
  return '<div class="scroll"><table><thead><tr><th scope="col">Period</th><th scope="col">Agent work cells</th>'
    +'<th scope="col">'+gCountLabel()+'</th><th scope="col">Observed '+esc(ML())+'</th><th scope="col">Fitted '+esc(ML())+'</th></tr></thead><tbody>'
    +'<tr><th scope="row">Fit period</th><td>'+n0(fit.cells)+'</td><td>'+n0(fit.observations)+'</td><td>'+result(fit.observed)+'</td><td>'+result(path.fitted)+'</td></tr>'
    +'<tr><th scope="row">Historical check period</th><td>'+n0(later.cells)+'</td><td>'+n0(later.observations)+'</td><td>'+result(later.observed)+'</td><td>—</td></tr></tbody></table></div>';
}
function cartStepTable(cart,path){
  var rows=[['Fit baseline','',cart.fit_baseline],...path.conditions.map(step=>[
    relationshipMeasureLabel(cart.features[step.feature]),cartCondition(cart,step),step.fit_value]),['Historical check','Complete path',path.later.observed]];
  return '<div class="scroll" tabindex="0" aria-label="Path steps and values"><table><thead><tr><th scope="col">Step</th><th scope="col">Condition</th><th scope="col">'+esc(chartMetricAxis())+'</th></tr></thead><tbody>'
    +rows.map(([step,condition,value])=>'<tr><th scope="row">'+esc(step)+'</th><td>'+esc(condition)+'</td><td>'+esc(Number.isFinite(value)?fcValue(value):'Unavailable')+'</td></tr>').join('')
    +'</tbody></table></div>';
}
function cartPath(cart,id,tableMode){
  var path=cart.paths.find(item=>String(item.id)===id)||cart.paths[0];
  var pathLabel='Path '+(cart.paths.indexOf(path)+1);
  var target=!Number.isFinite(cart.target)?'No single applicable target for this report':
    (cart.target_rule==="at_or_below"?'At or below ':cart.target_rule==="at_or_above"?'At or above ':'')+fcValue(cart.target);
  var attainment=path.later.target_met===undefined?'':(path.later.target_met?'. The historical check met this target.':'. The historical check missed this target.');
  var facts='<h4>Facts</h4><p>'+esc(cart.later_dates.join(' to ')+' · '+n0(path.later.cells)+' agent work cells · '
    +n0(path.later.observations)+' '+gCountLabel().toLowerCase()+'.')+'</p><p>'+esc(target+attainment)+'</p>';
  var answer=Number.isFinite(path.later.observed)?pathLabel+' recorded '+fcValue(path.later.observed)+' during the historical check.'
    :'The historical check result is unavailable for '+pathLabel+'.';
  return gSlideResult(gSlideTakeaway(answer,facts),tableMode?cartPeriodTable(path):cartWaterfall(cart,path,true,chartLabelsShown(observedState(xR()),'cart')));
}
function selectCartPath(R,id){
  var cart=R?.insights?.cart_profiles,selection=document.getElementById("g-cart-selection");
  if(!selection||!cart?.paths.some(path=>String(path.id)===id))return;
  observedState(R).cartPath=id;
  document.getElementById("g-cart-path").value=id;
  selection.innerHTML=cartPath(cart,id,observedState(R).cartView==="table");
  updateSelectedTakeaway(document.getElementById("g-cart-profiles"));
  gRefreshGuide();
}
function cartProfiles(R){
  var cart=R.insights.cart_profiles;
  if(!cart)return '';
  var saved=observedState(R).cartPath;
  var selection=cart.paths.some(path=>String(path.id)===saved)?saved:String(cart.paths[0]?.id);
  var body=cart.paths.length?'<p>'+n0(cart.paths.length)+' of '+n0(cart.terminal_count)+' paths have enough coverage in both historical periods. '
    +'Fit period '+esc(cart.fit_dates.join(' to '))+' · Historical check period '+esc(cart.later_dates.join(' to '))+'.</p>'
    +'<div class="g-observed-filters">'+observedSelect("g-cart-path","Terminal path",cart.paths.map((path,index)=>[String(path.id),"Path "+(index+1)]),selection)
    +reportChartControls("cart",observedState(R),true,observedState(R).cartView!=='table'&&Number.isFinite(cart.target))+'</div>'
    +'<div id="g-cart-selection" aria-live="polite">'+cartPath(cart,selection,observedState(R).cartView==="table")+'</div>'
    :gSlideTakeaway(cart.reason)+'<button type="button" class="g-linkbtn" data-chapter="g-cart-evidence">See profile eligibility in Evidence</button>';
  return '<section id="g-cart-profiles" class="g-chart-container-box" aria-labelledby="g-cart-title"><h3 id="g-cart-title">Historical CART performance profiles</h3>'
    +''+body+'</section>';
}
function cartEvidence(cart){
  if(!cart)return '';
  var dates=cart.fit_dates?'<p>Fit period '+esc(cart.fit_dates.join(' to '))+'. Historical check period '+esc(cart.later_dates.join(' to '))+'.</p>':'';
  var features=cart.features.length?'<div class="scroll"><table><thead><tr><th scope="col">Input</th><th scope="col">Source and origin</th>'
    +'<th scope="col">Role</th><th scope="col">Available</th><th scope="col">Work cells without a value</th></tr></thead><tbody>'
    +cart.features.map(item=>'<tr><th scope="row">'+esc(relationshipMeasureTitle(item))+'</th><td>'+esc(item.source+' · '+item.origin+(item.column?' · '+item.column:''))+'</td><td>'
      +esc(item.role)+'</td><td>'+esc(item.availability)+'</td><td>'+n0(item.missing)+'</td></tr>').join('')+'</tbody></table></div>':'';
  var paths=cart.paths.length?'<div class="scroll"><table><caption>Eligible terminal paths</caption><thead><tr><th>Path</th><th>Factor count</th><th>Historical check '+esc(ML())+'</th></tr></thead><tbody>'
    +cart.paths.map((path,index)=>'<tr><th scope="row">Path '+(index+1)+'</th><td>'+n0(path.conditions.length)+'</td><td>'+(Number.isFinite(path.later.observed)?esc(fcValue(path.later.observed)):'Unavailable')+'</td></tr>').join('')
    +'</tbody></table></div>':'';
  return '<section id="g-cart-evidence"><h3>Historical CART fit and coverage</h3><p>'+esc(cart.method)+' (scikit-learn '+esc(cart.library_version)+'). '
    +n0(cart.cells)+' agent work cells and '+n0(cart.observations)+' eligible observations from '+esc(cart.outcome_source)
    +'. A work cell is an agent, business date, Line of Business and contact driver. The fit weights each cell by the count used for the selected KPI.</p>'
    +'<p>Inputs are selected on fit dates. The selected KPI and its components are excluded. Roster, staffing and auxiliary inputs need historical work-cell attribution and availability before they can enter this view.</p>'
    +dates+(cart.reason?'<p>'+esc(cart.reason)+'</p>':'')+features+paths
    +cart.paths.map(function(path,index){
      return '<section id="g-cart-evidence-'+path.id+'"><h4>Path '+(index+1)+'</h4>'
        +(Number.isFinite(cart.fit_baseline)?'<p>Fit baseline '+esc(fcValue(cart.fit_baseline))+'.</p>':'')+cartConditions(cart,path,true)
        +'<details><summary>Show fit steps</summary>'+cartWaterfall(cart,path)+cartStepTable(cart,path)+'</details>'+cartPeriodTable(path)+'<p>Fit period '+n0(path.fit.agents)+' agents over '+n0(path.fit.dates)+' dates. Historical check period '+n0(path.later.agents)+' agents over '+n0(path.later.dates)+' dates.</p></section>';
    }).join('')+'</section>';
}
function gCh3(R){
  var I=R&&R.insights;
  if(!I)return gArt("chapter-factors",2,"Performance Factors","No group comparisons were tested for this selection.",'<p>See observed results by Line of Business and contact driver in What Happened.</p>',xb("Performance factors","na"));
  var groups=gShowsPanel(R,"group-vs-rest")?insSegments(R):"";
  var cohorts=gShowsPanel(R,"agent-cohorts")?insCohorts(I,R):"",mix=gShowsPanel(R,"period-change")?insMix(I,R):"";
  var relationships=gShowsPanel(R,"relationships");
  var body=gQuestionSlide("g-slide-relationships","Which measures moved with weekly "+ml()+"?",relationships?metricRelationships(R):"")
    +gQuestionSlide('g-factor-comparisons','How did each group compare with the rest on shared work?',groups)
    +gQuestionSlide('g-factor-direct-gaps','What gaps showed up between specific groups?',gShowsPanel(R,"group-pair-gaps")?directGapPanel(R):'')
    +gQuestionSlide('g-factor-agent-groups','How did ranked agent cohorts compare?',cohorts)
    +gQuestionSlide('g-factor-period-change','What contributed to the change between periods?',mix?''+mix:'')
    +gQuestionSlide('g-factor-driver-impact',contactSlideViews(R)[0]?.[0]==='chart'
      ?'Which contact types have higher or lower '+ml()+'?'
      :'Which contact drivers had the largest volume-weighted gaps?',gContactSlide(R))
    +gQuestionSlide('g-factor-constraints','Which controllable constraints were recorded most often?',gShowsPanel(R,'constraints')?insConstraints(I,R):'')
    +gQuestionSlide('g-factor-shortfalls','Which components accounted for the largest shortfalls?',gShowsPanel(R,'shortfalls')?insComponents(I,R):'')
    +gQuestionSlide('g-slide-component-movement','How did components change between the selected periods?',gShowsPanel(R,"component-movement")?componentMovement(R):"")
    +gQuestionSlide('g-slide-component-relationships','How did components move with the weekly result?',relationships?componentRelationships(R):"")
    +gQuestionSlide('g-slide-cart','What did the historical check show for each profile?',gShowsPanel(R,"cart")?cartProfiles(R):"");
  if(!body)body='<p>The selected questions have no available results in this scope. See Evidence for coverage.</p>';
  return gArt("chapter-factors",2,"Performance Factors","Compare groups, contact drivers and measures linked with "+ml()+".",body,xb("Performance factors","calc"));
}
function scenarioComparison(s){
  if(!Number.isFinite(s.baseline)||!Number.isFinite(s.after))return '';
  const marks=[['Observed baseline',s.baseline,'var(--slate-700)'],['Modeled endpoint',s.after,'var(--aegean-700)']];
  if(Number.isFinite(s.target))marks.push(['Target',s.target,'var(--accent)']);
  const values=marks.map(([,value])=>value),low=Math.min(...values),high=Math.max(...values);
  const left=178,right=582,bottom=marks.length*34+8;
  const scale=Math.max(Math.abs(low),Math.abs(high),1),lo=low/scale,hi=high/scale;
  const x=value=>low===high?(left+right)/2:left+14+(right-left-28)*((value/scale-lo)/(hi-lo));
  const y=index=>22+index*34;
  const chartTicks=(low===high?[low]:[low,(lo+(hi-lo)/2)*scale,high]).map(value=>{
    const at=x(value);
    return '<line class="gc-grid" x1="'+at+'" x2="'+at+'" y1="6" y2="'+bottom+'"/>'+runDateTick(at,bottom,chartNumber(value));
  }).join('');
  const points=marks.map(([label,value,color],index)=>{
    const cy=y(index),cx=x(value);
    return '<text x="'+(left-10)+'" y="'+(cy+4)+'" text-anchor="end">'+label+'</text>'
      +'<circle class="g-scenario-comparison-mark" cx="'+cx+'" cy="'+cy+'" r="5" fill="'+color+'" role="img" tabindex="0"'
      +readingDetailAttributes(label+' · '+fcValue(value))+'/>';
  }).join('');
  const rail=scaleArrowVertices(left,right,15,15,bottom+38,9.5,14.5).map(([a,b])=>b+','+a).join(' ');
  return '<figure class="g-insights-plot-frame"><svg class="g-chart" viewBox="0 0 610 '+(bottom+69)+'" role="group" aria-label="Scenario comparison for '+esc(ml())+'">'
    +chartTicks+'<path class="g-run-axis" d="M'+left+' '+bottom+'H'+right+'"/>'
    +'<line class="g-scenario-transition" x1="'+x(s.baseline)+'" y1="'+y(0)+'" x2="'+x(s.after)+'" y2="'+y(1)+'" stroke="var(--aegean-700)"/>'
    +points+'<polygon fill="var(--slate-400)" points="'+rail+'"/><text x="'+((left+right)/2)+'" y="'+(bottom+63)
    +'" text-anchor="middle">'+esc(ML())+'</text></svg></figure>';
}
function scenarioGlidepath(s,showLabels){
  var weeks=(s.glidepath||{}).weeks;
  if(!weeks||!weeks.length)return '';
  var points=[{week:0,value:s.baseline}].concat(weeks),last=weeks[weeks.length-1];
  var references=[s.baseline,last.value,s.target].filter(Number.isFinite);
  var min=Math.min(...references),max=Math.max(...references),pad=Math.max((max-min)*.12,Number.EPSILON);
  var lo=min-pad,hi=max+pad;
  var left=76,right=640-horizontalTargetGutter(showLabels?s.target:null),top=18,bottom=120;
  function x(week){return left+(right-left)*week/last.week;}
  function y(value){return hi===lo?(top+bottom)/2:bottom-(bottom-top)*(value-lo)/(hi-lo);}
  var heading='Illustrative '+last.week+'-week glidepath';
  var ticks=runValueGrid(min,max,y,left,right);
  var line=points.map(function(p){return x(p.week)+','+y(p.value);}).join(' ');
  var markers=points.map(function(p){
    var label=p.week?'Week '+p.week:'Baseline';
    return '<circle role="img" tabindex="0"'+readingDetailAttributes(label+' · '+fcValue(p.value))+' cx="'+x(p.week)+'" cy="'+y(p.value)+'" r="3.5" fill="var(--accent)"/>'
      +runDateTick(x(p.week),bottom,label,p.week===last.week?'end':'middle');
  }).join('');
  var rail=scaleArrowVertices(top,bottom,12,12,35,4,9).map(pair=>pair.join(',')).join(' ');
  return '<figure class="g-insights-plot-frame"><div class="g-chart-head"><strong>'+heading+'</strong></div>'
    +'<svg class="g-chart" viewBox="0 0 640 162" role="group" aria-label="'+esc(heading+' for '+ml())+'">'+ticks
    +'<path class="g-run-axis" d="M'+left+' '+top+'V'+bottom+'H'+right+'"/>'
    +'<polygon fill="var(--slate-400)" points="'+rail+'"/>'
    +'<text class="g-run-tick" transform="translate(14 '+((top+bottom)/2)+') rotate(-90)" text-anchor="middle">'+esc(ML())+'</text>'
    +(Number.isFinite(s.target)?'<line class="gc-target" x1="'+left+'" x2="'+right+'" y1="'+y(s.target)+'" y2="'+y(s.target)+'"/>'+(showLabels?horizontalTargetTag(s.target,right,y(s.target),right):''):'')
    +'<polyline fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="5 4" points="'+line+'"/>'+markers+'</svg></figure>';
}
function insScenario(I,R,evidence=false){var s=I.scenario;if(!s||!I.constraints)return '';
  if(s.blocked){
    var reason={"TARGET-REQUIRED":"An applicable target is needed to size the improvement.",
      "MAXIMUM-REQUIRED":"The metric needs a governed scale maximum to size the improvement.",
      "BASELINE-REQUIRED":"The selection has no eligible baseline for sizing.",
      "NO-LIFT":"The applicable requirement has no direction for sizing improvement."}[s.blocked]
      ||"The selected inputs do not support a lift estimate.";
    return evidence?'<h3>Conditional improvement scenario</h3><p>'+esc(reason)+'</p>'
      :gSlideTakeaway('Estimated improvement is unavailable.','<h4>Facts</h4><p>'+esc(reason)+'</p>');
  }
  var state=observedState(R);
  var adoption=Math.round(s.adoption*100)+'%',tgt=Number.isFinite(s.target)?fcValue(s.target):'';
  var glidepath=scenarioGlidepath(s,chartLabelsShown(state,'scenario'));
  var target=s.baseline_target_met===true?'The observed baseline already meets the '+tgt+' target.'
    :s.target_met===true?'The scenario meets the '+tgt+' target.':s.target_met===false?'The scenario falls short of the '+tgt+' target.':'';
  var nextStep=s.target_beyond_modeled_lift===true?'Review remaining constraints and involve the client or other parties who can help resolve those outside the team’s control.':'';
  if(s.target_met===false&&Number.isFinite(s.adoption_to_meet_target))target+=' The scenario reaches it at about '+Math.round(s.adoption_to_meet_target*100)+'% adoption.';
  if(s.target_beyond_modeled_lift===true)target+=' Required adoption rate: more than 100%.';
  var readings=[['Observed baseline',s.baseline],
    ...(glidepath?s.glidepath.weeks.map(row=>['Week '+row.week,row.value]):[['Modeled endpoint',s.after]]),
    ...(Number.isFinite(s.target)?[['Target',s.target]]:[])];
  var table='<div class="scroll"><table><thead><tr><th>Reading</th><th>'+esc(chartMetricAxis())+'</th></tr></thead><tbody>'
    +readings.map(([label,value])=>'<tr><th scope="row">'+label+'</th><td>'+esc(relationshipReading(value/durationFactor(),21)
      +' '+durationUnitSymbol())+'</td></tr>').join('')+'</tbody></table></div>';
  var sizing='If the uploaded counts describe the baseline, the scenario allocates improvement by controllable occurrence share.'
    +(glidepath?' The eight-week illustration spreads the modeled change evenly.':'');
  var incomplete=s.delivery_status==="incomplete";
  var answer=incomplete
    ?(s.total_lift>0?'The deliverable recommendations provide a partial modeled change of '+insDifferenceSize(s.total_lift)+'.'
      :'The selected recommendations do not establish a deliverable lift estimate.')
    :s.total_lift>0
    ?'At '+adoption+' adoption, modeled '+ml()+' is '+fcValue(s.after)+' from an observed baseline of '+fcValue(s.baseline)+'.'
    :'The model estimates zero improvement at '+adoption+' adoption.';
  var facts=(incomplete?'<p>Adoption '+esc(adoption)+'.</p>':'')+'<p>'+esc(sizing)+'</p>'+(target?'<p>'+esc(target)+'</p>':'')
    +(incomplete?'<p>Some required actions are absent from the selected recommendations. Allocated shares held out of the deliverable subtotal: '
      +esc(insDifferenceSize(s.withheld_lift))+'.</p>':'')
    +(Number.isFinite(s.after)&&Number.isFinite(s.baseline)?'<p>Modeled change '+esc(insSignedGap(s.after-s.baseline))+'.</p>':'')
    +(s.target_met===false?'<p>Remaining gap '+esc(insDifferenceSize(s.after-s.target))+'.</p>':'')
    +(nextStep?'<h4>Next step</h4><p>'+esc(nextStep)+'</p>':'');
  if(evidence)return '<h3>Conditional improvement scenario</h3><p>'+esc(answer)+'</p>'+facts+table;
  var comparison=scenarioComparison(s);
  var visual=state.scenarioView==="table"?table:state.scenarioView==="glidepath"?glidepath:comparison;
  return '<section id="g-scenario-panel" class="g-chart-container-box g-help-scenario" aria-labelledby="g-help-scenario-title">'
   +(comparison?'<div class="g-observed-filters">'+reportChartControls("scenario",state,true,state.scenarioView==='glidepath'&&Number.isFinite(s.target))+'</div>':'')
   +gSlideResult(gSlideTakeaway(answer,'<h4>Facts</h4>'+facts),
    (visual?'<h3 id="g-help-scenario-title">Conditional improvement scenario</h3>'+visual:''))+'</section>';
}
function insActionTitle(c){
  return c.title||'Review '+(c.lever||c.category).toLowerCase();
}
function insActionStatus(c){return (c.status==='approved'?'Recommendation':'Draft recommendation')+' · '+(c.action_kind==='investigate'?'Investigation':'Action');}
var ACTION_CATEGORY_STYLES={"Human performance":"people","Process and knowledge":"process","Technology and infrastructure":"technology",
  "Workforce management":"workforce","Client constraints":"client"};
function actionLiftText(c,scenario){
  if(!Number.isFinite(c.lift))return c.lift_reason||'Conditional lift is unavailable for this action.';
  if(c.delivery_reason)return 'The scenario total excludes this action’s allocated lift of '+insDifferenceSize(c.lift)+'.';
  if(c.lift===0)return 'The model allocates zero lift to this action.';
  return 'Conditional lift '+insDifferenceSize(c.lift)+(Number.isFinite(scenario?.adoption)?' at '+Math.round(scenario.adoption*100)+'% adoption': '')
    +', assuming the undated constraint counts cover the baseline.';
}
function actionFollowups(c){
  return c.also_review?.length?'<h5>Also review</h5><ul>'+c.also_review.map(item=>'<li>'+esc(item.text)+'</li>').join('')+'</ul>':'';
}
function insCard(c,index,sharedSteps){
  var pre=(c.before_you_act||[]).filter(step=>!sharedSteps.includes(step));
  var statement=!c.delivery_reason&&Number.isFinite(c.lift)&&c.lift>0?c.text.replace(/[.!?]$/,'')+', with a conditional lift of '+insDifferenceSize(c.lift)+'.':c.text;
  var category=ACTION_CATEGORY_STYLES[c.category];
  return '<article class="x-card"'+(category?' data-action-category="'+category+'"':'')
    +'><h4>'+esc(insActionTitle(c))+'</h4><p class="muted">'+esc(insActionStatus(c))+'</p><p>'+esc(statement)+'</p>'
    +(c.delivery_reason?'<p>'+esc(c.delivery_reason)+'</p>':'')+pre.map(step=>'<p>'+esc(step)+'</p>').join('')
    +'<button type="button" class="g-linkbtn" data-action-evidence="'+index+'">View supporting Evidence</button></article>';
}
function insActionEvidence(c,index,scenario){
  var pre=(c.before_you_act||[]).length?'<p class="muted"><strong>Before you act</strong></p><ul>'+c.before_you_act.map(function(step){return '<li>'+esc(step)+'</li>';}).join('')+'</ul>':'';
  var lim=(c.limitations||[]).length?'<p class="muted">'+(c.limitations||[]).map(esc).join(' ')+'</p>':'';
  var lift='<p>'+esc(actionLiftText(c,scenario))+'</p>';
  var pools=(c.pool_allocations||[]).map(pool=>'<li>'+esc(pool.level2+' · '+displayNumber(pool.count,0,6)+' occurrences · '
    +percentNumber(pool.share*100)+'% of controllable occurrences · '+percentNumber(pool.allocation_fraction*100)
    +'% of pool allocated to this action')+'</li>').join('');
  var score=Number.isFinite(c.opportunity_score)?displayNumber(c.opportunity_score,1):'Unavailable';
  var ranking='<p>Priority score '+score+' · Urgency '+displayNumber(c.urgency,1)+' of 5. '
    +'Distinct contributing analyses '+n0(c.recurrence_analyses?.length||0)+'.</p>';
  var change=c.worsening_available?'<p>In scope, the first calendar half was '+esc(fcValue(c.first_half))+' and the second was '+esc(fcValue(c.second_half))+'.</p>'
    :'<p>'+esc(c.worsening_reason||'A change across calendar halves is unavailable for this opportunity.')+'</p>';
  var mon=c.monitoring&&c.monitoring.review_after_weeks?'<p class="muted">Review the result after '+c.monitoring.review_after_weeks+' weeks.</p>':'';
  var note=c.long_description?'<p>'+esc(c.long_description)+'</p>':'';
  var details=note+pre+lim+mon;
  var rank=c.rank?'Rank '+n0(c.rank)+' in this category'+(c.tied?' · Tied category score':'')
    +(c.overall_tied?' · Tied score among selected cards':''):'';
  return '<article class="x-card" id="g-action-evidence-'+index+'"><div class="g-chart-head"><span class="g-kpi-badge g-neutral">'+(c.status==='approved'?'Recommendation':'Draft recommendation')+'</span>'
    +(rank?'<span class="muted">'+rank+'</span>':'')+'</div><h4>'+esc(insActionTitle(c))+'</h4><p>'+esc(c.text)+'</p>'
    +lift+ranking+change+(c.delivery_reason?'<p>'+esc(c.delivery_reason)+'</p>':'')+(pools?'<ul>'+pools+'</ul>':'')+actionFollowups(c)
    +'<details class="g-values"><summary>Action details</summary><p>'+esc(c.opportunity_id)+' · Template revision '+n0(c.entry_version)+'.</p>'
    +'<p>Disposition '+esc(c.disposition||'selected')+' · Primary claim '+esc(c.claim_status||'descriptive')+'.</p>'
    +'<p>Supporting opportunity IDs '+esc((c.member_ids||[]).join(', '))+'.</p>'
    +(c.covered_followups?.length?'<p>Covered follow-ups stay in the trace because this recommendation is outside the shortlist.</p>':'')
    +details+'</details></article>';
}
function rankedActionSummary(I){
  return (I.cards||[]).filter(card=>card.opportunity_score>0&&!card.delivery_reason).slice(0,5);
}
function actionRecommendationEvidence(I){
  var selected=I.cards||[],overflow=I.other_recommendations||[];
  var attribution=I.action_attribution,scope=attribution?.scope;
  if(!selected.length&&!overflow.length&&!attribution)return '';
  var context=Object.entries(I.action_context||{}).map(([role,value])=>{
    var label=role==='CV'?'Countervailing metric':'North-star metric';
    return '<li>'+esc(label+' · '+(value.metric?metricInfo(value.metric).label:'None defined')
      +' · '+(Number.isFinite(value.coefficient)?'weekly correlation '+correlationReading(value.coefficient,value.strength)+' from '
        +n0(value.weeks)+' paired weeks'+(value.source?' in '+value.source:''):'correlation unavailable ('+value.status.replaceAll('_',' ')+')')
      +' · expected '+value.expected_sign+' sign · '+n0(value.points)+' urgency points')+'</li>';
  }).join('');
  var routeNotes=(attribution?.routes||[]).map(item=>'<li>'+esc(item.rule+' · '+item.status+' · '+(item.reason||item.candidate||item.covering||''))+'</li>').join('');
  var dispositions=[...(attribution?.coverage||[]),...(attribution?.withheld||[])].map(item=>'<li>'+esc((item.title||item.finding||item.instance_id)
    +' · '+(item.reason||('Covered by '+item.covering)))+'</li>').join('');
  var basis=scope?'<p>'+esc(scope.period.join(' to ')+' · '+n0(scope.count)+' '+gCountLabel().toLowerCase())+'</p>':'';
  return '<h3>Recommendation evidence</h3>'+(context?'<p>These urgency inputs apply across the report.</p><ul>'+context+'</ul>':'')
    +basis+selected.map((card,index)=>insActionEvidence(card,index,I.scenario)).join('')
    +(overflow.length?'<h4>Other recommendations</h4>'+overflow.map((card,index)=>insActionEvidence(card,selected.length+index,I.scenario)).join(''):'')
    +((routeNotes||dispositions)?'<details><summary>Combination and candidate checks</summary><ul>'+routeNotes+dispositions+'</ul></details>':'');
}
function externalPriorityPanel(I,R,evidence=false){
  var result=I.external_potential,rows=result?.priorities;
  if(!result?.total_occurrences)return '';
  var scope=displayNumber(result.total_occurrences,0,6)+' uncontrollable occurrences were recorded for this account. The counts have no dates or contact types.';
  var premise='If the counts cover the baseline, estimated external potential uses '+Math.round(result.adoption*100)
    +'% adoption. Combining it with the internal scenario would count the same improvement room twice.';
  var total=Number.isFinite(result.total_potential)?insDifferenceSize(result.total_potential):'Unavailable';
  const priorities=new Map(rows.map(row=>[JSON.stringify([row.category,row.title]),row]));
  let running=0;
  const recorded=(result.pool_ledger||[]).map((row,index,ledger)=>{
    running+=row.count;
    const priority=priorities.get(JSON.stringify([row.category,row.label]));
    const cumulative=index===ledger.length-1?1:Math.min(1,running/result.total_occurrences);
    return {...row,key:row.category+' · '+row.label,cumulative,vital_few:!!priority,priority};
  });
  const unclassified=recorded.filter(row=>row.unclassified).reduce((count,row)=>count+row.count,0);
  var table='<div class="scroll" tabindex="0" aria-label="Recorded external priorities"><table><thead><tr><th>Recorded issue</th><th>Category</th><th>Occurrences</th><th>Share</th><th>Cumulative</th><th>External potential</th><th>Status</th></tr></thead><tbody>'
    +recorded.map(row=>'<tr><th scope="row">'+esc(row.label)+'</th><td>'+esc(row.category)+'</td><td>'+relationshipReading(row.count,21)+'</td><td>'
      +relationshipReading(row.share*100,21)+'%</td><td>'+relationshipReading(row.cumulative*100,21)+'%</td><td>'
      +(Number.isFinite(row.priority?.lift)?esc(insDifferenceSize(row.priority.lift)):'—')+'</td><td>'
      +(row.unclassified?'Needs classification':row.priority?'Priority':'Outside the priority set')+'</td></tr>').join('')+'</tbody></table></div>';
  var facts='<h4>Facts</h4><p>'+esc(scope)+'</p>'+(unclassified?'<p>'+relationshipReading(unclassified,21)+' occurrences were unclassified.</p>':'')
    +'<p>Total intangible external potential '+esc(total)+'. '+esc(premise)+'</p>';
  var answer=rows.length?rows[0].title+' ranks first among recorded priorities for external involvement.'
    :'No classified constraint qualifies as a priority for external involvement.';
  if(evidence)return '<h3>External priorities</h3><p>'+esc(answer)+'</p>'+facts+table;
  const state=observedState(R);
  return '<section id="g-external-priorities" class="g-chart-container-box"><div class="g-observed-filters">'+reportChartControls('external',state)+'</div>'
    +gSlideResult(gSlideTakeaway(answer,facts+gNextSteps(rows.map(row=>row.category+' · '+row.title),
      'Confirm which baseline dates the recorded issue counts cover before raising each issue with external owners.'),{labels:rows.flatMap(row=>[row.category,row.title])}),
      '<h3 class="g-insights-chart-title">Uncontrollable occurrences by label</h3>'+(state.externalView==='table'?table:
        paretoChart(recorded,'Uncontrollable occurrences','Share of recorded uncontrollable occurrences (%)','Priorities for external involvement')))+'</section>';
}
function gCh4(R){
  var I=R&&R.insights;
  if(!I)return gArt("chapter-help",4,"What Could Help","No recommendations are available for this selection.","",xb("What could help","na"));
  var cards=I.cards||[];
  var priority=rankedActionSummary(I)[0];
  var categoryTotals=Object.entries(I.category_lift||{});
  var commonSteps=cards.length>1?[...new Set(cards[0].before_you_act||[])].filter(step=>cards.every(card=>card.before_you_act?.includes(step))):[];
  var actionCategories=[...new Set(cards.map(card=>card.category))].map(name=>{
    var lift=categoryTotals.find(([category])=>category===name)?.[1];
    return ['category',name+(Number.isFinite(lift)?' · '+insDifferenceSize(lift):''),'<span class="g-action-category-key" aria-hidden="true" data-action-category="'+esc(ACTION_CATEGORY_STYLES[name]||'')+'"></span>'];
  });
  var priorityFacts=(priority?.pool_allocations||[]).map(pool=>pool.level2+' accounted for '+percentNumber(pool.share*100)
    +'% of recorded controllable occurrences.');
  if(priority?.worsening_available)priorityFacts.push(ML()+' was '+fcValue(priority.first_half)+' in the first calendar half and '
    +fcValue(priority.second_half)+' in the second.');
  var adoption=I.scenario?.adoption;
  var actionFacts=(priorityFacts.length||Number.isFinite(adoption)?'<h4>Facts</h4>':'')
    +(priorityFacts.length?'<ul>'+priorityFacts.map(fact=>'<li>'+esc(fact)+'</li>').join('')+'</ul>':'')
    +(Number.isFinite(adoption)?'<p class="g-action-assumption">Conditional lift at '+Math.round(adoption*100)+'% adoption, assuming recorded counts cover the baseline.</p>':'')
    +(commonSteps.length?'<h4>Before you act</h4><ul>'+commonSteps.map(step=>'<li>'+esc(step)+'</li>').join('')+'</ul>':'');
  var visual=chartLegend(actionCategories)
    +'<div class="g-help-actions">'+cards.map((c,index)=>insCard(c,index,commonSteps)).join('')+'</div>';
  var actions=cards.length?'<section class="g-report-card" id="g-help-actions" aria-label="Recommended action cards">'+gSlideResult(gSlideTakeaway(priority
    ?insActionTitle(priority)+' is the highest-scored recommendation at the applied adoption rate.'
    :'Review the evidence behind the eligible recommendations. None has a positive, available priority score.',
    actionFacts,{labels:priority?[insActionTitle(priority)]:[]}),visual)+'</section>'
    :gSlideTakeaway('No playbook recommendations are available for this selection.');
  var factors=gHas(R,"factors")?'<button type="button" class="g-linkbtn" data-chapter="chapter-factors">Review the Performance Factors</button>':'';
  var scenario=gShowsPanel(R,"scenario")?insScenario(I,R):"";
  if(!scenario&&(S.page==="full-insights"||R.report_panels?.includes("scenario")))scenario=gSlideTakeaway('An improvement scenario needs a usable target gap and controllable constraints linked to actions.');
  var body=factors+gQuestionSlide("g-slide-scenario","What improvement does the scenario illustrate?",scenario)
    +gQuestionSlide("g-slide-actions","What operational areas should we improve in?",actions)
    +gQuestionSlide("g-slide-external","Which issues need client or external involvement?",externalPriorityPanel(I,R));
  return gArt("chapter-help",4,"What Could Help","Review the actions Athena selected from the playbook and any improvement the scenario illustrates.",body,xb("What could help","calc"));
}
function gCh5(R){
  var cv=R.coverage||{},A=R.target_assessment,I=R.insights,cards=[];
  var guide=["State the metric, the analysis dates and the scope when presenting the result."];
  if(A&&A.status==="published"&&A.multiple_targets)guide.push("Present the target results by effective period.");
  if(gHas(R,"factors")&&I)guide.push("Describe supported group differences as associations and identify the groups compared.");
  if(gHas(R,"ahead")&&R.forecast&&R.forecast.status==="published")guide.push("Identify the projected weeks and explain that the forecast assumes the recent pattern continues.");
  if(gHas(R,"help")&&I&&I.scenario&&!I.scenario.blocked)guide.push("Name the adoption rate when discussing the conditional improvement scenario.");
  var intro='<section aria-labelledby="g-presentation-guide"><h3 id="g-presentation-guide">How to present these results</h3><ul>'+guide.map(function(item){return '<li>'+esc(item)+'</li>';}).join("")+'</ul></section>';
  var files=gReportDatasets(R)?.length?'<details class="g-values"><summary>Data analyzed and source files</summary>'+dataSummaryHtml()+'</details>':'';
  if(cv.any_set_aside)cards.push(["Set aside and held",Number.isFinite(cv.set_aside_contacts_in_scope)
    ?n0(cv.set_aside_contacts_in_scope)+" contacts in scope were set aside or held."
    :"The number of contacts set aside or held in scope is unavailable."]);
  if(cv.unattributed_contacts>0)cards.push(["Contacts without an agent",n0(cv.unattributed_contacts)+" contacts have no agent. They count in account and Line of Business results but not in agent comparisons."]);
  if(cv.collapsed_copies_in_scope>0)cards.push(["Exact duplicates",n0(cv.collapsed_copies_in_scope)+" duplicate rows were counted once and remain traceable."]);
  if(R.configuration&&R.configuration.confirmed_by)cards.push(["Account definitions","Configuration confirmed by "+R.configuration.confirmed_by+"."]);
  var srcAttr=xb("Supporting evidence","calc");
  var notes=cards.length?'<div class="x-ev">'+cards.map(function(c){return '<div class="g-mini-card"><h3>'+esc(c[0])+'</h3><p>'+esc(c[1])+'</p></div>';}).join("")+'</div>':'';
  var body=reportCard("g-evidence-guide",intro+chartScopeTitle(R,"Report dates")+notes)
    +reportCard("g-requirements-evidence",R.account_requirements?requirementsPanel(R,true):'')
    +reportCard("g-evidence-calculation",'<h3>Technical evidence</h3>'+files+xEvidence()+matchEvidence(R))
    +reportCard("g-trend-evidence",gReportViews(R).includes("time")&&gShowsPanel(R,"trend")?baselineDailyEvidence(R):'')
    +reportCard("g-recorded-events-evidence",hasRecordedEvents(R)&&gReportViews(R).includes("time")&&gShowsPanel(R,"recorded-events")?trendEvidence(R):'')
    +reportCard("g-stability-evidence",(showsStability(R)||Number.isFinite(observedState(R).summaryIndicators?.rate))?stabilityEvidence(R):'')
    +reportCard("g-volume-evidence",gReportViews(R).includes("time")&&gShowsPanel(R,"volume")?reportVolumeEvidence(R):'')
    +reportCard("g-hourly-evidence",R.hourly_heatmap&&gShowsPanel(R,"hourly")?gHourlyHeatmap(R,true):'')
    +reportCard("g-box-evidence",gShowsPanel(R,"groups")?gReportGroups(R,true):'')
    +reportCard("g-histogram-evidence",gShowsPanel(R,"distribution")?gHistogram(R,true):'')
    +reportCard("g-agents-evidence",gShowsPanel(R,"agents")?gAgentHeatmap(R,true):'')
    +reportCard("g-gaps-evidence",gHas(R,"factors")&&gShowsPanel(R,"group-vs-rest")?insSegments(R,true):'')
    +reportCard("g-cohorts-evidence",I&&gHas(R,"factors")?insCohorts(I,R,true):'')
    +reportCard("g-direct-gaps-evidence",I?.pairwise&&gHas(R,"factors")?chartAppliedScope({},R)+insPairwise(I,null,true):'')
    +reportCard("g-mix-evidence",I&&gHas(R,"factors")&&gShowsPanel(R,"period-change")?insMix(I,R,true):'')
    +reportCard("g-driver-evidence",gHas(R,"factors")&&contactSlideViews(R).some(([view])=>view==='impact')
      ?insContactDriverImpact(I?.contact_driver_impact,R,true):'')
    +reportCard("g-constraints-evidence",I&&gHas(R,"factors")&&gShowsPanel(R,"constraints")?insConstraints(I,R,true):'')
    +reportCard("g-shortfalls-evidence",I&&gHas(R,"factors")&&gShowsPanel(R,"shortfalls")?insComponents(I,R,true):'')
    +reportCard("g-evidence-projection",gHas(R,"ahead")?fcEvidence(R):'')
    +reportCard("g-contact-evidence",gHas(R,"factors")&&contactSlideViews(R).some(([view])=>view==='chart')
      ?gContactPerformance(R,true):'')
    +reportCard("g-scenario-evidence",I&&gHas(R,"help")?insScenario(I,R,true):'')
    +reportCard("g-evidence-comparisons",(I&&(gHas(R,"factors")||gHas(R,"help"))?insEvidence(I):'')+(gHas(R,"happened")?cldEvidence(I,gHas(R,"factors")):''))
    +reportCard("g-evidence-relationships",I&&gHas(R,"factors")?metricRelationshipEvidence(I.metric_relationships,R):'')
    +(I&&gHas(R,"factors")?componentMovementEvidence(R,I.component_movement)+componentLinkEvidence(I.component_links,R)+cartEvidence(I.cart_profiles):'')
    +reportCard("g-evidence-actions",I&&gHas(R,"help")?actionRecommendationEvidence(I):'')
    +reportCard("g-external-evidence",I&&gHas(R,"help")?externalPriorityPanel(I,R,true):'');
  if(R.current_actions?.length){
    body+=reportCard("g-evidence-current-actions",'<h3>Recorded actions (D07)</h3><div class="scroll"><table><thead><tr><th scope="col">Action</th><th scope="col">Recorded owner</th><th scope="col">Start</th><th scope="col">End</th><th scope="col">Registry status at report cutoff</th></tr></thead><tbody>'
      +R.current_actions.map(a=>'<tr><th scope="row">'+esc(a.id+' · '+a.title)+'</th><td>'+esc(a.owner||'Unavailable')+'</td><td>'+esc(a.start)+'</td><td>'+esc(a.end||'Open date range')+'</td><td>'+esc(a.status)+'</td></tr>').join('')+'</tbody></table></div>');
  }
  return gArt("chapter-evidence",5,"Evidence and presentation guide","Use this chapter to check the data, methods, and limits behind the results.",body,srcAttr);
}
function gEvidenceSourceRoles(R,id){
  var state=observedState(R),I=R.insights;
  var roles={
    "g-slide-requirements":[["primary","Weighted KPI and effective-period comparisons"]],
    "g-slide-score-cutoff":[["primary","Eligible scores and cutoff results"]],
    "g-slide-volume":[["primary","Handled counts by business date"]],
    "g-factor-driver-impact":[["primary","Handled counts, KPI and volume-weighted gaps by contact driver"]],
    "g-slide-group-totals":[["primary","KPI totals by group"]],
    "g-slide-distribution":[["primary",I?.agent_histogram?"Pooled agent results and cohort membership":"Eligible source results and agent attribution"]],
    "g-factor-agent-groups":[["primary","Pooled agent values and cohort ranks"]],
    "g-factor-direct-gaps":[["primary","Observed group gaps and shared work mix"]],
    "g-factor-period-change":[["primary","KPI and work shares by period"]],
    "g-slide-scenario":I?.scenario&&!I.scenario.blocked?[["primary","Observed KPI baseline"],["D09","Recorded controllable constraints behind the modeled lift"]]:[]
  };
  if(id==="g-slide-daily"||id==="g-slide-recorded-events"){
    var hasEvents=id==="g-slide-recorded-events"&&dailyEventSelection(R,state).events.length;
    return [["primary","Daily KPI values"],...(hasEvents?[["D08","Calendar events in the applied scope"]]:[])];
  }
  if(id==="g-slide-hourly"&&R.hourly_heatmap){
    return [["primary","KPI observations by business date and hour"],
      ...(R.hourly_heatmap.selection.lead?[["D06","Team lead assignment for the applied selection"]]:[])];
  }
  if(id==="g-slide-agents"){
    var agent=agentHeatmapSelection(R,state);
    if(agent)return [...new Set(agent.columns.map(column=>column.source))].map(code=>[code,"Measures in the applied heatmap"])
      .concat(["team_lead","manager_name"].includes(agent.group.id)?[["D06","Roster grouping for the applied heatmap"]]:[]);
  }
  if(id==="g-slide-groups"){
    if(!reportGroupScope(R).showGroups)return [];
    var box=groupView(R);
    if(box.ordered.length){
      var recorded=box.dim==='team_lead'&&box.measure?.team_lead_source==='primary';
      return [["primary",recorded?"Values and recorded Team lead assignments for the applied measure":"Values for the applied measure"],
        ...(!recorded&&!Object.hasOwn(OBSERVED_DIMENSIONS,box.dim)?[["D06","Roster grouping for the applied comparison"]]:[])];
    }
  }
  if(id==="g-factor-comparisons"){
    var factor=factorSelection(R,state);
    if(factor)return [["primary","Group KPI and comparable work"],
      ...(!Object.hasOwn(OBSERVED_DIMENSIONS,factor.dim)?[["D06","Roster grouping for the applied comparison"]]:[])];
  }
  if(id==="g-slide-component-movement"&&I?.component_movement){
    var movement=I.component_movement;
    return [[movement.source,"Component observations in the applied periods"],
      ...(movement.selection.group?[["D06","Team lead assignment for the applied selection"]]:[])];
  }
  if(id==='g-slide-external'&&I?.external_potential?.total_occurrences)return [['D09','Recorded account counts behind the external priorities']];
  if(id==='g-slide-actions'){
    const sources=new Map();
    for(const card of [...(I?.cards||[]),...(I?.other_recommendations||[])]){
      const finding=card.finding||'';
      if(finding.startsWith('constraint-')||card.pool_allocations?.length)sources.set('D09','Recorded constraints supporting linked actions');
      if(finding.startsWith('component-')&&I.components)sources.set(I.components.kind==='qa'?'D04':'D03','Component results supporting linked actions');
      if(['cohort-worst-quartile','mix-shift','trend-wrong-way'].includes(finding)||finding.startsWith('tension-')){
        sources.set('primary','Observed results supporting linked actions');
      }
    }
    return [...sources];
  }
  return roles[id]||[];
}
function gQuestionSources(R,id){
  var datasets=gReportDatasets(R)||[];
  var uses={
    "g-slide-relationships":["Weekly metric relationships"],"g-factor-driver-impact":["Contact driver impact"],
    "g-factor-constraints":["Constraint analysis"],"g-factor-shortfalls":["Component shortfalls"],
    "g-slide-component-relationships":["Weekly component relationships"],"g-slide-cart":["Historical CART profiles"],
    "g-slide-projection":["Forecast"]
  }[id]||[];
  var roles=gEvidenceSourceRoles(R,id);
  return datasets.flatMap(dataset=>{
    var names=(dataset.uses||[]).filter(use=>uses.includes(use));
    for(var [code,role] of roles){
      if(code===dataset.code||(code==='primary'&&dataset.primary))names.push(role);
    }
    return names.length?['<li>'+esc(dataset.code+' · '+dataset.file+' · '+names.join(', '))+'</li>']:[];
  });
}
function gRefreshEvidenceSources(section,R,contextual=false){
  var sources=gQuestionSources(R,section.id.slice('evidence-'.length));
  var block=section.querySelector('.g-evidence-sources')||document.createElement('div');
  block.className='g-evidence-sources';
  block.hidden=!sources.length;
  block.innerHTML=sources.length?'<strong>'+(contextual?'Sources for the current selection':'Sources and their roles')+'</strong><ul>'+sources.join('')+'</ul>':'';
  var heading=section.querySelector(':scope > .g-report-card > :is(h3,h4)');
  if(heading)heading.after(block);
  else section.querySelector('.g-evidence-thumbnail').after(block);
}
function gOrganizeEvidence(R,page){
  var article=page.querySelector("#chapter-evidence");
  if(!article)return;
  var entries={
    "g-slide-requirements":["g-requirements-evidence"],
    "g-slide-daily":["g-trend-evidence"],"g-slide-recorded-events":["g-recorded-events-evidence"],"g-slide-stability":["g-stability-evidence"],
    "g-slide-hourly":["g-hourly-evidence"],"g-slide-volume":["g-volume-evidence"],
    "g-slide-groups":["g-box-evidence"],"g-slide-distribution":["g-histogram-evidence"],"g-slide-agents":["g-agents-evidence"],
    "g-slide-relationships":["g-evidence-relationships"],"g-factor-comparisons":["g-gaps-evidence","g-evidence-comparisons"],
    "g-slide-component-movement":["g-component-movement-evidence"],"g-slide-component-relationships":["g-component-relationship-evidence"],
    "g-slide-cart":["g-cart-evidence"],"g-slide-projection":["g-evidence-projection"],"g-slide-actions":["g-evidence-actions"],
    "g-factor-agent-groups":["g-cohorts-evidence"],"g-factor-direct-gaps":["g-direct-gaps-evidence"],
    "g-factor-period-change":["g-mix-evidence"],"g-factor-driver-impact":["g-driver-evidence","g-contact-evidence"],"g-factor-constraints":["g-constraints-evidence"],
    "g-factor-shortfalls":["g-shortfalls-evidence"],"g-slide-scenario":["g-scenario-evidence"],"g-slide-external":["g-external-evidence"]
  };
  var index=document.createElement("ol"),questions=document.createElement("div");
  index.className="g-evidence-index";
  for(var slide of page.querySelectorAll("#chapter-summary,#g-report-presentation .g-question-slide")){
    var id=slide.id,question=slide.querySelector(".g-slide-question")?.textContent||"Executive Summary",target="evidence-"+id;
    var li=document.createElement("li");
    li.innerHTML='<button class="g-linkbtn" type="button" data-chapter="'+(id==='g-slide-groups'?'g-group-generated-evidence':target)+'">'+esc(question)+'</button>';
    index.append(li);
    if(id==='g-slide-groups'&&reportGroupScope(R).showGroups){
      const contextual=document.createElement('li');
      contextual.innerHTML='<button class="g-linkbtn" type="button" data-chapter="g-box-evidence">Current Group comparison selection</button>';
      index.append(contextual);
    }
    var section=document.createElement("section");
    section.id=target;
    section.className="g-evidence-question";
    section.setAttribute("aria-labelledby",target+"-title");
    section.innerHTML='<h3 id="'+target+'-title">'+esc(question)+'</h3><div data-evidence-claims></div>'
      +'<div class="g-evidence-thumbnail"><div class="g-evidence-preview" data-evidence-preview="'+id+'" aria-hidden="true" inert></div>'
      +'<button type="button" data-evidence-slide="'+id+'" aria-label="'+esc("Return to slide: "+question)+'"><span>Return to slide '+gIcon(RETURN_TO_SLIDE_ICON,16)+'</span></button></div>';
    var cards=(entries[id]||[]).map(key=>article.querySelector("#"+key)).filter(Boolean);
    if(id==='g-slide-groups')section.insertAdjacentHTML('beforeend','<section id="g-group-generated-evidence" aria-labelledby="g-group-generated-title"><h4 id="g-group-generated-title">Evidence for the generated result</h4><div data-group-generated-content></div></section>');
    if(cards.length)section.append(...cards);
    else if(id==="chapter-summary"){
      section.insertAdjacentHTML('beforeend','<p>Trace the briefing to the applicable requirements and the supporting chapter results.</p>');
    }

    else{
      var content=document.createElement("div");
      content.dataset.evidenceCopy=id;
      section.append(content);
    }
    questions.append(section);
  }
  if(index.children.length){
    var contents=document.createElement("section");
    contents.innerHTML="<h3>Evidence by question</h3>";
    contents.append(index,questions);
    article.querySelector("#g-evidence-guide").after(contents);
  }
  for(var slide of page.querySelectorAll("#g-report-presentation .g-question-slide")){
    var generated=generatedQuestion(R,slide.id);
    generated.sources??=gQuestionSources(R,slide.id);
    syncSlideTitle(slide);
    collectSlideControls(slide.querySelector(".g-slide-content"),slide.querySelector(".g-slide-toolbar"));
    syncTakeawayEvidence(slide);
  }
  for(var [i,card] of [...(R.insights?.cards||[]),...(R.insights?.other_recommendations||[])].entries()){
    var evidence=article.querySelector('#g-action-evidence-'+i);
    if(!evidence)continue;
    var finding=card.finding||'',basis={"cohort-worst-quartile":"g-cohort-evidence-quartiles","mix-shift":"g-mix-evidence"}[finding];
    if(finding.startsWith('constraint-'))basis='g-constraints-evidence';
    if(finding.startsWith('component-'))basis='g-shortfalls-evidence';
    for(var [target,label] of [[basis,'See the supporting result'],[card.lift?'g-scenario-evidence':null,'See the modeled lift basis']]){
      if(target&&article.querySelector('#'+target))evidence.insertAdjacentHTML('beforeend',
        '<button type="button" class="g-linkbtn" data-chapter="'+target+'">'+label+'</button>');
    }
  }
}
function generatedQuestion(R,id){
  var key=id;
  if(id==='g-slide-groups'&&!reportGroupScope(R).showGroups)key+=':team-unavailable';
  if(id==='g-slide-recorded-events'&&!dailyEventSourceCurrent(R))key+=':source-unavailable';
  var questions=observedState(R).generatedQuestions??=new Map();
  if(!questions.has(key))questions.set(key,{});
  return questions.get(key);
}
function syncTakeawayEvidence(slide,source=slide){
  if(!slide)return;
  var target=slide.id==='g-slide-groups'?'g-group-generated-evidence':'evidence-'+slide.id;
  var reportEvidence=document.getElementById('g-report-evidence');
  if(!reportEvidence?.contains(document.getElementById(target)))return;
  var aside=source.querySelector(".g-slide-takeaway")||slide.querySelector(".g-slide-takeaway");
  if(!aside)return;
  var result=xR(),generated=generatedQuestion(result,slide.id);
  if(generated.takeaway)aside.replaceChildren(...generated.takeaway.cloneNode(true).childNodes);
  var footer=aside.querySelector('.g-takeaway-evidence')||document.createElement('footer');
  var links=[...source.querySelectorAll('[data-chapter]')].filter(node=>reportEvidence.contains(document.getElementById(node.dataset.chapter)));
  var link=footer.querySelector('button')||links.find(node=>node.id==='g-trend-evidence-link');
  for(var shortcut of links)if(shortcut!==link)shortcut.remove();
  if(!link){
    link=document.createElement('button');
    link.type='button';
    link.className='g-linkbtn';
  }
  footer.className='g-takeaway-evidence';
  link.dataset.chapter=target;
  if(slide.id==='g-slide-relationships'){
    const pairs=result.insights?.metric_relationships||[];
    const selected=observedState(result).relationship;
    const pair=pairs.find(candidate=>candidate.id===selected)||pairs[0];
    if(pair)link.dataset.evidenceContext='g-metric-evidence-'+pair.id;
  }
  if(slide.id==='g-slide-cart'){
    const paths=result.insights?.cart_profiles?.paths||[];
    const selected=observedState(result).cartPath;
    const path=paths.find(candidate=>String(candidate.id)===selected)||paths[0];
    if(path)link.dataset.evidenceContext='g-cart-evidence-'+path.id;
  }
  link.textContent='Evidence';
  link.setAttribute('aria-label','Evidence for '+slide.querySelector('.g-slide-question').textContent);
  footer.replaceChildren(link);
  aside.append(footer);
  if(!generated.takeaway)generated.takeaway=aside.cloneNode(true);
}
function updateSelectedTakeaway(chart){
  var modal=S.modal?.chartMode==="focus"&&S.modal.card===chart?S.modal:null;
  var slide=(modal?.placeholder||chart).closest('.g-question-slide');
  syncTakeawayEvidence(slide,chart);
  if(modal)retainFocusedTakeaway(modal);
}
function gEvidenceCopy(source){
  var copy=source.cloneNode(true);
  var originals=source.querySelectorAll("select");
  copy.querySelectorAll("select").forEach((select,i)=>select.selectedIndex=originals[i].selectedIndex);
  for(var node of [copy,...copy.querySelectorAll("*")]){
    for(var name of ["id","for","aria-labelledby","aria-describedby","aria-controls","name"])node.removeAttribute(name);
    for(var attribute of [...node.attributes])if(attribute.name.startsWith("data-")&&attribute.name!=="data-masked-spec")node.removeAttribute(attribute.name);
  }
  return copy;
}
function gPrepareEvidence(evidence,presentation){
  evidence.previewWidth=presentation.querySelector(".g-question-slide")?.offsetWidth||900;
  var R=xR();
  for(var section of evidence.querySelectorAll('.g-evidence-question')){
    var source=document.getElementById(section.id.slice("evidence-".length));
    var target=section.querySelector('[data-evidence-claims]');
    var claim=source.querySelector('.g-slide-takeaway,.g-summary-readout');
    if(claim&&target){
      var view=gEvidenceCopy(claim);
      view.querySelectorAll('button,footer').forEach(node=>node.remove());
      target.replaceChildren(view);
      if(source.id==='chapter-summary'){
        for(const [id,label] of [['evidence-g-slide-requirements','Account requirements and variance'],['evidence-g-slide-stability','Weekly stability']]){
          if(evidence.querySelector('#'+id))target.insertAdjacentHTML('beforeend','<p><button type="button" class="g-linkbtn" data-chapter="'+id
            +'" data-evidence-context="'+id+'-generated">'+label+'</button></p>');
          else if(id==='evidence-g-slide-stability'&&evidence.querySelector('#g-stability-evidence'))
            target.insertAdjacentHTML('beforeend','<p><button type="button" class="g-linkbtn" data-chapter="g-stability-evidence">'+label+'</button></p>');
        }
        for(const button of claim.querySelectorAll('[data-action-evidence]')){
          const id='g-action-evidence-'+button.dataset.actionEvidence;
          if(document.getElementById(id))target.insertAdjacentHTML('beforeend','<p><button type="button" class="g-linkbtn" data-chapter="'+id+'">'
            +esc(button.getAttribute('aria-label'))+'</button></p>');
        }
      }
    }
    section.querySelector('[data-generated-evidence]')?.remove();
    section.querySelector('[data-contextual-evidence-heading]')?.remove();
    const question=generatedQuestion(R,source.id),generated=question.evidence;
    if(source.id==='g-slide-groups'){
      const current=groupView(R), lead=current.presentation?.leads.find(key=>current.dimensions.includes(key));
      const fixed=groupView(R,lead||current.defaultGroup);
      const holder=section.querySelector('[data-group-generated-content]');
      const facts=claim?.querySelector('.g-takeaway-facts');
      const fact=facts?'<h4>Supporting facts</h4>'+gEvidenceCopy(facts).outerHTML:'';
      holder.innerHTML=fact+(question.sources?.length?'<ul>'+question.sources.join('')+'</ul>':'')+groupEvidence(R,{...fixed,view:'table'},true);
      gRefreshEvidenceSources(section,R,true);
      continue;
    }
    const contextual=generated&&section.querySelector('#'+generated.id);
    const hasCurrentSelection=!!contextual&&contextual.textContent!==generated.text;
    if(hasCurrentSelection){
      const original=document.createElement('section');
      original.dataset.generatedEvidence='';
      original.id=section.id+'-generated';
      original.innerHTML='<h4>Evidence for the generated result</h4>';
      if(question.sources?.length)original.insertAdjacentHTML('beforeend','<ul>'+question.sources.join('')+'</ul>');
      const copy=generated.copy.cloneNode(true);
      if(source.id==='g-slide-stability'&&!dailyEventSourceCurrent(R))copy.querySelector('.g-stability-recorded-events')?.remove();
      original.append(copy);
      const heading=document.createElement('h4');
      heading.dataset.contextualEvidenceHeading='';
      heading.textContent='Evidence for the current selection';
      contextual.before(original,heading);
    }
    gRefreshEvidenceSources(section,R,hasCurrentSelection);
  }
  for(var holder of evidence.querySelectorAll("[data-evidence-copy]")){
    var source=document.getElementById(holder.dataset.evidenceCopy);
    var copy=gEvidenceCopy(source);
    copy.querySelectorAll(".g-slide-heading,.g-slide-takeaway,.g-guide,.g-observed-filters,button,svg").forEach(node=>node.remove());
    holder.replaceChildren(...copy.childNodes);
    if(!holder.textContent.trim())holder.innerHTML='<p>No separate supporting detail is available for this question.</p>';
  }
}
function gShowEvidencePreviews(evidence){
  evidence.previewObserver?.disconnect();
  var observer=new IntersectionObserver(entries=>{
    for(var entry of entries){
      if(!entry.isIntersecting)continue;
      var holder=entry.target,source=document.getElementById(holder.dataset.evidencePreview);
      var slide=gEvidenceCopy(source);
      for(const mark of slide.querySelectorAll('.g-requirement-track button.g-requirement-mark')){
        const glyph=document.createElement('span');
        glyph.className=mark.className;
        glyph.style.cssText=mark.style.cssText;
        mark.replaceWith(glyph);
      }
      slide.querySelectorAll(".g-guide, button, .g-observed-filters").forEach(node=>node.remove());
      slide.style.width=evidence.previewWidth+"px";
      holder.replaceChildren(slide);
      var scale=Math.min(holder.clientWidth/slide.offsetWidth,holder.clientHeight/slide.offsetHeight);
      slide.style.transform="scale("+scale+")";
      observer.unobserve(holder);
    }
  });
  evidence.previewObserver=observer;
  for(var holder of evidence.querySelectorAll("[data-evidence-preview]")){
    holder.replaceChildren();
    observer.observe(holder);
  }
}
var G_CH=[["chapter-happened","Chapter 1","What Happened","1. What Happened"],["chapter-factors","Chapter 2","Performance Factors","2. Performance Factors"],["chapter-ahead","Chapter 3","What's Ahead","3. What's Ahead"],["chapter-help","Chapter 4","What Could Help","4. What Could Help"],["chapter-evidence","Chapter 5","Evidence and presentation guide","5. Evidence and presentation guide"]];
var G_KEY={"chapter-happened":"happened","chapter-factors":"factors","chapter-ahead":"ahead","chapter-help":"help","chapter-evidence":null};
function canOpenFullInsights(){return !!(S.result?.full_detail_sections&&!S.updSnap&&!S.analysisBusy);}
function canLeaveSettingsForFullInsights(){return canOpenFullInsights()&&!S.wiz&&!S.pendingNew&&!S.updateBusy&&!S.sample?.busy;}
function reportCard(id,html){return html?'<div class="g-report-card" id="'+id+'">'+html+'</div>':'';}
function gReportViews(R){return (S.page==="full-insights"&&R?.full_detail_views)||R?.views||[];}
function gReportDatasets(R){return (S.page==="full-insights"&&R?.full_detail_datasets_analyzed)||R?.datasets_analyzed;}
function gHas(R,k){return ((S.page==="full-insights"&&R?.full_detail_sections)||R?.sections||["happened"]).includes(k);}
function gVisibleChapters(){var R=xR(),n=0;return G_CH.filter(function(c){return G_KEY[c[0]]!==null&&gHas(R,G_KEY[c[0]]);}).map(function(c){var t=c.slice();n++;t[1]="Chapter "+n;t[3]=n+". "+c[2];return t;});}
function summaryIndicators(R){
  const state=observedState(R),assessment=R.target_assessment,overall=assessment?.overall;
  const {variation,rate}=state.summaryIndicators??={
    variation:R.account_requirements?.checks?.variation,
    rate:stabilitySelection(R).rate
  };
  const tile=(label,value,detail='')=>'<div class="g-kpi-tile"><div class="g-kpi-top"><span class="g-kpi-label">'+label+'</span></div>'
    +'<div class="g-kpi-num">'+esc(value)+'</div>'+(detail?'<div class="g-kpi-sub">'+detail+'</div>':'')+'</div>';
  const periodDetails=(assessment?.periods||[]).filter(period=>requirementsTarget(period)&&Number.isFinite(period.gap))
    .map(period=>'<div>'+periodLabel(period)+' · '+esc(insSignedGap(period.gap)+' vs '+fcValue(period.target))+'</div>').join('');
  const gap=overall?.classified&&requirementsTarget(overall)&&Number.isFinite(overall.gap);
  return '<div class="g-summary-kpis">'
    +tile('Average',fcValue(R.value),esc(ML()))
    +tile('Gap to target',gap?insSignedGap(overall.gap):periodDetails?'By period':'Unavailable',
      gap?esc('Target '+fcValue(overall.target)):periodDetails)
    +tile('Variance (VSF)',Number.isFinite(variation?.value)?displayNumber(variation.value,2,7):'Unavailable')
    +tile('Stability',Number.isFinite(rate)?percentNumber(rate*100)+'%':'Unassessed',Number.isFinite(rate)?'Weeks flagged out of control':'')
    +'</div>';
}
function gSummaryReadout(R){
  var A=R.target_assessment,I=R.insights;
  var observed=headlineText(R),destination="chapter-happened",label="Observed results";
  if(A?.status==="published"){
    var assessed=A.periods.filter(p=>p.target_met===true||p.target_met===false);
    var latest=assessed.reduce((last,p)=>!last||p.last_date>last.last_date?p:last,null);
    var breaches=A.periods.filter(function(p){return p.specification.conforms===false;});
    if(!A.overall?.classified&&latest){
      observed=(A.multiple_targets?'Targets changed during the report. ':ML()+' was '+fcValue(R.value)+' overall. ')
        +'Latest assessed target period, '+periodLabel(latest)+'. '
        +fcValue(latest.value)+' '+(latest.gap===0?'was on':latest.target_met?'met':'missed')+' the '+fcValue(latest.target)+' target.';
    }else if(A.overall?.classified&&A.overall.target_met===true&&A.overall.gap===0){
      observed=ML()+' was on target at '+fcValue(R.value)+'.';
    }
    if(breaches.length)observed+=' '+n0(breaches.length)+(breaches.length===1?" period fell":" periods fell")+" outside the applicable specification limits.";
    if(R.account_requirements&&(latest||breaches.length)){
      destination="g-slide-requirements";label="Performance requirements";
    }
  }
  var help=I&&gHas(R,"help"),open=(R.current_actions||[]).filter(a=>a.status==='open'),ranked=help?rankedActionSummary(I):[];
  var current=open.length?'<ul>'+open.slice(0,3).map(a=>'<li>'+esc(a.title+(a.owner?' · '+a.owner:''))+'</li>').join('')+'</ul>'
    :'<p class="muted">'+(Array.isArray(R.current_actions)?'No actions were recorded as open at the report cutoff.':'Current actions registry is unavailable.')+'</p>';
  var profile=S.configSummary?.operating_profile||{},scope=R.scope||{};
  var context=[profile.account_name||scope.account,profile.industry,
    scope.lines_of_business?.length?'Lines of Business '+scope.lines_of_business.join(', '):null,chartScopeText(R,'')].filter(Boolean).join(' · ');
  var recommendations=ranked.map(card=>{
    const title=insActionTitle(card),index=I.cards.indexOf(card),pool=card.pool_allocations?.[0];
    const finding=pool&&Number.isFinite(pool.share)
      ?pool.level2+' accounted for '+percentNumber(pool.share*100)+'% of recorded controllable occurrences.'
      :card.worsening_available&&Number.isFinite(card.first_half)&&Number.isFinite(card.second_half)
        ?ML()+' was '+fcValue(card.first_half)+' in the first calendar half and '+fcValue(card.second_half)+' in the second.':'';
    return {title,finding,item:'<li><strong>'+esc(title)+'</strong><div>'+esc(insActionStatus(card))+'</div>'
      +'<button type="button" class="g-linkbtn" data-action-evidence="'+index+'" aria-label="'
      +esc('Evidence for '+title)+'">Evidence</button></li>'};
  });
  var keyFindings=recommendations.filter(item=>item.finding);
  return '<section class="g-summary-readout" aria-label="Executive summary highlights">'
    +(context?'<p class="g-summary-context">'+esc(context)+'</p>':'')+summaryIndicators(R)
    +'<p>'+esc(observed)+' <button type="button" class="g-linkbtn" data-chapter="'+destination+'">'+label+'</button></p>'
    +'<div class="g-slide-result"><div class="g-slide-visual"><h2>Recommended actions</h2>'
    +(recommendations.length?'<ol>'+recommendations.map(item=>item.item).join('')+'</ol>':'<p>No qualified recommendation is available for this selection.</p>')
    +(keyFindings.length?'<h2>Key findings</h2><ul class="g-summary-findings">'+keyFindings.map(item=>'<li><strong>'+esc(item.title)
      +'</strong> · '+esc(item.finding)+'</li>').join('')+'</ul>':'')+'</div>'
    +'<div class="g-summary-action"><h2>Recorded open actions</h2>'+current
    +(help&&I.external_potential?.priorities?.length?'<p><button type="button" class="g-linkbtn" data-chapter="g-slide-external">See priorities for external involvement</button></p>':'')+'</div>'
    +'</div></section>';
}
function gInsights(){
  S.xblocks=[];var R=xR();if(!R)return '<h1>Insights</h1>';
  var full=S.page==="full-insights";
  var tools='<div class="g-report-utilities">'+(full?'<button type="button" class="btn secondary g-linkbtn" id="g-back-insights" data-go="insights">← Back to Insights</button>':'')
    +'<button type="button" class="btn secondary g-export-launcher" id="g-export-presentation" aria-haspopup="dialog">Export presentation</button></div>';
  if(R.value===null)return '<div class="g-insights-viewport-container">'+tools+withR(R,pageInsights)+'</div>';
  var views=gReportViews(R);
  var cardDesc={"chapter-happened":views.indexOf("time")!==-1?"Observed daily "+ml()+".":"Observed "+ml()+" and group comparisons.","chapter-ahead":R.forecast&&R.forecast.status==="published"?"The next 13 weeks, if the recent pattern continues.":"No forecast is shown.","chapter-factors":R.insights?"Where "+ml()+" differs, with the evidence.":"Planned analytics · not calculated.","chapter-help":R.insights?"Actions the evidence supports.":"Planned analytics · not calculated.","chapter-evidence":"How each figure was produced."};
  var deck='<div class="g-light-grey-chapter-deck" id="summaryRoadmapDeck"><div class="g-deck-top-label-row"><h2>In this report</h2></div><div class="g-deck-cards-grid">'
   +gVisibleChapters().map(function(c){return '<button type="button" class="g-white-chapter-card" data-chapter="'+c[0]+'"><span class="g-card-ch-title">'+esc(c[2])+'</span><span class="g-card-ch-desc">'+esc(cardDesc[c[0]])+'</span></button>';}).join("")+'</div></div>';
  var h='<div class="g-insights-viewport-container" id="g-report-presentation"><nav id="g-slide-navigation" class="g-slide-nav" aria-label="Slide navigation">'
   +'<button type="button" data-slide-step="-1" aria-label="Previous slide" aria-keyshortcuts="ArrowLeft" hidden>'+gChevron(-1,20)+'</button>'
   +'<button type="button" data-slide-step="1" aria-label="Next slide" aria-keyshortcuts="ArrowRight">'+gChevron(1,20)+'</button></nav>'
   +'<section class="g-slide-frame" id="chapter-summary" aria-labelledby="g-sum-h"'+xb("Executive summary","calc")+'><header class="g-slide-heading">'
   +'<div class="g-report-headline-row"><div class="g-report-headline-block"><h1 id="g-sum-h" tabindex="-1">Executive Summary</h1>'
   +'</div>'+tools+'</div></header>'
   +'<div class="g-slide-content">'+gSummaryReadout(R)
   +'<p class="g-summary-report-evidence"><button type="button" class="g-linkbtn" data-chapter="chapter-evidence">See supporting evidence</button></p>'
   +'<div class="g-summary-bottom-dock">'+deck+'</div></div></section>'
   +gCh1(R)+(gHas(R,"factors")?gCh3(R):"")+(gHas(R,"ahead")?gCh2(R):"")+(gHas(R,"help")?gCh4(R):"")
   +'<p class="g-evidence-entry"><button type="button" class="btn secondary" data-chapter="chapter-evidence">Go through the details that build this presentation in the Evidence page</button></p></div>'
   +'<div class="g-insights-viewport-container" id="g-report-evidence" hidden><p class="g-evidence-return"><button type="button" class="btn secondary g-linkbtn" id="g-return-from-evidence">← Back to presentation</button></p>'+gCh5(R)+'</div>';
  return h;
}
var G_SLIDE_NAV_LABELS={
  "g-slide-requirements":"Account requirements","g-slide-score-cutoff":"Score cutoffs",
  "g-slide-daily":"Daily trend","g-slide-recorded-events":"Recorded events","g-slide-stability":"Stability","g-slide-hourly":"Day and hour","g-slide-volume":"Busiest dates",
  "g-slide-group-totals":"Group totals","g-slide-groups":"Group distributions",
  "g-slide-distribution":"Agent distribution","g-slide-agents":"Agent and group heatmap",
  "g-slide-relationships":"Weekly relationships","g-factor-comparisons":"Group vs. rest",
  "g-factor-direct-gaps":"Group-to-group gaps","g-factor-agent-groups":"Agent cohorts",
  "g-factor-period-change":"Work mix and change",
  "g-factor-driver-impact":"Contact driver impact","g-factor-constraints":"Controllable constraints",
  "g-factor-shortfalls":"Component shortfalls","g-slide-component-movement":"Component changes",
  "g-slide-component-relationships":"Component relationships","g-slide-cart":"Historical profiles",
  "g-slide-projection":"Conditional forecast","g-slide-scenario":"Improvement scenario",
  "g-slide-actions":"Recommended actions","g-slide-external":"External priorities"
};
function gBuildInsightsNav(presentation,previousNav){
  var nav=document.getElementById("g-insights-nav");
  var chapters=new Map(gVisibleChapters().map(c=>[c[0],c[2]]));
  var link=(id,label)=>'<button type="button" class="g-nav-btn" data-chapter="'+esc(id)+'">'+esc(label)+'</button>';
  nav.innerHTML='<li>'+link("chapter-summary","Executive Summary")+'</li>'+
    [...presentation.querySelectorAll(":scope > .g-chapter-article")].map(chapter=>{
      var title=chapters.get(chapter.id),listId="nav-"+chapter.id;
      var questions=[...chapter.querySelectorAll(".g-question-slide")].map(slide=>
        '<li>'+link(slide.id,G_SLIDE_NAV_LABELS[slide.id]||slide.querySelector("h3").textContent)+'</li>').join("");
      if(chapter.id==="chapter-happened"){
        if(presentation.querySelector('#g-slide-groups')&&reportGroupScope(xR()).showGroups)
          questions+='<li>'+link('g-box-evidence','Current Group comparison selection in Evidence')+'</li>';
      }
      var toggle=questions?'<button type="button" class="g-nav-btn g-chapter-toggle" data-chapter-toggle="'+listId
        +'" aria-controls="'+listId+'" aria-expanded="false" aria-label="'+esc(title+' questions')
        +'"><span aria-hidden="true">'+gChevron(1,16)+'</span></button>':'';
      return '<li><div class="g-insights-chapter-row">'+link(chapter.id,title)+toggle+'</div>'
        +(questions?'<ul class="g-insights-questions" id="'+listId+'" hidden>'+questions+'</ul>':'')+'</li>';
    }).join("")+'<li>'+link("chapter-evidence","Evidence")+'</li>';
  nav.hidden=false;
  nav.activeChapter=previousNav?.activeChapter;
  var open=previousNav?.querySelector('[data-chapter-toggle][aria-expanded="true"]')?.dataset.chapterToggle;
  var toggle=open&&nav.querySelector('[data-chapter-toggle="'+open+'"]');
  if(toggle)gSetChapterExpanded(toggle,true);
}
function gSetChapterExpanded(toggle,expanded){
  if(expanded){
    var open=toggle.closest("#g-insights-nav").querySelector('[data-chapter-toggle][aria-expanded="true"]');
    if(open&&open!==toggle)gSetChapterExpanded(open,false);
  }
  var list=document.getElementById(toggle.dataset.chapterToggle);
  if(!expanded&&list.contains(document.activeElement))toggle.focus({preventScroll:true});
  toggle.setAttribute("aria-expanded",String(expanded));
  list.hidden=!expanded;
}
function gMarkInsightsNav(id){
  var nav=document.getElementById("g-insights-nav");
  var link=nav?.querySelector('[data-chapter="'+id+'"]');
  if(!link)return;
  var current=nav.querySelector('[aria-current="location"]');
  if(current!==link){
    current?.removeAttribute("aria-current");
    link.setAttribute("aria-current","location");
  }
  var chapter=link.closest(".g-insights-questions")?.parentElement||link.closest("li");
  var chapterId=chapter.querySelector("[data-chapter]").dataset.chapter;
  if(nav.activeChapter!==chapterId){
    nav.activeChapter=chapterId;
    var open=nav.querySelector('[data-chapter-toggle][aria-expanded="true"]');
    var toggle=chapter.querySelector("[data-chapter-toggle]");
    if(toggle)gSetChapterExpanded(toggle,true);
    else if(open)gSetChapterExpanded(open,false);
  }
}
function gMeasureReportTopbar(presentation){
  var topbar=document.getElementById("topbar");
  var height=topbar.offsetHeight+"px",report=presentation.parentElement;
  if(report.style.getPropertyValue("--report-topbar")!==height)report.style.setProperty("--report-topbar",height);
  return topbar;
}
function gNav(){
  var presentation=document.getElementById("g-report-presentation");
  if(!presentation)return;
  var topbar=gMeasureReportTopbar(presentation);
  if(presentation.hidden){gMarkInsightsNav("chapter-evidence");return;}
  if(S.modal?.card?.classList.contains('g-daily-aht'))return;
  var slide=presentation.querySelector(".g-slide-frame");
  var clearance=slide?parseFloat(getComputedStyle(slide).scrollMarginTop)||0:0;
  var dock=topbar.getBoundingClientRect().top+clearance*(slide?.currentCSSZoom||1);
  var atEnd=(window.innerHeight+window.scrollY)>=document.documentElement.scrollHeight-4;
  gUpdateSlideNavigation(presentation,dock,atEnd);
  if(!S.modal)gCloseGuideOutsideView(dock);
}
function gUpdateSlideNavigation(presentation,dock,atEnd){
  var nav=presentation.querySelector("#g-slide-navigation");
  var slides=[...presentation.querySelectorAll(".g-slide-frame")];
  var boundary=dock+1; // Allow fractional pixels at the scroll destination.
  var active=0;
  for(var i=1;i<slides.length;i++){
    if(slides[i].getBoundingClientRect().top>boundary)break;
    active=i;
  }
  if(atEnd)active=slides.length-1;
  var current=slides[active].id;
  for(var chapter of presentation.querySelectorAll(":scope > .g-chapter-article")){
    var first=chapter.querySelector(".g-question-slide");
    var rect=chapter.getBoundingClientRect();
    if(rect.top<=boundary&&rect.bottom>boundary&&(!first||first.getBoundingClientRect().top>boundary))
      current=chapter.id;
  }
  gMarkInsightsNav(current);
  var previous=nav.firstElementChild,next=nav.lastElementChild;
  previous.hidden=active===0;
  previous.dataset.chapter=slides[active-1]?.id||"chapter-summary";
  previous.setAttribute("aria-label",active>1?"Previous slide":"Back to executive summary");
  next.dataset.chapter=slides[active+1]?.id||"chapter-evidence";
  next.setAttribute("aria-label",slides[active+1]?"Next slide":"Open Evidence");
}
function gReturnFromEvidence(restoreFocus=true){
  var page=document.getElementById("g-report-evidence"),presentation=document.getElementById("g-report-presentation");
  if(!page||!presentation)return;
  var origin=page.reportOrigin;
  page.previewObserver?.disconnect();
  page.hidden=true;
  presentation.hidden=false;
  sizeChartTables();
  restoreGroupScroll(presentation.querySelector('#g-observed-comparison'));
  window.scrollTo({top:origin?.top||0,behavior:"instant"});
  var nav=document.getElementById("g-insights-nav");
  nav.activeChapter=origin?.activeChapter;
  var toggle=origin?.openChapter&&nav.querySelector('[data-chapter-toggle="'+origin.openChapter+'"]');
  if(toggle)gSetChapterExpanded(toggle,true);
  else{
    var open=nav.querySelector('[data-chapter-toggle][aria-expanded="true"]');
    if(open)gSetChapterExpanded(open,false);
  }
  gNav();
  if(origin)nav.closest("nav").scrollTop=origin.sidebarScroll;
  if(restoreFocus)(origin?.trigger?.isConnected?origin.trigger:document.getElementById("g-sum-h")).focus({preventScroll:true});
}
function gGoChapter(id,trigger){
  var el=document.getElementById(id);if(!el)return;var rm=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var context=trigger?.dataset.evidenceContext&&document.getElementById(trigger.dataset.evidenceContext);
  if(context&&el.contains(context))el=context;
  if(el.closest("#g-report-presentation")?.hidden)gReturnFromEvidence(false);
  var evidence=el.closest("#g-report-evidence");
  if(evidence?.hidden){
    var presentation=document.getElementById("g-report-presentation");
    var nav=document.getElementById("g-insights-nav");
    evidence.reportOrigin={
      top:window.scrollY,trigger:trigger||document.activeElement,activeChapter:nav.activeChapter,
      sidebarScroll:nav.closest("nav").scrollTop,
      openChapter:nav.querySelector('[data-chapter-toggle][aria-expanded="true"]')?.dataset.chapterToggle
    };
    var guide=presentation.querySelector(".g-guide.is-open");
    if(guide){
      var originRect=evidence.reportOrigin.trigger?.getBoundingClientRect();
      gSetGuide(guide,false);
      if(originRect)evidence.reportOrigin.top+=evidence.reportOrigin.trigger.getBoundingClientRect().top-originRect.top;
    }
    gPrepareEvidence(evidence,presentation);
    gMeasureReportTopbar(presentation);
    presentation.hidden=true;
    evidence.hidden=false;
    gShowEvidencePreviews(evidence);
  }
  for(var parent=el;parent&&parent!==main;parent=parent.parentElement){if(parent.tagName==="DETAILS")parent.open=true;}
  var presentation=el.closest("#g-report-presentation");
  if(presentation){
    gMeasureReportTopbar(presentation);
    var slide=el.closest(".g-question-slide");
    if(slide)slide.style.setProperty("--report-heading-height",slide.querySelector(".g-slide-heading").offsetHeight+"px");
  }
  var behavior=rm||trigger?.dataset.slideStep?"instant":"smooth";
  if(id==="chapter-summary")window.scrollTo({top:0,behavior:behavior});
  else el.scrollIntoView({behavior:behavior,block:"start"});
  var hd=el.matches("h1,h2,h3,h4")?el:el.querySelector("h1,h2,h3,h4")||el;if(!hd.hasAttribute("tabindex"))hd.setAttribute("tabindex","-1");hd.focus({preventScroll:true});
  gNav();
}
function positionChartFilter(event){
  var guide=S.modal?.guide;
  if(guide?.classList.contains('is-open')&&(!event||!guide.lastElementChild.contains(event.target)))
    positionChartPopover(guide.lastElementChild,guide.firstElementChild,true);
  if(!chartFilter||(event?.type==='scroll'&&chartFilter.panel.contains(event.target)))return;
  var anchor=chartFilter.trigger.getBoundingClientRect();
  if(!chartFilter.trigger.checkVisibility()||anchor.bottom<=0||anchor.top>=window.innerHeight){closeChartFilter();return;}
  positionChartPopover(chartFilter.panel,chartFilter.trigger);
}
window.addEventListener("scroll",gNav,{passive:true});
document.addEventListener("scroll",positionChartFilter,{capture:true,passive:true});
window.addEventListener("resize",function(){gNav();sizeChartTables();positionChartFilter();});
document.addEventListener("keydown",function(e){
  if(e.key==="Escape"&&chartFilter){e.preventDefault();closeChartFilter(true);return;}
  if(!S.modal&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.target.matches?.("#g-sum-h,.g-slide-question")){
    var step={ArrowLeft:-1,ArrowRight:1}[e.key];
    var arrow=step&&document.querySelector('#g-slide-navigation [data-slide-step="'+step+'"]');
    if(arrow&&!arrow.hidden){e.preventDefault();arrow.click();return;}
  }
  if(e.key==="Escape"){
    var guide=document.querySelector(".g-guide.is-open");
    if(guide){e.preventDefault();gSetGuide(guide,false,true);}
  }
});
/* ---- Settings dialog: tabs, accessibility, update analysis ---- */
var G_TABS=[["wizard","Session configuration"],["guides","Dataset Templates"],["sample","Inject sample configuration, data, and scope"]];
var G_TITLES={"dataset-loaded":"Dataset loaded","optional-dataset":"Dataset upload and details",dataset:"Dataset upload and details",wizard:"Session configuration",update:"Update analysis",json:"Continue from a configuration file",file:"Continue from a File",guides:"Dataset Templates",datasum:"Data analyzed",sample:"Inject sample configuration, data, and scope",export:"Export presentation"};
function gTemplateCard(template){
  var id=template.id,columns=template.columns,scroll=columns.length>7;
  var choices=template.needs_one_of;
  var note=choices.length?'<p id="template-note-'+id+'">Provide at least one '+(choices.length===2&&choices.every(group=>group.length===1)?'of these columns':'complete group')+': '+choices.map(group=>group.map(name=>'<code>'+esc(name)+'</code>').join(' and ')).join(' or ')+'.</p>':'';
  var rows=columns.map(column=>'<tr><th scope="row"><code>'+esc(column.name)+'</code></th><td>'+(column.optional?'Optional':'<strong>Required</strong>')
    +'</td><td><strong class="muted">'+esc(column.type)+'.</strong> '+esc(column.meaning)+'</td><td><code>'+esc(column.example)+'</code></td></tr>').join('');
  return '<details class="g-settings-template" name="athena-dataset-templates" data-template="'+id+'"><summary aria-labelledby="template-label-'+id+'">'
    +'<span class="g-settings-template-badge" aria-hidden="true">'+dsNum(id)+'</span><span class="g-settings-template-label"><strong id="template-label-'+id+'">'+esc(template.label)+'</strong><span class="muted">'+esc(template.description)+'</span></span>'
    +'<svg class="g-settings-template-chevron" width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 6 4 4 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>'
    +'<div class="g-settings-template-body"><div class="g-settings-template-tools">'+(note||scroll?'<div class="muted">'+note+(scroll?'<p>'+columns.length+' fields · Scroll for more</p>':'')+'</div>':'')
    +'<a class="btn secondary" href="'+esc(template.template)+'" download aria-label="Download '+esc(template.label)+' CSV template">Download CSV template</a></div>'
    +'<div class="g-settings-template-table"'+(scroll?' tabindex="0" role="region" aria-label="'+esc(template.label)+' fields"':'')+'><table aria-labelledby="template-label-'+id+'"'+(note?' aria-describedby="template-note-'+id+'"':'')+'>'
    +'<colgroup><col><col><col><col></colgroup><thead><tr><th scope="col">Column header</th><th scope="col">Status</th><th scope="col">Description</th><th scope="col">Acceptable example</th></tr></thead><tbody>'+rows+'</tbody></table></div></div></details>';
}
function gGuidesTab(){return '<div class="g-settings-templates">'+S.cfg.guides.settings_templates.map(gTemplateCard).join('')+'</div>';}
/* ---- Sample injector (testing only): fills the setup, every sample dataset and the analysis scope. ---- */
function gSampleTab(){var T=S.sample||{};
  return '<div class="g-sample-note single-form"><strong>Inject sample configuration, data, and scope</strong><p>For testing only. Fills the account setup, the sample datasets and the analysis choices from the sample folder. Everything it adds is synthetic. It stops before the analysis runs.</p>'
   +(T.error?'<p class="notice" role="alert">'+esc(T.error)+'</p>':'')
   +'<label class="g-sample-set field"><span class="f">Sample set</span><select id="sample-set"'+(T.busy?' disabled':'')+'><option value="happy"'+((S.sampleSet||'happy')==='happy'?' selected':'')+'>Happy set: clean scenarios</option><option value="stress"'+(S.sampleSet==='stress'?' selected':'')+'>Stress set: data-quality and coverage scenarios</option></select></label>'
   +(T.confirm?'<p class="notice info" role="alert">This replaces your current setup and data in this session.</p><div class="actions"><button type="button" class="btn" id="sample-go">Replace and inject</button><button type="button" class="btn secondary" id="sample-cancel">Cancel</button></div>'
     :'<div class="actions"><button type="button" class="btn" id="sample-run"'+(T.busy?' disabled':'')+'>Inject sample configuration, data, and scope</button></div>')
   +(T.busy?'<p role="status">'+esc(T.step)+'</p>':'')+'</div>';}
async function sampleCsv(set,name){
  const response=await athenaFetch('/api/sample/file/'+encodeURIComponent(name)+'?set='+set);
  if(!response.ok)throw Error('Could not read '+name+'.');
  return new File([await response.blob()],name,{type:'text/csv'});
}
function positionSamplePicker(){
  const panel=document.querySelector('.ds-sample-panel:popover-open');
  if(!panel)return;
  const trigger=document.querySelector('[popovertarget="'+panel.id+'"]');
  const anchor=trigger.getBoundingClientRect(),pane=trigger.closest('.g-modal-scroll-pane')?.getBoundingClientRect();
  if(pane&&(anchor.bottom<=pane.top||anchor.top>=pane.bottom))panel.hidePopover();
  else positionChartPopover(panel,trigger,true);
}
document.addEventListener('toggle',event=>{
  if(event.target.classList?.contains('ds-sample-panel')&&event.newState==='open')positionSamplePicker();
},true);
document.addEventListener('scroll',event=>{
  if(event.target.matches?.('.g-modal-scroll-pane'))positionSamplePicker();
},{capture:true,passive:true});
window.addEventListener('resize',positionSamplePicker);
async function uploadDatasetSample(set){
  const modal=S.modal,view=dsView(modal.tab);
  const trigger=document.getElementById('ds-sample-trigger');
  const panel=document.getElementById('ds-sample-panel');
  const status=document.getElementById('ds-sample-status');
  const optional=view.tier==='optional',slot=optional?optionalSlot(view.id):null;
  const generation=optional?slot.generation:uploadGeneration;
  const current=()=>trigger.isConnected&&S.modal===modal&&!modal.closing
    &&generation===(optional?slot.generation:uploadGeneration);
  panel.hidePopover();
  trigger.disabled=true;
  status.textContent='Reading sample dataset…';
  try{
    const response=await athenaFetch('/api/sample?set='+set);
    if(!response.ok)throw Error('The sample set is unavailable.');
    const {setup,available,alternate_available=[]}=await response.json();
    const alternate=!optional&&view.code!==setup.primary.module;
    const name=optional?setup.optional[view.id]:alternate?setup.alternate_primary?.[view.code]:setup.primary.file;
    if(!name||!(alternate?alternate_available:available).includes(name))throw Error('This dataset is unavailable in the sample set.');
    if(!current())return;
    const file=await sampleCsv(set,name);
    if(!current())return;
    if(optional)await uploadOptional(view.id,file);
    else await upload(file);
  }catch(error){
    if(current())status.textContent=error.message||'The sample dataset could not be read. Try again.';
  }finally{
    if(current()){
      trigger.disabled=false;
      trigger.focus({preventScroll:true});
    }
  }
}
function sampleConfigurationModel(setup){
  const account=setup.account,model=blankModel();
  Object.assign(model.acc,{id:account.id,tz:account.timezone,covFrom:account.coverage_start||'',covLast:account.coverage_last||''});
  model.profile=wJ(setup.profile);
  return model;
}
async function loadSampleConfiguration(set){
  const wiz=S.wiz,modal=S.modal,generation=wizardGeneration,draft=JSON.stringify(wiz.m);
  const trigger=document.getElementById('cfg-sample-trigger');
  const status=document.getElementById('cfg-sample-status');
  const open=()=>trigger.isConnected&&S.wiz===wiz&&S.modal===modal&&!modal.closing;
  const current=()=>open()&&wizardGeneration===generation&&JSON.stringify(wiz.m)===draft;
  document.getElementById('cfg-sample-panel').hidePopover();
  trigger.disabled=true;
  status.textContent='Reading sample configuration…';
  try{
    const response=await athenaFetch('/api/sample?set='+set);
    if(!response.ok)throw Error('The sample configuration is unavailable.');
    const model=sampleConfigurationModel((await response.json()).setup);
    if(!current())return;
    const validation=await api('/api/configuration/validate',modelToPayload(model));
    if(!current())return;
    if(!validation.body?.ok)throw Error('The sample configuration could not be validated.');
    wizardGeneration++;
    stageOther=false;
    Object.assign(wiz,{m:model,errors:{},attempted:{},result:null,compat:null,changes:[]});
    wizRender();
    document.getElementById('cfg-sample-status').textContent=(set==='happy'?'Happy':'Stress')+' configuration loaded. Review it before saving.';
    document.getElementById('cfg-sample-trigger').focus({preventScroll:true});
  }catch(error){
    if(current())status.textContent=error.message||'The sample configuration could not be loaded.';
  }finally{
    if(open()){
      trigger.disabled=false;
      if(status.textContent==='Reading sample configuration…')status.textContent='';
      if(document.activeElement===document.body)trigger.focus({preventScroll:true});
    }
  }
}
async function injectSample(){
  var T=S.sample={busy:true,step:'Reading the sample setup…'},say=function(t){T.step=t;if(S.modal&&S.modal.tab==='sample')render();};
  try{
    var set=S.sampleSet==='stress'?'stress':'happy',r=await athenaFetch('/api/sample?set='+set);if(!r.ok)throw Error('The sample setup could not be read.');
    var plan=await r.json(),setup=plan.setup,names=[setup.primary.file].concat(Object.values(setup.optional)),miss=names.filter(function(n){return plan.available.indexOf(n)<0;});
    if(miss.length)throw Error('These sample files were not found: '+miss.join(', ')+'. Check the sample folder.');
    say('Starting a fresh session…');await endSession();S.sample=T;S.modal={tab:'sample',from:null};
    say('Setting up the account…');
    openWizard(sampleConfigurationModel(setup),4);S.modal={tab:'sample',from:null};
    var v=await wizValidate();if(!(v&&v.ok))throw Error(Object.values(S.wiz.errors||{})[0]||'The sample account was not accepted.');
    wizUse();S.modal={tab:'sample',from:null};if(!S.bq)S.bq=S.cfg.business_questions[0].id;
    say('Loading '+setup.primary.module+' (the largest file, this can take a few seconds)…');S.grain=setup.primary.grain;
    await upload(await sampleCsv(set,setup.primary.file));S.modal={tab:'sample',from:null};
    if(!(S.upload&&S.upload.ok))throw Error('The primary sample file was not accepted.'+(S.failed?' '+S.failed:''));
    var ids=Object.keys(setup.optional);
    for(var i=0;i<ids.length;i++){say('Loading '+ids[i]+'…');await uploadOptional(ids[i],await sampleCsv(set,setup.optional[ids[i]]));S.modal={tab:'sample',from:null};
      var slot=optionalSlot(ids[i]);if(!(slot&&slot.upload&&slot.upload.ok))throw Error(ids[i]+' was not accepted.'+(slot&&slot.error?' '+slot.error:''));}
    say('Choosing the analysis scope…');
    var qs=function(id){return ((S.plan&&S.plan.questions)||[]).find(function(q){return q.id===id;});};
    var ok=function(q){return q.options.filter(function(o){return !o.availability||o.availability==='available';}).map(function(o){return o.id;});};
    await setAnswer('goal',ok(qs('goal')));
    if(qs('scope_lines_of_business'))await setAnswer('scope_lines_of_business',qs('scope_lines_of_business').options.map(function(o){return o.id;}));
    if(qs('scope_contact_types'))await setAnswer('scope_contact_types',qs('scope_contact_types').options.map(function(o){return o.id;}));
    if(qs('group_dimension'))await setAnswer('group_dimension','line_of_business');
    var t=setup.targets;S.analysisSetup={metric_id:'aht',direction:t.direction,periods:t.periods.map(function(p){return {effective_start:p.start,effective_end:nextDay(p.last),target:p.target,lower_specification_limit:t.lower_specification_limit,upper_specification_limit:t.upper_specification_limit};})};
    S.cockpitChosen=true;invalidateResult();await replan();
    gDismissSettings(()=>{S.sample=null;go('cockpit');});
  }catch(e){S.sample={error:String(e&&e.message||e)};if(!S.modal)S.modal={tab:'sample',from:null};render();}
}
function stagedConfigHtml(){
  if(!S.staged)return '';
  return '<div class="panel"><h2>Review before applying</h2>'+cfgSummaryDl(S.staged.summary)+targetsTable(S.staged.summary.targets)
    +(S.staged.warnings||[]).map(function(w){return '<p class="muted">'+esc(w.text)+(w.from?' ('+esc(w.from)+' to '+esc(dayBefore(w.to)||w.to)+')':'')+'</p>';}).join('')
    +(S.staged.changes&&S.staged.changes.length?'<strong>What changes</strong><ul class="plain">'+S.staged.changes.map(function(c){return '<li>'+esc(c)+'</li>';}).join('')+'</ul>':'')
    +'<div class="actions"><button class="btn" id="cfg-use" type="button">Apply configuration</button><button class="btn secondary" id="w-edit-staged" type="button">Edit in the guided form</button><button class="btn secondary" id="cfg-discard" type="button">Discard</button></div></div>';
}

function gModal(){
  if(S.modal.chartMode)return chartDialogHtml(S.modal);
  var tab=S.modal.tab,body,exporting=tab==="export",fileOptions=tab==="file",settings=['wizard','guides','sample','file'].includes(tab);
  if(tab==="dataset-loaded")body=datasetLoadedDialog();else if(tab==="optional-dataset")body=optionalDatasetDialog();else if(tab==="dataset")body=datasetDialog();else if(tab==="wizard")body=S.cfg.configuration_storage==="session"?(S.wiz?wizardHtml():configLandingHtml(true)):legacyConfigHtml();
  else if(tab==="json")body=configLandingHtml();else if(tab==="guides")body=gGuidesTab();else if(tab==="sample")body=gSampleTab();
  else if(fileOptions)body=(S.cfgIssues&&S.cfgIssues.length?cfgIssuesHtml(S.cfgIssues):'')+stagedConfigHtml()
    +'<div class="actions"><button type="button" class="btn" id="g-import-config">Import a configuration</button><input id="acctfile" type="file" accept=".json,application/json" hidden><a class="btn secondary" href="/api/account-template" download="session_configuration_template.json">Download configuration template</a></div>';
  else if(exporting)body='<p id="g-export-availability">Coming soon</p><div class="g-export-formats"><button type="button" class="btn secondary" disabled>Export to standalone HTML</button><button type="button" class="btn secondary" disabled>Export to PowerPoint file</button></div>';
  else body=dataSummaryHtml();
  var loaded=tab==='dataset-loaded',dsv=(tab==='dataset'||tab==='optional-dataset')?dsView(tab):null,dataset=!!dsv||loaded||tab==='datasum',form=tab==='wizard'&&!!S.wiz&&S.cfg.configuration_storage==='session';
  var rail=dataset||exporting||fileOptions?'':'<nav class="g-modal-sidebar" aria-label="Settings sections"><div><h2>Settings</h2>'
   +G_TABS.map(function(x){var locked=(S.updateBusy||(S.sample&&S.sample.busy))&&x[0]!==tab;return '<button type="button" class="g-modal-tab-btn'+(x[0]===tab?' g-active':'')+'" data-mtab="'+x[0]+'"'+(x[0]===tab?' aria-current="true"':'')+(locked?' disabled aria-disabled="true"':'')+'>'+esc(x[1])+'</button>';}).join("")
   +'<div class="g-settings-report-action"><button type="button" class="g-modal-tab-btn" id="g-full-detail"'+(canLeaveSettingsForFullInsights()?'':' disabled aria-describedby="g-full-detail-note"')+'>Full-detail Insights</button>'
   +(canLeaveSettingsForFullInsights()?'':'<p class="g-settings-action-note" id="g-full-detail-note">'+(canOpenFullInsights()?'Finish editing to open the full report.':'Run an analysis to open the full report.')+'</p>')
   +'</div></div></nav>';
  return {
    className:'g-settings-modal'+(settings?' g-settings-workflow':'')+(dsv?' g-dataset-modal':'')+(loaded?' g-loaded-modal':'')+(tab==='datasum'?' g-sum-modal':'')+(form?' g-form-modal':'')+(exporting?' g-export-modal':'')+(fileOptions?' g-file-modal':''),
    description:exporting?'g-export-availability':null,
    html:rail+'<div class="g-modal-body-wrap">'+(dsv?dsHeader(dsv):'<div class="g-modal-header-bar">' +'<h3 id="g-modal-h" tabindex="-1">'+esc(G_TITLES[tab])+'</h3><button class="g-modal-close-icon" id="g-modal-close" type="button" aria-label="'+(loaded||exporting?'Close':tab==='datasum'?'Close data summary':dataset?'Close dataset details':'Close settings')+'">×</button></div>')+(form?'<nav class="profile-jumpbar" aria-label="Configuration sections">'+[['profile-account','1. Account & coverage'],['profile-business','2. Business & schedule'],['profile-delivery','3. Delivery & support']].map(v=>'<button type="button" data-profile-jump="'+v[0]+'">'+v[1]+'</button>').join('')+'</nav>':'')+'<div class="g-modal-scroll-pane">'+body+'</div>'+(dsv?dsFooter(dsv):'')+(form?'<div class="profile-actions"><button type="button" class="btn secondary" id="w-cancel">Close without applying</button><span id="cfg-sample-status" role="status"></span><div class="profile-save-actions">'+samplePicker('cfg')+'<button type="button" class="btn" id="w-close">Save and close</button></div></div>':'')+'</div>'
  };
}
function datasetLoadedDialog(){var u=S.upload&&S.upload.ok?S.upload:null;if(!u)return '<p>This dataset is no longer loaded.</p>';
  return '<p><strong>'+esc(u.summary.file)+'</strong> is loaded as your primary dataset.</p><p class="muted">'+n0(u.summary.rows)+' rows. No analysis has run yet. Add optional datasets first, or continue to choose what to analyse.</p><div class="loaded-actions"><button type="button" class="btn secondary" id="dl-add">Add datasets</button><button type="button" class="btn" id="dl-continue">Continue to Analysis Cockpit</button></div>';}
function workspaceFocus(id,block='nearest'){var el=document.getElementById(id)||document.querySelector('.g-workspace-header h1');if(!el)return;if(!el.hasAttribute('tabindex'))el.setAttribute('tabindex','-1');el.focus({preventScroll:true});el.scrollIntoView({block:block});}
function primaryCardId(){return S.upload&&S.upload.ok?'dataset-'+(S.upload.grain==='contact'?'D01':'D02'):null;}
function gOpenSettings(tab,opener){
  var a=opener||document.activeElement;
  var origin=tab==="export"&&opener?opener.getBoundingClientRect():null;
  closeDrawer();
  if(!tab)tab="wizard";if(tab==="json")tab="wizard";
  S.modal={tab:tab,from:a&&a.id?a.id:null};if(tab==="update"){S.updateFailed=null;S.updateBusy=false;if(!S.updSnap)S.updSnap={answers:JSON.parse(JSON.stringify(S.answers||{})),analysisSetup:S.analysisSetup?wJ(S.analysisSetup):null,displayUnit:S.displayUnit,cockpitChosen:!!S.cockpitChosen,analysisMapping:S.analysisMapping?wJ(S.analysisMapping):null,plan:S.plan,result:S.result,confirmed:S.confirmed};}
  S.modalFresh=true;render();
  if(origin)animateModalOpening(origin);
}
function animateModalOpening(origin){
  var dialog=document.getElementById("g-dialog");
  if(!dialog?.animate||window.matchMedia("(prefers-reduced-motion: reduce)").matches||!origin.width||!origin.height)return;
  var final=dialog.getBoundingClientRect();
  if(!final.width||!final.height)return;
  var surface=document.createElement("div");
  surface.id="g-modal-motion";
  surface.className="g-modal-motion";
  surface.setAttribute("aria-hidden","true");
  Object.assign(surface.style,{left:final.left+"px",top:final.top+"px",width:final.width+"px",height:final.height+"px"});
  dialog.parentElement.append(surface);
  var dx=origin.left+origin.width/2-final.left-final.width/2;
  var dy=origin.top+origin.height/2-final.top-final.height/2;
  var opening=surface.animate([
    {transform:"translate("+dx+"px,"+dy+"px) scale("+origin.width/final.width+","+origin.height/final.height+")",borderRadius:"36px",opacity:1},
    {transform:"scale(1.015)",borderRadius:"14px",opacity:1,offset:.76},
    {transform:"scale(1)",borderRadius:"14px",opacity:0}
  ],{duration:300,easing:"cubic-bezier(.2,.8,.2,1)"});
  opening.finished.then(()=>surface.remove(),()=>surface.remove());
  dialog.animate([{opacity:0},{opacity:0,offset:.62},{opacity:1}],{duration:300});
}
function gCloseSettings(){
  if(!S.modal||S.sample?.busy)return;
  gDismissSettings(gFinishCloseSettings);
}
function gDismissSettings(finish){
  var state=S.modal,dialog=document.getElementById("g-dialog"),scrim=dialog?.parentElement;
  if(state?.closing)return;
  if(!dialog?.classList.contains("g-settings-workflow")||matchMedia("(prefers-reduced-motion: reduce)").matches){finish();return;}
  var panel=getComputedStyle(dialog);
  dialog.style.setProperty("--settings-close-opacity",panel.opacity);
  dialog.style.setProperty("--settings-close-transform",panel.transform);
  scrim.style.setProperty("--settings-scrim-opacity",getComputedStyle(scrim,"::before").opacity);
  state.closing=true;scrim.classList.add("g-settings-closing");
  var exit=dialog.getAnimations().find(animation=>animation.animationName==="g-settings-close");
  var complete=function(){if(S.modal===state){state.closing=false;finish();}};
  if(exit)exit.finished.then(complete,complete);else complete();
}
function gFinishCloseSettings(){
  if(S.modal?.chartMode){closeChartDialog();return;}
  if(S.modal?.tab==="export"){
    var opener=S.modal.from;
    S.modal=null;
    render();
    (document.getElementById(opener)||main).focus({preventScroll:true});
    return;
  }
  if(S.pendingNew){closeNewDraft();return;}var loadedClose=!!(S.modal&&S.modal.tab==='dataset-loaded');if(S.modal&&S.modal.tab==='dataset'){uploadGeneration++;S.busy=false;}if(S.modal&&S.modal.tab==='optional-dataset'){var optionalClosing=optionalSlot(S.optionalEditing);optionalClosing.generation++;optionalClosing.busy=false;}
  var from=S.modal&&S.modal.from;S.workflowStart=false;
  if(S.wiz){wizardGeneration++;saveWiz();S.wiz=null;try{var raw=sessionStorage.getItem(WKEY);if(raw)S.wizDraft=JSON.parse(raw);}catch(e){}}
  var sn=S.updSnap;S.updSnap=null;S.modal=null;S.updateFailed=null;S.updateBusy=false;updateGeneration++;configStageGeneration++;
  if(sn){planGeneration++;S.answers=sn.answers;S.analysisSetup=sn.analysisSetup;S.displayUnit=sn.displayUnit||'seconds';S.cockpitChosen=sn.cockpitChosen;S.analysisMapping=sn.analysisMapping;S.mappingIssues=null;S.plan=sn.plan;S.result=sn.result;S.confirmed=sn.confirmed;}
  render();
  var el=from?document.getElementById(from):null;(el&&!el.disabled?el:main).focus({preventScroll:true});
  if(loadedClose&&S.page==='data')workspaceFocus(primaryCardId());
}
var gScrimPointer=null;
document.addEventListener("pointerdown",function(e){gScrimPointer=e.button===0&&e.target.id==="g-scrim"?e.pointerId:null;});
document.addEventListener("pointercancel",function(){gScrimPointer=null;});
for(const eventType of ["click","keydown","input","change"]){
  document.addEventListener(eventType,function(e){
    if(S.modal?.closing&&e.target.closest?.("#g-scrim")){e.preventDefault();e.stopImmediatePropagation();}
  },true);
}
document.addEventListener("click",function(e){
  if(chartFilter&&!chartFilter.panel.contains(e.target)&&!chartFilter.trigger.contains(e.target))closeChartFilter();
  var openGuide=document.querySelector(".g-guide.is-open");
  if(openGuide&&!openGuide.contains(e.target))gSetGuide(openGuide,false);
  var backdropClick=e.target.id==="g-scrim"&&e.pointerId===gScrimPointer;gScrimPointer=null;
  if(backdropClick&&S.modal){gCloseSettings();return;}
  var t=e.target.closest("button");if(!t)return;
  var id=t.id;
  if(t.dataset.guidePage!==undefined){
    var owner=t.closest(".g-guide"),forward=t.getAttribute("aria-label")==="Next guide";
    owner.dataset.page=t.dataset.guidePage;
    gRenderGuide(owner,gGuideSlide(owner));
    positionChartPopover(owner.lastElementChild,owner.firstElementChild,true);
    (forward?owner.lastElementChild.querySelector(".g-guide-pages button:last-child"):owner.lastElementChild.querySelector(".g-guide-pages button")).focus({preventScroll:true});
    return;
  }
  if(t.dataset.groupStep){
    const select=t.closest('[data-chart-selection]').querySelector('select');
    const option=select.options[select.selectedIndex+Number(t.dataset.groupStep)];
    if(option){
      select.value=option.value;
      const id=t.id;
      groupChangeChoice(select);
      const step=document.getElementById(id);
      (step&&!step.disabled?step:document.getElementById(select.id))?.focus({preventScroll:true});
    }
    return;
  }
  if(t.dataset.groupOpen){
    const R=xR(), state=observedState(R);
    Object.assign(state,{groupDimension:t.dataset.groupOpen,groupLetter:"",groupPin:null,groupScroll:null,resetGroupScroll:true});
    setReportView("box","chart");
    updateChartEvidence("box",R);
    document.getElementById("g-box-chart-heading")?.focus({preventScroll:true});
    return;
  }
  if(t.dataset.relationshipStep){
    var choice=t.closest('[data-chart-selection]').querySelector('select');
    var option=choice.options[choice.selectedIndex+Number(t.dataset.relationshipStep)];
    if(option){
      choice.value=option.value;
      choice.dispatchEvent(new Event('change',{bubbles:true}));
      (t.disabled?choice:t).focus({preventScroll:true});
    }
    return;
  }
  if(t.dataset.chartLabels){
    const result=xR(),key=t.dataset.chartLabels,chart=REPORT_CHART_CONTROLS[key],state=observedState(result);
    (state.labels??={})[key]=!chartLabelsShown(state,key);
    redrawObservedChart(chart.id,chart.render(result));
    return;
  }
  if(t.dataset.chartReset){resetChartFilters(t);return;}
  if(t.dataset.chartSpecifications){
    const result=xR(),key=t.dataset.chartSpecifications,state=observedState(result),chart=REPORT_CHART_CONTROLS[key];
    (state.specifications??={})[key]=!showSpecifications(state,key);
    redrawObservedChart(chart.id,chart.render(result));
    return;
  }
  if(t.dataset.chartViewStep){
    const key=t.closest('[data-chart-views]').dataset.chartViews;
    const {views,index}=reportViews(key,observedState(xR()));
    const next=views[index+Number(t.dataset.chartViewStep)];
    if(next)setReportView(key,next[0]);
    return;
  }
  if(t.hasAttribute("data-guide-toggle")){
    var guide=t.parentElement,open=t.getAttribute("aria-expanded")!=="true";
    var other=document.querySelector(".g-guide.is-open");
    if(other&&other!==guide)gSetGuide(other,false);
    gSetGuide(guide,open,true);return;
  }
  if(t.dataset.chartExplore||t.dataset.chartExpand){openChartDialog(t);return;}
  if(id==="g-trend-cancel"){closeChartFilter(true);return;}
  if(t.dataset.chapter&&S.modal?.chartMode==="focus"){
    var expandedFrom=S.modal.from;
    closeChartDialog();
    gGoChapter(t.dataset.chapter,document.getElementById(expandedFrom)||t);
    return;
  }
  if(id==="g-export-presentation"){gOpenSettings("export",t);return;}
  if(id==="g-full-detail"){if(canLeaveSettingsForFullInsights())gDismissSettings(()=>go("full-insights"));return;}
  if(id==="s-datasum"){gOpenSettings("datasum");return;}
  if(t.dataset.configSample){loadSampleConfiguration(t.dataset.configSample);return;}
  if(t.dataset.datasetSample){uploadDatasetSample(t.dataset.datasetSample);return;}
  if(id==="sample-run"){if(S.sample&&S.sample.busy)return;if(S.config||S.upload){S.sample={confirm:true};render();}else injectSample();return;}
  if(id==="sample-go"){if(!(S.sample&&S.sample.busy))injectSample();return;}
  if(id==="sample-cancel"){S.sample=null;render();return;}
  if(id==="h-file"){gOpenSettings(S.cfg.configuration_storage==="session"?"file":"wizard",t);return;}
  if(id==="g-import-config"){document.getElementById("acctfile").click();return;}
  if(id==="s-settings"||id==="g-edit-cfg"||id==="h-config"){
    gOpenSettings("wizard");return;
  }
  if(id==="g-config-next"){S.workflowStart=false;S.modal=null;S.cockpit=false;S.page="data";if(!S.bq)S.bq=S.cfg.business_questions[0].id;replan();return;}
  if(id==="mapping-add"){if(S.updateBusy)return;var v=wJ(S.analysisMapping[S.analysisMapping.length-1]);delete v.target;delete v.target_rule;delete v.lower_specification_limit;delete v.upper_specification_limit;S.analysisMapping.push(v);invalidateResult();S.mappingIssues="Review the new target period.";replan();return;}
  if(t.dataset.mappingRemove!==undefined){if(S.updateBusy)return;S.analysisMapping.splice(+t.dataset.mappingRemove,1);invalidateResult();replan();return;}
  if(id==="g-modal-close"||id==="dataset-done"){gCloseSettings();return;}
  if(id==="dataset-replace"){var fi=document.getElementById("file");if(fi)fi.click();return;}
  if(id==="dl-continue"||id==="g-open-ck"){go("cockpit");return;}
  if(id==="dl-add"){S.modal=null;render();workspaceFocus("optional-tier-h","center");return;}
  if(t.dataset.mtab&&S.modal){if(S.updateBusy&&t.dataset.mtab!==S.modal.tab)return;S.modal.tab=t.dataset.mtab;if(t.dataset.mtab==="update"){S.updateFailed=null;S.updateBusy=false;if(!S.updSnap)S.updSnap={answers:JSON.parse(JSON.stringify(S.answers||{})),analysisSetup:S.analysisSetup?wJ(S.analysisSetup):null,displayUnit:S.displayUnit,cockpitChosen:!!S.cockpitChosen,analysisMapping:S.analysisMapping?wJ(S.analysisMapping):null,plan:S.plan,result:S.result,confirmed:S.confirmed};}S.modalFresh=true;render();return;}
  if(id==="g-ck-cancel"||id==="g-ck-cancel2"){S.cockpit=false;go("data");return;}
  if(id==="g-ck-go"){S.cockpit=false;go("data");return;}
  if(id==="g-upd-start"){updateGeneration++;S.modal=null;S.updSnap=null;S.updateFailed=null;S.updateBusy=false;gStartAnalysis();return;}
  if(id==="g-upd-cancel"){if(!S.modal)cancelModification();else gCloseSettings();return;}
  if(t.dataset.grain||t.dataset.datasetDetails){S.grain=t.dataset.grain||t.dataset.datasetDetails;S.datasetExpanded=false;gOpenSettings("dataset");return;}
  if((id==='workspace-edit-setup'||id==='workspace-back-config')&&S.config){gOpenSettings('wizard');if(S.wizDraft)resumeWizard();else openWizard(modelFromConfig(S.config),1);return;}
  if(t.dataset.modify){beginModification(t.dataset.modify);return;}
  if(id==="w-cancel"){gCloseSettings();return;}
  if(id==="dataset-more"){S.datasetExpanded=!S.datasetExpanded;render();return;}
  if(id==="dataset-remove"){S.updSnap=null;updateGeneration++;abandonUpload();invalidateResult();S.plan=null;S.modal=null;S.cockpit=false;S.page="data";render();return;}
  if(t.dataset.metricRelationship){selectMetricRelationship(xR(),t.dataset.metricRelationship);return;}
  if(t.dataset.chapterToggle){
    gSetChapterExpanded(t,t.getAttribute("aria-expanded")!=="true");
    return;
  }
  if(id==="g-return-from-evidence"){gReturnFromEvidence();return;}
  if(t.hasAttribute('data-action-evidence')){gGoChapter('g-action-evidence-'+t.dataset.actionEvidence,t);return;}
  if(t.dataset.evidenceSlide){
    gGoChapter(t.dataset.evidenceSlide,t);
    return;
  }
  if(t.dataset.chapter){gGoChapter(t.dataset.chapter,t);return;}
});
document.addEventListener("keydown",function(e){
  var pop=document.getElementById("w-tzpop");
  if(e.key==="Escape"){if(e.defaultPrevented||(pop&&!pop.hidden))return;
    const samplePanel=document.querySelector('.ds-sample-panel:popover-open');
    if(samplePanel){e.preventDefault();samplePanel.hidePopover();document.querySelector('[popovertarget="'+samplePanel.id+'"]').focus({preventScroll:true});return;}
    if(S.modal){e.preventDefault();gCloseSettings();return;}if(!drawer.hidden)xCloseDrawer();return;}
  if(e.key==="Tab"&&S.modal){
    var d=document.getElementById("g-dialog");if(!d)return;
    var f=[].slice.call(d.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])')).filter(function(x){return x.checkVisibility?x.checkVisibility():x.getClientRects().length>0;});
    if(!f.length)return;var first=f[0],last=f[f.length-1],cur=document.activeElement;
    if(!d.contains(cur)){e.preventDefault();first.focus();}
    else if(e.shiftKey&&(cur===first||cur.id==="g-modal-h")){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&cur===last){e.preventDefault();first.focus();}
  }
});
function renderModal(){
  var scrim=document.getElementById('g-scrim');
  if(!S.modal){if(scrim)scrim.remove();return;}
  if(S.modal.closing&&scrim?.modalState===S.modal)return;
  if(!scrim){
    scrim=document.createElement('div');
    scrim.id='g-scrim';scrim.className='g-modal-scrim';
    main.append(scrim);
  }
  // Keep the opening animation through renders of the same dialog.
  var dialog=scrim.firstElementChild;
  if(scrim.modalState!==S.modal){
    scrim.classList.remove("g-settings-closing");
    dialog=document.createElement('div');
    dialog.id='g-dialog';
    dialog.setAttribute('role','dialog');
    dialog.setAttribute('aria-modal','true');
    dialog.setAttribute('aria-labelledby','g-modal-h');
    scrim.replaceChildren(dialog);
    scrim.modalState=S.modal;
  }
  var view=gModal();
  var profileWasOpen=dialog.querySelector('.g-current-profile')?.open;
  var openedTemplate=S.modal.tab==="guides"?dialog.querySelector(".g-settings-template[open]"):null;
  var templateId=openedTemplate?.dataset.template,fieldScroll=openedTemplate?.querySelector(".g-settings-template-table").scrollTop;
  dialog.className=view.className;
  fitSettingsWorkflow(dialog);
  if(view.description)dialog.setAttribute('aria-describedby',view.description);
  else dialog.removeAttribute('aria-describedby');
  dialog.innerHTML=view.html;
  if(profileWasOpen)dialog.querySelector('.g-current-profile')?.setAttribute('open','');
  if(templateId){
    var card=dialog.querySelector('[data-template="'+templateId+'"]');
    if(card){card.open=true;card.querySelector(".g-settings-template-table").scrollTop=fieldScroll;}
  }
  if(S.modal.chartMode==="focus"){
    var pane=dialog.querySelector(".g-modal-scroll-pane");
    var historicalActions=dialog.querySelector(".g-historical-focus-actions");
    if(historicalActions&&S.modal.guide)historicalActions.prepend(S.modal.guide);
    if(S.modal.toolbar){
      if(!historicalActions&&S.modal.guide)S.modal.toolbar.append(S.modal.guide);
      pane.before(S.modal.toolbar);
    }
    S.modal.card.querySelectorAll(".g-table-preview").forEach(node=>node.classList.remove("g-table-preview"));
    pane.append(S.modal.card);
  }
}
function fitSettingsWorkflow(dialog){
  if(!dialog?.classList.contains("g-settings-workflow"))return;
  var scale=dialog.parentElement.getBoundingClientRect().height/dialog.parentElement.offsetHeight||1;
  dialog.style.setProperty("--settings-max-width",Math.max(0,innerWidth/scale-36)+"px");
  dialog.style.setProperty("--settings-max-height",Math.max(0,Math.min(850,innerHeight/scale-36))+"px");
}
window.addEventListener("resize",()=>fitSettingsWorkflow(document.getElementById("g-dialog")));
function setModalBackground(){
  ["side","topbar","page","drawer"].forEach(function(i){var el=document.getElementById(i);if(el)el.inert=!!S.modal;});
  document.documentElement.classList.toggle("g-trend-dialog-open",!!S.modal?.chartMode);
}
function renderShell(){
  finishCockpitDrag(false);
  if(S.page==="data"&&!S.bq)S.page="home";
  if(S.page==="insights"&&!S.result&&!(S.updSnap&&S.updSnap.result))S.page="home";
  if(S.page==="full-insights"&&!canOpenFullInsights())S.page="home";
  var act=document.activeElement,keep=null;if(act&&act.closest&&((S.modal&&act.closest("#g-dialog"))||(S.cockpit&&act.id&&act.closest("#cockpit-form"))))keep={id:act.id,name:act.getAttribute("name"),value:act.getAttribute("value")};
  var previousInsightsNav=document.getElementById("g-insights-nav");
  var sidebarScroll=previousInsightsNav?.closest("nav").scrollTop;
  renderSide();renderTop();
  var pages={home:gHome,data:gData,insights:gInsights,"full-insights":gInsights};
  var report=S.page==="insights"||S.page==="full-insights";
  document.body.classList.toggle("athena-task-page",S.cockpit||S.page==="data");
  main.classList.toggle("g-main-wide",report);
  var page=document.getElementById('page');
  if(!page||page.parentElement!==main){
    page=document.createElement('div');page.id='page';page.className='g-page';
    main.replaceChildren(page);
  }
  var evidence=page.querySelector("#g-report-evidence");
  var sameReport=report&&page.reportMode===S.page&&page.reportResult===xR();
  var keepEvidence=sameReport&&evidence&&!evidence.hidden;
  if(!keepEvidence){
    closeChartFilter();
    evidence?.previewObserver?.disconnect();
    page.innerHTML=(pages[S.page]||gHome)();
    page.reportMode=report?S.page:null;
    page.reportResult=report?xR():null;
  }
  renderModal();
  setModalBackground();
  saveDraft();
  if(S.wizFocus){var fe=S.wizFocus==="w-first"?(main.querySelector(".wiz [data-w], .wiz input, .wiz button")||main):document.getElementById(S.wizFocus);S.wizFocus=null;if(fe){for(var parent=fe.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;fe.focus({preventScroll:false});}}
  else if(S.modal&&S.modalFresh){S.modalFresh=false;var hh=document.getElementById("g-modal-h");if(hh)hh.focus();}
  else if(keep){var el2=keep.id?document.getElementById(keep.id):(keep.name?document.querySelector('#g-dialog [name="'+keep.name+'"]'+(keep.value!==null?'[value="'+keep.value+'"]':'')):null);if(el2)el2.focus({preventScroll:true});}
  if(S.cockpit)cockpitGeometry();
  if(report){
    var presentation=page.querySelector("#g-report-presentation");
    if(presentation){
      if(keepEvidence&&previousInsightsNav&&!previousInsightsNav.hidden){
        document.getElementById("g-insights-nav").replaceWith(previousInsightsNav);
      }else gBuildInsightsNav(presentation,sameReport?previousInsightsNav:null);
      if(!keepEvidence)gOrganizeEvidence(xR(),page);
      gNav();
      restoreGroupScroll(presentation.querySelector('#g-observed-comparison'));
      if(sameReport)document.querySelector("#side>nav").scrollTop=sidebarScroll||0;
      sizeChartTables();
    }
  }
}

function upload(file){
  // Replacing a file starts a new analysis input for this tab.  Release the
  // superseded temporary handle without touching uploads owned by other tabs.
  // It also invalidates a still-running prior inspection before it can write
  // its late response back into the fresh analysis.
  S.selectorFilters={};var uploadRequest=++uploadGeneration,expectedGrain=S.modal&&S.modal.tab==='dataset'?S.grain:null;
  // Selection commits the existing destructive replacement boundary. A released
  // input can no longer be restored by scope Cancel or dialog close.
  S.updSnap=null;updateGeneration++;S.updateFailed=null;S.updateBusy=false;
  invalidateResult();planGeneration++;
  var replacedUploadId=S.upload&&S.upload.upload_id;
  releaseUpload(replacedUploadId);
  busy(1);var fin=function(){setTimeout(function(){busy(-1);},0);};
  S.busy=true;S.uploadingFile=file.name;S.uploadingGrain=expectedGrain;S.failed=null;S.upload=null;
  // a new file re-scopes, but a target the user typed is theirs to keep; only a value filled in from a
  // saved configuration is cleared, so the configuration matched to the new file can supply its own
  ["scope_lines_of_business","scope_contact_types","scope_period","group_dimension"].forEach(function(k){delete S.answers[k];});
  if(S.plan&&S.plan.prefilled&&S.plan.prefilled.target)delete S.answers.target;
  S.plan=null;
  render();
  var p=file.arrayBuffer().then(function(buf){return api("/api/inspect",buf,{raw:true,headers:Object.assign({"Content-Type":"application/octet-stream","X-Filename":file.name},dateHeaders())});}).then(function(r){
    if(uploadRequest!==uploadGeneration){
      if(r.status===200&&r.body&&r.body.upload_id)releaseUpload(r.body.upload_id);
      return;
    }
    S.busy=false;
    if(r.status!==200){S.failed=r.body.message||"Try again.";render();return replan().then(function(){render();});}
    S.upload=r.body;if(!S.upload.ok){render();return replan().then(function(){render();});}if(expectedGrain&&S.upload.ok&&S.upload.grain!==expectedGrain){releaseUpload(S.upload.upload_id);S.upload=null;S.failed='This file uses a different dataset layout. Choose its matching dataset card.';render();return;}if(S.shell==="sidebar"&&S.upload.ok){S.cockpit=false;S.page="data";S.modal={tab:"dataset-loaded",from:null};S.modalFresh=true;}return replan();
  }).catch(function(){if(uploadRequest!==uploadGeneration)return;S.busy=false;S.failed="The connection was lost. Try again.";render();return replan().then(function(){render();});});
  p.then(fin,fin);return p;
}
document.addEventListener("click",function(e){
  var t=e.target.closest("button");if(!t)return;
  if(t.dataset.go&&!t.disabled){go(t.dataset.go);return;}
  if(t.dataset.bq){if(S.shell==="sidebar"){invalidateResult();abandonUpload();S.answers={};S.draftNote=null;}S.bq=t.dataset.bq;replan().then(function(){go("data");});return;}
  if(t.dataset.all){var q=S.plan.questions.filter(function(x){return x.id===t.dataset.all;})[0];setAnswer(q.id,q.options.map(function(o){return o.id;}));return;}
  if(t.id==="analyze"){
    if(S.analysisBusy||(S.cockpit&&!targetReady()))return;
    S.analysisBusy=true;S.failed=null;render();
    var resultRequest=++resultGeneration;
    var body=Object.assign(planBody(),{upload_id:S.upload.upload_id,optional_uploads:optionalUploadIds(),constraint_setup:constraintSetup()});
    if(S.shell==="sidebar"){
      body.full_detail=true;
      if(body.answers.report_questions===undefined&&!(body.answers.goal||[]).some(id=>id!=="performing")){
        body.answers={...body.answers,report_questions:[]};
      }
    }
    var submitted=JSON.stringify(body);
    api("/api/result",body).then(function(r){
      if(resultRequest!==resultGeneration)return;
      S.analysisBusy=false;
      if(r.status===200){
        S.updSnap=null;S.result=r.body;S.failed=null;S.view="overview";
        if(r.body.account_requirements||r.body.insights?.component_movement||r.body.hourly_heatmap)observedState(r.body).resultRequest=submitted;
        go("insights");
      }else{S.failed=(r.body&&r.body.message)||"Review the analysis setup.";render();}
    }).catch(function(){if(resultRequest!==resultGeneration)return;S.analysisBusy=false;S.failed="The connection was lost. Try again.";render();});
    return;
  }
  if(t.id==="change"){invalidateResult();go("data");return;}
  if(t.id==="menu-toggle"){document.body.classList.toggle("menu-open");renderTop();return;}
  if(t.id==="s-end"){endSession();return;}
  if(t.id==="h-continue"){if(S.shell==="sidebar"&&S.upload&&S.upload.ok){S.page="home";S.cockpit=true;render();}else go("data");return;}
  if(t.id==="h-view"){go("insights");return;}
  if(t.id==="h-discard"){discardDraft();return;}
  if(t.id==="cfg-use"){gDismissSettings(useStaged);return;}
  if(t.id==="cfg-discard"){clearStagedConfig();render();return;}
  if(t.id==="cfg-end"){endSession();return;}
  if(t.id==="show-evidence"){openDrawer(xEvidence());return;}
  if(t.id==="show-data"&&S.shell==="sidebar"){go("data");return;}
  if(t.id==="show-data"){openDrawer(xData());return;}
  if(t.id==="drawer-close"){xCloseDrawer();return;}
  if(t.dataset.view){S.view=t.dataset.view;render();}
});
document.addEventListener("change",function(e){
  var t=e.target;
  if(t.id==="file"&&t.files[0]){upload(t.files[0]);return;}
  if(t.id==='optional-file'&&t.files[0]){uploadOptional(S.optionalEditing,t.files[0]);return;}
  if(t.id==="acctfile"&&t.files[0]&&S.cfg.configuration_storage==="session"){stageConfig(t.files[0]);return;}
  if(t.id==="acctfile"&&t.files[0]){var f=t.files[0];f.arrayBuffer().then(function(b){return api("/api/account",b,{raw:true,headers:{"Content-Type":"application/json"}});}).then(function(r){S.acctIssues=r.body.issues;S.cfg.profiles=r.body.profiles;render();});return;}
  if(t.id==="confirm"){S.confirmed=t.checked;render();return;}
  if(t.hasAttribute('data-report-question')){updateCockpitQuestions(t.closest('#cockpit-form'));return;}
  if(t.dataset.q){var q=S.plan.questions.filter(function(x){return x.id===t.dataset.q;})[0];
    if(q.type==="multi"){var cur=(S.answers[q.id]||[]).slice(),i=cur.indexOf(t.value);if(t.checked&&i===-1)cur.push(t.value);if(!t.checked&&i!==-1)cur.splice(i,1);setAnswer(q.id,cur.length?cur:null);}
    else setAnswer(q.id,t.value);return;}
  if(t.dataset.confirm){var id3=t.dataset.confirm,c3=Object.assign({},S.answers[id3]||{});c3.confirmed=t.checked;setAnswer(id3,c3);return;}
  if(t.dataset.num||t.dataset.unit){var id=t.dataset.num||t.dataset.unit,cur2=Object.assign({},S.answers[id]||{});
    if(t.dataset.num)cur2.value=t.value===""?undefined:Number(t.value);else cur2.unit=t.value;
    if(cur2.value===undefined&&cur2.unit===undefined)setAnswer(id,null);else setAnswer(id,cur2);return;}
  if(t.dataset.date){var id2=t.dataset.date,c2=Object.assign({},S.answers[id2]||{});c2[t.dataset.end==="1"?"end":"start"]=t.value;setAnswer(id2,c2);}
});
document.addEventListener("dragover",function(e){var d=e.target.closest("#drop,#optional-drop");if(d){e.preventDefault();d.classList.add("over-drop");}});
document.addEventListener("dragleave",function(e){var d=e.target.closest("#drop,#optional-drop");if(d)d.classList.remove("over-drop");});
document.addEventListener("drop",function(e){var d=e.target.closest("#drop,#optional-drop");if(d){e.preventDefault();d.classList.remove("over-drop");if(e.dataTransfer.files[0]){if(d.id==='optional-drop')uploadOptional(S.optionalEditing,e.dataTransfer.files[0]);else upload(e.dataTransfer.files[0]);}}});
api("/api/config").then(function(r){
  if(r.status!==200)throw Error("Configuration unavailable");
  S.cfg=r.body;
  S.shell=S.cfg.shell==="sidebar"?"sidebar":"classic";
  document.body.className="shell-"+S.shell;
  if(S.shell==="sidebar"){
    S.page="home";
    try{
      var sampleChoice=sessionStorage.getItem(SAMPLE_CHOICE_KEY);
      if(sampleChoice==="happy"||sampleChoice==="stress")S.sampleSet=sampleChoice;
      if([DRAFT_KEY,WKEY,NEW_WKEY,STAGED_CONFIG_KEY,"athena.configuration"].some(key=>sessionStorage.getItem(key))){
        document.getElementById("g-startup-status").innerHTML=busyLabel("Restoring your session\u2026");
      }
    }catch(e){}
  }
  return restoreConfig();
}).then(restoreStagedConfig).then(restoreDraft).then(restoreWiz).then(render).catch(function(){
  main.innerHTML='<div class="g-startup-status"><p role="alert">Athena could not open your session.</p><button type="button" class="btn secondary" id="g-retry-startup">Try again</button></div>';
  document.getElementById("g-retry-startup").addEventListener("click",()=>location.reload());
});
