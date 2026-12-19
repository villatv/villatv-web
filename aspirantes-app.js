'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const safeUrl=s=>{try{const u=new URL(s,location.href);return ['http:','https:'].includes(u.protocol)?u.href:''}catch{return ''}};
const link=(url,label,cls='')=>url?'<a class="'+cls+'" href="'+esc(safeUrl(url))+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>':'';
function eligible(c,sex,year,season,all){
 if(c.estado!=='Abierto' && (!all||c.estado!=='Por confirmar'))return null;
 let uncertain=c.estado!=='Abierto';
 if(sex){const expected=sex==='Mujer'?'Femenina':'Masculina';if(c.rama==='Sin confirmar')uncertain=true;else if(c.rama!==expected&&c.rama!=='Mixta')return null;}
 if(year){
  if(c.categoria==='Escuelita'){
    const age=season-year;if(c.edad_min!=null&&age<c.edad_min)return null;if(c.edad_max!=null&&age>c.edad_max)return null;
    if(c.edad_min==null||c.edad_max==null||!c.edades_verificadas)uncertain=true;
  }else if(c.desde!=null&&c.hasta!=null){
    if(year<c.desde||year>c.hasta)return null;if(!c.edades_verificadas)uncertain=true;
  }else uncertain=true;
 }
 return {c,uncertain};
}
function renderCard(club,matches,sex){
 const ab=matches.some(x=>!x.uncertain);
 const initials=club.nombre.split(/\s+/).map(x=>x[0]).slice(0,3).join('');
 const logo=club.escudo&&safeUrl(club.escudo)?'<img class="crest" src="'+esc(safeUrl(club.escudo))+'" alt="">':'<span class="crest">'+esc(initials)+'</span>';
 const tel=sex==='Mujer'?(club.whatsapp_femenino||club.whatsapp):club.whatsapp;
 const wa=n=>n?'https://wa.me/'+n+'?text='+encodeURIComponent('Hola, vi la guía de formativas de VillaTV y quería consultar por el llamado a aspirantes de '+club.nombre+'.'):'';
 const map=club.direccion?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([club.direccion,club.barrio,club.departamento,'Uruguay'].filter(Boolean).join(', ')):'';
 const list=matches.map(({c,uncertain})=>'<div class="catrow"><strong>'+esc(c.categoria==='General'?'Convocatoria general':c.categoria)+'</strong><small>'+esc(c.rama)+'</small><span class="badge '+(uncertain?'pending':'ok')+'">'+esc(c.estado!=='Abierto'?'Llamado por confirmar':uncertain?'Elegibilidad a consultar':'Abierto')+'</span></div>').join('');
 const full=matches.map(({c})=>'<div class="detail"><strong>'+esc(c.categoria)+'</strong>'+((c.desde!=null&&c.hasta!=null)?'<p>Generaciones '+c.desde+'–'+c.hasta+(c.edades_verificadas?'':' (orientativas)')+'</p>':'')+(c.edad_min!=null?'<p>Desde '+c.edad_min+' años'+(c.edad_max?' hasta '+c.edad_max:'; edad máxima a consultar')+'</p>':'')+(c.horarios?'<p>'+esc(c.horarios)+'</p>':'')+(c.nota?'<p>'+esc(c.nota)+'</p>':'')+'<div class="links">'+link(wa(c.whatsapp1),'WhatsApp 1')+link(wa(c.whatsapp2),'WhatsApp 2')+link(c.publicacion,'Publicación')+link(c.formulario,'Formulario')+'</div></div>').join('');
 return '<article class="card"><div class="head">'+logo+'<div><h3>'+esc(club.nombre)+'</h3><div class="location">'+esc([club.barrio,club.direccion].filter(Boolean).join(' · '))+'</div></div></div><div class="cats">'+list+'</div><details><summary>Ver detalles</summary>'+full+'</details><div class="cta">'+link(wa(tel),'WhatsApp')+link(map,'Cómo llegar','muted')+link(club.instagram,'Instagram','muted')+link(club.web,'Web / formulario','muted')+'</div></article>';
}
if(typeof document!=='undefined') fetch('aspirantes-datos.json').then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(data=>{
  const season=data.temporada;for(let y=season-4;y>=season-21;y--){const o=document.createElement('option');o.value=y;o.textContent=y;$('anio').append(o)}
  const q=new URLSearchParams(location.search);
  for(const id of ['sexo','anio','club','estado'])if(q.get(id))$(id).value=q.get(id);
  $('published').textContent='Datos generados: '+data.generado;
  function render(){
   const sex=$('sexo').value,year=Number($('anio').value),query=norm($('club').value),all=$('estado').value==='todos';
   let found=data.clubes.filter(x=>norm(x.nombre+' '+(x.barrio||'')+' '+(x.departamento||'')+' '+x.id).includes(query)).map(club=>({club,matches:club.categorias.map(c=>eligible(c,sex,year,season,all)).filter(Boolean)})).filter(x=>x.matches.length);
   found.sort((a,b)=>a.club.nombre.localeCompare(b.club.nombre,'es'));
   const exact=found.filter(x=>x.matches.some(v=>!v.uncertain)),pending=found.filter(x=>!x.matches.some(v=>!v.uncertain));
   const group=(title,rows)=>rows.length?'<section class="result-group"><h2>'+title+' ('+rows.length+')</h2><div class="grid">'+rows.map(x=>renderCard(x.club,x.matches,sex)).join('')+'</div></section>':'';
   $('count').textContent=found.length+' clubes encontrados';
   $('results').innerHTML=group('Coincidencias confirmadas',exact)+group('Opciones a consultar',pending)||'<p class="empty">No hay coincidencias con estos filtros. Probá incluir llamados pendientes o consultar directamente a un club.</p>';
   const p=new URLSearchParams();for(const id of ['sexo','anio','club','estado'])if($(id).value&&$(id).value!=='abiertos')p.set(id,$(id).value);
   history.replaceState(null,'',location.pathname+(p.size?'?'+p.toString():''));
  }
  for(const id of ['sexo','anio','club','estado'])$(id).addEventListener('input',render);
  $('limpiar').addEventListener('click',()=>{$('sexo').value='';$('anio').value='';$('club').value='';$('estado').value='abiertos';render()});
  render();
}).catch(()=>{$('count').textContent='No se pudieron cargar los datos.';$('results').textContent='Abrí la página desde el servidor web (no directamente desde el archivo).'});
if(typeof module!=='undefined')module.exports={eligible};
