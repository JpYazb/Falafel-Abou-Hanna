// Title + Reviews fade in
window.onload = function () {
  const title = document.getElementById("title");
  if (title) title.style.top = "max(35%, var(--title-min-top, 0px))";

  const reviewsSection = document.getElementById("reviewsSection");
  if (reviewsSection) {
    setTimeout(() => { reviewsSection.style.opacity = "1"; }, 2000);
  }
};

// --- Menu ---
function toggleMenu() {
  const menuPage = document.getElementById("menuPage");
  menuPage.classList.remove("open");
  menuPage.style.transform = "";
  menuPage.scrollTop = 0;
  document.body.classList.remove("menu-open");
}

// --- Close-all helper ---
function closeAllPanels() {
  const menuPage = document.getElementById("menuPage");
  if (menuPage) {
    menuPage.classList.remove("open");
    menuPage.style.transform = "";
    menuPage.scrollTop = 0;
  }

  document.body.classList.remove("menu-open");
}

// --- Reviews ---
async function loadReviews() {
  const reviewTrack = document.querySelector(".reviews-container");
  if (!reviewTrack || reviewTrack.dataset.loading) return;
  reviewTrack.dataset.loading = "true";
  try {
    const res = await fetch("/reviews");
    const reviews = await res.json();

    const container = document.querySelector(".reviews-container");
    if (!container) return;

    container.innerHTML = "";

    reviews.forEach(r => {
      const bubble = document.createElement("div");
      bubble.className = "review-bubble";

      const full = Math.round(r.rating || 0);
      const stars = "★★★★★".slice(0, full) + "☆☆☆☆☆".slice(0, 5 - full);

      // Review text is untrusted content; render as text rather than HTML.
      const starsElement = document.createElement("div");
      starsElement.className = "review-stars";
      starsElement.textContent = stars;
      const reviewText = document.createElement("p");
      reviewText.className = "review-text";
      reviewText.dir = "auto";
      reviewText.textContent = '"' + (r.text || "") + '"';
      const reviewAuthor = document.createElement("p");
      reviewAuthor.className = "review-author";
      reviewAuthor.dir = "auto";
      reviewAuthor.textContent = "- " + (r.author_name || "Customer");
      bubble.append(starsElement);
      if (r.text?.trim()) bubble.append(reviewText);
      bubble.append(reviewAuthor);
      container.appendChild(bubble);
    });

    // reset track & (re)initialize AFTER content exists
    container.style.transform = "translateX(0px)";
    setupCarousel();
  } catch (e) {
    console.error("Error loading reviews:", e);
  }
}

