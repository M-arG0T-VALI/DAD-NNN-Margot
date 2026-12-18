// ====== RECONNAISSANCE DES FORMES ======
const CW = 480;          // largeur de l'image analysée
const CONTRASTE = 14;    // à quel point le trait doit être plus sombre que la feuille autour

function detecterFormes(px, CH) {
  const n = CW * CH, g = new Uint8Array(n);
  for (let i = 0; i < n; i++) g[i] = (px[i*4]*0.299 + px[i*4+1]*0.587 + px[i*4+2]*0.114) | 0;
  
  const S = CW + 1, I = new Uint32Array(S * (CH + 1)), mask = new Uint8Array(n), K = 12;
  for (let y = 0; y < CH; y++) {
    let l = 0;
    for (let x = 0; x < CW; x++) {
      l += g[y*CW+x];
      I[(y+1)*S+x+1] = I[y*S+x+1] + l;
    }
  }
  for (let y = 0; y < CH; y++) {
    const y0 = Math.max(0, y-K), y1 = Math.min(CH, y+K+1);
    for (let x = 0; x < CW; x++) {
      const x0 = Math.max(0, x-K), x1 = Math.min(CW, x+K+1);
      const m = (I[y1*S+x1] - I[y0*S+x1] - I[y1*S+x0] + I[y0*S+x0]) / ((x1-x0) * (y1-y0));
      if (g[y*CW+x] < m - CONTRASTE) mask[y*CW+x] = 1;
    }
  }
  
  const lab = new Int32Array(n), out = [];
  let id = 0;
  for (let st = 0; st < n; st++) {
    if (!mask[st] || lab[st]) continue;
    id++; lab[st] = id;
    const zone = [st];
    let x0 = CW, x1 = 0, y0 = CH, y1 = 0;
    for (let k = 0; k < zone.length; k++) {
      const x = zone[k] % CW, y = (zone[k] / CW) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const a = x+i, b = y+j, q = b*CW+a;
        if (a >= 0 && b >= 0 && a < CW && b < CH && mask[q] && !lab[q]) { lab[q] = id; zone.push(q); }
      }
    }
    const w = x1-x0+1, h = y1-y0+1;
    if (zone.length < 60 || Math.max(w,h) < 40 || Math.min(w,h) < 14 || x0 < 2 || y0 < 2 || x1 > CW-3 || y1 > CH-3) continue;
    
    let encre = 0; for (const p of zone) encre += g[p]; encre /= zone.length;
    const mx = w*0.1 + 6, my = h*0.1 + 6; let fond = 0;
    for (const [a,b] of [[0,0],[.5,0],[1,0],[0,.5],[1,.5],[0,1],[.5,1],[1,1]]) {
      const x = Math.max(0, Math.min(CW-1, Math.round(x0-mx + a*(w+2*mx))));
      const y = Math.max(0, Math.min(CH-1, Math.round(y0-my + b*(h+2*my))));
      fond += g[y*CW+x];
    }
    if (fond/8 - encre < 40) continue;
    const type = classer(zone, lab, id, x0, y0, w, h);
    if (type) out.push({ type, x: x0, y: y0, w, h });
  }
  return out;
}

function classer(zone, lab, id, x0, y0, w, h) {
  const bw = w+2, bh = h+2, ext = new Uint8Array(bw*bh), pile = [0];
  const trait = (lx, ly) => lx > 0 && ly > 0 && lx <= w && ly <= h && lab[(y0+ly-1)*CW + x0+lx-1] === id;
  ext[0] = 1;
  while (pile.length) {
    const p = pile.pop(), x = p % bw, y = (p / bw) | 0;
    for (const [a,b] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) {
      if (a < 0 || b < 0 || a >= bw || b >= bh || ext[b*bw+a] || trait(a,b)) continue;
      ext[b*bw+a] = 1; pile.push(b*bw+a);
    }
  }
  let aire = 0; const bord = [];
  for (let y = 1; y < bh-1; y++) for (let x = 1; x < bw-1; x++) {
    const j = y*bw+x; if (ext[j]) continue;
    aire++;
    if (ext[j-1] || ext[j+1] || ext[j-bw] || ext[j+bw]) bord.push([x,y]);
  }
  if ((aire - zone.length) / aire < 0.25) return estVague(zone) ? "vague" : null;
  if (aire < 900 || w > CW*0.7) return null;
  
  let best = null;
  for (let a = 0; a < 90; a += 3) {
    const c = Math.cos(a*Math.PI/180), s = Math.sin(a*Math.PI/180);
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
    for (const [x,y] of bord) {
      const u = x*c + y*s, v = y*c - x*s;
      u0 = Math.min(u0,u); u1 = Math.max(u1,u); v0 = Math.min(v0,v); v1 = Math.max(v1,v);
    }
    const L = u1-u0+1, H = v1-v0+1;
    if (!best || L*H < best.a) best = { a: L*H, L, H };
  }
  const plein = aire / best.a, ratio = Math.max(best.L, best.H) / Math.min(best.L, best.H);
  if (plein >= 0.85) return ratio <= 1.2 ? "carre" : ratio >= 1.4 ? "rectangle" : null;
  if (plein >= 0.69 && ratio <= 1.3) return "cercle";
  if (plein >= 0.4 && plein <= 0.63 && ratio <= 2) return "triangle";
  return null;
}

