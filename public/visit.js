// Restaurant pin from the existing Waze destination. Visitor coordinates stay on-device.
const restaurantPin = [45.488026, -73.850387];
function distanceKm(lat, lon) {
  const rad = Math.PI / 180;
  const [a,b] = restaurantPin;
  const h = Math.sin((lat-a)*rad/2)**2 +
    Math.cos(a*rad)*Math.cos(lat*rad)*Math.sin((lon-b)*rad/2)**2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1,h)));
}

// Solar altitude at the restaurant, from the fractional year and equation of time.
// UTC avoids any dependence on the visitor's time zone or daylight saving.
function montrealLight(date) {
  const rad = Math.PI/180, [lat, lon] = restaurantPin;
  const day = (date.getTime()-Date.UTC(date.getUTCFullYear(),0,1))/86400000;
  const g = 2*Math.PI*(day-.5)/365.2425;
  const equation = 229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)
    -.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
  const decl = .006918-.399912*Math.cos(g)+.070257*Math.sin(g)
    -.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
  const angle = (date.getUTCHours()*15+date.getUTCMinutes()/4+equation/4+lon-180)*rad;
  const altitude = Math.asin(Math.sin(lat*rad)*Math.sin(decl)+Math.cos(lat*rad)*Math.cos(decl)*Math.cos(angle))/rad;
  return Math.max(0,Math.min(1,(altitude+7)/16));
}
function visitText(en,fr,ar) {
  return ({fr,ar})[document.documentElement.lang] || en;
}
function visitTime(value) {
  const hour = Math.floor(value/60), minute = String(value%60).padStart(2,"0");
  return visitText((hour%12||12)+":"+minute+(hour<12?" AM":" PM"),
    hour+" h"+(minute==="00"?"":" "+minute),
    new Intl.DateTimeFormat("ar-LB",{hour:"numeric",minute:"2-digit",timeZone:"UTC"}).format(new Date(value*60000)));
}
function initVisit() {
  const root = document.documentElement;
  function light() {
    const day = montrealLight(new Date());
    root.style.setProperty("--night", (1-day).toFixed(4));
    root.style.setProperty("--golden", (4*day*(1-day)).toFixed(4));
  }
  light();
  setInterval(light,60000);
  document.addEventListener("visibilitychange",light);
  const select = document.querySelector("#language");
  const button = document.querySelector("#distanceButton");
  const hint = document.querySelector("#distanceHint");
  let state="initial", km=0, reason="";
  function showDistance(){
    let label = visitText("How far to falafel?", "À quelle distance sont les falafels ?", "كم تبعد عن الفلافل؟");
    let note = visitText("Use my location", "Utiliser ma position", "استخدم موقعي");
    if(state==="waiting") {
      label=visitText("Finding you…","Localisation…","جارٍ تحديد موقعك…");
      note="";
    } else if(state==="ready") {
      const number = new Intl.NumberFormat(visitText("en-CA","fr-CA","ar-LB"),{maximumFractionDigits:km<10?1:0});
      const d = number.format(km);
      label=km<.1 ? visitText("You’re practically at the door!","Vous êtes à deux pas !","أنت على بُعد خطوات!") :
        visitText(d+" km to falafel. Worth the trip!", "À "+d+" km. Ça vaut le détour !", "على بُعد "+d+" كم. الفلافل بتستاهل!");
      note="";
    } else if(state==="error"){
      label=visitText("Try locating me again","Réessayer la localisation","حاول تحديد موقعي مجدداً");
      note=visitText("Location unavailable. Directions still work.","Position indisponible. L’itinéraire reste accessible.","تعذّر تحديد موقعك. يمكنك استخدام الاتجاهات.");
      if(reason==="context") note=visitText("Open the local server or HTTPS site in your browser.","Ouvrez le serveur local ou le site HTTPS dans votre navigateur.","افتح الموقع المحلي أو رابط HTTPS في المتصفح.");
      if(reason==="blocked") note=visitText("Location blocked. Check browser and device permissions.","Position bloquée. Vérifiez les autorisations du navigateur et de l’appareil.","الموقع محظور. تحقّق من أذونات المتصفح والجهاز.");
      if(reason==="timeout") note=visitText("Location timed out. Try again.","Délai dépassé. Réessayez.","انتهت مهلة تحديد الموقع. حاول مجدداً.");
      if(reason==="unavailable") note=visitText("No position found. Check device location services.","Position introuvable. Vérifiez le service de localisation.","تعذّر تحديد موقعك. تحقّق من خدمات الموقع.");
    }
    button.querySelector("span").textContent=label;
    button.disabled=state==="waiting";
    hint.textContent=note;
  }
  button.addEventListener("click",()=>{
    const fail=error=>{
      reason=({1:"blocked",2:"unavailable",3:"timeout"})[error?.code] || "";
      if(error?.name==="SecurityError") reason="blocked";
      if(error==="context") reason="context";
      state="error"; showDistance();
    };
    if(window.isSecureContext===false || !navigator.geolocation) return fail("context");
    state="waiting"; showDistance();
    try {
      navigator.geolocation.getCurrentPosition(({coords})=>{
        km=distanceKm(coords.latitude,coords.longitude);
        state="ready"; showDistance();
      },fail,{timeout:10000,maximumAge:60000,enableHighAccuracy:false});
    } catch (error) { fail(error); }
  });
  const dishes = {
    "Trio Falafel":["Trio falafel","وجبة فلافل","Sandwich aux falafels, tomate, persil, menthe, navet et tahini, avec frites et boisson.","ساندويش فلافل مع بندورة وبقدونس ونعنع ولفت وطحينة، مع بطاطا ومشروب."],
    "Foul":["Foul","فول","Fèves mijotées avec huile d’olive, citron, ail et épices.","فول مطهو على نار هادئة مع زيت الزيتون والليمون والثوم والبهارات."],
    "Hummus":["Houmous","حمص","Pois chiches, tahini, huile d’olive, citron, ail et sel.","حمص بالطحينة وزيت الزيتون والليمون والثوم والملح."],
    "Fatteh":["Fatté","فتّة","Pois chiches, pain grillé, yogourt, ail et amandes.","حمص وخبز محمّص ولبن وثوم ولوز."],
    "Fattouch":["Fattouche","فتّوش","Salade de légumes frais, pain grillé et sumac.","سلطة خضار طازجة مع خبز محمّص وسمّاق."],
    "Balila":["Balila","بليلة","Pois chiches à l’ail et à l’huile d’olive.","حمص حب مع الثوم وزيت الزيتون."],
    "Moussabaha":["Moussabaha","مسبّحة","Pois chiches entiers, houmous, ail et huile d’olive.","حمص حب وحمص مهروس وثوم وزيت زيتون."],
    "Kudsiyeh":["Koudsiyeh","قدسيّة","Fèves, tahini, ail, citron et huile d’olive.","فول وطحينة وثوم وليمون وزيت زيتون."],
    "Tabouleh":["Taboulé","تبّولة","Persil, tomates, oignon, boulgour, menthe, citron et huile d’olive.","بقدونس وبندورة وبصل وبرغل ونعنع وليمون وزيت زيتون."],
    "12 Falafels":["12 falafels","١٢ حبّة فلافل","12 falafels à base de pois chiches, de fèves et d’épices.","١٢ حبّة فلافل من الحمص والفول وبهارات الفلافل."],
    "Mixed plate":["Assiette mixte","صحن مشكّل","Houmous, fèves, ail, citron et huile d’olive.","حمص وفول وثوم وليمون وزيت زيتون."],
    "Falafel plate":["Assiette de falafels","صحن فلافل","7 falafels avec légumes et sauce tahini.","٧ حبّات فلافل مع خضار وصلصة الطحينة."],
    "Fries":["Frites","بطاطا مقلية","Pommes de terre frites.","بطاطا مقلية."]
  };
  const updates=[];
  function bind(selector,fr,ar,attr){
    const el=document.querySelector(selector);
    const node=attr ? el : [...el.childNodes].find(n=>n.nodeType===3 && n.textContent.trim());
    const original=attr?el.getAttribute(attr):node.textContent;
    updates.push(()=>{
      const value=visitText(original,fr,ar);
      if(attr) el.setAttribute(attr,value);
      else node.textContent=value;
    });
  }
  bind("#language","Langue","اللغة","aria-label");
  bind("#menuButton","Menu ","القائمة ");
  bind(".uber-link","Commander avec Uber Eats","اطلب عبر أوبر إيتس","aria-label");
  bind(".opening-label","En ce moment : ","الآن: ");
  bind(".show-hours","Voir tous les horaires","عرض كل الأوقات");
  bind(".hide-hours","Masquer les horaires","إخفاء الأوقات");
  bind(".reviews-title","Avis","آراء الزبائن");
  bind("#submitReview","Laisser un avis sur Google","اكتب تقييماً على Google");
  bind(".location-address strong","Itinéraire","الاتجاهات");
  bind("#directionsTitle","Itinéraire","الاتجاهات");
  bind(".visit-actions button","Itinéraire","الاتجاهات");
  bind(".visit-actions a","Appeler","اتصل بنا");
  bind(".visit-footer h2","Nous joindre","تواصل معنا");
  bind(".unwrap-roll span:last-child","Déroulez pour nous joindre ↓","افتح اللفّة للتواصل معنا ↓");
  bind("#foodCopyLink","Copier le lien","نسخ الرابط");
  bind("#foodShare","Partager ","مشاركة ");
  bind(".location-map","Carte de Falafel Abou Hanna","خريطة فلافل أبو حنّا","title");
  for(const [selector,fr,ar] of [
    [".food-gallery","Photos des plats","صور الأطباق"],
    ["#foodTrack","Photos des plats. Espace pour suspendre ou reprendre.","صور الأطباق. اضغط على المسافة للإيقاف أو المتابعة."],
    ["#openingCard","Heures d’ouverture","ساعات العمل"],
    [".reviews-container","Avis. Espace pour suspendre, flèches pour parcourir.","الآراء. استخدم المسافة للإيقاف والأسهم للتنقل."],
    [".location-card","Adresse du restaurant","موقع المطعم"],
    [".food-photo-close","Fermer la photo","إغلاق الصورة"],
    ["#foodPhotoPrev","Photo précédente","الصورة السابقة"],
    ["#foodPhotoNext","Photo suivante","الصورة التالية"],
    ["#foodShareLink","Copier le lien de la photo","نسخ رابط الصورة"],
    [".directions-close","Fermer l’itinéraire","إغلاق الاتجاهات"]
  ]) bind(selector,fr,ar,"aria-label");
  document.querySelectorAll(".menu-front").forEach(front=>{
    const name=front.querySelector("p"), desc=front.parentElement.querySelector(".menu-back p");
    const en=front.dataset.originalName=name.textContent.trim(), english=desc.textContent;
    const dish=dishes[en];
    if(!dish) return;
    updates.push(()=>{
      front.querySelector("img").alt=name.textContent=visitText(en,dish[0],dish[1]);
      desc.textContent=visitText(english,dish[2],dish[3]);
    });
  });
  const rows=[...document.querySelectorAll(".opening-schedule [data-day]")];
  const originalTitle=document.title;
  function translate(language, chosen){
    root.lang=language;
    root.dir=language==="ar"?"rtl":"ltr";
    select.value=language;
    document.title=visitText(originalTitle,"Falafel Abou Hanna – Restaurant à Montréal","فلافل أبو حنّا – مونتريال");
    document.querySelector(".greeting").classList.toggle("chosen",chosen);
    document.querySelectorAll(".greeting span").forEach(el=>el.hidden=chosen && el.lang!==language);
    updates.forEach(update=>update());
    rows.forEach((row,i)=>{
      const day=new Intl.DateTimeFormat(language,{weekday:"long",timeZone:"UTC"}).format(Date.UTC(2024,0,1+i));
      row.querySelector("dt").textContent=day[0].toUpperCase()+day.slice(1);
      row.querySelector("dd").textContent=visitTime(row.dataset.open)+" – "+visitTime(row.dataset.close);
    });
    for(const [id,en,fr,ar] of [
      ["menuCloseBtn","Close menu","Fermer le menu","إغلاق القائمة"],
      ["prevReviewBtn","Previous review","Avis précédent","الرأي السابق"],
      ["nextReviewBtn","Next review","Avis suivant","الرأي التالي"]
    ]) document.getElementById(id).setAttribute("aria-label",visitText(en,fr,ar));
    showDistance();
    document.dispatchEvent(new Event("visitlanguage"));
  }
  let saved;
  try {saved=localStorage.getItem("fah.language")}catch{}
  const valid=["en","fr","ar"].includes(saved);
  translate(valid?saved:"en",valid);
  select.addEventListener("change",()=>{
    translate(select.value,true);
    try {localStorage.setItem("fah.language",select.value)}catch{}
  });
}
document.addEventListener("DOMContentLoaded",initVisit);