// --- Carousel ---
function setupCarousel() {
  const track = document.querySelector(".reviews-container");
  const cards = Array.from(track.children);
  const prev = document.getElementById("prevReviewBtn");
  const next = document.getElementById("nextReviewBtn");
  if (!cards.length) return;
  const strip = document.createElement("div");
  strip.className = "review-strip";
  strip.append(...cards);
  track.append(strip);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let motion, width = 0, held = null, hovering = false, waiting = false, timer;
  let paused = false;
  const speed = 22;
  function sync() {
    if (!motion) return;
    if (paused || hovering || held || waiting || reduced.matches || document.hidden) motion.pause();
    else motion.play();
  }
  function rest() {
    clearTimeout(timer);
    waiting = true;
    sync();
    timer = setTimeout(() => {waiting = false; sync();}, 4000);
  }
  function layout() {
    const step = cards[0].getBoundingClientRect().width + 12;
    const span = step * cards.length;
    const moving = cards.length > 1 && span > track.clientWidth;
    prev.hidden = next.hidden = !moving;
    track.tabIndex = moving ? 0 : -1;
    if (!moving) {
      motion?.cancel();
      motion = null;
      width = 0;
      strip.replaceChildren(...cards);
      return;
    }
    if (Math.abs(width - span) < .01) return;
    const progress = width ? (motion.currentTime * speed / 1000 % width) / width : 0;
    motion?.cancel();
    width = span;
    if (strip.children.length === cards.length) {
      for (const card of cards) {
        const copy = card.cloneNode(true);
        copy.setAttribute("aria-hidden", "true");
        strip.append(copy);
      }
    }
    motion = strip.animate([
      {transform:"translate3d(0,0,0)"},
      {transform:"translate3d(-" + width + "px,0,0)"}
    ], {duration:width * 1000 / speed, iterations:Infinity, easing:"linear"});
    motion.currentTime = progress * width * 1000 / speed;
    sync();
  }
  function seek(x) {
    if (motion) motion.currentTime = ((x % width + width) % width) * 1000 / speed;
  }
  function move(dx) {
    if (!motion) return;
    rest();
    seek(motion.currentTime * speed / 1000 + dx);
  }
  prev.onclick = () => move(-width / cards.length);
  next.onclick = () => move(width / cards.length);
  track.addEventListener("pointerenter", e => {if (e.pointerType === "mouse") {hovering = true; sync();}});
  track.addEventListener("pointerleave", () => {hovering = false; sync();});
  track.addEventListener("pointerdown", e => {
    if (!motion || !e.isPrimary || e.button !== 0) return;
    held = {id:e.pointerId, x:e.clientX, offset:motion.currentTime * speed / 1000};
    track.setPointerCapture(e.pointerId);
    sync();
  });
  track.addEventListener("pointermove", e => {
    if (held?.id === e.pointerId) seek(held.offset + held.x - e.clientX);
  });
  track.addEventListener("lostpointercapture", () => {held = null; rest();});
  track.addEventListener("wheel", e => {
    if (motion && (e.deltaX || e.shiftKey)) {e.preventDefault(); move(e.deltaX || e.deltaY);}
  }, {passive:false});
  track.addEventListener("keydown", e => {
    if (e.code === "Space") {e.preventDefault(); paused = !paused; sync();}
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      move((e.key === "ArrowLeft" ? -1 : 1) * width / cards.length);
    }
  });
  document.addEventListener("visibilitychange", sync);
  reduced.addEventListener("change", sync);
  const observer = new ResizeObserver(layout);
  observer.observe(track);
  observer.observe(cards[0]);
  layout();
}
// --- Review Form ---
function setupReviewForm() {
  const form = document.getElementById("reviewForm");
  if (!form) return;

  // ✅ Prevent binding twice (e.g., if script runs twice or hot reload)
  if (form.dataset.bound === "1") return;
  form.dataset.bound = "1";

  let submitting = false; // ✅ blocks double clicks / Enter spam

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (submitting) return;
    submitting = true;

    const rating = Number(document.querySelector('input[name="rating"]:checked')?.value || 0);
    const text = document.getElementById("reviewText")?.value.trim();
    const author_name = document.getElementById("reviewName")?.value.trim();
    if (!text || !author_name) {
      alert("Please enter your name and review.");
      submitting = false;
      return;
    }

    // Optional: disable submit button while sending
    const btn = form.querySelector('[type="submit"]');
    if (btn) btn.disabled = true;

    try {
      const res = await fetch("/reviews/site", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ author_name, text, rating })
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Could not save review.");
      }

      await loadReviews();    // refresh list
      form.reset();
      alert("Thank you for your review!");
    } catch (err) {
      console.error(err);
      alert("Sorry, we couldn't save your review.");
    } finally {
      submitting = false;
      if (btn) btn.disabled = false;
    }
  });

  // Character counter
  const reviewText = document.getElementById("reviewText");
  const charCount = document.getElementById("charCount");
  if (reviewText && charCount) {
    const maxLength = reviewText.getAttribute("maxlength");
    reviewText.addEventListener("input", () => {
      const remaining = maxLength - reviewText.value.length;
      charCount.textContent = `${remaining} characters remaining`;
    });
  }
}


