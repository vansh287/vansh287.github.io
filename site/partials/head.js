/* set the theme before first paint so there is no flash */
document.documentElement.classList.add('js');
/* phones colour their own bar from this tag, so a theme chosen by hand has to reach it too */
window.setBar=function(t){document.querySelectorAll('meta[name=theme-color]').forEach(function(m){m.content=t==='dark'?'#14151a':'#fbfaf7';});};
(function(){try{var t=localStorage.getItem('theme');
if(t==='dark'||t==='light'){document.documentElement.setAttribute('data-theme',t);window.setBar(t);}}catch(e){}})();