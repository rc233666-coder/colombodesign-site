/* Colombo Design: WhatsApp, consentimento (LGPD) e medição. Compartilhado por todas as páginas. */
(function(){
  var numero = "5551998974961";
  var msgs = {
    geral: "Olá! Vim pelo site da Colombo Design e quero um site profissional para o meu negócio. Pode me contar como funciona?",
    landing: "Olá! Tenho interesse em uma landing page de vendas. Pode me passar um orçamento?",
    institucional: "Olá! Quero um site institucional para minha empresa. Pode me passar um orçamento?",
    profissional: "Olá! Sou profissional liberal e quero uma página profissional. Pode me passar um orçamento?",
    redesenho: "Olá! Já tenho um site e quero renovar o visual. Pode me ajudar?",
    blog: "Olá! Li um artigo no blog da Colombo Design e quero um site profissional para o meu negócio. Pode me ajudar?"
  };
  document.querySelectorAll("[data-wa]").forEach(function(a){
    var m = msgs[a.getAttribute("data-wa")] || msgs.geral;
    a.href = "https://wa.me/" + numero + "?text=" + encodeURIComponent(m);
    a.target = "_blank"; a.rel = "noopener";
  });
  var y = document.getElementById("ano"); if (y) y.textContent = new Date().getFullYear();
  // Consentimento (LGPD) e medição. Cole os IDs abaixo para ativar; sem ID, nada é carregado.
  var TRACK = { ga4: "G-9EF893T5YH", metaPixel: "" };
  var KEY = "cd-consent";
  function getC(){ try { return localStorage.getItem(KEY); } catch(e){ return null; } }
  function setC(v){ try { localStorage.setItem(KEY, v); } catch(e){} }
  function loadTrackers(){
    if (TRACK.ga4) {
      var s = document.createElement("script"); s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + TRACK.ga4; document.head.appendChild(s);
      window.dataLayer = window.dataLayer || [];
      window.gtag = function(){ window.dataLayer.push(arguments); };
      gtag("js", new Date()); gtag("config", TRACK.ga4);
    }
    if (TRACK.metaPixel) {
      !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");
      fbq("init", TRACK.metaPixel); fbq("track", "PageView");
    }
  }
  var box = document.getElementById("cookie");
  function show(){ if (box) box.hidden = false; }
  function hide(){ if (box) box.hidden = true; }
  var c = getC();
  if (c === "yes") loadTrackers();
  if (!c || location.hash === "#cookies") show();
  var yes = document.getElementById("cookie-yes"), no = document.getElementById("cookie-no"), pr = document.getElementById("cookie-prefs");
  if (yes) yes.addEventListener("click", function(){ setC("yes"); hide(); loadTrackers(); });
  if (no) no.addEventListener("click", function(){ setC("no"); hide(); });
  if (pr) pr.addEventListener("click", show);
  document.querySelectorAll("[data-wa]").forEach(function(a){
    a.addEventListener("click", function(){
      if (getC() !== "yes") return;
      if (window.gtag) gtag("event", "whatsapp_click", { origem: a.getAttribute("data-wa") });
      if (window.fbq) fbq("track", "Contact");
    });
  });
  // Menu do celular: fecha ao escolher um item, tocar fora ou apertar Esc.
  var mn = document.querySelector(".mnav");
  if (mn) {
    document.addEventListener("click", function(e){ if (mn.open && (!mn.contains(e.target) || e.target.closest("nav a"))) mn.open = false; });
    document.addEventListener("keydown", function(e){ if (e.key === "Escape" && mn.open) { mn.open = false; mn.querySelector("summary").focus(); } });
  }
})();
