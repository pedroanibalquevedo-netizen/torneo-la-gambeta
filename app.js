const KEY='gambeta_data_v1';
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const blank=()=>({admin:null,delegates:[],teams:[],matches:[],scorers:[],fair:[],matchCards:[],sanctions:[],referees:[],rounds:1,season:'Torneo La Gambeta',session:null});
const storedDb=(()=>{try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch(err){console.warn('[La Gambeta] Datos locales antiguos dañados; se inicia con una base limpia.',err);return null;}})();
let db={...blank(),...(storedDb&&typeof storedDb==='object'?storedDb:{})}, view='inicio', editAction=null, keepEditOpen=false, matchCardsMatch=null;
// Disponible antes del primer render: nav() consulta esta lista.
let cloudTournaments=[];
function tournamentNameKey(value){return String(value||'').trim().toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');}
function defaultTournament(items){return items.find(t=>tournamentNameKey(t?.name)==='masculino libre')||items[0]||null;}
async function ensureDefaultTournament(items){
 const preferred=items.find(t=>tournamentNameKey(t?.name)==='masculino libre');
 if(preferred)return preferred;
 if(!isAdmin())return items[0]||null;
 const result=await cloud.from('tournaments').insert({name:'Masculino Libre',is_published:true}).select('id,name,is_published').single();
 if(result.error){console.error('[La Gambeta] No se pudo crear la categoría principal Masculino Libre.',result.error);return items[0]||null;}
 items.push(result.data);
 return result.data;
}
for(const key of ['delegates','teams','matches','scorers','fair','matchCards','sanctions','referees'])if(!Array.isArray(db[key]))db[key]=[];
if(!Number.isFinite(Number(db.rounds)))db.rounds=1;
db.session=null; // La sesión válida siempre se recupera desde Supabase.
function save(){localStorage.setItem(KEY,JSON.stringify(db));render();}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function toast(s){let t=$('#toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2300);}
function isAdmin(){return ['admin','owner'].includes(db.session?.role)}
function myTeam(){return db.teams.find(t=>t.id===db.session?.teamId)}
function canEdit(){return isAdmin()}
function teamName(id){return db.teams.find(t=>t.id===id)?.name||'Equipo pendiente'}
function img(src,cls='mini-logo'){return src?`<img class="${cls}" src="${src}" alt="">`:`<span class="${cls} placeholder">⚽</span>`}
function summary(){let played=db.matches.filter(m=>m.status==='jugado').length;$('#summary').innerHTML=[[''+db.teams.length,'EQUIPOS'],[''+db.matches.length,'PARTIDOS'],[''+played,'JUGADOS'],[''+db.scorers.reduce((a,s)=>a+(+s.goals||0),0),'GOLES']].map(x=>`<div class="stat"><b>${x[0]}</b><span>${x[1]}</span></div>`).join('');}
async function deleteCurrentTournament(button){
 if(!isAdmin()||!cloud){toast('Esta acción es exclusiva del administrador.');return;}
 const current=cloudTournaments.find(t=>String(t.id)===String(cloudTournamentId));
 if(!current){toast('Seleccioná primero una categoría.');return;}
 if(cloudTournaments.length<=1){toast('No se puede eliminar la última categoría.');return;}
 if(!confirm('¿Eliminar únicamente la categoría "'+(current.name||'')+'" ? Esta acción no se puede deshacer.'))return;
 button.disabled=true;
 try{
  const relatedTables=['teams','matches','scorers','fair_play','match_cards','disciplinary_sanctions'];
  const used=[];
  for(const table of relatedTables){
   const check=await cloud.from(table).select('id',{count:'exact',head:true}).eq('tournament_id',current.id);
   if(check.error)throw new Error('No se pudo verificar la tabla '+table+'. Por seguridad, no se eliminó la categoría. '+check.error.message);
   if((check.count||0)>0)used.push(table);
  }
  if(used.length)throw new Error('La categoría tiene información cargada ('+used.join(', ')+'). Quitá esos registros desde sus secciones antes de eliminarla.');
  const removed=await cloud.from('tournaments').delete().eq('id',current.id).select('id').maybeSingle();
  if(removed.error)throw removed.error;
  if(!removed.data)throw new Error('Supabase no confirmó el borrado. Revisá los permisos de administrador.');
  cloudTournaments=cloudTournaments.filter(t=>String(t.id)!==String(current.id));
  cloudTournamentId=defaultTournament(cloudTournaments)?.id||null;
  renderCategoryTabs();
  if(cloudTournamentId)await loadCloudData();
  else render();
  toast('Categoría "'+(current.name||'')+'" eliminada.');
 }catch(err){
  console.error('[La Gambeta] No se pudo eliminar la categoría:',err);
  toast(err.message||'No se pudo eliminar la categoría.');
 }finally{
  button.disabled=false;
 }
}
function renderCategoryTabs(){
 const host=$('#category-tabs');
 if(!host)return;
 const items=Array.isArray(cloudTournaments)?cloudTournaments.filter(t=>t&&t.id):[];
 if(!items.length){
  host.innerHTML='';
  host.classList.add('hidden');
  host.style.display='none';
  return;
 }
 const current=items.find(t=>String(t.id)===String(cloudTournamentId))||items[0];
 cloudTournamentId=current.id;
 const menuId='tournament-picker-menu';
 const deleteOption=isAdmin()?'<button type="button" class="category-picker-option" data-delete-current-category style="color:#f08a80;border-top:1px solid #454545;margin-top:5px" role="menuitem">Eliminar categoría seleccionada</button>':'';
 host.innerHTML='<div class="category-select-wrap"><button id="tournament-picker-button" class="category-picker-trigger" type="button" aria-haspopup="true" aria-expanded="false" aria-controls="'+menuId+'"><span>'+esc(current.name||'Campeonato')+'</span><span aria-hidden="true">▾</span></button><div id="'+menuId+'" class="category-picker-menu hidden" role="menu">'+items.map(t=>'<button type="button" class="category-picker-option'+(String(t.id)===String(current.id)?' selected':'')+'" role="menuitem" data-tournament-id="'+esc(t.id)+'">'+esc(t.name||'Campeonato')+'</button>').join('')+deleteOption+'</div></div>';
 host.classList.remove('hidden');
 host.style.display='flex';
 const trigger=$('#tournament-picker-button');
 const menu=$('#'+menuId);
 trigger.addEventListener('click',event=>{
  event.preventDefault();
  event.stopPropagation();
  const opening=menu.classList.contains('hidden');
  menu.classList.toggle('hidden',!opening);
  trigger.setAttribute('aria-expanded',String(opening));
 });
 menu.querySelectorAll('[data-tournament-id]').forEach(option=>{
  option.addEventListener('click',()=>{
   const id=option.getAttribute('data-tournament-id');
   if(!id)return;
   menu.classList.add('hidden');
   trigger.setAttribute('aria-expanded','false');
   if(String(id)===String(cloudTournamentId))return;
   cloudTournamentId=id;
   view='inicio';
   render();
   loadCloudData();
  });
 });
 const deleteButton=menu.querySelector('[data-delete-current-category]');
 if(deleteButton)deleteButton.addEventListener('click',event=>{
  event.preventDefault();
  event.stopPropagation();
  menu.classList.add('hidden');
  trigger.setAttribute('aria-expanded','false');
  deleteCurrentTournament(deleteButton);
 });
}
function nav(){ document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.view===view));document.body.dataset.view=view;$('#role-pill').textContent=isAdmin()?'ORGANIZADOR':db.session?.role==='delegate'?'DELEGADO':'PÚBLICO';$('#login-open').classList.toggle('hidden',!!db.session);$('#logout').classList.toggle('hidden',!db.session);const create=$('#create-tournament');if(create)create.style.display=isAdmin()?'inline-flex':'none';renderCategoryTabs();}
function sectionHead(title,desc,action=''){return `<div class="section-head"><div><h2>${title}</h2><p>${desc}</p></div>${action}</div>`}
function adminBtn(label,act){return isAdmin()?`<button class="btn btn-gold btn-small" data-act="${act}">${label}</button>`:''}
function render(){
 nav();summary();renderMarketing();$('#sponsors-slot').innerHTML=sponsorsHome();
 const c=$('#content');
 if(view==='inicio'){c.innerHTML=home();processInstagramEmbeds();bindNewsCarousel();}
 if(view==='equipos') c.innerHTML=teamsView();
 if(view==='fixture') c.innerHTML=fixtureView();
 if(view==='tabla') c.innerHTML=tableView();
 if(view==='valla') c.innerHTML=cleanSheetView();
 if(view==='goleadores') c.innerHTML=scorersView();
 if(view==='fairplay') c.innerHTML=fairView();
 if(view==='sanciones') c.innerHTML=sanctionsView();
 if(view==='noticias'){c.innerHTML=newsView();processInstagramEmbeds();bindNewsCarousel();}
}

function normalizeInstagramUrl(value){
 const raw=String(value||'').trim();if(!raw)return '';
 try{const url=new URL(raw);if(!['instagram.com','www.instagram.com'].includes(url.hostname.toLowerCase()))return '';const parts=url.pathname.split('/').filter(Boolean);if(!['p','reel','tv'].includes(parts[0])||!parts[1])return '';return 'https://www.instagram.com/'+parts[0]+'/'+parts[1]+'/';}catch(_){return '';}
}
function instagramEmbedMarkup(value){const url=normalizeInstagramUrl(value);if(!url)return '';const embed=url+'embed/captioned/';return '<div class="news-instagram"><iframe class="news-instagram-frame" src="'+esc(embed)+'" title="Vista previa de Instagram" loading="lazy" allowtransparency="true" scrolling="no" frameborder="0" referrerpolicy="strict-origin-when-cross-origin"></iframe><a class="news-instagram-open" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Abrir publicación en Instagram ↗</a></div>';}
function processInstagramEmbeds(){if(!document.querySelector('.instagram-media'))return;if(window.instgrm?.Embeds?.process){window.instgrm.Embeds.process();return;}if(document.querySelector('script[data-gambeta-instagram]'))return;const script=document.createElement('script');script.async=true;script.src='https://www.instagram.com/embed.js';script.dataset.gambetaInstagram='1';script.onload=()=>window.instgrm?.Embeds?.process?.();document.body.appendChild(script);}
window.shareNewsPost=async function(button){const card=button.closest('.news-card');if(!card)return;const url=location.href.split('#')[0]+'#'+encodeURIComponent(card.id);const title=card.querySelector('h3')?.textContent||'Torneo La Gambeta';const shareData={title,text:title+' — Torneo La Gambeta',url};try{if(navigator.share)await navigator.share(shareData);else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);toast('Enlace copiado para compartir.');}else{window.prompt('Copiá el enlace para compartir:',url);}}catch(err){if(err?.name!=='AbortError')toast('No se pudo compartir el enlace.');}};
function newsSlideStep(rail){const slide=rail?.querySelector('.news-slide');return slide?slide.getBoundingClientRect().width+parseFloat(getComputedStyle(rail.querySelector('.news-track')).columnGap||'0'):rail?.clientWidth||0;}
window.moveNewsCarousel=function(direction){const rail=document.getElementById('news-carousel');if(!rail)return;rail.scrollBy({left:direction*newsSlideStep(rail),behavior:'smooth'});};
window.goToNewsSlide=function(index){const rail=document.getElementById('news-carousel'),slide=rail?.querySelectorAll('.news-slide')[index];if(!rail||!slide)return;rail.scrollTo({left:slide.offsetLeft,behavior:'smooth'});};
function updateNewsCarousel(){const rail=document.getElementById('news-carousel');if(!rail)return;const slides=Array.from(rail.querySelectorAll('.news-slide'));const index=slides.reduce((best,slide,i)=>Math.abs(slide.offsetLeft-rail.scrollLeft)<Math.abs(slides[best].offsetLeft-rail.scrollLeft)?i:best,0);const counter=document.getElementById('news-carousel-counter');if(counter)counter.textContent=(index+1)+' / '+slides.length;rail.parentElement?.querySelectorAll('.news-carousel-dots button').forEach((dot,i)=>dot.classList.toggle('active',i===index));}
function bindNewsCarousel(){const rail=document.getElementById('news-carousel');if(!rail||rail.dataset.bound)return;rail.dataset.bound='1';rail.addEventListener('scroll',()=>{if(rail._newsScrollFrame)return;rail._newsScrollFrame=requestAnimationFrame(()=>{rail._newsScrollFrame=0;updateNewsCarousel();});},{passive:true});updateNewsCarousel();}
function newsDateLabel(value){if(!value)return 'Fecha a confirmar';const d=new Date(value+'T12:00:00');return Number.isNaN(d.getTime())?esc(value):d.toLocaleDateString('es-AR',{day:'numeric',month:'long',year:'numeric'});}
function newsView(){
 const posts=(marketingConfig().newsPosts||[]).slice().sort((a,b)=>String(b.date||b.createdAt||'').localeCompare(String(a.date||a.createdAt||'')));
 const categories=['Actualidad','Partidos','Goleadores','Figuras','Equipos','Novedades'];
 const today=new Date(),todayValue=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
 const editor=isAdmin()?'<button class="btn btn-gold" type="button" data-news-open>+ REDACTAR NOTICIA</button><dialog id="news-publish-dialog" class="dialog news-publish-dialog"><form id="news-publish-form" class="dialog-card news-admin" novalidate><button type="button" class="dialog-close" data-close>×</button><h3>PUBLICAR NOTICIA</h3>'+(!newsSettingsAvailable?'<p class="news-warning">No se pudo habilitar el guardado de noticias. Recargá la página y verificá la conexión con Supabase.</p>':'')+'<label for="news-title">Título</label><input id="news-title" name="title" type="text" autofocus maxlength="120" placeholder="Escribí el título de la noticia" required><label for="news-category">Sección</label><select id="news-category" name="category" '+(!newsSettingsAvailable?'disabled':'')+'>'+categories.map(x=>'<option>'+x+'</option>').join('')+'</select><label for="news-date">Fecha</label><input id="news-date" name="date" type="date" value="'+todayValue+'" required '+(!newsSettingsAvailable?'disabled':'')+'><label for="news-body">Texto de la publicación</label><textarea id="news-body" name="body" rows="6" maxlength="3000" placeholder="Escribí el texto completo de la noticia…"></textarea><label for="news-media-upload">Fotos y/o videos</label><input id="news-media-upload" name="media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" multiple '+(!newsSettingsAvailable?'disabled':'')+'><small>Fotos JPG, PNG o WEBP hasta 10 MB. Videos MP4, WEBM o MOV hasta 100 MB cada uno.</small><label for="news-instagram-url">Enlace de Instagram (opcional)</label><input id="news-instagram-url" name="instagramUrl" type="url" inputmode="url" placeholder="https://www.instagram.com/reel/..." '+(!newsSettingsAvailable?'disabled':'')+'><small>Publicaciones y Reels de cuentas públicas con la opción de insertar habilitada.</small><p id="news-publish-status" class="news-publish-status" role="status" aria-live="polite"></p><button id="news-publish-button" class="btn btn-gold full" type="button" onclick="window.handleNewsPublish(this)">PUBLICAR NOTICIA</button></form></dialog>':''
 const cards=posts.length?'<div class="news-carousel-shell"><button class="news-carousel-arrow news-carousel-prev" type="button" aria-label="Anterior" onclick="moveNewsCarousel(-1)">‹</button><div class="news-carousel" id="news-carousel"><div class="news-track">'+posts.map(post=>'<article class="news-card news-slide" id="noticia-'+esc(post.id||'')+'"><div class="news-card-head"><span class="news-category">'+esc(post.category||'Novedades')+'</span><time>'+newsDateLabel(post.date)+'</time></div><h3>'+esc(post.title||'Noticia de La Gambeta')+'</h3>'+(post.body?'<p>'+esc(post.body).replace(/\\n/g,'<br>')+'</p>':'')+((post.media||[]).length?'<div class="news-media-grid">'+post.media.map(m=>m.type==='video'?'<video src="'+esc(m.url)+'" controls playsinline preload="metadata"></video>':'<a href="'+esc(m.url)+'" target="_blank" rel="noopener"><img src="'+esc(m.url)+'" alt="'+esc(post.title||'Foto de Torneo La Gambeta')+'" loading="eager" decoding="async" onerror="window.recoverNewsImage(this)"></a>').join('')+'</div>':'')+(post.instagramUrl?instagramEmbedMarkup(post.instagramUrl,post):'')+'<div class="news-share-row"><button class="btn btn-ghost btn-small" type="button" onclick="shareNewsPost(this)">Compartir ↗</button></div>'+(isAdmin()?'<details class="news-inline-editor"><summary>EDITAR NOTICIA</summary><label>Título<input data-news-field="title" maxlength="120" value="'+esc(post.title||'')+'"></label><label>Sección<select data-news-field="category">'+categories.map(x=>'<option value="'+x+'" '+(x===(post.category||'Novedades')?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label>Fecha<input data-news-field="date" type="date" value="'+esc(post.date||'')+'"></label><label>Texto<textarea data-news-field="body" rows="5" maxlength="3000">'+esc(post.body||'')+'</textarea></label><div class="actions"><button class="btn btn-gold btn-small" type="button" data-news-save="'+esc(post.id)+'" onclick="handleNewsSave(this)">GUARDAR CAMBIOS</button><button class="btn btn-ghost btn-small" type="button" onclick="this.closest(&quot;details&quot;).open=false">CANCELAR</button></div><small>Las fotos y videos de esta publicación se mantienen.</small></details><div class="news-card-actions"><button class="btn btn-danger btn-small" type="button" data-news-delete="'+esc(post.id)+'" onclick="handleNewsDelete(this)">Eliminar publicación</button></div>':'')+'</article>').join('')+'</div><button class="news-carousel-arrow news-carousel-next" type="button" aria-label="Siguiente" onclick="moveNewsCarousel(1)">›</button></div><div class="news-carousel-footer"><span id="news-carousel-counter">1 / '+posts.length+'</span><div class="news-carousel-dots">'+posts.map((post,i)=>'<button type="button" aria-label="Ir a publicación '+(i+1)+'" class="'+(i===0?'active':'')+'" onclick="goToNewsSlide('+(i)+')"></button>').join('')+'</div></div>':'<div class="panel news-empty"><h3>Todavía no hay noticias publicadas</h3><p class="muted">Acá vas a encontrar novedades, fotos, videos, goleadores y protagonistas de Torneo La Gambeta.</p></div>';
 return sectionHead('NOTICIAS','La actualidad de La Gambeta, antes, durante y después de cada campeonato.')+editor+cards;
}
window.openNewsPublishDialog=function(){
 const dialog=document.getElementById('news-publish-dialog');
 if(!dialog)return;
 // El diálogo sale del contenedor dinámico que se reemplaza al renderizar.
 if(dialog.parentElement!==document.body)document.body.appendChild(dialog);
 if(!dialog.dataset.cleanupOnClose){
  dialog.dataset.cleanupOnClose='1';
  dialog.addEventListener('close',()=>dialog.remove());
 }
 if(!dialog.open)dialog.showModal();
 const title=dialog.querySelector('#news-title');
 if(title)title.focus();
};
window.writeNewsField=function(field){
 const input=field==='title'?document.getElementById('news-title'):document.getElementById('news-body');
 const preview=document.getElementById(field==='title'?'news-title-preview':'news-body-preview');
 if(!input||!preview)return;
 const label=field==='title'?'Escribí el título de la noticia':'Escribí el texto de la noticia';
 const value=window.prompt(label,input.value||'');
 if(value===null)return;
 input.value=value;
 preview.textContent=value.trim()||(field==='title'?'Todavía no escribiste el título.':'Todavía no escribiste el texto.');
};
window.recoverNewsImage=async function(img){
 if(!img||img.dataset.newsRecovery==='done'||!cloud)return;
 img.dataset.newsRecovery='done';
 try{
  const raw=String(img.getAttribute('src')||'');
  if(!raw||raw.startsWith('data:')||raw.startsWith('blob:'))return;
  const url=new URL(raw,location.href);
  const marker='/storage/v1/object/public/'+NEWS_MEDIA_BUCKET+'/';
  const shortMarker='/object/public/'+NEWS_MEDIA_BUCKET+'/';
  let pos=url.pathname.indexOf(marker),prefix=marker;
  if(pos<0){pos=url.pathname.indexOf(shortMarker);prefix=shortMarker;}
  if(pos<0)return;
  const path=decodeURIComponent(url.pathname.slice(pos+prefix.length));
  const result=await cloud.storage.from(NEWS_MEDIA_BUCKET).createSignedUrl(path,3600);
  if(result.error||!result.data?.signedUrl)throw result.error||new Error('No se pudo generar un enlace de imagen.');
  img.dataset.newsRecovery='signed';
  img.src=result.data.signedUrl;
 }catch(err){
  console.warn('[La Gambeta] No se pudo recuperar una imagen de Noticias.',err);
  img.dataset.newsRecovery='failed';
 }
};
async function newsImageDataUrl(file){
 // Compatibilidad con Android: no depender de createImageBitmap, que no está
 // disponible o falla en algunas versiones de WebView.
 const objectUrl=URL.createObjectURL(file);
 try{
  const image=new Image();
  image.decoding='async';
  // Registrar los eventos antes de asignar src evita perder el evento load
  // en WebView de Android cuando la imagen se decodifica muy rápido.
  await new Promise((resolve,reject)=>{
   image.onload=()=>resolve();
   image.onerror=()=>reject(new Error('No se pudo abrir la imagen seleccionada.'));
   image.src=objectUrl;
  });
  if(typeof image.decode==='function'){
   try{await image.decode();}catch(_){/* onload ya confirmó que la imagen está disponible. */}
  }
  let width=image.naturalWidth||image.width,height=image.naturalHeight||image.height;
  if(!width||!height)throw new Error('La imagen seleccionada no tiene dimensiones válidas.');
  const scale=Math.min(1,1440/Math.max(width,height));
  width=Math.max(1,Math.round(width*scale));height=Math.max(1,Math.round(height*scale));
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('No se pudo preparar la imagen en este navegador.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.drawImage(image,0,0,width,height);
  let blob=null;
  if(typeof canvas.toBlob==='function'){
   for(const quality of [.82,.72,.62,.52,.42]){
    blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    if(blob&&blob.size<=480*1024)break;
   }
  }
  if(!blob){
   // Fallback para navegadores móviles sin canvas.toBlob.
   for(const quality of [.78,.66,.54,.42]){
    const data=canvas.toDataURL('image/jpeg',quality);
    const raw=atob(data.split(',')[1]||'');
    if(raw.length<=480*1024){blob=new Blob([Uint8Array.from(raw,ch=>ch.charCodeAt(0))],{type:'image/jpeg'});break;}
   }
  }
  if(!blob)throw new Error('No se pudo comprimir la imagen. Probá con una foto más liviana.');
  if(blob.size>600*1024)throw new Error('La imagen sigue siendo demasiado pesada. Elegí una foto más liviana.');
  return await new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(String(reader.result||''));
   reader.onerror=()=>reject(new Error('No se pudo preparar la imagen para publicarla.'));
   reader.readAsDataURL(blob);
  });
 }finally{URL.revokeObjectURL(objectUrl);}
}
async function publishNewsPost(button){
 if(!isAdmin()||!cloud)throw new Error('Ingresá con el usuario organizador.');
 if(!newsSettingsAvailable)throw new Error('Primero ejecutá supabase-noticias.sql en Supabase.');
 const dialog=button?.closest('dialog#news-publish-dialog')||document.getElementById('news-publish-dialog');
 const form=button?.form||button?.closest('form')||dialog?.querySelector('form#news-publish-form');if(!form)throw new Error('No encuentro el formulario de publicación. Cerrá y volvé a abrir Redactar noticia.');
 const titleField=form.querySelector('input#news-title[name="title"]');
 const bodyField=form.querySelector('textarea#news-body[name="body"]');
 const categoryField=form.querySelector('select#news-category[name="category"]');
 const dateField=form.querySelector('input#news-date[name="date"]');
 const mediaField=form.querySelector('input#news-media-upload[name="media"]');
 const instagramField=form.querySelector('input#news-instagram-url[name="instagramUrl"]');
 const instagramUrl=normalizeInstagramUrl(instagramField?.value||'');
 const title=String(titleField?.value??'').trim(),body=String(bodyField?.value??'').trim(),category=categoryField?.value||'Novedades',date=dateField?.value||'',files=Array.from(mediaField?.files||[]),status=dialog?.querySelector('#news-publish-status');
 if(status)status.textContent='';
 if(!title)throw new Error('No estoy pudiendo leer el título del formulario. Campo encontrado: '+Boolean(titleField)+'. Valor detectado: '+JSON.stringify(titleField?.value??null)+'.');
 if(!date)throw new Error('Elegí la fecha de la publicación.');
 if(instagramField?.value.trim()&&!instagramUrl)throw new Error('Pegá un enlace válido de una publicación o Reel de Instagram.');
 const valid=files.every(f=>(/^image\/(jpeg|png|webp)$/.test(f.type)&&f.size<=10*1024*1024)||(/^video\/(mp4|webm|quicktime)$/.test(f.type)&&f.size<=100*1024*1024));
 if(!valid)throw new Error('Revisá los archivos: fotos hasta 10 MB y videos hasta 100 MB, en formatos compatibles.');
 button.disabled=true;button.textContent='PUBLICANDO...';
 const postId=crypto.randomUUID(),media=[],uploaded=[];
 try{
  for(const file of files){
   if(file.type.startsWith('image/')){
    const dataUrl=await newsImageDataUrl(file);
    media.push({type:'image',url:dataUrl});
    continue;
   }
   const ext=({'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov'})[file.type];
   const path='noticias/'+postId+'/'+crypto.randomUUID()+'.'+ext;
   const up=await cloud.storage.from(NEWS_MEDIA_BUCKET).upload(path,file,{contentType:file.type,upsert:false});
   if(up.error)throw up.error;
   uploaded.push(path);
   media.push({type:'video',url:cloud.storage.from(NEWS_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl});
  }
  // Leer la lista más reciente antes de agregar la noticia para no pisar publicaciones previas.
  const latest=await cloud.from('marketing_settings').select('news_posts').eq('id',MARKETING_SETTINGS_ID).maybeSingle();
  if(latest.error)throw latest.error;
  const posts=Array.isArray(latest.data?.news_posts)?latest.data.news_posts.slice():[];
  posts.unshift({id:postId,title,body,category,date,createdAt:new Date().toISOString(),media,instagramUrl});
  // Guardado explícito: actualizar la fila "main"; si no existe, crearla.
  const newsPayload={news_posts:posts,updated_at:new Date().toISOString()};
  let saved=await cloud.from('marketing_settings').update(newsPayload).eq('id',MARKETING_SETTINGS_ID).select('id,news_posts').maybeSingle();
  if(saved.error)throw saved.error;
  if(!saved.data){
   saved=await cloud.from('marketing_settings').insert({id:MARKETING_SETTINGS_ID,...newsPayload}).select('id,news_posts').single();
   if(saved.error)throw saved.error;
  }
  if(!saved.data||!Array.isArray(saved.data.news_posts)||!saved.data.news_posts.some(p=>p.id===postId))throw new Error('Supabase no confirmó el título y el texto. La publicación no se guardó.');
  const marketing=window.GAMBETA_MARKETING=window.GAMBETA_MARKETING||{};marketing.newsPosts=saved.data.news_posts;
  view='noticias';render();toast('Noticia publicada correctamente.');
 }catch(err){
  if(uploaded.length)await cloud.storage.from(NEWS_MEDIA_BUCKET).remove(uploaded);
  throw err;
 }finally{button.disabled=false;button.textContent='PUBLICAR NOTICIA';}
}
function editNewsPost(button){
 if(!isAdmin()){toast('Ingresá como administrador para editar noticias.');return;}
 const id=button.dataset.newsEdit,post=(marketingConfig().newsPosts||[]).find(x=>x.id===id);
 if(!post){toast('No encontré esa publicación. Actualizá la página e intentá otra vez.');return;}
 const actions=button.closest('.news-card-actions');
 if(!actions)return;
 const categories=['Actualidad','Partidos','Goleadores','Figuras','Equipos','Novedades'];
 actions.outerHTML='<div class="news-inline-editor"><h4>EDITAR NOTICIA</h4><label>Título<input data-news-field="title" maxlength="120" value="'+esc(post.title||'')+'"></label><label>Sección<select data-news-field="category">'+categories.map(x=>'<option value="'+x+'" '+(x===(post.category||'Novedades')?'selected':'')+'>'+x+'</option>').join('')+'</select></label><label>Fecha<input data-news-field="date" type="date" value="'+esc(post.date||'')+'"></label><label>Texto<textarea data-news-field="body" rows="5" maxlength="3000">'+esc(post.body||'')+'</textarea></label><div class="actions"><button class="btn btn-gold btn-small" type="button" data-news-save="'+esc(id)+'">GUARDAR CAMBIOS</button><button class="btn btn-ghost btn-small" type="button" data-news-cancel>CANCELAR</button></div><small>Las fotos y videos de esta publicación se mantienen.</small></div>';
}
async function saveNewsEdit(button){
 if(!isAdmin())throw new Error('Ingresá como administrador.');
 const card=button.closest('.news-card'),id=button.dataset.newsSave;
 const title=card?.querySelector('[data-news-field="title"]')?.value.trim()||'';
 const date=card?.querySelector('[data-news-field="date"]')?.value||'';
 if(!title)throw new Error('Escribí un título para la noticia.');
 if(!date)throw new Error('Elegí una fecha para la noticia.');
 const category=card.querySelector('[data-news-field="category"]')?.value||'Novedades';
 const body=card.querySelector('[data-news-field="body"]')?.value.trim()||'';
 const posts=(marketingConfig().newsPosts||[]).map(p=>p.id===id?{...p,title,category,date,body}:p);
 if(!posts.some(p=>p.id===id))throw new Error('La noticia ya no está disponible. Actualizá la página.');
 button.disabled=true;button.textContent='GUARDANDO...';
 try{await persistMarketingSettings({newsPosts:posts});view='noticias';render();toast('Noticia actualizada correctamente.');}
 catch(err){button.disabled=false;button.textContent='GUARDAR CAMBIOS';throw err;}
}
function handleNewsSave(button){saveNewsEdit(button).catch(err=>toast('No se pudo guardar: '+(err.message||'revisá la conexión')));}
function handleNewsDelete(button){deleteNewsPost(button);}
window.recoverNewsImage=async function(img){
 if(!img||img.dataset.newsRecovery==='done'||!cloud)return;
 img.dataset.newsRecovery='done';
 try{
  const raw=String(img.getAttribute('src')||'');
  if(!raw||raw.startsWith('data:')||raw.startsWith('blob:'))return;
  const url=new URL(raw,location.href);
  const markers=['/storage/v1/object/public/'+NEWS_MEDIA_BUCKET+'/','/object/public/'+NEWS_MEDIA_BUCKET+'/'];
  let path='';
  for(const marker of markers){
   const pos=url.pathname.indexOf(marker);
   if(pos>=0){path=decodeURIComponent(url.pathname.slice(pos+marker.length));break;}
  }
  if(!path)return;
  const result=await cloud.storage.from(NEWS_MEDIA_BUCKET).createSignedUrl(path,3600);
  if(result.error||!result.data?.signedUrl)throw result.error||new Error('No se pudo recuperar la imagen.');
  img.dataset.newsRecovery='retried';
  img.src=result.data.signedUrl;
 }catch(err){
  console.warn('[La Gambeta] No se pudo recuperar una imagen de noticia.',err);
  img.dataset.newsRecovery='failed';
 }
};
window.handleNewsPublish=async function(button){
 const status=document.getElementById('news-publish-status');
 if(!button||button.disabled)return;
 if(status)status.textContent='Preparando publicación…';
 button.disabled=true;
 const original=button.textContent;
 button.textContent='PUBLICANDO…';
 try{await publishNewsPost(button);}
 catch(err){
  console.error('[La Gambeta] Error al publicar noticia:',err);
  const message=err?.message||err?.details||err?.hint||'Error desconocido al guardar.';
  if(status)status.textContent='NO SE PUDO PUBLICAR: '+message;
  toast('No se pudo publicar: '+message);
 }finally{
  if(document.body.contains(button)){button.disabled=false;button.textContent=original||'PUBLICAR NOTICIA';}
 }
};
async function deleteNewsPost(button){
 if(!isAdmin()||!confirm('¿Eliminar esta publicación?'))return;
 const id=button.dataset.newsDelete,posts=(marketingConfig().newsPosts||[]).slice(),post=posts.find(x=>x.id===id);
 if(!post)return;
 button.disabled=true;
 try{
  const paths=(post.media||[]).map(m=>{const marker='/object/public/'+NEWS_MEDIA_BUCKET+'/',pos=String(m.url||'').indexOf(marker);return pos<0?null:decodeURIComponent(String(m.url).slice(pos+marker.length));}).filter(Boolean);
  if(paths.length){const removed=await cloud.storage.from(NEWS_MEDIA_BUCKET).remove(paths);if(removed.error)throw removed.error;}
  await persistMarketingSettings({newsPosts:posts.filter(x=>x.id!==id)});
  view='noticias';render();toast('Publicación eliminada.');
 }catch(err){toast('No se pudo eliminar: '+(err.message||'revisá Supabase'));button.disabled=false;}
}

function homeNewsPreview(){
 const posts=(marketingConfig().newsPosts||[]).slice().sort((a,b)=>String(b.date||b.createdAt||'').localeCompare(String(a.date||a.createdAt||''))).slice(0,3);
 if(!posts.length)return '<section class="home-news">'+sectionHead('ÚLTIMAS NOTICIAS','Novedades, fotos y protagonistas de Torneo La Gambeta.')+'<div class="panel news-empty"><h3>Todavía no hay noticias publicadas</h3><p class="muted">Las novedades del campeonato se van a mostrar acá.</p><button class="btn btn-ghost" type="button" data-view="noticias">IR A NOTICIAS</button></div></section>';
 const cards=posts.map((post,i)=>'<article class="news-card news-slide" id="noticia-'+esc(post.id||'')+'"><div class="news-card-head"><span class="news-category">'+esc(post.category||'Novedades')+'</span><time>'+newsDateLabel(post.date)+'</time></div><h3>'+esc(post.title||'Noticia de La Gambeta')+'</h3>'+(post.body?'<p>'+esc(post.body).replace(/\\n/g,'<br>')+'</p>':'')+((post.media||[]).length?'<div class="news-media-grid">'+post.media.slice(0,3).map(m=>m.type==='video'?'<video src="'+esc(m.url)+'" controls playsinline preload="metadata"></video>':'<a href="'+esc(m.url)+'" target="_blank" rel="noopener"><img src="'+esc(m.url)+'" alt="'+esc(post.title||'Foto de Torneo La Gambeta')+'" loading="eager" decoding="async" onerror="window.recoverNewsImage(this)"></a>').join('')+'</div>':'')+(post.instagramUrl?instagramEmbedMarkup(post.instagramUrl,post):'')+'<div class="news-share-row"><button class="btn btn-ghost" type="button" onclick="shareNewsPost(this)">COMPARTIR</button></div></article>').join('');
 return '<section class="home-news">'+sectionHead('ÚLTIMAS NOTICIAS','Novedades, fotos y protagonistas de Torneo La Gambeta.')+'<div class="news-carousel-shell news-home-shell"><div class="news-carousel" id="news-carousel"><div class="news-track">'+cards+'</div></div></div><div class="news-carousel-footer"><span id="news-carousel-counter">1 / '+posts.length+'</span><div class="news-carousel-dots">'+posts.map((post,i)=>'<button type="button" aria-label="Ir a publicación '+(i+1)+'" class="'+(i===0?'active':'')+'" onclick="goToNewsSlide('+i+')"></button>').join('')+'</div></div><div class="actions"><button class="btn btn-gold" type="button" data-view="noticias">VER TODAS LAS NOTICIAS</button></div></section>';
}
function home(){
 const next=db.matches.find(m=>m.status==='programado'||m.status==='postergado');
 return `${sectionHead('Resumen del campeonato','Panel de seguimiento y gestión deportiva')}
 <div class="grid">
 <div class="panel"><h3>Próximo partido</h3>${next?`<b>${teamName(next.home)} vs ${teamName(next.away)}</b><p class="muted">${esc(next.date||'Fecha a confirmar')} · ${esc(next.time||'Horario a confirmar')}</p>`:'<p class="muted">Todavía no hay partidos programados.</p>'}</div>
 <div class="panel"><h3>Equipos participantes</h3><b style="font:36px 'Barlow Condensed';color:var(--gold)">${db.teams.length}</b><p class="muted">Equipos cargados en el campeonato</p></div>
 <div class="panel"><h3>Acceso público</h3><p class="muted">Fixture, posiciones, resultados y estadísticas se pueden consultar sin iniciar sesión. Solo la organización puede modificar los datos.</p></div>
 </div>
 <div class="panel"><h3>Seguí el campeonato</h3><p class="muted">Consultá equipos, fixture, tabla de posiciones, goleadores, valla menos vencida y disciplina.</p>${isAdmin()?'<div class="actions"><button class="btn btn-gold" data-act="add-team">+ Cargar equipo</button><button class="btn btn-ghost" data-act="generate">Generar fixture</button></div>':''}</div>
 ${refereesHome()}${homeNewsPreview()}`;
}




const MARKETING_SETTINGS_ID='main',VENUE_PHOTO_BUCKET='venue-photos',VENUE_VIDEO_BUCKET='venue-videos',NEWS_MEDIA_BUCKET='news-media';
let newsSettingsAvailable=false;
async function loadMarketingSettings(){
 if(!cloud)return;
 const c=window.GAMBETA_MARKETING=window.GAMBETA_MARKETING||{};
 const CACHE_KEY='gambeta_marketing_content_cache_v3';
 // Mostrar primero lo último que se pudo recuperar en este dispositivo.
 try{
  const cached=JSON.parse(localStorage.getItem(CACHE_KEY)||'null');
  if(cached&&typeof cached==='object'){
   if(Array.isArray(cached.newsPosts))c.newsPosts=cached.newsPosts;
   if(Array.isArray(cached.venuePhotoUrls))c.venuePhotoUrls=cached.venuePhotoUrls;
   if(Array.isArray(cached.venueVideoUrls))c.venueVideoUrls=cached.venueVideoUrls;
   if(typeof cached.daysAndTimes==='string')c.daysAndTimes=cached.daysAndTimes;
   if(Array.isArray(cached.faq))c.faq=cached.faq;
   if(cached.prizes&&typeof cached.prizes==='object')c.prizes=cached.prizes;
  }
 }catch(err){console.warn('[La Gambeta] No se pudo leer la copia local de contenidos.',err);}
 renderMarketing();
 // Cada columna se consulta por separado. Así, una columna opcional ausente
 // nunca bloquea la carga de noticias, fotos o videos.
 const fields=[
  ['news_posts','newsPosts','array'],
  ['venue_photo_urls','venuePhotoUrls','array'],
  ['venue_video_urls','venueVideoUrls','array'],
  ['days_and_times','daysAndTimes','string'],
  ['faq','faq','array'],
  ['prizes','prizes','object']
 ];
 const results=await Promise.allSettled(fields.map(([field])=>
  cloud.from('marketing_settings').select(field).eq('id',MARKETING_SETTINGS_ID).maybeSingle()
 ));
 let changed=false;
 results.forEach((result,i)=>{
  const [field,key,type]=fields[i];
  if(result.status!=='fulfilled'||result.value.error){
   console.warn('[La Gambeta] No se pudo cargar '+field+'.',result.status==='fulfilled'?result.value.error:result.reason);
   if(field==='news_posts')newsSettingsAvailable=false;
   return;
  }
  const row=result.value.data;
  // La consulta exitosa confirma que news_posts existe aunque todavía no
  // haya una fila "main". En ese caso se habilita el formulario y la
  // primera publicación puede crear la fila.
  if(field==='news_posts'){
   newsSettingsAvailable=true;
   if(!row){c[key]=[];changed=true;return;}
  }
  if(!row||!(field in row))return;
  const value=row[field];
  if(type==='array'){c[key]=Array.isArray(value)?value:[];}
  else if(type==='string'){c[key]=value||'A confirmar';}
  else {c[key]=value&&typeof value==='object'?value:{team:[],individual:[]};}
  if(field==='news_posts')newsSettingsAvailable=true;
  changed=true;
 });
 if(changed){
  try{localStorage.setItem(CACHE_KEY,JSON.stringify({
   newsPosts:Array.isArray(c.newsPosts)?c.newsPosts:[],
   venuePhotoUrls:Array.isArray(c.venuePhotoUrls)?c.venuePhotoUrls:[],
   venueVideoUrls:Array.isArray(c.venueVideoUrls)?c.venueVideoUrls:[],
   daysAndTimes:c.daysAndTimes||'A confirmar',
   faq:Array.isArray(c.faq)?c.faq:[],
   prizes:c.prizes||{team:[],individual:[]}
  }));}catch(err){console.warn('[La Gambeta] No se pudo guardar la copia local.',err);}
 }
 renderMarketing();
 if(view==='inicio'||view==='noticias')render();
}
async function persistMarketingSettings(data){if(!isAdmin()||!cloud)throw new Error('Función exclusiva del administrador.');const c=marketingConfig(),payload={id:MARKETING_SETTINGS_ID,days_and_times:data.days??c.daysAndTimes??'A confirmar',venue_photo_urls:data.photos??c.venuePhotoUrls??[],venue_video_urls:data.videos??c.venueVideoUrls??[],faq:data.faq??c.faq??[],prizes:data.prizes??c.prizes??{team:[],individual:[]},updated_at:new Date().toISOString()};if(newsSettingsAvailable)payload.news_posts=data.newsPosts??c.newsPosts??[];const r=await cloud.from('marketing_settings').upsert(payload,{onConflict:'id'});if(r.error)throw r.error;const m=window.GAMBETA_MARKETING=window.GAMBETA_MARKETING||{};m.daysAndTimes=payload.days_and_times;m.venuePhotoUrls=payload.venue_photo_urls;m.venueVideoUrls=payload.venue_video_urls;m.faq=payload.faq;m.prizes=payload.prizes;if(newsSettingsAvailable)m.newsPosts=payload.news_posts;renderMarketing();toast('Información comercial actualizada.');}
async function saveMarketingContent(){const days=$('#venue-days-input')?.value.trim()||'A confirmar',faq=[];for(let i=0;i<8;i++){const q=$('#faq-q-'+i)?.value.trim()||'',a=$('#faq-a-'+i)?.value.trim()||'';if(q||a){if(!q||!a)throw Error('Completá la pregunta y la respuesta de cada fila que uses.');faq.push({question:q,answer:a});}}const prizes={team:($('#prize-team-input')?.value||'').split('\n').map(x=>x.trim()).filter(Boolean),individual:($('#prize-individual-input')?.value||'').split('\n').map(x=>x.trim()).filter(Boolean)};await persistMarketingSettings({days,faq,prizes});}
async function uploadVenuePhotos(files){if(!isAdmin()||!cloud)return;const current=(marketingConfig().venuePhotoUrls||[]).slice(),selected=Array.from(files||[]);if(!selected.length)return;if(selected.some(f=>!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>10*1024*1024)){toast('Usá imágenes JPG, PNG o WEBP de hasta 10 MB cada una.');return;}const input=$('#venue-photo-upload');if(input)input.disabled=true;try{for(const file of selected){const ext=({'image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[file.type],path='predio/'+crypto.randomUUID()+'.'+ext;const up=await cloud.storage.from(VENUE_PHOTO_BUCKET).upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;current.push(cloud.storage.from(VENUE_PHOTO_BUCKET).getPublicUrl(path).data.publicUrl);}await persistMarketingSettings({photos:current});}catch(err){console.error(err);toast('No se pudieron subir las fotos: '+(err.message||'revisá Supabase'));}finally{if(input){input.disabled=false;input.value='';}}}
async function uploadVenueVideos(files){if(!isAdmin()||!cloud)return;const current=(marketingConfig().venueVideoUrls||[]).slice(),selected=Array.from(files||[]);if(!selected.length)return;if(selected.some(f=>!/^video\/(mp4|webm|quicktime)$/.test(f.type)||f.size>50*1024*1024)){toast('Usá videos MP4, WEBM o MOV de hasta 50 MB cada uno.');return;}const input=$('#venue-video-upload');if(input)input.disabled=true;try{for(const file of selected){const ext=({'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov'})[file.type],path='predio/'+crypto.randomUUID()+'.'+ext;const up=await cloud.storage.from(VENUE_VIDEO_BUCKET).upload(path,file,{contentType:file.type,upsert:false});if(up.error)throw up.error;current.push(cloud.storage.from(VENUE_VIDEO_BUCKET).getPublicUrl(path).data.publicUrl);}await persistMarketingSettings({videos:current});}catch(err){console.error(err);toast('No se pudieron subir los videos: '+(err.message||'revisá Supabase'));}finally{if(input){input.disabled=false;input.value='';}}}
async function removeVenueMedia(url,isVideo){if(!isAdmin()||!cloud||!confirm('¿Quitar este archivo del predio?'))return;try{const bucket=isVideo?VENUE_VIDEO_BUCKET:VENUE_PHOTO_BUCKET,marker='/object/public/'+bucket+'/',pos=String(url).indexOf(marker);if(pos<0)throw Error('No se pudo identificar el archivo.');const path=decodeURIComponent(String(url).slice(pos+marker.length)),photos=(marketingConfig().venuePhotoUrls||[]).filter(x=>x!==url),videos=(marketingConfig().venueVideoUrls||[]).filter(x=>x!==url),removed=await cloud.storage.from(bucket).remove([path]);if(removed.error)throw removed.error;await persistMarketingSettings({photos,videos});}catch(err){toast('No se pudo quitar el archivo: '+(err.message||'revisá permisos'));}}


function marketingConfig(){const config=window.GAMBETA_MARKETING=window.GAMBETA_MARKETING||{};try{const saved=JSON.parse(localStorage.getItem('gambeta_categories_v1')||'null');if(Array.isArray(saved)&&saved.length)config.categories=saved;}catch(_){}return config;}
function moneyLabel(value){if(value===null||value===undefined||value==='')return 'A confirmar';const n=Number(value);return Number.isFinite(n)?new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0}).format(n):String(value);}
function whatsappUrl(){const c=marketingConfig(),number=String(c.whatsappNumber||'').replace(/\D/g,'');return number?'https://wa.me/'+number+'?text='+encodeURIComponent(c.whatsappMessage||'¡Hola! Quiero recibir información para inscribir a mi equipo en el Torneo La Gambeta'):'';}
function renderMarketing(){
 const c=marketingConfig(),promo=c.promo||{},wa=whatsappUrl(),endDate=promo.endDate||'2026-12-31';
 const promoStillValid=!!promo.enabled&&Date.now()<=new Date(endDate+'T23:59:59').getTime();
 const discountPercent=Number(promo.discountPercent||25);
 const promotionalPrice=promo.promotionalPrice!==null&&promo.promotionalPrice!==undefined&&promo.promotionalPrice!==''?promo.promotionalPrice:(promo.regularPrice!==null&&promo.regularPrice!==undefined&&promo.regularPrice!==''?Number(promo.regularPrice)*(1-discountPercent/100):null);
 const pricesPending=promo.regularPrice===null||promo.regularPrice===undefined||promo.regularPrice===''||promotionalPrice===null;
 const waLink=wa||'#contacto-pendiente',waDisabled=wa?'':'aria-disabled="true" title="Consultar por WhatsApp"';
 const categories=(c.categories||['Masculino +30','Masculino +40','Femenino libre']).map(x=>'<span class="category-chip">'+esc(x)+'</span>').join('');
 const photos=(c.venuePhotoUrls||[]).filter(Boolean),videos=(c.venueVideoUrls||[]).filter(Boolean),mediaItems=[...photos.map(src=>({type:'image',src})),...videos.map(src=>({type:'video',src}))];
 const photoMarkup=mediaItems.length?'<div class="venue-gallery">'+mediaItems.map((m,i)=>m.type==='image'?'<button type="button" class="venue-media-thumb" data-gallery-index="'+i+'" aria-label="Abrir foto '+(i+1)+'"><img src="'+esc(m.src)+'" alt="Foto del predio '+(i+1)+'" loading="lazy"></button>':'<button type="button" class="venue-media-thumb venue-video-thumb" data-gallery-index="'+i+'" aria-label="Reproducir video '+(i+1)+'"><video src="'+esc(m.src)+'" muted playsinline preload="metadata"></video><span>▶ VIDEO</span></button>').join('')+'</div>':'<div class="venue-photo-pending"><span>FOTOS Y VIDEOS DEL PREDIO</span><small>La organización publicará aquí el material audiovisual.</small></div>';
 window.__gambetaVenueMedia=mediaItems;

 const dateLabel=endDate?new Date(endDate+'T12:00:00').toLocaleDateString('es-AR',{day:'numeric',month:'long',year:'numeric'}):'a confirmar';
 const startDate=c.startDate||'A confirmar',locationLabel=c.location||'Predio La Candela, La Plata';
 const categoryText=(c.categories||['Masculino +30','Masculino +40','Femenino libre']).join(', ');
 const defaultFaq=[
  ['¿Cómo inscribo a mi equipo?','Escribinos por WhatsApp al 221 200-3748 para recibir los pasos de inscripción.'],
  ['¿Cuánto cuesta participar?',pricesPending?'Los valores de inscripción regular y promocional están pendientes de confirmación por la organización.':'El valor regular es '+moneyLabel(promo.regularPrice)+' y el promocional es '+moneyLabel(promotionalPrice)+'.'],
  ['¿Qué categorías están disponibles?',categoryText+'.'],
  ['¿Cuándo comienza el torneo?','El inicio está previsto para el '+startDate+'.'],
  ['¿Dónde se juega?','En '+locationLabel+'.'],
  ['¿Qué incluye la inscripción?','La organización debe confirmar los conceptos incluidos en el valor de inscripción.'],
  ['¿Cómo reservo mi cupo?','Contactá a la organización para conocer el procedimiento y la confirmación de la vacante.'],
  ['¿Hasta cuándo está vigente la promoción?','El descuento está anunciado hasta el '+dateLabel+', sujeto a las condiciones oficiales.']
 ];
 const faq=(c.faq&&c.faq.length?c.faq:defaultFaq.map(x=>({question:x[0],answer:x[1]}))).slice(0,8).map(x=>[x.question||x[0]||'',x.answer||x[1]||'']);
 const faqHtml=faq.map((x)=>'<article class="faq-item"><div class="faq-question"><span>'+esc(x[0])+'</span></div><div class="faq-answer"><p>'+esc(x[1])+'</p></div></article>').join('');
 const faqEditor=isAdmin()?'<div class="marketing-admin-editor"><h3>EDITAR PREGUNTAS FRECUENTES</h3>'+Array.from({length:8},(_,i)=>'<div class="faq-edit-row"><label>Pregunta '+(i+1)+'<input id="faq-q-'+i+'" maxlength="180" value="'+esc(faq[i]?.[0]||'')+'" placeholder="Escribí la pregunta"></label><label>Respuesta '+(i+1)+'<textarea id="faq-a-'+i+'" rows="2" maxlength="700" placeholder="Escribí la respuesta">'+esc(faq[i]?.[1]||'')+'</textarea></label></div>').join('')+'</div>':'';
  const promoHtml=promoStillValid?'<section class="promo-banner" id="promo"><div class="promo-copy"><span class="promo-kicker">PROMOCIÓN DE LANZAMIENTO</span><strong>'+Number(promo.discountPercent||25)+'% OFF</strong><span>EN INSCRIPCIONES HASTA EL '+dateLabel.toUpperCase()+'</span></div><div class="promo-prices"><div><small>Precio regular</small><b>'+moneyLabel(promo.regularPrice)+'</b></div><div><small>Precio promocional</small><b>'+moneyLabel(promotionalPrice)+'</b></div></div><p class="promo-note">'+(pricesPending?'Valores oficiales pendientes de confirmación.':'Promoción aplicada sobre el precio regular.')+'</p></section>':'';
 const prizeTeam=(c.prizes?.team||[]).length?c.prizes.team.map(x=>'<li>'+esc(x)+'</li>').join(''):'<li>Premios colectivos oficiales pendientes de confirmación.</li>';
 const prizeIndividual=(c.prizes?.individual||[]).length?c.prizes.individual.map(x=>'<li>'+esc(x)+'</li>').join(''):'<li>Reconocimientos individuales pendientes de confirmación.</li>';
 const prizeEditor=isAdmin()?'<div class="marketing-admin-editor"><h3>ADMINISTRAR PREMIOS</h3><div class="prize-admin-group"><b>Premios colectivos</b><button class="btn btn-gold btn-small" type="button" data-prize-add="team">+ AGREGAR PREMIO COLECTIVO</button><ul class="prize-admin-list">'+(c.prizes?.team||[]).map((x,i)=>'<li>'+esc(x)+' <button type="button" class="btn btn-danger btn-small" data-prize-remove="team" data-prize-index="'+i+'">Quitar</button></li>').join('')+'</ul></div><div class="prize-admin-group"><b>Premios individuales</b><button class="btn btn-gold btn-small" type="button" data-prize-add="individual">+ AGREGAR PREMIO INDIVIDUAL</button><ul class="prize-admin-list">'+(c.prizes?.individual||[]).map((x,i)=>'<li>'+esc(x)+' <button type="button" class="btn btn-danger btn-small" data-prize-remove="individual" data-prize-index="'+i+'">Quitar</button></li>').join('')+'</ul></div><p class="muted">Cada premio se guarda automáticamente al agregarlo.</p></div>':'';

 const waNote=wa?'':'<p class="contact-pending" id="contacto-pendiente"></p>';
 const mapUrl=c.mapUrl||'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent('Predio La Candela, calle 89 entre 137 y 138, La Plata, Buenos Aires, Argentina');
 $('#marketing-content').innerHTML=
 '<section class="convocation-hero"><div class="convocation-copy"><p class="eyebrow">INSCRIPCIONES ABIERTAS</p><h1>TU EQUIPO.<br><span>TU PASIÓN.</span><br>TU TORNEO.</h1><p class="convocation-subtitle">El nuevo torneo de fútbol 9 de La Plata.</p><div class="convocation-tags">'+categories+'</div><div class="convocation-facts"><span><b>INICIO</b>'+esc(startDate)+'</span><span><b>SEDE</b>'+esc(locationLabel)+'</span></div><div class="convocation-actions"><a class="btn btn-gold btn-large '+(wa?'':'is-disabled')+'" href="'+waLink+'" '+waDisabled+' data-cta="inscripcion">INSCRIBÍ A TU EQUIPO</a><a class="btn btn-outline btn-large '+(wa?'':'is-disabled')+'" href="'+waLink+'" '+waDisabled+' data-cta="whatsapp">CONSULTAS POR WHATSAPP</a></div>'+waNote+'</div><div class="convocation-mark"><img src="logo.webp" alt="Torneo La Gambeta"></div></section>'+
 promoHtml+
 '<section class="marketing-section tournament-info"><div class="section-head"><div><h2>EL TORNEO</h2><p>Todo lo que necesitás saber antes de sumarte.</p></div></div><div class="info-grid"><article class="info-card"><span>MODALIDAD</span><b>Fútbol 9</b></article><article class="info-card"><span>CATEGORÍAS</span><b>'+esc(categoryText)+'</b></article><article class="info-card"><span>COMIENZO</span><b>'+esc(startDate)+'</b></article><article class="info-card"><span>DÍAS Y HORARIOS</span><b>'+esc(c.daysAndTimes||'A confirmar')+'</b></article><article class="info-card"><span>INSCRIPCIÓN</span><b>Regular: '+moneyLabel(promo.regularPrice)+'</b></article><article class="info-card"><span>REQUISITOS</span><b>'+esc(c.requirements||'A confirmar')+'</b></article><article class="info-card"><span>¿QUÉ INCLUYE?</span><b>'+esc(c.registrationIncludes||'A confirmar')+'</b></article><article class="info-card"><span>REGLAMENTO</span><b>'+(c.rulesUrl?'<a class="gold-link" href="'+esc(c.rulesUrl)+'" target="_blank" rel="noopener">Consultar reglamento</a>':'Pendiente de publicación')+'</b></article></div><p class="pending-note">Los datos que figuran como “A confirmar” serán completados cuando la organización los defina.</p></section>'+
 '<section class="marketing-section venue-section"><div class="section-head"><div><h2>LA SEDE: PREDIO LA CANDELA</h2><p>'+esc(locationLabel)+'</p></div><a class="btn btn-ghost" href="'+esc(mapUrl)+'" target="_blank" rel="noopener noreferrer" data-cta="mapa">CÓMO LLEGAR</a></div><div class="venue-layout"><div class="venue-copy"><ul class="venue-features"><li><span>✓</span> Canchas de pasto natural</li><li><span>✓</span> Vestuarios con duchas</li><li><span>✓</span> Servicio de buffet</li></ul><p class="muted">Ubicación del complejo: '+esc(locationLabel)+'.</p></div><div class="venue-media">'+photoMarkup+(isAdmin()?'<div class="venue-admin-panel"><h3>ADMINISTRAR PREDIO</h3><label for="venue-days-input">Días y horarios de juego</label><textarea id="venue-days-input" rows="3" maxlength="300">'+esc(c.daysAndTimes||'A confirmar')+'</textarea><label for="venue-photo-upload">Agregar fotos (sin límite fijo de cantidad)</label><input id="venue-photo-upload" type="file" accept="image/jpeg,image/png,image/webp" multiple><small>JPG, PNG o WEBP de hasta 10 MB por foto.</small><label for="venue-video-upload">Agregar videos</label><input id="venue-video-upload" type="file" accept="video/mp4,video/webm,video/quicktime" multiple><small>MP4, WEBM o MOV de hasta 50 MB por video.</small>'+(mediaItems.length?'<div class="venue-admin-photo-list">'+mediaItems.map((m,i)=>'<div><span>'+(m.type==='image'?'Foto ':'Video ')+(i+1)+'</span><button type="button" class="btn btn-danger btn-small" data-remove-venue-media="'+esc(m.src)+'" data-is-video="'+(m.type==='video'?'1':'0')+'">Quitar</button></div>').join('')+'</div>':'')+'</div>':'')+'</div></div></section>'+
 '<section class="marketing-section prizes-section"><div class="section-head"><div><h2>PREMIOS DEL CAMPEONATO</h2><p>Reconocimientos colectivos e individuales.</p></div></div><div class="prize-grid"><article class="info-card"><span>PREMIOS COLECTIVOS</span><ul>'+prizeTeam+'</ul></article><article class="info-card"><span>PREMIOS INDIVIDUALES</span><ul>'+prizeIndividual+'</ul></article></div>'+prizeEditor+'</section>'+
 '<section class="marketing-section faq-section"><div class="section-head"><div><h2>PREGUNTAS FRECUENTES</h2><p>Respuestas para organizar tu inscripción.</p></div></div><div class="faq-list">'+faqHtml+'</div>'+faqEditor+(isAdmin()?'<button class="btn btn-gold btn-small" id="save-marketing-content" type="button">Guardar horarios y preguntas</button>':'')+'</section>';
 const floating=$('#floating-whatsapp');
 if(floating){if(wa){floating.href=wa;floating.classList.remove('is-disabled');floating.setAttribute('aria-label','Consultar por WhatsApp');}else{floating.href='#contacto-pendiente';floating.classList.add('is-disabled');floating.setAttribute('aria-label','Consultar por WhatsApp');}}

 if(isAdmin()){document.querySelectorAll('[data-prize-add]').forEach(button=>button.onclick=async()=>{const type=button.dataset.prizeAdd,label=type==='team'?'colectivo':'individual';const value=prompt('Escribí el premio '+label+':');if(value===null||!value.trim())return;const prizes={team:(marketingConfig().prizes?.team||[]).slice(),individual:(marketingConfig().prizes?.individual||[]).slice()};prizes[type].push(value.trim());button.disabled=true;try{await persistMarketingSettings({prizes});}catch(err){toast('No se pudo guardar el premio: '+(err.message||'revisá la conexión'));}finally{button.disabled=false;}});document.querySelectorAll('[data-prize-remove]').forEach(button=>button.onclick=async()=>{const type=button.dataset.prizeRemove,index=Number(button.dataset.prizeIndex);if(!confirm('¿Quitar este premio?'))return;const prizes={team:(marketingConfig().prizes?.team||[]).slice(),individual:(marketingConfig().prizes?.individual||[]).slice()};prizes[type].splice(index,1);try{await persistMarketingSettings({prizes});}catch(err){toast('No se pudo quitar el premio: '+(err.message||'revisá la conexión'));}});const saveButton=$('#save-marketing-content');if(saveButton)saveButton.onclick=async()=>{saveButton.disabled=true;try{await saveMarketingContent();}catch(err){toast(err.message||'No se pudo guardar.');}finally{saveButton.disabled=false;}};const uploadInput=$('#venue-photo-upload');if(uploadInput)uploadInput.onchange=()=>uploadVenuePhotos(uploadInput.files);const videoInput=$('#venue-video-upload');if(videoInput)videoInput.onchange=()=>uploadVenueVideos(videoInput.files);document.querySelectorAll('[data-remove-venue-media]').forEach(button=>button.onclick=()=>removeVenueMedia(button.dataset.removeVenueMedia,button.dataset.isVideo==='1'));}

}

// Las respuestas frecuentes se muestran siempre; no dependen de eventos ni scripts.

// Visor único de imágenes y videos: delegación global para que funcione también
// con las tarjetas de árbitros, que se renderizan en otra sección.
(function(){
 let items=[],index=0,overlay=null,touchX=0;
 function ensure(){if(overlay)return;overlay=document.createElement('div');overlay.id='gambeta-media-viewer';overlay.className='gambeta-media-viewer';overlay.innerHTML='<button type="button" class="gmv-close" aria-label="Cerrar">×</button><button type="button" class="gmv-prev" aria-label="Anterior">‹</button><div class="gmv-stage"></div><button type="button" class="gmv-next" aria-label="Siguiente">›</button><div class="gmv-count"></div>';document.body.appendChild(overlay);}
 function show(){ensure();const item=items[index];if(!item)return;const stage=overlay.querySelector('.gmv-stage');stage.innerHTML='';if(item.type==='video'){const v=document.createElement('video');v.src=item.src;v.controls=true;v.playsInline=true;v.preload='metadata';stage.appendChild(v);}else{const img=document.createElement('img');img.src=item.src;img.alt=item.alt||'Imagen';stage.appendChild(img);}overlay.querySelector('.gmv-count').textContent=(index+1)+' / '+items.length;overlay.classList.add('is-open');document.body.classList.add('media-viewer-open');}
 function open(list,start){items=list;index=Math.max(0,Math.min(start,items.length-1));show();}
 function close(){if(!overlay)return;overlay.classList.remove('is-open');overlay.querySelector('.gmv-stage').innerHTML='';document.body.classList.remove('media-viewer-open');}
 function move(delta){if(!items.length)return;index=(index+delta+items.length)%items.length;show();}
 document.addEventListener('click',e=>{
  const venue=e.target.closest('[data-gallery-index]');
  if(venue){e.preventDefault();open((window.__gambetaVenueMedia||[]).map(x=>({...x,alt:'Imagen del predio'})),Number(venue.dataset.galleryIndex));return;}
  const referee=e.target.closest('.referee-photo-link');
  if(referee){e.preventDefault();const links=[...document.querySelectorAll('.referee-photo-link')];open(links.map(link=>({type:'image',src:link.querySelector('img')?.src||link.href,alt:link.querySelector('img')?.alt||'Foto de árbitro'})),links.indexOf(referee));return;}
  if(!overlay)return;
  if(e.target.closest('.gmv-close'))close();
  else if(e.target.closest('.gmv-prev'))move(-1);
  else if(e.target.closest('.gmv-next'))move(1);
  else if(e.target===overlay)close();
 });
 document.addEventListener('keydown',e=>{if(!overlay?.classList.contains('is-open'))return;if(e.key==='Escape')close();if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1);});
 document.addEventListener('touchstart',e=>{if(overlay?.classList.contains('is-open'))touchX=e.changedTouches[0].screenX;},{passive:true});
 document.addEventListener('touchend',e=>{if(!overlay?.classList.contains('is-open'))return;const dx=e.changedTouches[0].screenX-touchX;if(Math.abs(dx)>55)move(dx<0?1:-1);},{passive:true});
})();

function initMarketingAnalytics(){
 const c=marketingConfig(),params=new URLSearchParams(location.search),keys=['utm_source','utm_medium','utm_campaign','utm_content','utm_term'];
 const attribution={};keys.forEach(k=>{if(params.has(k))attribution[k]=params.get(k);});
 if(Object.keys(attribution).length){try{sessionStorage.setItem('gambeta_attribution',JSON.stringify(attribution));}catch(e){}}
 const saved=(()=>{try{return JSON.parse(sessionStorage.getItem('gambeta_attribution')||'{}')}catch(e){return {};}})();
 window.dataLayer=window.dataLayer||[];
 function send(name,extra={}){const event={event:'gambeta_'+name,...saved,...extra,ts:new Date().toISOString()};window.dataLayer.push(event);if(typeof window.gtag==='function')window.gtag('event',name,{...saved,...extra});try{const all=JSON.parse(localStorage.getItem('gambeta_marketing_events')||'[]');all.push(event);localStorage.setItem('gambeta_marketing_events',JSON.stringify(all.slice(-300)));}catch(e){}}
 window.gambetaTrack=send;
 send('page_view',{page:location.pathname});
 if(c.ga4MeasurementId&&!window.gtag){const id=c.ga4MeasurementId,script=document.createElement('script');script.async=true;script.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id);document.head.appendChild(script);window.gtag=function(){window.dataLayer.push(arguments)};window.gtag('js',new Date());window.gtag('config',id,{send_page_view:true});}
 document.addEventListener('click',e=>{const link=e.target.closest('[data-cta]');if(link)send('cta_click',{cta:link.dataset.cta,destination:link.getAttribute('href')||''});});
}

function sponsorsHome(){
 const sponsors=[
  {name:'La Candela',description:'Complejo deportivo',logo:'sponsors/la-candela.webp',url:'https://www.instagram.com/lacandelacanchasdefutbol/'},
  {name:'Bella Cucina',description:'Comidas caseras',logo:'sponsors/bella-cucina.webp',url:'https://www.instagram.com/bellacucinaok/'},
  {name:'Árbitros en Movimiento – Grupo Valverdi',description:'Colaborador oficial',logo:'sponsors/arbitros-en-movimiento.webp',url:'https://www.instagram.com/arbitrosenmovimientolaplata/'},
  {name:'B² Indumentaria',description:'Ropa deportiva',logo:'sponsors/b2-indumentaria.webp',url:'https://www.instagram.com/b.2indumentaria/'},
  {name:'República Fútbol',description:'Medio y streaming deportivo',logo:'sponsors/republica-futbol.jpg',url:'https://www.instagram.com/republicafutbol10/',youtube:'https://youtube.com/@estudiofunk_ftreaming'},
  {name:'Maktub by Luz',description:'Indumentaria y moda',logo:'sponsors/maktub-by-luz.jpg',url:'https://www.instagram.com/maktub__byluz/'}
 ];
 return '<section class="sponsors-section marketing-section"><div class="section-head"><div><h2>NUESTROS SPONSORS Y COLABORADORES</h2><p>Gracias por acompañar a Torneo La Gambeta</p></div></div><div class="sponsors-grid">'+
 sponsors.map(s=>'<article class="sponsor-card"><div class="sponsor-logo-wrap"><img src="'+s.logo+'" alt="Logo de '+s.name+'" loading="lazy"></div><div class="sponsor-info"><strong>'+s.name+'</strong><span>'+s.description+'</span><div class="sponsor-links"><a href="'+s.url+'" target="_blank" rel="noopener noreferrer">Instagram ↗</a>'+(s.youtube?'<a href="'+s.youtube+'" target="_blank" rel="noopener noreferrer">YouTube ↗</a>':'')+'</div></div></article>').join('')+
 '</div></section>';
}

function refereesHome(){
 const cards=(db.referees||[]).map(r=>`<article class="referee-card">
  <a class="referee-photo-link" href="${r.photo}" aria-label="Abrir foto de ${esc(r.name)}"><img src="${r.photo}" alt="Foto de ${esc(r.name)}"></a>
  <div class="referee-card-name">${esc(r.name)}</div>
  ${isAdmin()?'<div class="referee-card-actions"><button class="btn btn-ghost btn-small" data-act="edit-referee" data-id="'+r.id+'">Editar</button><button class="btn btn-danger btn-small" data-act="delete-referee" data-id="'+r.id+'">Quitar</button></div>':''}
 </article>`).join('');
 return `<section class="referees-section">
  <div class="section-head"><div><h2>NUESTROS ÁRBITROS</h2><p>Conocé a quienes imparten justicia en la cancha</p></div>${adminBtn('+ Agregar árbitro','add-referee')}</div>
  ${cards?`<div class="referees-carousel">${cards}</div>`:'<div class="empty"><b>Próximamente</b>El organizador publicará aquí las fotos y nombres de nuestros árbitros.</div>'}
 </section>`;
}

function teamsView(){
 let teams=db.teams;
 let cards=teams.map(t=>`<div class="panel team-card">${img(t.logo,'team-logo')}<div style="flex:1"><div class="team-name">${esc(t.name)}</div><div class="muted">${esc(t.delegate||'Delegado no asignado')} · ${t.players?.length||0} jugadores</div></div>${isAdmin()?`<div class="actions"><button class="btn btn-ghost btn-small" data-act="edit-team" data-id="${t.id}">Editar</button><button class="btn btn-danger btn-small" data-act="delete-team" data-id="${t.id}">Quitar</button></div>`:''}</div>`).join('');
 return `${sectionHead('Equipos','Clubes y planteles participantes',adminBtn('+ Agregar equipo','add-team'))}${cards||'<div class="empty"><b>No hay equipos cargados</b>El organizador podrá agregar los participantes desde su acceso.</div>'}`;
}
function exportCategoryName(){
 const current=(cloudTournaments||[]).find(t=>String(t.id)===String(cloudTournamentId));
 return String(current?.name||db.season||'Categoría').toUpperCase();
}
function loadExportImage(src){
 return new Promise(resolve=>{
  if(!src)return resolve(null);
  const image=new Image();
  if(!String(src).startsWith('data:'))image.crossOrigin='anonymous';
  image.onload=()=>resolve(image);
  image.onerror=()=>resolve(null);
  image.src=src;
 });
}
function drawContainedImage(ctx,image,x,y,w,h){
 if(!image)return;
 const scale=Math.min(w/image.width,h/image.height),dw=image.width*scale,dh=image.height*scale;
 ctx.drawImage(image,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
}
function drawExportTeamCrest(ctx,image,x,y,size){
 ctx.save();ctx.fillStyle='#f7f4eb';ctx.beginPath();ctx.arc(x+size/2,y+size/2,size/2,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle='#d9aa32';ctx.lineWidth=3;ctx.stroke();
 if(image){ctx.save();ctx.beginPath();ctx.arc(x+size/2,y+size/2,size/2-4,0,Math.PI*2);ctx.clip();drawContainedImage(ctx,image,x+5,y+5,size-10,size-10);ctx.restore();}
 else{ctx.fillStyle='#17120a';ctx.font='bold '+Math.round(size*.42)+'px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('⚽',x+size/2,y+size/2);}
 ctx.restore();
}
function drawExportBrand(ctx,width,pad,logo,title,subtitle){
 ctx.textAlign='left';ctx.textBaseline='alphabetic';
 ctx.fillStyle='#f0ca67';ctx.font='800 27px Arial';ctx.fillText('TORNEO LA GAMBETA',pad,pad+28);
 ctx.fillStyle='#f6f5f1';ctx.font='900 58px Impact,Arial';ctx.fillText(title,pad,pad+105);
 ctx.fillStyle='#d9aa32';ctx.fillRect(pad,pad+132,190,6);
 ctx.fillStyle='#e9d9b1';ctx.font='800 24px Arial';ctx.fillText(subtitle,pad,pad+178);
 ctx.fillStyle='#aaa69c';ctx.font='600 18px Arial';ctx.fillText(exportCategoryName(),pad,pad+220);
 ctx.save();ctx.fillStyle='rgba(217,170,50,.12)';ctx.beginPath();ctx.roundRect(width-330,pad-5,250,250,18);ctx.fill();ctx.strokeStyle='#d9aa32';ctx.lineWidth=2;ctx.stroke();drawContainedImage(ctx,logo,width-310,pad+8,210,210);ctx.restore();
}
async function downloadFixturePng(round=null){
 const matches=db.matches.filter(m=>round===null||Number(m.round)===Number(round)).slice().sort((a,b)=>String(a.date||'').localeCompare(String(b.date||''))||String(a.time||'').localeCompare(String(b.time||''))||teamName(a.home).localeCompare(teamName(b.home)));
 if(!matches.length){toast('No hay partidos para exportar.');return;}
 const rounds=[...new Set(matches.map(m=>m.round))].sort((a,b)=>a-b),width=1400,pad=76,headerH=330,rowH=126,roundH=76,footerH=110,height=pad+headerH+matches.length*rowH+rounds.length*roundH+footerH;
 const exportScale=2;const canvas=document.createElement('canvas');canvas.width=width*exportScale;canvas.height=height*exportScale;const ctx=canvas.getContext('2d');ctx.scale(exportScale,exportScale);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 const bg=ctx.createLinearGradient(0,0,width,height);bg.addColorStop(0,'#090909');bg.addColorStop(.55,'#17140d');bg.addColorStop(1,'#080808');ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
 ctx.strokeStyle='rgba(217,170,50,.35)';ctx.lineWidth=3;ctx.strokeRect(28,28,width-56,height-56);
 const [brandLogo,...crestImages]=await Promise.all([loadExportImage('logo.webp'),...matches.flatMap(m=>[loadExportImage(db.teams.find(t=>t.id===m.home)?.logo),loadExportImage(db.teams.find(t=>t.id===m.away)?.logo)])]);
 drawExportBrand(ctx,width,pad,brandLogo,round===null?'FIXTURE GENERAL':'FIXTURE · FECHA '+round,matches.length+' PARTIDOS  ·  '+rounds.length+' '+(rounds.length===1?'FECHA':'FECHAS'));
 let y=pad+headerH,crestIndex=0;
 for(const r of rounds){
  ctx.fillStyle='#d9aa32';ctx.fillRect(pad,y,width-pad*2,54);ctx.fillStyle='#17120a';ctx.font='900 29px Impact,Arial';ctx.textAlign='left';ctx.fillText('FECHA '+r,pad+22,y+37);
  ctx.textAlign='right';ctx.font='700 17px Arial';ctx.fillText(matches.filter(m=>Number(m.round)===Number(r)).length+' PARTIDOS',width-pad-22,y+34);y+=roundH;
  for(const m of matches.filter(m=>Number(m.round)===Number(r))){
   const homeCrest=crestImages[crestIndex++],awayCrest=crestImages[crestIndex++];
   ctx.fillStyle='#151515';ctx.fillRect(pad,y,width-pad*2,rowH-12);ctx.strokeStyle='rgba(217,170,50,.28)';ctx.lineWidth=1;ctx.strokeRect(pad,y,width-pad*2,rowH-12);
   ctx.textAlign='right';ctx.fillStyle='#aaa69c';ctx.font='500 17px Arial';ctx.fillText([m.date,m.time].filter(Boolean).join(' · ')||'DÍA Y HORARIO A CONFIRMAR',width-pad-22,y+30);
   drawExportTeamCrest(ctx,homeCrest,pad+18,y+38,64);
   ctx.textAlign='left';ctx.fillStyle='#f6f5f1';ctx.font='800 25px Arial';ctx.fillText(teamName(m.home),pad+98,y+79);
   ctx.textAlign='center';ctx.fillStyle='#f0ca67';ctx.font='900 25px Impact,Arial';ctx.fillText(m.status==='jugado'?(m.hg+'  -  '+m.ag):'VS',width/2,y+79);
   drawExportTeamCrest(ctx,awayCrest,width-pad-82,y+38,64);
   ctx.textAlign='right';ctx.fillStyle='#f6f5f1';ctx.font='800 25px Arial';ctx.fillText(teamName(m.away),width-pad-98,y+79);
   if(m.referee||m.note){ctx.textAlign='left';ctx.fillStyle='#aaa69c';ctx.font='500 14px Arial';ctx.fillText([m.referee?'Árbitro: '+m.referee:'',m.note||''].filter(Boolean).join('  ·  '),pad+98,y+105);}
   y+=rowH;
  }
 }
 ctx.fillStyle='#d9aa32';ctx.fillRect(pad,height-pad-54,width-pad*2,2);ctx.textAlign='left';ctx.fillStyle='#aaa69c';ctx.font='600 17px Arial';ctx.fillText('TORNEO LA GAMBETA  ·  FÚTBOL 9 · LA PLATA',pad,height-pad-20);ctx.textAlign='right';ctx.fillText('LA PASIÓN SE JUEGA EN EQUIPO',width-pad,height-pad-20);
 canvas.toBlob(blob=>{if(!blob){toast('No se pudo generar la imagen.');return;}const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='la-gambeta-fixture-'+(round===null?'general':'fecha-'+round)+'.png';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('Imagen PNG descargada.');},'image/png');
}
function fixtureView(){
 let visibleMatches=db.matches;let visibleRounds=[...new Set(visibleMatches.map(m=>m.round))].sort((a,b)=>a-b);
 let html=visibleRounds.map(r=>`<div class="panel fixture-round"><div class="fixture-round-heading"><h3>Fecha ${r}</h3><button class="btn btn-outline btn-small" type="button" onclick="downloadFixturePng(${Number(r)})">⬇ Descargar fecha</button></div>${visibleMatches.filter(m=>m.round===r).map(m=>`<div class="match"><div class="match-team home">${img(db.teams.find(t=>t.id===m.home)?.logo,'fixture-team-logo')}<span>${esc(teamName(m.home))}</span></div><div class="score">${m.status==='jugado'?`${m.hg} - ${m.ag}`:'vs'}</div><div class="match-team away"><span>${esc(teamName(m.away))}</span>${img(db.teams.find(t=>t.id===m.away)?.logo,'fixture-team-logo')}</div>${isAdmin()?`<div class="actions"><button class="btn btn-ghost btn-small" data-act="edit-match" data-id="${m.id}">Editar</button><button class="btn btn-gold btn-small" data-act="match-cards" data-id="${m.id}">Acta / tarjetas</button></div>`:''}<div class="match-meta"><span>${esc(m.date||'Fecha a confirmar')} ${esc(m.time||'')}</span>${m.referee?`<span>Árbitro: ${esc(m.referee)}</span>`:''}<span class="status ${m.status}">${m.status}</span>${m.note?`<span>${esc(m.note)}</span>`:''}</div></div>`).join('')}</div>`).join('');
 const exportBtn=visibleMatches.length?'<button class="btn btn-gold btn-small" type="button" onclick="downloadFixturePng()">⬇ Descargar fixture general (PNG)</button>':'';
 return `${sectionHead('Fixture','Calendario oficial de partidos',`<div class="actions fixture-actions">${exportBtn}${isAdmin()?'<button class="btn btn-ghost btn-small" data-act="generate">Generar fixture</button><button class="btn btn-ghost btn-small" data-act="add-match">+ Partido</button>':''}</div>`)}${html||'<div class="empty"><b>Fixture todavía no generado</b>Cuando el organizador termine de cargar los equipos, podrá generar las fechas automáticamente.</div>'}`;
}
function standings(upToRound=null){
 let arr=db.teams.map(t=>{let s={id:t.id,name:t.name,logo:t.logo,pj:0,pg:0,pe:0,pp:0,gf:0,gc:0,pts:0};db.matches.filter(m=>m.status==='jugado'&&(upToRound===null||Number(m.round||1)<=Number(upToRound))).forEach(m=>{if(m.home!==t.id&&m.away!==t.id)return;s.pj++;let own=m.home===t.id?+m.hg:+m.ag,opp=m.home===t.id?+m.ag:+m.hg;s.gf+=own;s.gc+=opp;if(own>opp){s.pg++;s.pts+=3}else if(own===opp){s.pe++;s.pts++}else s.pp++});s.dg=s.gf-s.gc;return s});
 return arr.sort((a,b)=>b.pts-a.pts||b.dg-a.dg||b.gf-a.gf||a.name.localeCompare(b.name));
}
function rankingRounds(){return [...new Set(db.matches.map(m=>Number(m.round||1)).filter(Number.isFinite))].sort((a,b)=>a-b);}
function rankingExportButtons(kind){return rankingRounds().map(r=>'<button class="btn btn-outline btn-small" type="button" onclick="downloadRankingPng(\''+kind+'\','+r+')">⬇ Fecha '+r+'</button>').join('');}
async function downloadRankingPng(kind,round=null){
 const cols=[],rows=[];let title='',subtitle='';
 if(kind==='tabla'){
  title='TABLA DE POSICIONES';subtitle=round===null?'Acumulado general':'Acumulado hasta la fecha '+round;
  cols.push(['#',55],['Equipo',430],['PJ',85],['PG',85],['PE',85],['PP',85],['GF',85],['GC',85],['DG',85],['Pts',95]);
  standings(round).forEach((t,i)=>rows.push({cells:[String(i+1),t.name,t.pj,t.pg,t.pe,t.pp,t.gf,t.gc,t.dg,t.pts],teamId:t.id}));
 }else if(kind==='valla'){
  title='VALLA MENOS VENCIDA';subtitle=round===null?'Acumulado general':'Acumulado hasta la fecha '+round;
  const data=standings(round).sort((a,b)=>a.pj===0&&b.pj>0?1:b.pj===0&&a.pj>0?-1:a.gc-b.gc||a.name.localeCompare(b.name));
  cols.push(['#',65],['Equipo',600],['PJ',130],['GC',130]);
  data.forEach((t,i)=>rows.push({cells:[t.pj?String(i+1):'—',t.name,t.pj,t.gc],teamId:t.id}));
 }else if(kind==='goleadores'){
  title='TABLA DE GOLEADORES';subtitle='Acumulado disponible del campeonato';
  cols.push(['#',75],['Jugador',520],['Equipo',500],['Goles',150]);
  [...db.scorers].sort((a,b)=>Number(b.goals)-Number(a.goals)).forEach((x,i)=>rows.push({cells:[String(i+1),x.name,teamName(x.teamId),Number(x.goals)||0],teamId:x.teamId}));
 }else if(kind==='fair'){
  title='FAIR PLAY';subtitle='Acumulado disponible · Amarilla 1 punto · Roja 3 puntos';
  cols.push(['#',75],['Equipo',600],['Amarillas',160],['Rojas',130],['Puntos',130]);
  fairPlayRows().forEach((x,i)=>rows.push({cells:[String(i+1),x.name,x.yellow,x.red,x.score],teamId:x.id}));
 }else return;
 if(!rows.length){toast('Todavía no hay datos para descargar.');return;}
 const width=cols.reduce((n,x)=>n+x[1],0)+120,rowH=74,headerH=350,pad=60,height=pad+headerH+58+rows.length*rowH+150;
 const exportScale=2;const canvas=document.createElement('canvas');canvas.width=width*exportScale;canvas.height=height*exportScale;const ctx=canvas.getContext('2d');ctx.scale(exportScale,exportScale);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 const bg=ctx.createLinearGradient(0,0,width,height);bg.addColorStop(0,'#090909');bg.addColorStop(.55,'#19160f');bg.addColorStop(1,'#080808');ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
 ctx.strokeStyle='rgba(217,170,50,.35)';ctx.lineWidth=3;ctx.strokeRect(24,24,width-48,height-48);
 const [brandLogo,...teamCrests]=await Promise.all([loadExportImage('logo.webp'),...rows.map(row=>loadExportImage(db.teams.find(t=>t.id===row.teamId)?.logo))]);
 drawExportBrand(ctx,width,pad,brandLogo,title,subtitle);
 let y=pad+headerH,x=pad;
 ctx.fillStyle='#d9aa32';ctx.fillRect(pad,y,width-pad*2,58);ctx.fillStyle='#17120a';ctx.font='900 19px Arial';
 cols.forEach(([label,w])=>{ctx.textAlign='left';ctx.fillText(label,pad+x-pad+12,y+36);x+=w;});y+=58;
 rows.forEach((entry,i)=>{
  ctx.fillStyle=i%2?'#171717':'#222019';ctx.fillRect(pad,y,width-pad*2,rowH);x=pad;
  entry.cells.forEach((value,j)=>{
   ctx.textAlign='left';ctx.fillStyle=j===0?'#e7bd57':'#f2f0e9';
   if(((j===1&&kind!=='goleadores')||(j===2&&kind==='goleadores'))&&entry.teamId){
    drawExportTeamCrest(ctx,teamCrests[i],x+10,y+7,58);
    ctx.font='700 20px Arial';let name=String(value??''),max=cols[j][1]-88;while(ctx.measureText(name).width>max&&name.length>3)name=name.slice(0,-2)+'…';ctx.fillText(name,x+78,y+45);
   }else{
    ctx.font=j===1?'700 20px Arial':'600 19px Arial';let max=cols[j][1]-22,txt=String(value??'');while(ctx.measureText(txt).width>max&&txt.length>3)txt=txt.slice(0,-2)+'…';ctx.fillText(txt,x+12,y+45);
   }
   x+=cols[j][1];
  });
  y+=rowH;
 });
 ctx.fillStyle='#d9aa32';ctx.fillRect(pad,height-pad-48,width-pad*2,2);ctx.fillStyle='#aaa69c';ctx.font='600 16px Arial';ctx.textAlign='left';ctx.fillText('TORNEO LA GAMBETA · FÚTBOL 9 · LA PLATA',pad,height-pad-16);
 canvas.toBlob(blob=>{if(!blob){toast('No se pudo generar la imagen.');return;}const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='la-gambeta-'+kind+(round===null?'-general':'-hasta-fecha-'+round)+'.png';document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('Imagen PNG descargada.');},'image/png');
}
function fairPlayRows(){
 return db.teams.map(t=>{let f=db.fair.filter(x=>x.teamId===t.id),actas=(db.matchCards||[]).filter(x=>x.teamId===t.id);let yellow=f.reduce((a,x)=>a+(+x.yellow||0),0)+actas.filter(x=>x.cardType==='yellow').length;let red=f.reduce((a,x)=>a+(+x.red||0),0)+actas.filter(x=>x.cardType==='red').length;return {...t,yellow,red,score:yellow+red*3};}).sort((a,b)=>a.score-b.score);
}
function tableView(){
 let visibleStandings=standings();let rows=visibleStandings.map((t,i)=>'<tr><td><b>'+(i+1)+'</b></td><td><span class="team-cell">'+img(t.logo)+esc(t.name)+'</span></td><td>'+t.pj+'</td><td>'+t.pg+'</td><td>'+t.pe+'</td><td>'+t.pp+'</td><td>'+t.gf+'</td><td>'+t.gc+'</td><td>'+t.dg+'</td><td><b style="color:var(--gold2)">'+t.pts+'</b></td></tr>').join('');
 const downloads='<div class="actions fixture-actions"><button class="btn btn-gold btn-small" type="button" onclick="downloadRankingPng(\'tabla\')">⬇ Descargar general (PNG)</button>'+rankingExportButtons('tabla')+'</div>';
 return sectionHead('Tabla de posiciones','Actualizada automáticamente con los resultados',downloads)+(rows?'<div class="table-wrap"><table><thead><tr><th>#</th><th>Equipo</th><th>PJ</th><th>PG</th><th>PE</th><th>PP</th><th>GF</th><th>GC</th><th>DG</th><th>Pts</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty"><b>Sin posiciones todavía</b>Cargá equipos y resultados para ver la tabla.</div>');
}
function cleanSheetView(){
 let rows=standings().sort((a,b)=>a.pj===0&&b.pj>0?1:b.pj===0&&a.pj>0?-1:a.gc-b.gc||a.name.localeCompare(b.name));
 const html=rows.map((t,i)=>'<tr><td><b>'+(t.pj>0?i+1:'—')+'</b></td><td><span class="team-cell">'+img(t.logo)+esc(t.name)+'</span></td><td>'+t.pj+'</td><td><b style="color:var(--gold2)">'+t.gc+'</b></td></tr>').join('');
 const downloads='<div class="actions fixture-actions"><button class="btn btn-gold btn-small" type="button" onclick="downloadRankingPng(\'valla\')">⬇ Descargar general (PNG)</button>'+rankingExportButtons('valla')+'</div>';
 return sectionHead('Valla menos vencida','Ranking de equipos ordenado por menor cantidad de goles recibidos',downloads)+(html?'<div class="table-wrap"><table><thead><tr><th>#</th><th>Equipo</th><th>PJ</th><th>GC</th></tr></thead><tbody>'+html+'</tbody></table></div><p class="muted">Se actualiza automáticamente al cargar o modificar resultados. Los equipos que todavía no jugaron figuran al final, sin posición.</p>':'<div class="empty"><b>Sin equipos cargados</b>Cuando se carguen equipos y resultados, aparecerá el ranking.</div>');
}
function scorersView(){
 let list=[...db.scorers].sort((a,b)=>b.goals-a.goals);
 const downloads='<div class="actions"><button class="btn btn-gold btn-small" type="button" onclick="downloadRankingPng(\'goleadores\')">⬇ Descargar goleadores (PNG)</button></div>';
 return sectionHead('Tabla de goleadores','Ranking de jugadores y goles',adminBtn('+ Cargar goleador','add-scorer')+downloads)+ (list.map((s,i)=>'<div class="panel player-row"><span class="rank">'+(i+1)+'</span>'+(s.photo?'<img class="avatar" src="'+esc(s.photo)+'">':'<span class="avatar" style="display:grid;place-items:center">⚽</span>')+'<div class="player-main"><b>'+esc(s.name)+'</b><small>'+esc(teamName(s.teamId))+'</small></div><span class="goals">'+s.goals+'</span>'+(isAdmin()?'<button class="btn btn-ghost btn-small" data-act="edit-scorer" data-id="'+esc(s.id)+'">Editar</button>':'')+'</div>').join('')||'<div class="empty"><b>Sin goleadores cargados</b>El organizador podrá registrar jugadores y sus goles.</div>');
}
function sanctionsView(){
 const rows=db.sanctions||[];
 const active=rows.filter(s=>s.servedDates<s.totalDates),done=rows.filter(s=>s.servedDates>=s.totalDates);
 const card=s=>'<div class="panel"><div class="player-row"><div class="player-main"><b>'+esc(s.playerName)+'</b><small>'+esc(teamName(s.teamId))+' · '+esc(s.reason||'Sin motivo indicado')+'</small></div><span class="badge">'+Math.min(s.servedDates,s.totalDates)+'/'+s.totalDates+' fechas</span></div><p class="muted">'+(s.servedDates>=s.totalDates?'Suspensión cumplida':'Pendientes: '+(s.totalDates-s.servedDates)+' fecha(s)')+'</p>'+(isAdmin()?'<div class="actions">'+(s.servedDates<s.totalDates?'<button class="btn btn-gold btn-small" data-sanction-serve="'+s.id+'">+ Cumplió una fecha</button>':'')+'<button class="btn btn-danger btn-small" data-sanction-delete="'+s.id+'">Eliminar</button></div>':'')+'</div>';
 return sectionHead('Sanciones y suspensiones','Control de fechas impuestas y cumplidas',adminBtn('+ Cargar sanción','add-sanction'))+'<div class="panel"><h3>En curso ('+active.length+')</h3>'+(active.map(card).join('')||'<p class="muted">No hay suspensiones pendientes.</p>')+'</div><div class="panel"><h3>Cumplidas ('+done.length+')</h3>'+(done.map(card).join('')||'<p class="muted">Todavía no hay sanciones cumplidas.</p>')+'</div>';
}
function sanctionForm(){
 const opts=db.teams.map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join('');
 openEdit('Nueva sanción','<div class="field"><label>Equipo<select id="f-sanction-team" required>'+opts+'</select></label></div><div class="field"><label>Jugador<input id="f-sanction-player" required placeholder="Nombre y apellido"></label></div><div class="field"><label>Motivo<input id="f-sanction-reason" placeholder="Ej. acumulación de tarjetas, expulsión..."></label></div><div class="field"><label>Fechas de suspensión<input id="f-sanction-dates" type="number" min="1" max="30" value="1" required></label></div>',async()=>{
 const teamId=$('#f-sanction-team').value,playerName=$('#f-sanction-player').value.trim(),reason=$('#f-sanction-reason').value.trim(),totalDates=Number($('#f-sanction-dates').value);
 if(!playerName||!teamId||!Number.isInteger(totalDates)||totalDates<1||totalDates>30)throw Error('Completá jugador, equipo y cantidad de fechas');
 if(!cloudReady||!cloudTournamentId)throw Error('Esperá a que sincronice el campeonato e intentá nuevamente');
 const row={id:crypto.randomUUID(),tournament_id:cloudTournamentId,team_id:teamId,player_name:playerName,reason:reason||null,total_dates:totalDates,served_dates:0};
 const result=await cloud.from('disciplinary_sanctions').insert(row);if(result.error)throw result.error;
 db.sanctions.push({id:row.id,teamId,playerName,reason,totalDates,servedDates:0});
 });
}
async function serveSanction(id){
 const s=db.sanctions.find(x=>x.id===id);if(!s||s.servedDates>=s.totalDates)return;
 if(!confirm('¿Confirmás que '+s.playerName+' cumplió una fecha de suspensión?'))return;
 const next=s.servedDates+1,result=await cloud.from('disciplinary_sanctions').update({served_dates:next}).eq('id',id).eq('tournament_id',cloudTournamentId);
 if(result.error){toast('No se pudo actualizar: '+result.error.message);return;}
 s.servedDates=next;localStorage.setItem(KEY,JSON.stringify(db));render();toast('Fecha cumplida registrada');
}
async function deleteSanction(id){
 const s=db.sanctions.find(x=>x.id===id);if(!s||!confirm('¿Eliminar la sanción de '+s.playerName+'?'))return;
 const result=await cloud.from('disciplinary_sanctions').delete().eq('id',id).eq('tournament_id',cloudTournamentId);
 if(result.error){toast('No se pudo eliminar: '+result.error.message);return;}
 db.sanctions=db.sanctions.filter(x=>x.id!==id);localStorage.setItem(KEY,JSON.stringify(db));render();toast('Sanción eliminada');
}

function fairView(){
 let rows=fairPlayRows();
 const downloads='<div class="actions"><button class="btn btn-gold btn-small" type="button" onclick="downloadRankingPng(\'fair\')">⬇ Descargar Fair Play (PNG)</button></div>';
 return sectionHead('Fair Play','Tabla disciplinaria · menos puntos es mejor',adminBtn('+ Cargar tarjetas','add-fair')+downloads)+(rows.length?'<div class="table-wrap"><table><thead><tr><th>#</th><th>Equipo</th><th>Amarillas</th><th>Rojas</th><th>Puntos disciplina</th><th>Detalle</th></tr></thead><tbody>'+rows.map((t,i)=>'<tr><td>'+(i+1)+'</td><td><span class="team-cell">'+img(t.logo)+esc(t.name)+'</span></td><td>'+t.yellow+'</td><td>'+t.red+'</td><td><b style="color:var(--gold2)">'+t.score+'</b></td><td><button class="btn btn-ghost btn-small" data-history="'+esc(t.id)+'">Ver historial</button></td></tr>').join('')+'</tbody></table></div><p class="muted">El detalle permite consultar las tarjetas registradas en cada acta y las cantidades cargadas manualmente. Criterio: amarilla = 1 punto; roja = 3 puntos.</p>':'<div class="empty"><b>Sin equipos</b>Cargá los equipos para iniciar el Fair Play.</div>');
}
function teamDisciplineHistory(teamId){
 const team=db.teams.find(t=>t.id===teamId);if(!team)return;
 const manual=(db.fair||[]).filter(x=>x.teamId===teamId);
 const cards=(db.matchCards||[]).filter(x=>x.teamId===teamId).sort((a,b)=>{const ma=db.matches.find(m=>m.id===a.matchId),mb=db.matches.find(m=>m.id===b.matchId);return Number(ma?.round||0)-Number(mb?.round||0);});
 const manualYellow=manual.reduce((n,x)=>n+(+x.yellow||0),0),manualRed=manual.reduce((n,x)=>n+(+x.red||0),0);
 const actaYellow=cards.filter(x=>x.cardType==='yellow').length,actaRed=cards.filter(x=>x.cardType==='red').length;
 const cardRows=cards.map(x=>{const m=db.matches.find(z=>z.id===x.matchId);const opponent=m?(m.home===teamId?teamName(m.away):teamName(m.home)):'Partido no disponible';return '<div class="panel player-row"><div class="player-main"><b>'+esc(x.playerName)+'</b><small>'+(x.cardType==='yellow'?'Amarilla':'Roja')+' · '+esc(m?'Fecha '+(m.round||'?')+' · '+(m.date||'Sin fecha')+' · vs '+opponent:'Acta de partido')+'</small></div></div>';}).join('');
 const manualRows=manual.map(x=>'<div class="panel player-row"><div class="player-main"><b>Carga manual</b><small>'+Number(x.yellow||0)+' amarillas · '+Number(x.red||0)+' rojas · Sin detalle de jugador ni partido</small></div></div>').join('');
 openEdit('Historial disciplinario','<p class="muted">'+esc(team.name)+'</p><div class="grid"><div class="panel"><b>Amarillas: '+(manualYellow+actaYellow)+'</b><small class="muted">Manual: '+manualYellow+' · Actas: '+actaYellow+'</small></div><div class="panel"><b>Rojas: '+(manualRed+actaRed)+'</b><small class="muted">Manual: '+manualRed+' · Actas: '+actaRed+'</small></div></div><h3>Tarjetas por partido (actas)</h3>'+(cardRows||'<p class="muted">No hay tarjetas individuales cargadas desde las actas.</p>')+'<h3>Cargas manuales</h3>'+(manualRows||'<p class="muted">No hay cantidades cargadas manualmente.</p>'),()=>{});
 const submit=$('#edit-form button[type="submit"]');if(submit)submit.textContent='Cerrar';
}
function openEdit(title,body,handler){$('#edit-body').innerHTML=`<p class="eyebrow">TORNEO LA GAMBETA</p><h2>${title}</h2>${body}`;editAction=handler;const submit=$('#edit-form button[type="submit"]');if(submit)submit.textContent='Guardar';if(!$('#edit-dialog').open)$('#edit-dialog').showModal();}
function fileField(label,id){return `<div class="field"><label>${label}<input id="${id}" type="file" accept="image/*"></label></div>`}
function readFile(input){return new Promise(resolve=>{let f=input.files?.[0];if(!f)return resolve('');let r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(f);});}
function teamForm(t={}){openEdit(t.id?'Editar equipo':'Nuevo equipo',`<div class="field"><label>Nombre del equipo<input id="f-name" required value="${esc(t.name||'')}"></label></div><div class="field"><label>Nombre del delegado<input id="f-delegate" value="${esc(t.delegate||'')}"></label></div>${fileField('Escudo del equipo','f-logo')}<div class="field"><label>Jugadores (uno por línea)<textarea id="f-players" rows="5">${esc((t.players||[]).join('\n'))}</textarea></label></div>`,async()=>{if(!cloudReady||!cloudTournamentId||!isAdmin())throw Error('El campeonato todavía se está cargando. Esperá unos segundos y volvé a guardar.');let logo=await readFile($('#f-logo'));let obj={id:t.id||crypto.randomUUID(),name:$('#f-name').value.trim(),delegate:$('#f-delegate').value.trim(),logo:logo||t.logo||'',players:$('#f-players').value.split('\n').map(x=>x.trim()).filter(Boolean)};if(!obj.name)throw Error('Ingresá el nombre del equipo');if(t.id)db.teams=db.teams.map(x=>x.id===t.id?obj:x);else db.teams.push(obj);save();});
}

function refereeForm(r={}){
 let saving=false;
 openEdit(r.id?'Editar árbitro':'Agregar árbitro',`
  <div class="field"><label>Nombre y apellido<input id="f-referee-name" required value="${esc(r.name||'')}" placeholder="Nombre y apellido"></label></div>
  ${fileField('Foto del árbitro','f-referee-photo')}
  ${r.photo?'<p class="muted">Si no seleccionás una foto nueva, se conserva la actual.</p>':''}
 `,async()=>{
  if(saving)throw Error('La operación ya está en curso. Esperá un momento.');
  saving=true;
  try{
   const name=$('#f-referee-name').value.trim();
   if(!name)throw Error('Ingresá el nombre del árbitro');
   if(!cloudReady||!cloudTournamentId||!isAdmin())throw Error('Esperá a que se sincronice tu acceso de administrador');
   const input=$('#f-referee-photo');
   const photo=await readFile(input);
   if(!photo&&!r.photo)throw Error('Seleccioná una foto del árbitro');
   const id=r.id||crypto.randomUUID();
   const row={id,full_name:name,photo_data:photo||r.photo};
   if(r.id){
    await cloudRequest(()=>cloud.from('referees').update({full_name:row.full_name,photo_data:row.photo_data}).eq('id',id),'la actualización del árbitro');
   }else{
    // El ID se genera en el cliente y se reutiliza en cada reintento para evitar duplicados.
    await cloudRequest(()=>cloud.from('referees').upsert(row,{onConflict:'id'}),'el alta del árbitro');
   }
   if(r.id)db.referees=db.referees.map(x=>x.id===id?{...x,name,photo:row.photo_data}:x);
   else db.referees.push({id,name,photo:row.photo_data});
   localStorage.setItem(KEY,JSON.stringify(db));render();
  }finally{saving=false;}
 });
}
async function deleteReferee(id){
 const r=db.referees.find(x=>x.id===id);
 if(!r||!confirm('¿Eliminar a '+r.name+' del directorio de árbitros?'))return;
 if(!cloudReady||!isAdmin()){toast('Esperá a que se sincronice tu acceso de administrador');return;}
 try{
  await cloudRequest(()=>cloud.from('referees').delete().eq('id',id),'la eliminación del árbitro');
  db.referees=db.referees.filter(x=>x.id!==id);
  localStorage.setItem(KEY,JSON.stringify(db));render();toast('Árbitro eliminado');
 }catch(err){console.error('[La Gambeta / árbitros]',err);toast('No se pudo eliminar: '+(err?.message||'revisá la conexión'));}
}

function matchForm(m={}){let opts=db.teams.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('');openEdit(m.id?'Editar partido':'Agregar partido',`<div class="form-grid"><div class="field"><label>Local<select id="f-home">${opts}</select></label></div><div class="field"><label>Visitante<select id="f-away">${opts}</select></label></div><div class="field"><label>Fecha<input id="f-date" type="date" value="${m.date||''}"></label></div><div class="field"><label>Horario<input id="f-time" type="time" value="${m.time||''}"></label></div><div class="field"><label>Árbitro<input id="f-referee" value="${esc(m.referee||'')}" placeholder="Nombre y apellido"></label></div><div class="field"><label>Estado<select id="f-status">${['programado','jugado','suspendido','postergado'].map(s=>`<option ${m.status===s?'selected':''} value="${s}">${s}</option>`).join('')}</select></label></div><div class="field"><label>Resultado local<input id="f-hg" type="number" min="0" value="${m.hg??''}"></label></div><div class="field"><label>Resultado visitante<input id="f-ag" type="number" min="0" value="${m.ag??''}"></label></div></div><div class="field"><label>Observaciones / motivo<input id="f-note" value="${esc(m.note||'')}" placeholder="Ej. lluvia, cancha..."></label></div>`,()=>{let home=$('#f-home').value,away=$('#f-away').value;if(home===away)throw Error('Un equipo no puede jugar contra sí mismo');let status=$('#f-status').value;let obj={...m,id:m.id||crypto.randomUUID(),home,away,date:$('#f-date').value,time:$('#f-time').value,referee:$('#f-referee').value.trim(),status,hg:$('#f-hg').value,ag:$('#f-ag').value,note:$('#f-note').value,round:m.round||1};if(status==='jugado'&&(obj.hg===''||obj.ag===''))throw Error('Cargá ambos goles para marcarlo como jugado');if(m.id)db.matches=db.matches.map(x=>x.id===m.id?obj:x);else db.matches.push(obj);save();});
 if(m.home)$('#f-home').value=m.home;if(m.away)$('#f-away').value=m.away;
}
function matchCardsForm(m){
 matchCardsMatch=m;
 const teams=[m.home,m.away].map(id=>db.teams.find(t=>t.id===id)).filter(Boolean);
 const existing=(db.matchCards||[]).filter(c=>c.matchId===m.id);
 const rows=existing.map(c=>'<div class="panel player-row"><div class="player-main"><b>'+esc(c.playerName)+'</b><small>'+esc(teamName(c.teamId))+' · '+(c.cardType==='yellow'?'Amarilla':'Roja')+'</small></div></div>').join('')||'<p class="muted">Todavía no hay tarjetas cargadas para este partido.</p>';
 const options=teams.map(t=>'<option value="'+t.id+'">'+esc(t.name)+'</option>').join('');
 openEdit('Acta del partido','<p class="muted">'+esc(teamName(m.home))+' vs '+esc(teamName(m.away))+'</p><h3>Tarjetas registradas</h3>'+rows+'<h3>Agregar tarjeta</h3><div class="field"><label>Jugador<input id="f-card-player" required placeholder="Nombre y apellido"></label></div><div class="field"><label>Equipo<select id="f-card-team">'+options+'</select></label></div><div class="field"><label>Tipo de tarjeta<select id="f-card-type"><option value="yellow">Amarilla</option><option value="red">Roja</option></select></label></div>',async()=>{
  const playerName=$('#f-card-player').value.trim(),teamId=$('#f-card-team').value,cardType=$('#f-card-type').value;
  if(!playerName)throw Error('Ingresá el nombre del jugador');
  if(!teams.some(t=>t.id===teamId))throw Error('Elegí uno de los equipos de este partido');
  if(!cloudReady||!cloudTournamentId)throw Error('Esperá a que sincronice el campeonato e intentá nuevamente');
  const card={id:crypto.randomUUID(),matchId:m.id,teamId,playerName,cardType};
  const result=await cloud.from('match_cards').insert({id:card.id,tournament_id:cloudTournamentId,match_id:card.matchId,team_id:card.teamId,player_name:card.playerName,card_type:card.cardType});
  if(result.error)throw result.error;
  db.matchCards.push(card);localStorage.setItem(KEY,JSON.stringify(db));render();keepEditOpen=true;
 });
}
function scorerForm(s={}){let opts=db.teams.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('');openEdit(s.id?'Editar goleador':'Nuevo goleador',`<div class="field"><label>Jugador<input id="f-name" required value="${esc(s.name||'')}"></label></div><div class="field"><label>Equipo<select id="f-team">${opts}</select></label></div><div class="field"><label>Goles<input id="f-goals" type="number" min="0" value="${s.goals??1}"></label></div>${fileField('Foto del jugador','f-photo')}`,async()=>{let photo=await readFile($('#f-photo'));let obj={id:s.id||crypto.randomUUID(),name:$('#f-name').value.trim(),teamId:$('#f-team').value,goals:+$('#f-goals').value,photo:photo||s.photo||''};if(!obj.name)throw Error('Ingresá el nombre del jugador');if(s.id)db.scorers=db.scorers.map(x=>x.id===s.id?obj:x);else db.scorers.push(obj);save();});if(s.teamId)$('#f-team').value=s.teamId;}
function fairForm(){let opts=db.teams.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('');openEdit('Cargar Fair Play',`<div class="field"><label>Equipo<select id="f-team">${opts}</select></label></div><div class="form-grid"><div class="field"><label>Tarjetas amarillas<input id="f-yellow" type="number" min="0" value="0"></label></div><div class="field"><label>Tarjetas rojas<input id="f-red" type="number" min="0" value="0"></label></div></div>`,()=>{db.fair.push({id:crypto.randomUUID(),teamId:$('#f-team').value,yellow:+$('#f-yellow').value,red:+$('#f-red').value});save();});}
function delegateForm(){openEdit('Crear acceso delegado',`<div class="field"><label>Usuario<input id="f-user" required></label></div><div class="field"><label>Contraseña<input id="f-pass" type="password" required></label></div><div class="field"><label>Equipo<select id="f-team">${db.teams.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></label></div><div class="notice">El delegado podrá iniciar sesión y consultar solamente la información de su equipo. En esta versión de prueba el acceso queda guardado en este navegador.</div>`,()=>{if(!$('#f-user').value.trim()||!$('#f-pass').value)throw Error('Completá usuario y contraseña');db.delegates.push({id:crypto.randomUUID(),user:$('#f-user').value.trim(),pass:$('#f-pass').value,teamId:$('#f-team').value});save();});}
async function generateFixture(button){
 if(!isAdmin()){toast('Solo el organizador puede generar el fixture');return;}
 if(!cloudReady||!cloudTournamentId){toast('Esperá a que cargue el campeonato e intentá nuevamente');return;}
 if(db.matches.length){toast('Este campeonato ya tiene partidos. No se generará otro fixture encima del existente.');return;}
 if(!confirm('Se generará el fixture todos contra todos para este campeonato. ¿Continuar?'))return;
 if(button)button.disabled=true;
 try{
  // No confiar en el contador local: confirmar en Supabase los equipos
  // del campeonato seleccionado y generar los partidos con esos IDs reales.
  const teamRows=db.teams.map(t=>({id:t.id,tournament_id:cloudTournamentId,name:t.name,logo_url:t.logo||null,contact_name:t.delegate||null,is_approved:true}));
  if(teamRows.length<2)throw new Error('La pantalla tiene menos de dos equipos cargados. Volvé a la pestaña Equipos.');
  const teamsSaved=await cloud.from('teams').upsert(teamRows,{onConflict:'id'});
  if(teamsSaved.error)throw new Error('No se pudieron guardar los equipos: '+teamsSaved.error.message);
  const verified=await cloud.from('teams').select('id,name').eq('tournament_id',cloudTournamentId).order('name');
  if(verified.error)throw new Error('No se pudieron verificar los equipos guardados: '+verified.error.message);
  const serverTeams=verified.data||[];
  if(serverTeams.length<2)throw new Error('Supabase solo encuentra '+serverTeams.length+' equipo(s) en este campeonato. No se creó el fixture. Volvé a Equipos y comprobá que los dos estén guardados en el campeonato seleccionado.');
  const serverIds=new Set(serverTeams.map(t=>t.id));
  const localIds=new Set(db.teams.map(t=>t.id));
  if(serverTeams.some(t=>!localIds.has(t.id)))throw new Error('Los equipos del servidor no coinciden con los que muestra esta pantalla. Recargá la página y volvé a comprobar la pestaña Equipos.');
  // La generación usa únicamente los IDs confirmados por la base de datos.
  let rotation=serverTeams.map(t=>t.id);
  if(rotation.length%2)rotation.push(null);
  const teamCount=rotation.length;
  let matches=[];
  for(let round=0;round<teamCount-1;round++){
   for(let i=0;i<teamCount/2;i++){
    const a=rotation[i],b=rotation[teamCount-1-i];
    if(a&&b)matches.push({id:crypto.randomUUID(),round:round+1,home:round%2?b:a,away:round%2?a:b,date:'',time:'',status:'programado',hg:'',ag:'',note:'',referee:''});
   }
   rotation=[rotation[0],rotation[teamCount-1],...rotation.slice(1,teamCount-1)];
  }
  if(Number(db.rounds)===2){
   const first=[...matches];
   matches.push(...first.map(m=>({...m,id:crypto.randomUUID(),round:m.round+teamCount-1,home:m.away,away:m.home})));
  }
  const rows=matches.map(m=>({id:m.id,tournament_id:cloudTournamentId,home_team_id:m.home,away_team_id:m.away,match_date:null,match_time:null,venue:null,round_number:m.round,home_score:null,away_score:null,status:'scheduled',referee_name:null}));
  const saved=await cloud.from('matches').insert(rows);
  if(saved.error)throw new Error('Los equipos están confirmados, pero Supabase rechazó el fixture: '+saved.error.message);
  await loadCloudData();
  if(!cloudReady)throw new Error('El fixture se guardó, pero no se pudo actualizar la pantalla. Recargá para verificarlo antes de volver a generarlo.');
  view='fixture';
  render();
  toast('Fixture guardado correctamente: '+matches.length+' partidos');
 }catch(err){
  console.error('[La Gambeta / fixture]',err);
  toast(err?.message||'No se pudo guardar el fixture. Revisá la conexión e intentá nuevamente.');
 }finally{
  if(button)button.disabled=false;
 }
}
async function handleAction(b){let a=b.dataset.act,id=b.dataset.id;
 if(a==='add-referee')refereeForm();if(a==='edit-referee')refereeForm(db.referees.find(r=>r.id===id));if(a==='delete-referee')deleteReferee(id);
 if(a==='add-team')teamForm();if(a==='edit-team')teamForm(db.teams.find(t=>t.id===id));if(a==='delete-team'){let t=db.teams.find(x=>x.id===id);if(t&&confirm('¿Quitar '+t.name+'? Se eliminarán también sus partidos y estadísticas.')){b.disabled=true;try{
  if(!cloudReady||!cloudTournamentId||!isAdmin())throw new Error('Esperá a que sincronice el campeonato e intentá nuevamente.');
  const matchesResult=await cloud.from('matches').select('id').eq('tournament_id',cloudTournamentId).or('home_team_id.eq.'+id+',away_team_id.eq.'+id);
  if(matchesResult.error)throw matchesResult.error;
  const matchIds=(matchesResult.data||[]).map(m=>m.id);
  const remove=async(table,query)=>{const result=await query;if(result.error)throw result.error;};
  await remove('match_cards',cloud.from('match_cards').delete().eq('team_id',id));
  if(matchIds.length)await remove('match_cards',cloud.from('match_cards').delete().in('match_id',matchIds));
  await remove('matches',cloud.from('matches').delete().eq('tournament_id',cloudTournamentId).or('home_team_id.eq.'+id+',away_team_id.eq.'+id));
  await remove('scorers',cloud.from('scorers').delete().eq('tournament_id',cloudTournamentId).eq('team_id',id));
  await remove('fair_play',cloud.from('fair_play').delete().eq('tournament_id',cloudTournamentId).eq('team_id',id));
  await remove('disciplinary_sanctions',cloud.from('disciplinary_sanctions').delete().eq('tournament_id',cloudTournamentId).eq('team_id',id));
  await remove('players',cloud.from('players').delete().eq('team_id',id));
  await remove('teams',cloud.from('teams').delete().eq('tournament_id',cloudTournamentId).eq('id',id));
  db.teams=db.teams.filter(x=>x.id!==id);db.matches=db.matches.filter(x=>x.home!==id&&x.away!==id);db.scorers=db.scorers.filter(x=>x.teamId!==id);db.fair=db.fair.filter(x=>x.teamId!==id);db.matchCards=(db.matchCards||[]).filter(x=>x.teamId!==id&&!matchIds.includes(x.matchId));db.sanctions=(db.sanctions||[]).filter(x=>x.teamId!==id);db.delegates=db.delegates.filter(x=>x.teamId!==id);save();toast('Equipo y sus datos asociados eliminados');
 }catch(err){console.error('[La Gambeta / eliminar equipo]',err);toast('No se pudo eliminar: '+(err.message||'revisá la conexión'));b.disabled=false;}}}
 if(a==='generate')generateFixture(b);if(a==='add-match')matchForm();if(a==='edit-match')matchForm(db.matches.find(m=>m.id===id));
 if(a==='match-cards')matchCardsForm(db.matches.find(m=>m.id===id));
 if(a==='add-scorer')scorerForm();if(a==='edit-scorer')scorerForm(db.scorers.find(s=>s.id===id));
 if(a==='add-fair')fairForm();if(a==='add-sanction')sanctionForm();if(a==='delegates')delegateForm();
}
$('#tabs').addEventListener('click',e=>{let b=e.target.closest('[data-view]');if(b){view=b.dataset.view;render();}});
document.addEventListener('submit',e=>{if(e.target?.id==='news-publish-form'){e.preventDefault();const button=e.target.querySelector('button[type="submit"]');if(button)handleNewsPublish(button);}});
document.addEventListener('click',e=>{const opener=e.target.closest('[data-news-open]');if(opener){e.preventDefault();window.openNewsPublishDialog();}},true);
document.addEventListener('click',e=>{let sv=e.target.closest('[data-sanction-serve]');if(sv){serveSanction(sv.dataset.sanctionServe);return;}let sd=e.target.closest('[data-sanction-delete]');if(sd){deleteSanction(sd.dataset.sanctionDelete);return;}let h=e.target.closest('[data-history]');if(h){teamDisciplineHistory(h.dataset.history);return;}let b=e.target.closest('[data-act]');if(b){if(!isAdmin()){toast('Solo el organizador puede modificar datos');return;}handleAction(b);}let v=e.target.closest('[data-view]');if(v&&!v.classList.contains('tab')){view=v.dataset.view;render();}if(e.target.matches('[data-close]'))e.target.closest('dialog').close();});
// El acceso local de demostración fue retirado: el ingreso se gestiona exclusivamente con Supabase.
$('#logout').onclick=()=>{db.session=null;save();toast('Sesión cerrada');};
$('#edit-form').onsubmit=async e=>{e.preventDefault();try{await editAction?.();if(keepEditOpen){keepEditOpen=false;matchCardsForm(matchCardsMatch);toast('Tarjeta guardada. Podés cargar otra.');}else{$('#edit-dialog').close();toast('Cambios guardados');}}catch(err){keepEditOpen=false;toast(err.message||'No se pudo guardar');}};
render();
initMarketingAnalytics();

if('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js').catch(()=>{});



// ===== Conexión compartida con Supabase =====
const SB_URL='https://yhhdcqiqhpyqyknmribf.supabase.co';
const SB_KEY='sb_publishable__tLIKlewti_fWCezGXIP0A_u1vb5TJV';
const cloud=window.supabase?.createClient ? window.supabase.createClient(SB_URL,SB_KEY) : null;
let cloudReady=false, cloudBusy=false, cloudSavePending=false, cloudSaveRunning=false, cloudLoadToken=0, cloudTournamentId=null, cloudLoadedTournamentId=null;
function cloudError(err,where){console.error('[La Gambeta / Supabase]',where,err);toast('No se pudo sincronizar: '+(err?.message||'revisá la conexión'));}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function retryableCloudError(err){
 const status=Number(err?.status||err?.statusCode||0);
 if([408,425,429].includes(status)||status>=500)return true;
 const message=String(err?.message||err||'').toLowerCase();
 return err instanceof TypeError||/fetch failed|network|connection|timeout|timed out|temporar|load failed|failed to fetch|aborted/.test(message);
}
async function cloudRequest(makeRequest,label,attempts=3){
 let lastError;
 for(let attempt=0;attempt<attempts;attempt++){
  try{const result=await makeRequest();if(result?.error)throw result.error;return result;}
  catch(err){lastError=err;if(attempt===attempts-1||!retryableCloudError(err))break;console.warn('[La Gambeta] Reintentando '+label+' ('+(attempt+1)+'/'+(attempts-1)+')',err);await wait(350*Math.pow(2,attempt));}
 }
 throw lastError||new Error('No se pudo completar '+label);
}
function toStatus(s){return ({jugado:'played',programado:'scheduled',postergado:'postponed',suspendido:'suspended'})[s]||'scheduled';}
function fromStatus(s){return ({played:'jugado',scheduled:'programado',postponed:'postergado',suspended:'suspendido'})[s]||'programado';}
function stableUuid(value){let h1=0x811c9dc5,h2=0x01000193;for(let i=0;i<value.length;i++){h1=Math.imul(h1^value.charCodeAt(i),0x01000193);h2=Math.imul(h2+value.charCodeAt(i),0x85ebca6b);}const hex=(h1>>>0).toString(16).padStart(8,'0')+(h2>>>0).toString(16).padStart(8,'0')+(Math.imul(h1^h2,0xc2b2ae35)>>>0).toString(16).padStart(8,'0')+(Math.imul(h2^h1,0x27d4eb2f)>>>0).toString(16).padStart(8,'0');return hex.slice(0,8)+'-'+hex.slice(8,12)+'-4'+hex.slice(13,16)+'-a'+hex.slice(17,20)+'-'+hex.slice(20,32);}
function installTournamentPicker(){
 const actions=$('.top-actions');if(!actions||$('#create-tournament'))return;
 const create=document.createElement('button');create.id='create-tournament';create.type='button';create.textContent='+ Categoría';create.className='btn btn-gold';create.style.cssText='padding:8px 10px;font-size:11px;white-space:nowrap;display:'+(isAdmin()?'inline-flex':'none');
 create.addEventListener('click',async()=>{
  if(!isAdmin()){toast('Ingresá con el usuario organizador');return;}
  const name=prompt('Nombre de la categoría (por ejemplo: Masculino +30):');
  if(!name||!name.trim())return;
  create.disabled=true;
  try{
   const r=await cloud.from('tournaments').insert({name:name.trim(),is_published:true}).select('id,name,is_published').single();
   if(r.error)throw r.error;
   cloudTournaments.push(r.data);cloudTournamentId=r.data.id;renderCategoryTabs();await loadCloudData();toast('Categoría creada y disponible para el público.');
  }catch(err){console.error(err);toast('No se pudo crear: '+(err.message||'revisá permisos de Supabase'));}
  finally{create.disabled=false;}
 });
 actions.insertBefore(create,actions.firstChild);nav();
}
async function loadCloudData(){
 if(!cloudTournamentId)return;
 const loadToken=++cloudLoadToken;
 const loadingTournamentId=cloudTournamentId;
 cloudBusy=true;
 cloudReady=false;
 // Nunca mostrar datos de otro campeonato mientras se consulta el seleccionado.
 if(cloudLoadedTournamentId!==loadingTournamentId){
  cloudLoadedTournamentId=loadingTournamentId;
  db.teams=[];db.matches=[];db.scorers=[];db.fair=[];db.matchCards=[];db.sanctions=[];
  render();
 }
 try{
  // Consultar equipos y fixture de forma independiente: un error en partidos
  // no debe ocultar los equipos que sí llegaron correctamente.
  const [teamResult,matchResult]=await Promise.allSettled([
   cloudRequest(()=>cloud.from('teams').select('id,tournament_id,name,logo_url,crest_url,contact_name,is_approved').eq('tournament_id',loadingTournamentId).order('name'),'los equipos'),
   cloudRequest(()=>cloud.from('matches').select('id,tournament_id,home_team_id,away_team_id,match_date,match_time,venue,round_number,home_score,away_score,referee_name,status').eq('tournament_id',loadingTournamentId).order('round_number'),'el fixture')
  ]);
  if(loadToken!==cloudLoadToken||loadingTournamentId!==cloudTournamentId)return;
  if(teamResult.status!=='fulfilled')throw new Error('No se pudieron cargar los equipos: '+(teamResult.reason?.message||'error de conexión'));
  const tr=teamResult.value;
  const ids=(tr.data||[]).map(t=>t.id);
  let players=[];
  if(ids.length){
   try{const pr=await cloudRequest(()=>cloud.from('players').select('id,first_name,last_name,team_id').in('team_id',ids),'los planteles');players=pr.data||[];}
   catch(playerError){console.warn('[La Gambeta] No se pudieron cargar los planteles; se muestran igualmente los equipos.',playerError);}
  }
  // No filtrar por is_approved: los equipos los administra directamente
  // el organizador y el estado de aprobación no forma parte del flujo.
  db.teams=(tr.data||[]).map(t=>({id:t.id,name:t.name,logo:t.logo_url||t.crest_url||'',delegate:t.contact_name||'',players:players.filter(p=>p.team_id===t.id).map(p=>[p.first_name,p.last_name].filter(Boolean).join(' '))}));
  if(matchResult.status==='fulfilled'){
   db.matches=(matchResult.value.data||[]).map(m=>({id:m.id,round:m.round_number||1,home:m.home_team_id,away:m.away_team_id,date:m.match_date||'',time:m.match_time||'',status:fromStatus(m.status),referee:m.referee_name||'',hg:m.home_score??'',ag:m.away_score??'',note:m.venue||''}));
  }else{
   db.matches=[];
   render();
   throw new Error('Los equipos se cargaron, pero no se pudo cargar el fixture: '+(matchResult.reason?.message||'error de conexión'));
  }
  cloudReady=true;
  render();

  // Los módulos auxiliares no deben impedir que equipos y fixture aparezcan.
  const optional=await Promise.allSettled([
   cloudRequest(()=>cloud.from('scorers').select('id,tournament_id,team_id,player_name,goals,photo_data').eq('tournament_id',loadingTournamentId),'los goleadores'),
   cloudRequest(()=>cloud.from('fair_play').select('id,tournament_id,team_id,yellow_cards,red_cards').eq('tournament_id',loadingTournamentId),'Fair Play'),
   cloudRequest(()=>cloud.from('match_cards').select('id,tournament_id,match_id,team_id,player_name,card_type').eq('tournament_id',loadingTournamentId),'las actas'),
   cloudRequest(()=>cloud.from('disciplinary_sanctions').select('id,tournament_id,team_id,player_name,reason,total_dates,served_dates').eq('tournament_id',loadingTournamentId),'las sanciones'),
   cloudRequest(()=>cloud.from('referees').select('id,full_name,photo_data').order('full_name'),'los árbitros')
  ]);
  if(loadToken!==cloudLoadToken||loadingTournamentId!==cloudTournamentId)return;
  const optionalData=optional.map((item,index)=>{
   if(item.status!=='fulfilled'){console.warn('[La Gambeta] Falló la consulta auxiliar '+index,item.reason);return null;}
   if(item.value.error){console.warn('[La Gambeta] Falló la consulta auxiliar '+index,item.value.error);return null;}
   return item.value.data||[];
  });
  if(optionalData[0])db.scorers=optionalData[0].map(s=>({id:s.id,teamId:s.team_id,name:s.player_name,goals:s.goals,photo:s.photo_data||''}));
  if(optionalData[1])db.fair=optionalData[1].map(f=>({id:f.id,teamId:f.team_id,yellow:f.yellow_cards,red:f.red_cards}));
  if(optionalData[2])db.matchCards=optionalData[2].map(c=>({id:c.id,matchId:c.match_id,teamId:c.team_id,playerName:c.player_name,cardType:c.card_type}));
  if(optionalData[3])db.sanctions=optionalData[3].map(s=>({id:s.id,teamId:s.team_id,playerName:s.player_name,reason:s.reason||'',totalDates:Number(s.total_dates)||1,servedDates:Number(s.served_dates)||0}));
  if(optionalData[4])db.referees=optionalData[4].map(r=>({id:r.id,name:r.full_name,photo:r.photo_data||''}));
  localStorage.setItem(KEY,JSON.stringify(db));
  render();
 }catch(err){if(loadToken===cloudLoadToken){cloudReady=false;cloudError(err,'lectura');}}
 finally{
  if(loadToken===cloudLoadToken){
   cloudBusy=false;
   // Si se guardó algo mientras se cargaba, ejecutar el guardado pendiente.
   if(cloudSavePending&&cloudReady)saveCloudData();
  }
 }
}
async function saveCloudData(){
 if(!cloudTournamentId||!isAdmin())return;
 cloudSavePending=true;
 if(!cloudReady||cloudBusy||cloudSaveRunning)return;
 cloudSaveRunning=true;
 try{
  while(cloudSavePending&&cloudReady&&!cloudBusy&&isAdmin()){
   cloudSavePending=false;
   const tournamentId=cloudTournamentId;
   // Una foto coherente evita mezclar datos si se cambia de campeonato durante el guardado.
   const snapshot=JSON.parse(JSON.stringify(db));
   const teamRows=snapshot.teams.map(t=>({id:t.id,tournament_id:tournamentId,name:t.name,logo_url:t.logo||null,contact_name:t.delegate||null,is_approved:true}));
   if(teamRows.length)await cloudRequest(()=>cloud.from('teams').upsert(teamRows,{onConflict:'id'}),'el guardado de equipos');
   const playerRows=[];
   for(const t of snapshot.teams){for(const name of (t.players||[])){const bits=String(name).trim().split(/\s+/);if(!bits[0])continue;playerRows.push({id:stableUuid(t.id+'|'+name.toLowerCase()),team_id:t.id,first_name:bits.shift(),last_name:bits.join(' ')});}}
   if(playerRows.length)await cloudRequest(()=>cloud.from('players').upsert(playerRows,{onConflict:'id'}),'el guardado de planteles');
   const matchRows=snapshot.matches.map(m=>({id:m.id,tournament_id:tournamentId,home_team_id:m.home,away_team_id:m.away,match_date:m.date||null,match_time:m.time||null,venue:m.note||null,round_number:m.round||1,home_score:m.status==='jugado'?Number(m.hg):null,away_score:m.status==='jugado'?Number(m.ag):null,status:toStatus(m.status),referee_name:m.referee||null}));
   if(matchRows.length)await cloudRequest(()=>cloud.from('matches').upsert(matchRows,{onConflict:'id'}),'el guardado del fixture');
   const scorerRows=snapshot.scorers.map(s=>({id:s.id,tournament_id:tournamentId,team_id:s.teamId,player_name:s.name,goals:Number(s.goals)||0,photo_data:s.photo||null}));
   if(scorerRows.length)await cloudRequest(()=>cloud.from('scorers').upsert(scorerRows,{onConflict:'id'}),'el guardado de goleadores');
   const fairRows=snapshot.fair.map(f=>({id:f.id,tournament_id:tournamentId,team_id:f.teamId,yellow_cards:Number(f.yellow)||0,red_cards:Number(f.red)||0}));
   if(fairRows.length)await cloudRequest(()=>cloud.from('fair_play').upsert(fairRows,{onConflict:'id'}),'el guardado de Fair Play');
   if(tournamentId!==cloudTournamentId)cloudSavePending=true;
  }
 }catch(err){cloudError(err,'guardado');}
 finally{
  cloudSaveRunning=false;
  if(cloudSavePending&&!cloudBusy&&cloudReady)saveCloudData();
 }
}
save= function(){localStorage.setItem(KEY,JSON.stringify(db));render();saveCloudData();};
async function startCloudApp(){
 if(!cloud){toast('No se pudo cargar el servicio de acceso. Revisá la conexión e intentá nuevamente.');console.error('Supabase JS no está disponible en window.supabase');return;}
 try{
  installTournamentPicker();
  // Primero identificar al usuario: las políticas RLS permiten al organizador
  // ver torneos privados, por eso consultar torneos antes del perfil deja el selector vacío.
  const {data:{session}}=await cloud.auth.getSession();
  if(session){
   try{await applyCloudUser(session.user);}
   catch(authErr){db.session=null;console.info('[La Gambeta] Sesión sin permisos de organizador; se continúa en modo público.');}
  }
  await loadMarketingSettings();
  const t=await cloudRequest(()=>cloud.from('tournaments').select('id,name,is_published').order('name'),'la lista de campeonatos');
  cloudTournaments=t.data||[];
  cloudTournamentId=(await ensureDefaultTournament(cloudTournaments))?.id||null;
  renderCategoryTabs();
  if(!cloudTournaments.length){
   if(isAdmin())toast('Todavía no hay campeonatos. Usá + Torneo para crear el primero.');
   else toast('No hay campeonatos publicados o visibles para esta cuenta.');
   return;
  }
   await loadCloudData();
 }catch(err){cloudError(err,'inicio');}
}
async function applyCloudUser(user){
 const p=await cloud.from('profiles').select('id,role,is_active').eq('id',user.id).maybeSingle();
 if(p.error)throw p.error;
 if(!p.data||p.data.is_active===false||!['owner','admin'].includes(p.data.role)){
  await cloud.auth.signOut();
  db.session=null;
  throw new Error('Este acceso es exclusivo del organizador. El torneo se puede consultar sin ingresar.');
 }
 db.session={role:'admin'};
 nav();
}
$('#login-open').onclick=()=>{$('#login-title').textContent='Ingresar';$('#setup-note').classList.add('hidden');$('#login-form').noValidate=true;$('#login-user').type='text';$('#login-user').inputMode='email';$('#login-user').placeholder='Tu correo electrónico';$('#login-submit').textContent='Ingresar';$('#login-dialog').showModal();};
$('#login-form').onsubmit=async e=>{
 e.preventDefault();
 const email=$('#login-user').value.trim(),password=$('#login-pass').value;
 const errorBox=$('#login-error'),submit=$('#login-submit');
 errorBox.textContent='';
 errorBox.style.cssText='display:block;min-height:22px;margin:12px 0;color:#ffb0a8;font-size:14px;font-weight:700;line-height:1.45';
 if(!email||!password){errorBox.textContent='Ingresá tu correo y contraseña.';return;}
 const originalLabel=submit.textContent;
 submit.disabled=true;submit.textContent='Ingresando...';
 try{
  if(!cloud?.auth)throw new Error('El servicio de acceso no terminó de cargar. Recargá la página e intentá nuevamente.');
  errorBox.textContent='Conectando con el servidor…';
  let timeoutId;
  const r=await Promise.race([
   cloud.auth.signInWithPassword({email,password}),
   new Promise((_,reject)=>{timeoutId=setTimeout(()=>reject(new Error('La conexión con el servidor está tardando demasiado. Revisá tu conexión e intentá otra vez.')),15000);})
  ]).finally(()=>clearTimeout(timeoutId));
  if(r.error)throw r.error;
  if(!r.data?.user)throw new Error('Supabase no devolvió un usuario. Volvé a intentarlo.');
  await applyCloudUser(r.data.user);
  await loadMarketingSettings();
  // Volver a consultar los campeonatos ya autenticados: el organizador puede
  // tener torneos privados que no eran visibles antes de iniciar sesión.
  const tournamentsResult=await cloudRequest(()=>cloud.from('tournaments').select('id,name,is_published').order('name'),'la lista de campeonatos');
  cloudTournaments=tournamentsResult.data||[];
  cloudTournamentId=(await ensureDefaultTournament(cloudTournaments))?.id||null;
  $('#login-dialog').close();
  if(cloudTournamentId)await loadCloudData();
  render();
  toast('Sesión iniciada correctamente');
 }catch(err){
  console.error('[La Gambeta / ingreso]',err);
  const message=err?.message||err?.error_description||'No se pudo iniciar sesión. Revisá la conexión y los datos ingresados.';
  errorBox.textContent='No se pudo ingresar: '+message;
  toast('Error al ingresar. Leé el mensaje en la ventana.');
 }finally{
  submit.disabled=false;submit.textContent=originalLabel;
 }
};
$('#logout').onclick=async()=>{await cloud.auth.signOut();db.session=null;nav();render();toast('Sesión cerrada');};
render(); // Pintar la interfaz local inmediatamente, sin esperar a Supabase.
startCloudApp();