function estVague(zone) {
  const pts = zone.map((p) => [p % CW, (p / CW) | 0]), n = pts.length;
  let cx = 0, cy = 0; for (const [x,y] of pts) { cx += x/n; cy += y/n; }
  let xx = 0, yy = 0, xy = 0;
  for (const [x,y] of pts) { xx += (x-cx)**2; yy += (y-cy)**2; xy += (x-cx)*(y-cy); }
  const a = 0.5 * Math.atan2(2*xy, xx-yy), c = Math.cos(a), s = Math.sin(a);
  const uv = pts.map(([x,y]) => [(x-cx)*c + (y-cy)*s, (y-cy)*c - (x-cx)*s]);
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const [u,v] of uv) { u0 = Math.min(u0,u); u1 = Math.max(u1,u); v0 = Math.min(v0,v); v1 = Math.max(v1,v); }
  const long = u1-u0, haut = v1-v0;
  if (long < 90 || long / haut < 1.6 || haut < long*0.1) return false;
  const T = 24, somme = new Array(T).fill(0), nb = new Array(T).fill(0);
  for (const [u,v] of uv) { const i = Math.min(T-1, ((u-u0)/long*T) | 0); somme[i] += v; nb[i]++; }
  const ligne = somme.map((v,i) => nb[i] ? v/nb[i] : null).filter((v) => v !== null);
  const seuil = haut * 0.25;
  let sens = 0, min = ligne[0], max = ligne[0], tours = 0;
  for (const v of ligne) {
    min = Math.min(min,v); max = Math.max(max,v);
    if (sens !== -1 && v < max - seuil) { if (sens === 1) tours++; sens = -1; min = v; }
    else if (sens !== 1 && v > min + seuil) { if (sens === -1) tours++; sens = 1; max = v; }
  }
  return tours >= 2;
}

// ====== LA LANGUE & SES DOUBLE SENS ======
const $ = (id) => document.getElementById(id);
const DEBUG = location.search.includes("debug");

const MOTS = {
  soleil: {
    label: "soleil",
    formes: ["cercle"],
    dit: "Un rond… <em>soleil</em>. La lumière vient.",
    indice: "Qu'est-ce qui est rond et qui réchauffe ?",
    idees: ["la chaleur", "le matin", "un nouveau jour"]
  },
  montagne: {
    label: "montagne",
    formes: ["triangle"],
    dit: "Trois coins… <em>montagne</em>.",
    indice: "Une pointe tournée vers le ciel…",
    idees: ["la hauteur", "le silence", "un refuge"]
  },
  riviere: {
    label: "rivière",
    formes: ["vague"],
    dit: "Cela ondule… <em>rivière</em>.",
    indice: "L'eau ne va pas tout droit.",
    idees: ["le voyage", "le temps qui passe", "la fraîcheur"]
  },
  pont: {
    label: "pont",
    formes: ["rectangle"],
    dit: "Long et droit… <em>pont</em>.",
    indice: "Pour passer d'une rive à l'autre.",
    idees: ["le lien", "la rencontre", "le passage"]
  },
  maison: {
    label: "maison",
    formes: ["carre", "triangle"],
    dit: "Deux formes ensemble… <em>maison</em> !",
    indice: "Un mur seul ne suffit pas. Il lui faut un toit.",
    idees: ["l'abri", "la famille", "notre foyer"]
  },
  arbre: {
    label: "arbre",
    formes: ["cercle", "rectangle"],
    dit: "Deux formes ensemble… <em>arbre</em>.",
    indice: "Un tronc, et au-dessus, un feuillage.",
    idees: ["l'ombre", "la patience", "la vie"]
  }
};

const NOMS = {
  cercle: "un rond",
  triangle: "un triangle",
  carre: "un carré",
  rectangle: "un rectangle",
  vague: "une vague"
};

// appris[mot] = { ne: timestamp, sensSecondaire: string|null, elementDom: HTMLElement }
const appris = {};
let audio = null;
let indices = 0;
let verrou = false;
let enDialogue = false; // bloque le scan pendant qu'on propose une autre définition

function dire(texte) {
  const perso = $("perso");
  if (perso) { perso.classList.remove("parle"); void perso.offsetWidth; perso.classList.add("parle"); }
  $("parole").style.opacity = 0;
  clearTimeout(dire.t);
  dire.t = setTimeout(() => {
    $("parole").innerHTML = texte;
    $("parole").style.opacity = 1;
  }, 400);
}

$("perso").addEventListener("animationend", (e) => {
  if (e.animationName === "parle") $("perso").classList.remove("parle");
});

function afficherBoutons(liste) {
  // On conserve le bouton indice s'il est visible et qu'on n'est pas en dialogue
  const btnIndice = $("indice");
  $("choix").replaceChildren(
    ...liste.map(([nom, action]) => {
      const b = document.createElement("button");
      b.textContent = nom;
      b.onclick = action;
      return b;
    }),
    btnIndice
  );
}

function reinitialiserChoix() {
  enDialogue = false;
  verrou = true; // il faut retirer la feuille avant le prochain scan
  traite = ""; // permet de rescanner la même forme ou une autre après avoir retiré la feuille
  const toutAppris = Object.keys(appris).length === Object.keys(MOTS).length;
  $("indice").hidden = toutAppris;
  afficherBoutons([]);
}

function note(f) {
  if (!audio) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.frequency.value = f;
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(0.1, t + 0.1);
  g.gain.exponentialRampToValueAtTime(0.001, t + 2);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(t + 2);
}