/** Compare the visitor's current moment against Montreal local restaurant hours. */
function initializeOpeningHours() {
  const card = document.getElementById("openingCard");
  if (!card || card.dataset.initialized) return;
  card.dataset.initialized = "true";

  const status = document.getElementById("openingStatus");
  const note = document.getElementById("openingNote");
  const rows = [...card.querySelectorAll("[data-day]")];
  const clock = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto", weekday: "short", hour: "2-digit",
    minute: "2-digit", hourCycle: "h23"
  });
  function refreshHours() {
    const time = Object.fromEntries(clock.formatToParts(new Date()).map(p => [p.type,p.value]));
    const now = Number(time.hour) * 60 + Number(time.minute);
    const today = rows.find(row => row.dataset.day === time.weekday);
    if (!today) return;
    const isOpen = now >= Number(today.dataset.open) && now < Number(today.dataset.close);
    const newStatus = isOpen ? visitText("Open","Ouvert","مفتوح") : visitText("Closed","Fermé","مغلق");
    card.dataset.status = isOpen ? "open" : "closed";
    if (status.textContent !== newStatus) status.textContent = newStatus;
    const opens = visitTime(today.dataset.open), closes = visitTime(today.dataset.close);
    note.textContent = isOpen ? visitText("Until ", "Jusqu’à ", "حتى ") + closes :
      (now < Number(today.dataset.open) ? visitText("Opens ", "Ouverture à ", "يفتح الساعة ") + opens : "");
    rows.forEach(row => row.classList.toggle("current-day", row === today));
  }
  // Run a fresh animation on every click, including the closing transition.
  const disclosure = document.getElementById("openingDetails");
  const summary = disclosure.querySelector("summary");
  const schedule = disclosure.querySelector(".opening-schedule");
  let unfolding = false;
  summary.addEventListener("click", event => {
    event.preventDefault();
    if (unfolding) return;
    const opening = !disclosure.open;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !schedule.animate) {
      disclosure.open = opening;
      return;
    }

    unfolding = true;
    if (opening) disclosure.open = true;
    const height = schedule.scrollHeight;
    schedule.style.overflow = "hidden";
    const motion = schedule.animate(
      opening
        ? [{height:"0px", opacity:0.65}, {height:height + "px", opacity:1}]
        : [{height:height + "px", opacity:1}, {height:"0px", opacity:0.65}],
      {duration:opening ? 360 : 260, easing:"cubic-bezier(.22,.8,.3,1)", fill:"both"}
    );
    const rowMotions = opening ? rows.map((row, index) =>
      row.animate([{opacity:0, transform:"translateX(-10px)"}, {opacity:1, transform:"translateX(0)"}],
        {duration:230, delay:Math.min(index * 22,132), easing:"ease-out", fill:"both"})
    ) : [];

    motion.onfinish = () => {
      if (!opening) disclosure.open = false;
      rowMotions.forEach(animation => animation.cancel());
      motion.cancel();
      schedule.style.overflow = "";
      unfolding = false;
    };
  });

  refreshHours();
  document.addEventListener("visitlanguage",refreshHours);
  setInterval(refreshHours, 30000);

  // Keep the new card immediately below Menu and Details, without moving
  // the original title animation or covering the reviews when expanded.
  const title = document.getElementById("title");
  const landingInfo = document.getElementById("landingInfo");
  function positionBelowTitle() {
    title.style.setProperty("--title-min-top", (title.offsetHeight * .55 + 62) + "px");
    landingInfo.style.top = Math.max(0, title.offsetTop + title.offsetHeight * .45 + 28) + "px";
  }
  positionBelowTitle();
  new ResizeObserver(positionBelowTitle).observe(title);
  window.addEventListener("resize", positionBelowTitle);
  window.addEventListener("load", () => {
    const start = performance.now();
    function trackTitle(now) {
      positionBelowTitle();
      if (now - start < 1800) requestAnimationFrame(trackTitle);
    }
    requestAnimationFrame(trackTitle);
  }, {once:true});
  title.addEventListener("transitionend", positionBelowTitle);
}
// --- Food photo gallery: reuse the menu photos so both stay in sync. ---
function initializeFoodGallery() {
  const gallery = document.getElementById("foodGallery");
  const track = document.getElementById("foodTrack");
  const dialog = document.getElementById("foodPhotoDialog");
  if (!gallery || !track || !dialog) return;
  if (gallery.dataset.initialized) return;
  gallery.dataset.initialized = "true";
  const photos = [...document.querySelectorAll(".menu-front")].flatMap(front => {
    const img = front.querySelector("img");
    const name = front.querySelector("p")?.textContent.trim();
    return img && name ? [{get name(){return front.querySelector("p").textContent.trim()}, src: img.src, slug: front.dataset.originalName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}] : [];
  });
  if (!photos.length) { gallery.hidden = true; return; }
  let current = 0;
  let manuallyPaused = false;
  let pointerHeld = false;
  let pauseTimer;
  let brieflyPaused = false;
  let motion = null;
  let loopWidth = 0;
  const speed = 34;
  const strip = document.createElement("div");
  strip.className = "food-gallery-strip";
  track.append(strip);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const mainImage = document.getElementById("foodPhotoImage");
  const title = document.getElementById("foodPhotoTitle");
  const feedback = document.getElementById("foodShareStatus");
  const linkInput = document.getElementById("foodShareLink");
  function renderPhoto(index) {
    current = (index + photos.length) % photos.length;
    const photo = photos[current];
    mainImage.src = photo.src;
    mainImage.alt = photo.name;
    title.textContent = photo.name;
    feedback.textContent = "";
    linkInput.hidden = true;
  }
  function openPhoto(index) {
    renderPhoto(index);
    if (!dialog.open) dialog.showModal();
    syncPlayback();
  }
  function addPhoto(photo, index, repeated = false) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "food-gallery-tile";
    function labelPhoto() {
      card.setAttribute("aria-label", visitText("View photo of ","Voir la photo de ","عرض صورة ") + photo.name);
      img.alt = photo.name;
    }
    if (repeated) { card.tabIndex = -1; card.setAttribute("aria-hidden", "true"); }
    const img = new Image();
    img.src = photo.src;
    labelPhoto();
    document.addEventListener("visitlanguage", labelPhoto);
    img.draggable = false;
    img.decoding = "async";
    card.append(img);
    card.addEventListener("click", () => openPhoto(index));
    strip.append(card);
  }
  photos.forEach((photo, index) => addPhoto(photo, index));
  photos.forEach((photo, index) => addPhoto(photo, index, true));
  function syncPlayback() {
    if (!motion) return;
    const shouldPause = manuallyPaused || pointerHeld || brieflyPaused || document.hidden || dialog.open ||
      reduced.matches || !!track.querySelector(':focus-visible');
    if (shouldPause && motion.playState !== "paused") motion.pause();
    else if (!shouldPause && motion.playState !== "running") motion.play();
  }
  function defer() {
    brieflyPaused = true;
    clearTimeout(pauseTimer);
    syncPlayback();
    pauseTimer = setTimeout(() => { brieflyPaused = false; syncPlayback(); }, 2500);
  }
  // Animate a single composited transform at sub-pixel precision instead of
  // repeatedly assigning scrollLeft, which quantizes movement to whole pixels.
  function rebuildMotion() {
    const distance = strip.children[photos.length].getBoundingClientRect().left - strip.children[0].getBoundingClientRect().left;
    if (distance <= 0 || Math.abs(distance - loopWidth) < .01) return;
    const progress = loopWidth && motion ? ((Number(motion.currentTime) || 0) * speed / 1000 % loopWidth) / loopWidth : 0;
    motion?.cancel();
    loopWidth = distance;
    motion = strip.animate([
      {transform:"translate3d(0,0,0)"},
      {transform:`translate3d(${-loopWidth}px,0,0)`}
    ], {duration:loopWidth / speed * 1000, iterations:Infinity, easing:"linear"});
    motion.currentTime = progress * loopWidth / speed * 1000;
    syncPlayback();
  }
  function position() {return loopWidth ? ((Number(motion?.currentTime) || 0) * speed / 1000) % loopWidth : 0;}
  function seek(x) {
    if (!motion || !loopWidth) return;
    motion.currentTime = ((x % loopWidth + loopWidth) % loopWidth) / speed * 1000;
  }
  rebuildMotion();
  new ResizeObserver(rebuildMotion).observe(track);
  let startX = 0, startPosition = 0, dragged = false, heldId = null;
  track.addEventListener("pointerdown", e => {
    if (e.button !== 0 || heldId !== null) return;
    pointerHeld = true; heldId = e.pointerId; dragged = false;
    startX = e.clientX; startPosition = position(); syncPlayback();
  });
  window.addEventListener("pointermove", e => {
    if (e.pointerId !== heldId) return;
    const delta = e.clientX - startX;
    if (Math.abs(delta) > 6) dragged = true;
    if (dragged) seek(startPosition - delta);
  });
  function endDrag(e) {
    if (e.pointerId !== heldId) return;
    pointerHeld = false; heldId = null;
    defer();
    setTimeout(() => {dragged = false;}, 0);
  }
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  track.addEventListener("click", e => {if (dragged) {e.preventDefault(); e.stopImmediatePropagation();}}, true);
  track.addEventListener("wheel", e => {
    if (!e.deltaX && !e.shiftKey) return;
    e.preventDefault(); defer(); seek(position() + (e.deltaX || e.deltaY));
  }, {passive:false});
  track.addEventListener("keydown", e => {
    if (e.target === track && e.code === "Space") { e.preventDefault(); manuallyPaused = !manuallyPaused; syncPlayback(); }
    if (e.target === track && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {e.preventDefault(); defer(); seek(position() + (e.key === "ArrowRight" ? 180 : -180));}
  });
  track.addEventListener("focusin", e => {
    if (e.target.classList.contains("food-gallery-tile") && e.target.matches(":focus-visible")) {
      seek(e.target.offsetLeft - strip.children[0].offsetLeft);
      track.scrollLeft = 0;
    }
    syncPlayback();
  });
  track.addEventListener("focusout", () => queueMicrotask(syncPlayback));
  document.addEventListener("visibilitychange", syncPlayback);
  reduced.addEventListener("change", syncPlayback);
  dialog.addEventListener("close", () => queueMicrotask(syncPlayback));
  document.getElementById("foodPhotoPrev").addEventListener("click", () => renderPhoto(current - 1));
  document.getElementById("foodPhotoNext").addEventListener("click", () => renderPhoto(current + 1));
  dialog.addEventListener("keydown", e => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); renderPhoto(current + (e.key === "ArrowLeft" ? -1 : 1)); }
  });
  dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
  function photoUrl() {
    const url = new URL(location.protocol === "file:" ? "https://falafelabouhanna.com/" : window.location.origin + window.location.pathname);
    url.searchParams.set("photo", photos[current].slug);
    return url.href;
  }
  async function copyPhotoLink() {
    const url = photoUrl();
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(url);
      feedback.textContent = visitText("Photo link copied!", "Lien copié !", "تم نسخ الرابط!");
    } catch {
      linkInput.value = url;
      linkInput.hidden = false;
      linkInput.select();
      feedback.textContent = visitText("Copy this link to share the photo.", "Copiez ce lien pour partager la photo.", "انسخ الرابط لمشاركة الصورة.");
    }
  }
  document.getElementById("foodCopyLink").addEventListener("click", copyPhotoLink);
  document.getElementById("foodShare").addEventListener("click", async () => {
    const photo = photos[current];
    const shareData = {title: photo.name + " | Falafel Abou Hanna", text: photo.name + visitText(" at Falafel Abou Hanna"," chez Falafel Abou Hanna"," في فلافل أبو حنّا"), url: photoUrl()};
    try {
      if (navigator.share) { await navigator.share(shareData); return; }
    } catch (error) { if (error.name === "AbortError") return; }
    await copyPhotoLink();
  });
  const requested = new URLSearchParams(location.search).get("photo");
  const requestedIndex = photos.findIndex(photo => photo.slug === requested);
  if (requestedIndex >= 0) openPhoto(requestedIndex);
}

