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
  $("parole").style.opacity = 0;
  clearTimeout(dire.t);
  dire.t = setTimeout(() => {
    $("parole").innerHTML = texte;
    $("parole").style.opacity = 1;
  }, 400);
}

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

function peindreCiel() {
  const ciel = S.createLinearGradient(0, 0, 0, 320);
  ciel.addColorStop(0, "#5f8cbe");
  ciel.addColorStop(1, "#f3bd90");
  bloc(0, 0, 640, 320, ciel);
}

// Le dessin du joueur : posé comme un bout de papier, lisible de jour comme de nuit
function poserDessin(img, p) {
  if (!img.naturalWidth) return;
  const l0 = Math.min(p.l, 150), h0 = Math.min(p.h, 120);
  const k = Math.min(l0 / img.naturalWidth, h0 / img.naturalHeight);
  const l = img.naturalWidth * k, h = img.naturalHeight * k;
  const x = p.x + (p.l - l) / 2, y = p.y + p.h - h;
  bloc(x - 4, y - 4, l + 8, h + 8, "#fdfaf2");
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

const ELEMENTS = {
  soleil(t, info) {
    const ciel = S.createLinearGradient(0, 0, 0, 320);
    ciel.addColorStop(0, "#5f8cbe");
    ciel.addColorStop(1, "#f3bd90");
    bloc(0, 0, 640, 320, ciel);
    // Halo plus chaud si le soleil a un second sens
    const halo = info.sensSecondaire ? 68 + Math.sin(t / 800) * 6 : 52;
    rond(520, 70, halo, "#ffe08a44");
    rond(520, 70, 32, "#ffe08a");
  },
  montagne() {
    poly([[20, 250], [200, 60], [380, 250]], "#4a5a7a");
    poly([[163, 99], [200, 60], [237, 99], [215, 92], [200, 104], [182, 92]], "#eef0f5");
    poly([[240, 250], [390, 120], [540, 250]], "#394866");
  },
  riviere(t) {
    for (let y = 255; y < 295; y += 2) bloc(0, y, 640, 2, "#3d7ea6");
    S.strokeStyle = "#ffffff66";
    S.lineWidth = 2;
    for (const y of [265, 283]) {
      S.beginPath();
      for (let x = 0; x <= 640; x += 8) S.lineTo(x, y + Math.sin(x / 28 - t / 600) * 4);
      S.stroke();
    }
  },
  pont() {
    S.strokeStyle = "#a8855c";
    S.lineWidth = 10;
    S.beginPath();
    S.moveTo(280, 300);
    S.quadraticCurveTo(320, 230, 360, 300);
    S.stroke();
    bloc(270, 258, 100, 8, "#c49a6c");
  },
  maison(t, info) {
    bloc(455, 195, 74, 55, "#d8c3a5");
    poly([[445, 196], [492, 155], [539, 196]], "#9c5546");
    // Fenêtre allumée encore plus vivement si second sens
    bloc(468, 208, 18, 18, info.sensSecondaire ? "#fff1a8" : "#ffd57a");
    bloc(500, 218, 18, 32, "#5a4030");
  },
  arbre(t) {
    bloc(84, 190, 14, 62, "#6b4a32");
    const b = Math.sin(t / 1500) * 3;
    rond(91 + b, 170, 36, "#4f8a5b");
    rond(68 + b, 192, 24, "#457a51");
    rond(115 + b, 190, 26, "#457a51");
  }
};

function peindre(t) {
  S.globalAlpha = 1;
  bloc(0, 0, 640, 320, "#0c1122");
  for (const [mot, dessiner] of Object.entries(ELEMENTS)) {
    const info = appris[mot];
    if (!info) continue;
    S.globalAlpha = Math.max(0, Math.min(1, (t - info.ne) / 2500));
    if (info.dessin) {                      // le dessin du joueur remplace le décor par défaut
      if (mot === "soleil") peindreCiel();
      poserDessin(info.dessin, PLACES[mot]);
    } else {
      dessiner(t, info);
    }
  }
  S.globalAlpha = 1;
  requestAnimationFrame(peindre);
}
requestAnimationFrame(peindre);