// ====== GESTION DU DOUBLE SENS (style "Ce que tu voulais dire") ======
function proposerAutreDefinition(motKey, images) {
  enDialogue = true;
  $("indice").hidden = true;
  const info = MOTS[motKey];
  
  // Mettre à jour le dessin dans le dictionnaire si le joueur a rescanné avec un nouveau dessin
  if (images && appris[motKey] && appris[motKey].elementDom) {
    const imgs = appris[motKey].elementDom.querySelectorAll("img");
    info.formes.forEach((f, idx) => {
      if (images[f] && imgs[idx]) imgs[idx].src = images[f];
    });
  }

  note(392);
  devinerSens(motKey, 0);
}

function devinerSens(motKey, i) {
  const info = MOTS[motKey];
  const idees = info.idees;

  dire(
    i === 0
      ? `<em>${info.label[0].toUpperCase() + info.label.slice(1)}</em>, encore… mais peut-être pas seulement.<br>Veux-tu dire <em>${idees[0]}</em> ?`
      : `Alors… <em>${idees[i]}</em> ?`
  );

  afficherBoutons([
    ["Oui", () => validerSecondSens(motKey, idees[i])],
    ["Pas tout à fait", () => {
      if (i + 1 < idees.length) return devinerSens(motKey, i + 1);
      dire("Je ne trouve pas. Apprends-moi :<br>que voulais-tu dire d'autre ?");
      const champ = document.createElement("input");
      champ.type = "text";
      champ.maxLength = 30;
      champ.placeholder = "Ex: l'espoir, la paix…";
      champ.setAttribute("aria-label", "Ce que tu voulais dire");
      
      const validerChamp = () => {
        if (champ.value.trim()) validerSecondSens(motKey, champ.value.trim());
      };
      champ.onkeydown = (e) => { if (e.key === "Enter") validerChamp(); };

      afficherBoutons([
        ["C'est cela", validerChamp],
        ["Annuler", () => {
          dire("D'accord, gardons le premier sens. Montre-moi autre chose.");
          reinitialiserChoix();
        }]
      ]);
      $("choix").prepend(champ);
      champ.focus();
    }]
  ]);
}

function validerSecondSens(motKey, sens) {
  const sensPropre = sens.replace(/[<>&]/g, "");
  appris[motKey].sensSecondaire = sensPropre;
  appris[motKey].neSecondaire = performance.now(); // déclenche un effet dans le paysage (ex: lumière fenêtre)

  // Met à jour l'affichage dans "Notre langue"
  const listeDom = appris[motKey].elementDom.querySelector(".sens-list");
  let sub = listeDom.querySelector(".sens-secondaire");
  if (!sub) {
    sub = document.createElement("span");
    sub.className = "sens-secondaire";
    listeDom.append(sub);
  }
  sub.textContent = "→ " + sensPropre;

  note(523);
  // Seulement quand le joueur a écrit son propre sens : on lui propose de le dessiner
  if (!MOTS[motKey].idees.includes(sens)) return proposerDessin(motKey, sensPropre);
  dire(`<em>${sensPropre[0].toUpperCase() + sensPropre.slice(1)}</em>. Un même signe, deux sens.<br>Je comprends mieux ce que tu voulais dire.`);
  reinitialiserChoix();
}

// ====== LE DESSIN DU JOUEUR ======
let cadrage = false;     // affiche le cadre de prise de vue sur la caméra
let compte = 0;          // compte à rebours en secondes
let minuterie = null;
const CADRE = { x: 0.2, y: 0.15, l: 0.6, h: 0.7 };   // zone photographiée (proportions de l'image)

function proposerDessin(motKey, sens) {
  dire(`<em>${sens}</em>… Je ne sais pas à quoi cela ressemble.<br>Veux-tu me le dessiner ?`);
  afficherBoutons([
    ["Oui, je le dessine", () => preparerPhoto(motKey, sens)],
    ["Non merci", () => finirDessin("D'accord. Je garde ton mot.")]
  ]);
}

function preparerPhoto(motKey, sens) {
  if (!video.videoWidth) return finirDessin("Il me faut la caméra pour voir ton dessin.");
  cadrage = true;
  dire("Dessine sur une feuille blanche, au feutre.<br>Place ton dessin dans le cadre.");
  afficherBoutons([
    ["Prendre la photo", () => {
      compte = 3;               // le temps de bien tenir la feuille
      afficherBoutons([["Annuler", () => finirDessin("D'accord. Je garde ton mot.")]]);
      minuterie = setInterval(() => {
        if (--compte > 0) return;
        clearInterval(minuterie);
        verifierPhoto(motKey, sens, photographier());
      }, 1000);
    }],
    ["Annuler", () => finirDessin("D'accord. Je garde ton mot.")]
  ]);
}