// --- Attach all event listeners ---
document.addEventListener("DOMContentLoaded", () => {
  // Opening hours are now displayed below the navigation.
  initializeOpeningHours();
  initializeFoodGallery();

  const directions = document.getElementById("directionsDialog");
  document.querySelectorAll('[aria-controls="directionsDialog"]').forEach(trigger => {
    trigger.addEventListener("click", () => directions.showModal());
  });
  directions?.addEventListener("click", event => {
    if (event.target === directions) directions.close();
  });
  directions?.querySelectorAll("a").forEach(link => link.addEventListener("click", () => directions.close()));

  // Menu
  document.getElementById("menuButton")?.addEventListener("click", (e) => {
    e.preventDefault();
    closeAllPanels();
    document.getElementById("menuPage")?.classList.add("open");
    document.body.classList.add("menu-open");
  });
  document.getElementById("menuCloseBtn")?.addEventListener("click", toggleMenu);

  // Close menu if clicking outside
  document.addEventListener("click", (e) => {
    const menuPage = document.getElementById("menuPage");
    if (menuPage?.classList.contains("open") &&
        !menuPage.contains(e.target) &&
        !e.target.closest("#menuButton")) {
      toggleMenu();
    }
  });

  // Menu scroll effect
  const menuPage = document.getElementById("menuPage");
  if (menuPage) {
    menuPage.addEventListener("scroll", () => {
      if (!menuPage.classList.contains("open")) return;
      const scrollTrigger = 150;
      const progress = Math.min(menuPage.scrollTop / scrollTrigger, 1);
      const start = 42;
      const end = 0;
      const newTranslateY = start - (start - end) * progress;
      menuPage.style.transform = `translateY(${newTranslateY}vh)`;
    });
  }

  // Reviews
  if(location.protocol !== "file:") loadReviews();
  setupReviewForm();
});

