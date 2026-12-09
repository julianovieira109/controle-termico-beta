"use strict";
(function(){
 const cards=[...document.querySelectorAll("[data-dp360-target]")];
 const nav=document.querySelector(".sidebar-nav-main");
 if(!nav||!cards.length)return;
 const buttonFor=target=>[...nav.querySelectorAll(".nav-btn")].find(b=>b.dataset.view===target);
 function allowed(card){
   const btn=buttonFor(card.dataset.dp360Target);
   if(!btn||btn.hidden||btn.style.display==="none")return false;
   if((card.dataset.dp360Novice||card.dataset.dp360History)&&currentUser?.isMasterAdmin!==true)return false;
   return !!currentUser;
 }
 function sync(){
   cards.forEach(card=>card.hidden=!allowed(card));
   const headings=[...nav.querySelectorAll(".dp360-nav-group")];
   headings.forEach(h=>{let item=h.nextElementSibling,visible=false;while(item&&!item.classList.contains("dp360-nav-group")){if(item.matches(".nav-btn")&&!item.hidden&&item.style.display!=="none")visible=true;item=item.nextElementSibling;}h.hidden=!visible;});
 }
 cards.forEach(card=>card.addEventListener("click",()=>{
   if(!allowed(card))return;
   const btn=buttonFor(card.dataset.dp360Target);btn.click();
   if(card.dataset.dp360Novice||card.dataset.dp360History){
     const view=document.querySelector('[data-live="view"]');
     const details=view?.closest("details");
     if(details){details.open=true;if(card.dataset.dp360Novice){view.value="novice";view.dispatchEvent(new Event("change"));}details.scrollIntoView({block:"start",behavior:"smooth"});}
   }
 }));
 window.addEventListener("controle:app-ready",sync);
 new MutationObserver(sync).observe(nav,{subtree:true,attributes:true,attributeFilter:["style"]});
 sync();
})();