// Découpe le cadre, éclaircit le papier et recadre autour du trait. Renvoie null si la feuille est vide.
function photographier() {
  const vw = video.videoWidth, vh = video.videoHeight;
  const l = Math.round(vw * CADRE.l), h = Math.round(vh * CADRE.h);
  const c = document.createElement("canvas");
  c.width = l; c.height = h;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(video, vw * CADRE.x, vh * CADRE.y, l, h, 0, 0, l, h);

  const image = x.getImageData(0, 0, l, h), d = image.data;
  const gris = (i) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  const echantillon = [];
  for (let i = 0; i < d.length; i += 4 * 37) echantillon.push(gris(i));
  echantillon.sort((a, b) => a - b);
  const papier = echantillon[Math.floor(echantillon.length * 0.8)];   // clarté de la feuille

  let x0 = l, x1 = 0, y0 = h, y1 = 0, encre = 0;
  for (let i = 0; i < d.length; i += 4) {
    const couleur = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
    if (gris(i) < papier - 50 || couleur > 70) {          // trait sombre ou coloré
      const px = (i / 4) % l, py = Math.floor(i / 4 / l);
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      encre++;
    }
    const gain = 250 / Math.max(papier, 1);               // le papier devient presque blanc
    d[i] *= gain; d[i + 1] *= gain; d[i + 2] *= gain;
  }
  if (encre < l * h * 0.003) return null;
  x.putImageData(image, 0, 0);

  const m = 20;
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
  x1 = Math.min(l - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
  const r = document.createElement("canvas");
  r.width = x1 - x0 + 1; r.height = y1 - y0 + 1;
  r.getContext("2d").drawImage(c, x0, y0, r.width, r.height, 0, 0, r.width, r.height);
  return r.toDataURL();
}

function verifierPhoto(motKey, sens, url) {
  cadrage = false;
  if (!url) {
    dire("Je n'ai pas vu de trait.<br>Veux-tu réessayer ?");
    return afficherBoutons([
      ["Réessayer", () => preparerPhoto(motKey, sens)],
      ["Annuler", () => finirDessin("D'accord. Je garde ton mot.")]
    ]);
  }
  const apercu = new Image();
  apercu.src = url;
  apercu.alt = sens;
  apercu.className = "apercu";
  dire("Est-ce bien ton dessin ?");
  afficherBoutons([
    ["Oui, garde-le", () => adopterDessin(motKey, sens, apercu)],
    ["Recommencer", () => preparerPhoto(motKey, sens)],
    ["Annuler", () => finirDessin("D'accord. Je garde ton mot.")]
  ]);
  $("choix").prepend(apercu);
}

function adopterDessin(motKey, sens, img) {
  appris[motKey].dessin = img;                 // prend la place de l'élément dans le paysage
  appris[motKey].ne = performance.now();       // il réapparaît en douceur

  const liste = appris[motKey].elementDom.querySelector(".sens-list");
  let vignette = liste.querySelector("img");
  if (!vignette) { vignette = new Image(); liste.append(vignette); }
  vignette.src = img.src;
  vignette.alt = sens;

  note(659);
  finirDessin(`Voilà donc <em>${sens}</em>, pour toi.<br>Je le garde dans notre monde.`);
}

function finirDessin(message) {
  clearInterval(minuterie);
  cadrage = false;
  compte = 0;
  dire(message);
  reinitialiserChoix();
}

// ====== ANALYSE DES FORMES REÇUES ======
function comprendre(types, images) {
  if (enDialogue) return;

  const nouveaux = [];
  const dejaConnus = [];
  let reste = [...types];

  // Les mots à deux formes passent en premier
  for (const [mot, m] of Object.entries(MOTS).sort((a, b) => b[1].formes.length - a[1].formes.length)) {
    if (!m.formes.every((f) => reste.includes(f))) continue;
    reste = reste.filter((f) => !m.formes.includes(f));
    if (m.formes.length > 1) verrou = true;
    if (!appris[mot]) nouveaux.push(mot);
    else dejaConnus.push(mot);
  }

  // Cas 1 : Aucun nouveau mot, mais un mot déjà connu est rescanné -> on propose une autre définition !
  if (!nouveaux.length) {
    if (dejaConnus.length >= 1) {
      proposerAutreDefinition(dejaConnus[0], images);
      return;
    }
    if (types.length === 1 && types[0] === "carre") {
      dire("Un carré… comme un mur.<br>Seul, je ne sais pas encore ce que tu veux dire.");
    } else {
      dire("Je vois " + types.map((t) => NOMS[t]).join(" et ") + ".<br>Je ne comprends pas encore cette forme.");
    }
    note(196);
    return;
  }

  // Cas 2 : Nouveaux mots appris
  for (const mot of nouveaux) {
    const l = document.createElement("div");
    l.className = "mot";
    for (const f of MOTS[mot].formes) {
      if (images[f]) {
        const img = new Image();
        img.src = images[f];
        img.alt = NOMS[f];
        l.append(img);
      }
    }
    const sensList = document.createElement("div");
    sensList.className = "sens-list";
    const t = document.createElement("span");
    t.textContent = MOTS[mot].label;
    sensList.append(t);
    l.append(sensList);
    $("mots").append(l);
    l.scrollIntoView({ behavior: "smooth", block: "nearest" });

    appris[mot] = { ne: performance.now(), sensSecondaire: null, elementDom: l };
  }

  indices = 0;
  note(392);
  setTimeout(() => note(523), 300);

  const fini = Object.keys(appris).length === Object.keys(MOTS).length;
  if (fini) {
    dire("Je connais tous nos premiers mots.<br>Montre-moi à nouveau un dessin si tu veux lui donner un second sens.");
    $("indice").hidden = true;
  } else {
    dire(nouveaux.map((m) => MOTS[m].dit).join("<br>"));
  }
}

$("indice").onclick = () => {
  const manquants = Object.keys(MOTS).filter((m) => !appris[m]);
  if (manquants.length) {
    dire(MOTS[manquants[indices++ % manquants.length]].indice);
  } else {
    dire("Rescanne une forme déjà apprise pour lui donner un second sens.");
  }
};

// ====== CAMÉRA ======
const video = document.createElement("video");
video.muted = true;
video.playsInline = true;
const photo = document.createElement("canvas");
const P = photo.getContext("2d", { willReadFrequently: true });
const vue = $("vue");
const V = vue.getContext("2d");

$("go").onclick = async () => {
  try {
    const flux = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 } }, audio: false });
    video.srcObject = flux;
    await video.play();
    try { audio = new AudioContext(); } catch (e) {}
    photo.width = vue.width = CW;
    photo.height = vue.height = Math.round(CW * video.videoHeight / video.videoWidth);
    $("go").hidden = true;
    $("indice").hidden = false;
    dire("Il n'y a rien ici.<br>Dessine une forme, et montre-la-moi.");
    regarder();
  } catch (e) {
    $("etat").textContent = "Caméra indisponible. Vérifie l'autorisation, et ouvre la page en https ou localhost.";
  }
};