// Follow the same curve for the car, the dashed trail and the destination.
function initializeArrival() {
  const panel = document.getElementById("arrival");
  if (!panel || panel.dataset.ready) return;
  panel.dataset.ready = "true";
  const road = document.getElementById("arrivalRoad");
  const car = document.getElementById("arrivalCar");
  const trail = document.getElementById("arrivalTrail");
  const shop = document.getElementById("arrivalShop");
  const start = document.getElementById("arrivalStart");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let length = 0, queued = false;
  let progress = 0, target = null, from = 0, started = 0, duration = 0;
  function draw(now) {
    queued = false;
    const box = panel.getBoundingClientRect();
    // Start when the entire road enters view and finish when its center
    // reaches the viewport center. Use the same position in both directions.
    const viewport = window.visualViewport;
    const height = viewport?.height ?? window.innerHeight;
    const top = box.top - (viewport?.offsetTop ?? 0);
    const startTop = Math.max(0, height - box.height);
    // Keep a usable scroll range even in a short landscape viewport.
    const travel = Math.max((height - box.height) / 2, box.height * .35, 1);
    const next = reduced.matches ? 1 : Math.max(0, Math.min(1, (startTop - top) / travel));
    // Smooth wheel steps without accumulating scroll events or changing distance.
    if (target === null || reduced.matches || top >= height || top + box.height <= 0) {
      progress = target = next;
      duration = 0;
    } else if (next !== target) {
      from = progress;
      target = next;
      started = now;
      duration = Math.min(160, 36 + Math.abs(target - from) * 300);
    }
    if (progress !== target) {
      const t = Math.min(1, (now - started + 8) / duration);
      progress = t === 1 ? target : from + (target - from) * t * (2 - t);
      if (t < 1) schedule();
    }
    const at = length * progress;
    const point = road.getPointAtLength(at);
    const before = road.getPointAtLength(Math.max(0,at - 1));
    const after = road.getPointAtLength(Math.min(length,at + 1));
    const angle = Math.atan2(after.y-before.y,after.x-before.x) * 180 / Math.PI;
    car.setAttribute("transform", "translate("+point.x+" "+point.y+") rotate("+angle+")");
    trail.style.strokeDashoffset = 0;
    trail.setAttribute("stroke-dasharray", at+" "+(length+1));
  }
  function layout() {
    const w = panel.clientWidth, h = panel.clientHeight;
    const end = w * (w <= 465 ? .825 : .84);
    const x = Math.max(27,w*.055), y = h*.28;
    const d = [
      "M",x,y,
      "C",w*.22,h*.08,w*.22,h*.89,w*.37,h*.72,
      "S",w*.49,h*.15,w*.60,h*.40,
      "S",w*.64,h*.82,end,h*.82
    ].join(" ");
    road.setAttribute("d",d);
    trail.setAttribute("d",d);
    length = road.getTotalLength();
    start.setAttribute("cx",x); start.setAttribute("cy",y);
    shop.setAttribute("transform","translate("+end+" "+h*.68+")");
    target = null;
    if (!queued) draw(performance.now());
  }
  function schedule() {
    if (!queued) {queued = true; requestAnimationFrame(draw);}
  }
  layout();
  new ResizeObserver(layout).observe(panel);
  new ResizeObserver(schedule).observe(document.getElementById("landingInfo"));
  new ResizeObserver(schedule).observe(document.getElementById("reviewsSection"));
  window.visualViewport?.addEventListener("resize",schedule);
  window.visualViewport?.addEventListener("scroll",schedule);
  window.addEventListener("scroll",schedule,{capture:true,passive:true});
  window.addEventListener("resize",schedule);
  window.addEventListener("load",schedule);
  reduced.addEventListener("change",schedule);
  document.getElementById("title").addEventListener("transitionend",schedule);
}
document.addEventListener("DOMContentLoaded",initializeArrival);

// Sample the real paper at the twisted end of the wrap. Build the texture
// once per size, then bend it around the sandwich in horizontal strips.
function makeWrapper(canvas, photo, width, height) {
  const ratio = Math.min(2, devicePixelRatio || 1, 1900 / width);
  const w = canvas.width = Math.round(width * ratio);
  const h = canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d");
  const texture = document.createElement("canvas");
  texture.width = w;
  texture.height = h;
  const paper = texture.getContext("2d");
  let seed = 376;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  paper.fillStyle = "#f9f8f4";
  paper.fillRect(0,0,w,h);
  // Overlapping, rotated patches keep the actual crinkles without a tiled seam.
  for (let layer=0; layer<2; layer++) {
    const size = h * (layer ? .53 : .94);
    for (let x=0; x<w+size; x+=size*.55) {
      for (let y=0; y<h+size; y+=size*.55) {
        paper.save();
        paper.translate(x,y);
        paper.rotate(random()*Math.PI*2);
        paper.globalAlpha = layer ? .32 : .66;
        paper.drawImage(photo,1760,2058,143,128,-size/2,-size/2,size,size);
        paper.restore();
      }
    }
  }
  // A few long pressure folds and fine wrinkles remain when the sheet lies flat.
  for (let i=0;i<48;i++) {
    paper.save();
    paper.translate(random()*w,random()*h);
    paper.rotate(random()*Math.PI);
    const len = h*(.12+random()*.67), depth = len*(.04+random()*.13);
    const fold=paper.createLinearGradient(0,-depth,0,depth);
    fold.addColorStop(0,"#675c4b00");
    fold.addColorStop(.47,"#74685823");
    fold.addColorStop(.53,"#ffffff99");
    fold.addColorStop(1,"#ffffff00");
    paper.fillStyle=fold;
    paper.beginPath();
    paper.moveTo(-len,0);paper.lineTo(0,-depth);
    paper.lineTo(len,0);paper.lineTo(0,depth);
    paper.fill();
    paper.restore();
  }
  const light=paper.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.55);
  light.addColorStop(0,"#fffefae0");light.addColorStop(.67,"#fffefa85");light.addColorStop(1,"#fffefa26");
  paper.fillStyle=light;paper.fillRect(0,0,w,h);
  // Hand-torn perimeter with small irregularities and turned corners.
  paper.globalCompositeOperation="destination-in";
  paper.beginPath();
  paper.moveTo(w*.06,h*.038);
  for(let i=1;i<=60;i++) paper.lineTo(w*(.06+.89*i/60),h*(.022+random()*.012+.009*Math.sin(i*.6)));
  paper.lineTo(w*.986,h*.095);
  for(let i=1;i<=24;i++) paper.lineTo(w*(.972+random()*.016),h*(.095+.81*i/24));
  paper.lineTo(w*.944,h*.96);
  for(let i=1;i<=60;i++) paper.lineTo(w*(.944-.89*i/60),h*(.959+random()*.014+.008*Math.sin(i*.7)));
  paper.lineTo(w*.016,h*.89);
  for(let i=1;i<=24;i++) paper.lineTo(w*(.013+random()*.016),h*(.89-.79*i/24));
  paper.closePath();paper.fillStyle="black";paper.fill();
  const smooth = n => (n=Math.min(1,Math.max(0,n)),n*n*(3-2*n));
  // The top edge stays fixed. Only the part fed out behind the roll is visible.
  return function render(p, contactY, diameter) {
    ctx.clearRect(0,0,w,h);
    if(p<=0) return "inset(100%)";
    // One outline in CSS pixels for the sheet and its printed content.
    const bottom=Math.min(height,contactY);
    const inset=Math.max(0,width/2-diameter*.73)*(1-smooth(p/.53));
    const curl=diameter*.32*(1-smooth((p-.8)/.2));
    const outline=[
      "M",inset,0,"H",width-inset,"V",bottom-curl,
      "Q",width*.54,bottom+curl,width*.5,bottom,
      "Q",width*.32,bottom,inset,bottom-curl,"Z"
    ].join(" ");
    ctx.save();
    ctx.scale(w/width,h/height);
    ctx.clip(new Path2D(outline));
    ctx.setTransform(1,0,0,1,0,0);
    const edge=bottom*h/height;
    ctx.drawImage(texture,0,0,w,h,0,0,w,h);
    const shadow=ctx.createLinearGradient(0,edge-diameter*ratio*.48,0,edge);
    shadow.addColorStop(0,"rgba(69,44,25,0)");
    shadow.addColorStop(.76,"rgba(69,44,25,.24)");
    shadow.addColorStop(1,"rgba(69,44,25,.48)");
    ctx.globalCompositeOperation="source-atop";
    ctx.fillStyle=shadow;
    ctx.fillRect(0,0,w,edge);
    ctx.restore();
    return 'path("' + outline + '")';
  };
}