const suivi = {};
let signature = "", depuis = 0, traite = "", videDepuis = 0;

function regarder() {
  P.drawImage(video, 0, 0, photo.width, photo.height);
  const formes = detecterFormes(P.getImageData(0, 0, photo.width, photo.height).data, photo.height);
  const now = performance.now();

  for (const f of formes) {
    const s = suivi[f.type];
    suivi[f.type] = { n: s && now - s.vu < 500 ? s.n + 1 : 1, vu: now, forme: f };
  }

  const stables = Object.keys(suivi).filter((t) => suivi[t].n >= 3 && now - suivi[t].vu < 500).sort();
  const sig = stables.join("+");
  if (sig !== signature) {
    signature = sig;
    depuis = now;
  }

  V.save();
  V.translate(vue.width, 0);
  V.scale(-1, 1);
  V.drawImage(photo, 0, 0);
  V.strokeStyle = "#ffb52e";
  V.lineWidth = 3;
  for (const f of formes) V.strokeRect(f.x - 3, f.y - 3, f.w + 6, f.h + 6);
  V.restore();

  if (cadrage) {                       // cadre et compte à rebours pour la photo
    V.strokeStyle = "#e8862a";
    V.lineWidth = 3;
    V.setLineDash([12, 8]);
    V.strokeRect(vue.width * CADRE.x, vue.height * CADRE.y, vue.width * CADRE.l, vue.height * CADRE.h);
    V.setLineDash([]);
    if (compte > 0) {
      V.fillStyle = "#e8862a";
      V.font = "bold 72px Georgia";
      V.textAlign = "center";
      V.fillText(compte, vue.width / 2, vue.height / 2);
    }
  }

  // Quand la feuille est retirée (ou en cliquant sur rescan), on réinitialise le verrou de scan
  if (!formes.length) {
    if (!videDepuis) videDepuis = now;
  } else {
    videDepuis = 0;
  }
  if (videDepuis && now - videDepuis > 900) {
    traite = "";
    verrou = false;
  }

  if (cadrage) {
    $("etat").textContent = "Place ton dessin dans le cadre.";
  } else if (enDialogue) {
    $("etat").textContent = "Réponds à la question ci-dessus…";
  } else if (!sig) {
    $("etat").textContent = "J'attends. Prends ton temps.";
  } else {
    $("etat").textContent = "Je vois " + stables.map((t) => NOMS[t]).join(" et ") + ".";
    if (sig !== traite && !verrou) {
      const part = Math.min(1, (now - depuis) / 1800);
      V.strokeStyle = "#e8862a";
      V.lineWidth = 7;
      V.beginPath();
      V.arc(vue.width - 30, 30, 18, -Math.PI / 2, -Math.PI / 2 + part * 2 * Math.PI);
      V.stroke();

      if (part === 1) {
        traite = sig;
        const images = {};
        for (const t of stables) {
          const f = suivi[t].forme, c = document.createElement("canvas"), m = 8;
          c.width = f.w + 2 * m;
          c.height = f.h + 2 * m;
          c.getContext("2d").drawImage(photo, f.x - m, f.y - m, c.width, c.height, 0, 0, c.width, c.height);
          images[t] = c.toDataURL();
        }
        comprendre(stables, images);
      }
    } else if (sig === traite) {
      $("etat").textContent = "Retire la feuille pour rescanner ou montrer autre chose.";
    }
  }
  setTimeout(regarder, 130);
}

// Mode debug sans caméra (?debug) : touches 1 à 7
if (DEBUG) {
  addEventListener("keydown", (e) => {
    if (document.activeElement && document.activeElement.tagName === "INPUT") return;
    const t = [
      ["cercle"],
      ["carre"],
      ["triangle"],
      ["rectangle"],
      ["vague"],
      ["carre", "triangle"],
      ["cercle", "rectangle"]
    ][e.key - 1];
    if (t) comprendre(t, {});
  });
}

// Zone où apparaît le dessin du joueur pour chaque mot (640 × 320)
const PLACES = {
  soleil:   { x: 470, y: 20,  l: 100, h: 100 },
  montagne: { x: 20,  y: 60,  l: 520, h: 190 },
  riviere:  { x: 0,   y: 240, l: 640, h: 80 },
  pont:     { x: 260, y: 225, l: 120, h: 80 },
  maison:   { x: 440, y: 150, l: 105, h: 100 },
  arbre:    { x: 40,  y: 130, l: 105, h: 122 }
};