function initializeContactWrap() {
  const landing=document.getElementById("landingInfo");
  const content=landing.querySelector(".landing-content");
  const track=document.querySelector(".unwrap-track");
  const stage=track.querySelector(".unwrap-stage");
  const roll=track.querySelector(".unwrap-roll");
  const sheet=stage.querySelector("footer");
  const image=roll.querySelector("img");
  const canvas=stage.querySelector("canvas");
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const clamp=n=>Math.max(0,Math.min(1,n));
  const smooth=n=>(n=clamp(n),n*n*(3-2*n));
  let pending=false, render, size="", last=-1, tapped=false, animation;
  const cut=roll.querySelector("#paperCut");
  const rim=roll.querySelector("#foldRim");
  const pita=roll.querySelector(".pita");

  let diameter=0,run=0;
  function paint(p) {
    if (last===p) return;
    last=p;
    const open=p>=.975;
    roll.hidden=false;
    roll.disabled=open;
    sheet.inert=!open;
    const style=stage.style;
    const distance=p*run;
    const peel=clamp((p-.03)/.94);
    // A point on the cylindrical sleeve moves fastest across the front.
    const theta=Math.PI*peel;
    const y=235-217*Math.cos(theta);
    const x=315+38*peel, end=960-143*peel;
    const edge="M"+x+" "+(y-19)+" Q538 "+(y+38)+" "+end+" "+(y-27);
    cut.setAttribute("d",edge+" V510 H"+x+"Z");
    rim.setAttribute("d",edge+" l-7 38 Q533 "+(y+68)+" "+x+" "+(y+10)+"Z");
    rim.style.opacity=smooth((peel-.14)/.16)*(1-smooth((peel-.72)/.16));
    style.setProperty("--roll-y",distance+"px");
    style.setProperty("--pull",(165*smooth((p-.38)/.59))+"px");
    style.setProperty("--tilt",(-3+3*smooth(p/.55))+"deg");
    style.setProperty("--twist",(-48*smooth(p/.42))+"deg");
    style.setProperty("--sleeve",1-smooth((p-.16)/.32));
    style.setProperty("--hint",1-smooth(p*8));
    sheet.style.clipPath=render(p,distance+diameter*.73,diameter);
    sheet.style.opacity=canvas.style.opacity=smooth(p/.17);
  }
  function draw() {
    pending=false;
    if (!render || animation) return;
    if (tapped || reduced.matches) return paint(1);
    // Only the distance consumed by the sticky stack drives the roll.
    const outer=landing.getBoundingClientRect();
    const pinned=content.getBoundingClientRect();
    const travel=Math.max(1,outer.height-pinned.height);
    const used=pinned.top-outer.top;
    paint(used>=travel-1 ? 1 : clamp(used/travel));
  }
  function schedule() {
    if (!pending) { pending=true; requestAnimationFrame(draw); }
  }
  function layout() {
    if (!image.naturalWidth || !canvas.getContext("2d")) return;
    track.classList.add("has-paper");
    roll.hidden=false;
    diameter=pita.offsetHeight;
    stage.style.setProperty("--roll-height",diameter+"px");
    run=sheet.offsetHeight;
    const w=stage.clientWidth,h=stage.offsetHeight;
    if(!w || !h) return;
    landing.style.setProperty("--content-height",content.getBoundingClientRect().height+"px");
    landing.classList.toggle("unwrapping",!tapped && !reduced.matches);
    if(size!==w+"x"+h) {
      size=w+"x"+h;
      render=makeWrapper(canvas,image,w,h);
      last=-1;
    }
    draw();
  }
  roll.addEventListener("click",()=>{
    if(animation) return;
    const from=last,start=performance.now();
    function tick(now) {
      const t=clamp((now-start)/1400);
      paint(from+(1-from)*smooth(t));
      if(t<1) {animation=requestAnimationFrame(tick);return;}
      animation=null;
      tapped=true;
      layout();
      sheet.querySelector("a").focus({preventScroll:true});
      sheet.scrollIntoView({block:"nearest"});
    }
    animation=requestAnimationFrame(tick);
  });
  image.addEventListener("load",layout);
  reduced.addEventListener("change",layout);
  new ResizeObserver(layout).observe(stage);
  new ResizeObserver(layout).observe(content);
  new ResizeObserver(schedule).observe(landing);
  window.addEventListener("scroll",schedule,{capture:true,passive:true});
  window.addEventListener("resize",layout);
  window.addEventListener("load",layout);
  layout();
}
document.addEventListener("DOMContentLoaded",initializeContactWrap);