// Le dessin du joueur : son papier blanc se fond dans la page grâce au mode « multiply »
function poserDessin(img, p) {
  if (!img.naturalWidth) return;
  const l0 = Math.min(p.l, 150), h0 = Math.min(p.h, 120);
  const k = Math.min(l0 / img.naturalWidth, h0 / img.naturalHeight);
  const l = img.naturalWidth * k, h = img.naturalHeight * k;
  const x = p.x + (p.l - l) / 2, y = p.y + p.h - h;
  S.drawImage(img, x, y, l, h);
}

// ====== PAYSAGE ======
const S = $("scene").getContext("2d");
const poly = (pts, c) => {
  S.fillStyle = c;
  S.beginPath();
  pts.forEach((p, i) => (i ? S.lineTo(...p) : S.moveTo(...p)));
  S.fill();
};
const rond = (x, y, r, c) => {
  S.fillStyle = c;
  S.beginPath();
  S.arc(x, y, r, 0, 7);
  S.fill();
};
const bloc = (x, y, w, h, c) => {
  S.fillStyle = c;
  S.fillRect(x, y, w, h);
};

// ====== STYLE : crayonné naïf, couleurs lumineuses, papier blanc ======
function hasard(graine) {                 // hasard répétable : le trait ne tremble pas d'une image à l'autre
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Papier : blanc, avec un grain très léger et des fibres.
// Le paysage est dessiné sur 640 × 403 et affiché deux fois plus net (1280 × 806).
const papier = (() => {
  const c = document.createElement("canvas");
  c.width = 1280; c.height = 806;
  const x = c.getContext("2d"), r = hasard(7);
  x.scale(2, 2);
  x.fillStyle = "#fffefb"; x.fillRect(0, 0, 640, 403);
  const teintes = ["255,205,215", "205,230,255", "255,243,200"];
  for (let i = 0; i < 6; i++) {
    const px = r() * 640, py = r() * 403, g = x.createRadialGradient(px, py, 0, px, py, 90 + r() * 80);
    g.addColorStop(0, `rgba(${teintes[i % 3]},.12)`); g.addColorStop(1, `rgba(${teintes[i % 3]},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 640, 403);
  }
  for (let i = 0; i < 6000; i++) {
    x.fillStyle = `rgba(150,120,90,${0.02 + r() * 0.05})`;
    x.fillRect(r() * 640, r() * 403, 1 + r() * 1.5, 1 + r() * 1.5);
  }
  x.lineWidth = 0.6;
  for (let i = 0; i < 200; i++) {
    const px = r() * 640, py = r() * 403, a = r() * 6.28, l = 4 + r() * 10;
    x.strokeStyle = `rgba(160,130,100,${0.04 + r() * 0.05})`;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  return c;
})();

const milieu = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// Découpe chaque côté en petits morceaux légèrement décalés : un trait fait à la main
function affiner(pts, r, tremble) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], k = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 16));
    for (let j = 0; j < k; j++) {
      const u = j / k;
      out.push([a[0] + (b[0] - a[0]) * u + (r() - 0.5) * tremble, a[1] + (b[1] - a[1]) * u + (r() - 0.5) * tremble]);
    }
  }
  return out;
}

function chemin(c, pts, lisse) {
  c.beginPath();
  if (lisse) {                            // courbe arrondie qui passe près des points
    const n = pts.length;
    c.moveTo(...milieu(pts[0], pts[1]));
    for (let i = 1; i <= n; i++) c.quadraticCurveTo(pts[i % n][0], pts[i % n][1], ...milieu(pts[i % n], pts[(i + 1) % n]));
  } else {
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
  }
  c.closePath();
}

function blob(cx, cy, rx, ry, r, irr = 0.06, n = 14) {      // un rond ou un ovale pas tout à fait régulier
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283, k = 1 + (r() - 0.5) * 2 * irr;
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  return pts;
}

// Contour au crayon : deux passages, un net et un plus pâle, légèrement décalés
function trait(c, poly, lisse, crayon, r, ep = 1.6) {
  c.save();
  c.strokeStyle = crayon; c.lineCap = c.lineJoin = "round";
  for (let p = 0; p < 2; p++) {
    c.globalAlpha = p ? 0.35 : 0.8; c.lineWidth = p ? 1 : ep;
    c.save(); c.translate((r() - 0.5) * 2, (r() - 0.5) * 2); chemin(c, poly, lisse); c.stroke(); c.restore();
  }
  c.restore();
}

// Lavis d'aquarelle : couleur translucide à halo, légèrement décalée du trait,
// pigment qui s'accumule sur les bords, quelques taches plus claires ou plus foncées
function colorier(c, pts, lisse, fond, crayon, r, o = {}) {
  const poly = lisse ? pts : affiner(pts, r, 1.6);
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  c.save();                               // sous-couche blanche : une aquarelle posée sur une autre reste claire
  chemin(c, poly, lisse); c.fillStyle = "#fff"; c.fill();
  c.restore();
  c.save();
  c.translate(2.5, 2); c.globalAlpha = o.alpha ?? 0.72;
  c.shadowColor = o.lueur || fond; c.shadowBlur = (o.halo ?? 16) * (c.getTransform().a || 1); c.fillStyle = fond;
  chemin(c, poly, lisse); c.fill();
  c.restore();
  c.save();
  chemin(c, poly, lisse); c.clip();
  for (let i = 0; i < 5; i++) {           // taches du lavis
    const px = x0 + r() * (x1 - x0), py = y0 + r() * (y1 - y0), rad = (0.25 + r() * 0.3) * Math.max(x1 - x0, y1 - y0);
    const g = c.createRadialGradient(px, py, 0, px, py, rad), sombre = i % 2 === 0;
    g.addColorStop(0, sombre ? "rgba(0,0,0,.07)" : "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  c.strokeStyle = crayon; c.globalAlpha = 0.2; c.lineWidth = 8; c.lineJoin = "round";   // bord plus pigmenté
  chemin(c, poly, lisse); c.stroke();
  c.restore();
  trait(c, poly, lisse, crayon, r);
}

function ligne(c, x1, y1, x2, y2, couleur, r, ep = 2.2) {
  c.save();
  c.strokeStyle = couleur; c.lineCap = "round";
  for (let p = 0; p < 2; p++) {
    c.globalAlpha = p ? 0.35 : 0.8; c.lineWidth = p ? 1 : ep * 0.7;
    c.beginPath();
    c.moveTo(x1 + (r() - 0.5) * 1.5, y1 + (r() - 0.5) * 1.5);
    c.quadraticCurveTo((x1 + x2) / 2 + (r() - 0.5) * 5, (y1 + y2) / 2 + (r() - 0.5) * 5, x2 + (r() - 0.5) * 1.5, y2 + (r() - 0.5) * 1.5);
    c.stroke();
  }
  c.restore();
}

function visage(c, x, y, s, couleur) {    // deux points, un sourire, deux joues
  c.fillStyle = couleur;
  for (const d of [-1, 1]) { c.beginPath(); c.arc(x + d * s * 0.28, y, s * 0.07, 0, 6.3); c.fill(); }
  c.strokeStyle = couleur; c.lineWidth = 1.8; c.lineCap = "round";
  c.beginPath(); c.arc(x, y + s * 0.12, s * 0.14, 0.2, Math.PI - 0.2); c.stroke();
  c.fillStyle = "rgba(240,110,125,.4)";
  for (const d of [-1, 1]) { c.beginPath(); c.ellipse(x + d * s * 0.5, y + s * 0.16, s * 0.12, s * 0.08, 0, 0, 6.3); c.fill(); }
}

// Chaque élément est dessiné une seule fois, en haute définition (x2), puis réutilisé
const Q = 2;
const SPRITES = {};
function sprite(nom, graine, dessiner, w = 640, h = 320) {
  if (!SPRITES[nom]) {
    const c = document.createElement("canvas");
    c.width = w * Q; c.height = h * Q;
    const x = c.getContext("2d");
    x.scale(Q, Q);
    dessiner(x, hasard(graine));
    SPRITES[nom] = c;
  }
  return SPRITES[nom];
}
function poser(img, x, y) { S.drawImage(img, x, y, img.width / Q, img.height / Q); }

// Palette aquarelle : vert tendre, bleu-gris, sable, rose saumon, et le corail lumineux en accent
const COUL = {
  vert: ["#c3e6b6", "#86b878"], bleu: ["#bccdee", "#7d95cf"], eau: ["#c9ddf3", "#7d95cf"],
  sable: ["#ecd9ab", "#b49a6a"], chair: ["#f8d6cc", "#e07a85"], corail: ["#f58a93", "#e0505f"],
  pele: ["#f6e6b0", "#c9a24d"]
};
const ELEMENTS = {
  soleil(t, info) {
    const cx = 520, cy = 70, k = info.sensSecondaire ? 1.3 + Math.sin(t / 800) * 0.1 : 1;
    const g = S.createRadialGradient(cx, cy, 8, cx, cy, 90 * k);
    g.addColorStop(0, "rgba(255,130,135,.5)"); g.addColorStop(1, "rgba(255,130,135,0)");
    S.fillStyle = g; S.fillRect(cx - 130, cy - 130, 260, 260);
    poser(sprite("soleil", 11, (c, r) => {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * 6.283 + 0.1, l = 46 + r() * 4, m = 60 + r() * 10;
        ligne(c, cx + Math.cos(a) * l, cy + Math.sin(a) * l, cx + Math.cos(a) * m, cy + Math.sin(a) * m, "#f0a08a", r, 2.4);
      }
      colorier(c, blob(cx, cy, 33, 33, r, 0.05), true, "#ffb7a0", "#e0505f", r, { halo: 20, lueur: "#ff7f8a", alpha: 0.8 });
    }), 0, 0);
  },
  montagne() {
    poser(sprite("montagne", 23, (c, r) => {
      colorier(c, [[20, 250], [200, 62], [380, 250]], false, ...COUL.bleu, r);
      colorier(c, [[163, 99], [200, 62], [237, 99], [216, 93], [200, 106], [182, 93]], false, "#f5f9ff", "#9fb3de", r, { halo: 6, alpha: 0.9 });
      colorier(c, [[240, 250], [390, 122], [540, 250]], false, ...COUL.vert, r);
    }), 0, 0);
  },
  riviere(t) {
    poser(sprite("riviere", 31, (c, r) => {      // plus large que le paysage : elle sort de la bulle des deux côtés
      colorier(c, [[168, 254], [832, 250], [832, 304], [168, 306]], false, ...COUL.eau, r, { halo: 8 });
    }, 1000, 320), -180, 0);
    S.save();
    S.strokeStyle = "#8aa6d8"; S.lineWidth = 1.6; S.lineCap = "round"; S.globalAlpha *= 0.7;
    for (const y of [268, 286]) {
      S.beginPath();
      for (let x = -200; x <= 840; x += 8) S.lineTo(x, y + Math.sin(x / 26 - t / 600 + y) * 4);
      S.stroke();
    }
    S.restore();
    const poisson = sprite("poisson", 5, (c, r) => {       // le petit poisson corail de la référence
      colorier(c, [[16, 18], [2, 6], [2, 30]], false, ...COUL.corail, r, { halo: 10 });
      colorier(c, blob(36, 18, 22, 11, r, 0.04, 12), true, "#f79aa2", COUL.corail[1], r, { halo: 14, lueur: "#ff6b78", alpha: 0.85 });
      for (let i = 0; i < 4; i++) ligne(c, 26 + i * 6, 11, 26 + i * 6, 25, "#e0505f", r, 1.2);
      c.fillStyle = "#b23a47"; c.beginPath(); c.arc(46, 15, 1.8, 0, 6.3); c.fill();
    }, 70, 36);
    poser(poisson, ((t / 35) % 760) - 80, 266 + Math.sin(t / 500) * 3);
  },
  pont() {
    poser(sprite("pont", 41, (c, r) => {
      colorier(c, [[272, 302], [282, 264], [320, 246], [358, 264], [368, 302], [350, 302], [342, 276], [320, 264], [298, 276], [290, 302]], true, ...COUL.sable, r);
      colorier(c, [[260, 252], [380, 250], [380, 266], [260, 268]], false, "#f1e0b6", COUL.sable[1], r);
      for (const x of [272, 296, 320, 344, 368]) ligne(c, x, 252, x, 236, "#e0707a", r, 1.8);
      ligne(c, 270, 238, 370, 236, "#e0707a", r, 2);
    }), 0, 0);
  },
  maison(t, info) {
    if (info.sensSecondaire) {              // la fenêtre brille davantage
      const g = S.createRadialGradient(477, 217, 4, 477, 217, 50 + Math.sin(t / 700) * 6);
      g.addColorStop(0, "rgba(255,225,130,.65)"); g.addColorStop(1, "rgba(255,225,130,0)");
      S.fillStyle = g; S.fillRect(420, 160, 120, 120);
    }
    poser(sprite("maison", 53, (c, r) => {
      colorier(c, [[510, 164], [524, 164], [524, 186], [510, 186]], false, ...COUL.sable, r, { halo: 4 });
      colorier(c, [[455, 196], [529, 196], [529, 250], [455, 250]], false, ...COUL.chair, r);
      colorier(c, [[443, 198], [492, 152], [541, 198]], false, ...COUL.corail, r, { lueur: "#ff6b78" });
      colorier(c, [[468, 208], [487, 208], [487, 227], [468, 227]], false, ...COUL.pele, r, { halo: 12 });
      ligne(c, 477, 208, 477, 227, COUL.pele[1], r, 1.4);
      ligne(c, 468, 217, 487, 217, COUL.pele[1], r, 1.4);
      colorier(c, [[500, 218], [518, 218], [518, 250], [500, 250]], false, ...COUL.bleu, r, { halo: 4 });
    }), 0, 0);
  },
  arbre(t) {
    S.save();
    S.translate(91, 252); S.rotate(Math.sin(t / 1500) * 0.025); S.translate(-91, -252);   // il se balance
    poser(sprite("arbre", 67, (c, r) => {
      colorier(c, [[84, 188], [98, 188], [101, 252], [82, 252]], false, "#e0c897", "#a88e5a", r);
      colorier(c, blob(66, 194, 26, 22, r, 0.08), true, ...COUL.vert, r);
      colorier(c, blob(117, 192, 28, 24, r, 0.08), true, ...COUL.vert, r);
      colorier(c, blob(91, 168, 38, 34, r, 0.06), true, "#cfeac2", COUL.vert[1], r);
      for (const [x, y] of [[78, 160], [100, 172], [88, 184], [112, 160], [66, 188]])
        colorier(c, blob(x, y, 5, 5, r, 0.1, 8), true, ...COUL.corail, r, { halo: 8, lueur: "#ff6b78" });
    }), 0, 0);
    S.restore();
  }
};

// Le paysage est réduit et centré pour rester à l'intérieur de la bulle
const ECHELLE = 0.9, DX = 34, DY = 42;

function peindre(t) {
  S.setTransform(1, 0, 0, 1, 0, 0);
  S.globalCompositeOperation = "source-over";
  S.globalAlpha = 1;
  S.drawImage(papier, 0, 0);
  S.setTransform(2 * ECHELLE, 0, 0, 2 * ECHELLE, 2 * DX, 2 * DY);
  for (const [mot, dessiner] of Object.entries(ELEMENTS)) {
    const info = appris[mot];
    if (!info) continue;
    S.globalAlpha = Math.max(0, Math.min(1, (t - info.ne) / 2500));
    if (info.dessin) {                                // le papier blanc du joueur se fond dans la page
      S.globalCompositeOperation = "multiply";
      poserDessin(info.dessin, PLACES[mot]);
      S.globalCompositeOperation = "source-over";
    } else dessiner(t, info);
  }
  S.globalAlpha = 1;
  S.setTransform(1, 0, 0, 1, 0, 0);
  requestAnimationFrame(peindre);
}
requestAnimationFrame(peindre);
