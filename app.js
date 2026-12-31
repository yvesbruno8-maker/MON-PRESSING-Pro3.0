/* Écrans et enregistrement. Les calculs sont dans logic.js. */
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const F = n => Number(n || 0).toLocaleString('fr-FR') + ' F';
const MODES = ['Espèces', 'Orange Money', 'MTN MoMo', 'Wave'];
const CATEGORIES = ['Carburant', 'Produits', 'Salaires', 'Loyer', 'Électricité', 'Autres'];
const ROLES = { 'ADMIN': 'Administrateur général', 'Coordonnateur': 'Coordonnateur', 'Caissière': 'Caissière', 'Zone Technique': 'Laveur' };
const ONGLETS = [
  ['caisse', '📥 CAISSE', ['ADMIN', 'Caissière']],
  ['atelier', '👕 ATELIER', ['ADMIN', 'Coordonnateur', 'Caissière', 'Zone Technique']],
  ['photos', '📷 PHOTOS', ['ADMIN', 'Coordonnateur', 'Caissière', 'Zone Technique']],
  ['rapport', '📊 JOUR', ['ADMIN', 'Coordonnateur', 'Caissière']],
  ['bord', '📈 BORD', ['ADMIN', 'Coordonnateur']],
  ['impayes', '⏳ DUS', ['ADMIN', 'Coordonnateur', 'Caissière']],
  ['stocks', '🧼 STOCKS', ['ADMIN', 'Coordonnateur', 'Zone Technique']],
  ['logs', '📜 LOGS', ['ADMIN', 'Coordonnateur']],
  ['admin', '👑 ADMIN', ['ADMIN']]
];

let data = { orders: [], users: {}, achats: [], logs: [], stocks: null, GRILLE: null };
let currentUser = null, panier = [], db = null, connecte = false, monUid = null, installation = false;
/* Ces identifiants sont publics par nature : la protection vient des règles (database.rules.json). */
const CONFIG = {
  apiKey: 'AIzaSyCk8J1YK7wzxV2HrL_W03JsLmFhJ1CLbgg',
  authDomain: 'super-clean-pressing-21f21.firebaseapp.com',
  databaseURL: 'https://super-clean-pressing-21f21-default-rtdb.firebaseio.com',
  projectId: 'super-clean-pressing-21f21',
  appId: '1:309200018722:web:80ec62fb73a1afc50ed97b'
};
const courriel = login => `${login}@superclean.local`;
const personnel = () => Object.entries(data.users || {}).map(([uid, u]) => ({ uid, ...u }));
const STOCKS_DEPART = [{ id: 'savon', nom: 'Savon', qte: 100, unite: 'L' }, { id: 'housses', nom: 'Housses', qte: 500, unite: 'pcs' },
  { id: 'parfum', nom: 'Parfum', qte: 0, unite: 'L' }, { id: 'anticouleur', nom: 'Feuilles anti couleur', qte: 0, unite: 'pcs' },
  { id: 'antirouille', nom: 'Détachant antirouille', qte: 0, unite: 'L' }, { id: 'emb-petit', nom: 'Emballage plastique petit', qte: 0, unite: 'pcs' },
  { id: 'emb-moyen', nom: 'Emballage plastique moyen', qte: 0, unite: 'pcs' }, { id: 'emb-grand', nom: 'Emballage plastique grand', qte: 0, unite: 'pcs' }];
/* Les tarifs saisis par l'administrateur complètent la fiche ; les copies de l'ancienne grille sont ignorées. */
const grille = () => {
  const g = JSON.parse(JSON.stringify(GRILLE_OFFICIELLE));
  Object.entries(data.GRILLE || {}).forEach(([c, arts]) => Object.entries(arts || {}).forEach(([a, p]) => {
    if (ANCIENNE_GRILLE[c]?.[a] !== p) g[c] = { ...g[c], [a]: p };
  }));
  return g;
};
/* Liste de départ complétée par les quantités en ligne et les produits ajoutés. */
const fusionStocks = v => {
  const en = SC.liste(v);
  return [...STOCKS_DEPART.map(d => en.find(s => s.id === d.id) || d), ...en.filter(s => !STOCKS_DEPART.some(d => d.id === s.id))];
};
const stocks = () => fusionStocks(data.stocks);

/* ---------- Enregistrement ----------
   Chaque écriture repart de la valeur en ligne (transaction) : deux téléphones ne s'écrasent pas. */
async function modifier(cle, fn) {
  if (!connecte) { alert('Pas de connexion : rien n’a été enregistré. Réessayez.'); return false; }
  try { return (await db.ref(cle).transaction(v => fn(v))).committed; }
  catch (e) { alert('Enregistrement refusé : ' + e.message); return false; }
}
async function journal(texte) {
  try { await db.ref('logs').push({ ts: Date.now(), quand: new Date().toLocaleString('fr-FR'), qui: currentUser.nom, texte }); } catch (e) { console.warn(e); }
}
const modifierTicket = (id, fn) => modifier('orders', v => {
  const l = SC.liste(v), c = l.find(x => String(x.id) === String(id));
  if (!c || fn(c) === false) return; // annule si le ticket a changé
  return l;
});
const erreur = t => { $('login-error').textContent = t; };

/* ---------- Comptes (Firebase Authentication) ---------- */
function demarrer() {
  try {
    firebase.initializeApp(CONFIG);
    db = firebase.database();
    db.ref('.info/connected').on('value', s => {
      connecte = !!s.val();
      $('sync-status').className = 'sync-tag ' + (connecte ? 'online' : 'offline');
      $('sync-status').textContent = connecte ? 'SYNCHRO : LIVE' : 'HORS LIGNE';
    });
    firebase.auth().onAuthStateChanged(u => { if (u && !installation) suivreProfil(u.uid); });
  } catch (e) { erreur('Service injoignable. Vérifiez Internet puis rechargez la page.'); }
}
function suivreProfil(uid) {
  if (monUid === uid) return;
  monUid = uid;
  db.ref('users/' + uid).on('value', s => {
    const p = s.val();
    if (currentUser) { // compte bloqué ou rôle changé : on ferme
      if (!p || !p.actif || p.role !== currentUser.role) sortir();
      return;
    }
    if (!p) return refuser('Ce compte n’est pas autorisé.');
    if (!p.actif) return refuser('COMPTE BLOQUÉ !');
    ouvrir({ uid, ...p });
  }, () => refuser('Accès refusé. Les nouvelles règles sont-elles publiées ?'));
}
async function refuser(texte) {
  db.ref('users/' + monUid).off(); monUid = null; erreur(texte);
  await firebase.auth().signOut();
}
async function sortir() { await firebase.auth().signOut(); location.reload(); }
/* Crée le compte, ou le reprend s'il existe déjà avec le même mot de passe. */
async function creerAcces(auth, login, pass) {
  try { return (await auth.createUserWithEmailAndPassword(courriel(login), pass)).user.uid; }
  catch (e) {
    if (e.code !== 'auth/email-already-in-use') throw e;
    return (await auth.signInWithEmailAndPassword(courriel(login), pass)).user.uid;
  }
}
const saisieValide = (login, pass) => /^[a-z0-9._-]{3,30}$/.test(login) && pass.length >= 6;
const REGLE_SAISIE = 'Identifiant : 3 lettres ou chiffres minimum, sans espace ni accent. Mot de passe : 6 caractères minimum.';
async function connexion() {
  const login = $('u-login').value.trim().toLowerCase(), pass = $('u-pass').value, nom = $('u-nom').value.trim();
  erreur('');
  if (!saisieValide(login, pass)) return erreur(REGLE_SAISIE);
  try {
    if (!$('premier').checked) {
      const u = (await firebase.auth().signInWithEmailAndPassword(courriel(login), pass)).user;
      return suivreProfil(u.uid);
    }
    if (!nom) return erreur('Écrivez votre nom.');
    installation = true;
    const uid = await creerAcces(firebase.auth(), login, pass);
    try { await db.ref('users/' + uid).set({ nom, login, role: 'ADMIN', actif: true }); }
    catch (e) { await firebase.auth().signOut(); return erreur('Refusé : un administrateur existe déjà, ou les règles ne sont pas publiées.'); }
    suivreProfil(uid);
  } catch (e) {
    erreur(e.code === 'auth/network-request-failed' ? 'Pas de connexion Internet.' : 'Identifiants incorrects.');
  } finally { installation = false; }
}
function ouvrir(u) {
  currentUser = u;
  $('auth-screen').classList.add('hidden'); $('app').classList.remove('hidden');
  $('u-name-top').textContent = u.nom; $('u-role-top').textContent = ROLES[u.role] || u.role;
  const miens = ONGLETS.filter(o => o[2].includes(u.role));
  $('main-nav').innerHTML = miens.map(o => `<button id="btn-${o[0]}" onclick="tab('${o[0]}')">${o[1]}</button>`).join('');
  $('admin-stock-control').classList.toggle('hidden', u.role !== 'ADMIN');
  $('lien-supero').classList.toggle('hidden', u.role !== 'ADMIN');
  $('rap-jour').value = SC.jour(Date.now()); $('bord-mois').value = SC.jour(Date.now()).slice(0, 7);
  initListes(); rafraichir();
  if (miens.length) tab(miens[0][0]);
  Photos.ouvrir({ db, chemin: 'photos', moi: u, roles: ROLES, envoi: u.role !== 'Coordonnateur', suppression: u.role === 'ADMIN', connecte: () => connecte });
  const cles = ['orders', 'stocks', 'GRILLE'];
  if (u.role !== 'Zone Technique') cles.push('achats');
  if (['ADMIN', 'Coordonnateur'].includes(u.role)) cles.push('logs');
  if (u.role === 'ADMIN') cles.push('users');
  cles.forEach(k => db.ref(k).on('value', s => { data[k] = s.val(); if (k === 'GRILLE') initListes(); rafraichir(); },
    e => alert('Lecture refusée : ' + e.message)));
}
function tab(nom) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.add('hidden'));
  document.querySelectorAll('.nav-bar button').forEach(b => b.classList.toggle('active', b.id === 'btn-' + nom));
  $('section-' + nom).classList.remove('hidden');
}

/* ---------- Caisse ---------- */
const options = l => l.map(x => `<option>${esc(x)}</option>`).join('');
function initListes() {
  $('mode-pay').innerHTML = options(MODES); $('achat-categorie').innerHTML = options(CATEGORIES);
  $('select-article').innerHTML = '<option value="">-- Article --</option>' + Object.entries(grille()).map(([c, arts]) =>
    `<optgroup label="${esc(c)}">${Object.entries(arts).map(([a, p]) => `<option value="${esc(p)}">${esc(a)}</option>`).join('')}</optgroup>`).join('');
}
const totalPanier = () => panier.reduce((s, a) => s + a.prix, 0);
function renderPanier() {
  $('total-caisse').textContent = F(totalPanier());
  $('panier-liste').innerHTML = panier.map((x, i) => `<div class="item-row"><b>${esc(x.nom)}</b> <span>${F(x.prix)} <button class="btn-mini" onclick="panier.splice(${i},1);renderPanier()">✕</button></span></div>`).join('');
  $('reste-caisse').textContent = 'Reste : ' + F(totalPanier() - (Number($('paye-caisse').value) || 0));
}
function ajouterAuPanier() {
  const s = $('select-article'), p = Number($('prix-final').value);
  if (!s.value || !(p > 0)) return alert('Choisissez un article et un prix.');
  const o = s.options[s.selectedIndex], enfant = o.parentNode.label === 'VÊTEMENTS ENFANTS' ? ' (enfant)' : '';
  panier.push({ uid: Date.now(), nom: o.text + enfant, prix: p, pret: false });
  s.value = ''; $('prix-final').value = ''; renderPanier();
}
let occupe = false; // évite le double appui
async function unique(fn) { if (occupe) return; occupe = true; try { await fn(); } finally { occupe = false; } }

async function validerCommande() {
  const nom = $('client-nom').value.trim(), total = totalPanier(), avance = Number($('paye-caisse').value) || 0;
  const voulu = Number($('num-ticket').value) || 0;
  if (!nom || !panier.length) return alert('Nom du client et au moins un article.');
  if (avance < 0 || avance > total) return alert('La somme reçue doit être entre 0 et le total.');
  const cmd = { client: nom, tel: $('tel-client').value.trim(), articles: [...panier], total, paye: avance,
    paiements: avance ? [{ date: SC.jour(Date.now()), montant: avance, mode: $('mode-pay').value, agent: currentUser.nom }] : [],
    retrait: $('date-retrait').value, timestamp: Date.now(), agent: currentUser.nom, statut: 'En cours' };
  let numero = 0, doublon = false;
  const ok = await modifier('orders', v => {
    const l = SC.liste(v);
    numero = voulu || SC.prochainNumero(l);
    doublon = l.some(c => Number(c.id) === numero);
    if (doublon) return l; // aucun changement
    return [{ ...cmd, id: numero }, ...l];
  });
  if (doublon) return alert(`La facture n° ${numero} existe déjà.`);
  if (!ok) return;
  await journal(`Facture ${numero} : ${F(total)}, reçu ${F(avance)}`);
  panier = []; ['num-ticket', 'tel-client', 'client-nom', 'date-retrait', 'paye-caisse'].forEach(i => { $(i).value = ''; });
  renderPanier();
  alert(`Facture n° ${numero} enregistrée. Reste : ${F(total - avance)}`);
}

async function enregistrerAchat() {
  const montant = Number($('achat-montant').value), motif = $('achat-motif').value.trim(), categorie = $('achat-categorie').value;
  if (!(montant > 0)) return alert('Indiquez le montant.');
  if (!await modifier('achats', v => [{ date: SC.jour(Date.now()), categorie, motif, montant, agent: currentUser.nom }, ...SC.liste(v)])) return;
  await journal(`Dépense ${categorie} : ${F(montant)} ${motif}`);
  $('achat-montant').value = ''; $('achat-motif').value = '';
  alert('Dépense enregistrée.');
}

async function encaisser(id) {
  const c = SC.liste(data.orders).find(x => String(x.id) === String(id));
  const du = SC.reste(c);
  const saisi = prompt(`Facture ${id} : reste ${F(du)}.\nSomme reçue :`, du);
  if (saisi === null) return;
  const montant = Number(saisi);
  if (!(montant > 0) || montant > du) return alert('Somme incorrecte.');
  const choix = prompt('Mode de paiement :\n' + MODES.map((m, i) => `${i + 1} = ${m}`).join('\n'), '1');
  if (choix === null) return;
  const mode = MODES[Number(choix) - 1];
  if (!mode) return alert('Mode incorrect.');
  const ok = await modifierTicket(id, t => {
    if (montant > SC.reste(t)) return false;
    t.paiements = [...SC.paiements(t), { date: SC.jour(Date.now()), montant, mode, agent: currentUser.nom }];
    t.paye = SC.paye(t);
  });
  if (ok) await journal(`Encaissement facture ${id} : ${F(montant)} (${mode})${ancien(c)}`);
}
const ancien = c => SC.ancienne(c, SC.jour(Date.now())) ? ` — facture d’un mois précédent (déposée le ${dateFr(SC.dateDepot(c))})` : '';
/* Le client reprend une partie de son argent : versement négatif, avec le motif. */
async function rembourser(id) {
  const c = SC.liste(data.orders).find(x => String(x.id) === String(id));
  const verse = SC.paye(c);
  const saisi = prompt(`Facture ${id} : versé ${F(verse)}.\nSomme rendue au client :`);
  if (saisi === null) return;
  const montant = Number(saisi);
  if (!(montant > 0) || montant > verse) return alert('Somme incorrecte.');
  const motif = (prompt('Motif du remboursement :') || '').trim();
  if (!motif) return alert('Le motif est obligatoire : rien n’a été enregistré.');
  const choix = prompt('Argent rendu par :\n' + MODES.map((m, i) => `${i + 1} = ${m}`).join('\n'), '1');
  if (choix === null) return;
  const mode = MODES[Number(choix) - 1];
  if (!mode) return alert('Mode incorrect.');
  const ok = await modifierTicket(id, t => {
    if (montant > SC.paye(t)) return false;
    t.paiements = [...SC.paiements(t), { date: SC.jour(Date.now()), montant: -montant, mode, motif, agent: currentUser.nom }];
    t.paye = SC.paye(t);
  });
  if (ok) await journal(`Remboursement facture ${id} : ${F(montant)} (${mode}), motif : ${motif}${ancien(c)}`);
}
/* La facture reste dans les comptes (numéro, versements) mais n'est plus due ni à traiter. */
async function annulerFacture(id) {
  if (currentUser.role !== 'ADMIN') return;
  const c = SC.liste(data.orders).find(x => String(x.id) === String(id));
  const verse = SC.paye(c);
  const motif = (prompt(`Annuler la facture ${id} (${c.client}).\nMotif :`) || '').trim();
  if (!motif) return alert('Le motif est obligatoire : la facture n’est pas annulée.');
  let rendu = 0, mode = MODES[0];
  if (verse > 0) {
    const saisi = prompt(`Versé : ${F(verse)}.\nSomme rendue au client (0 si rien) :`, verse);
    if (saisi === null) return;
    rendu = Number(saisi);
    if (saisi.trim() === '' || !(rendu >= 0) || rendu > verse) return alert('Somme incorrecte : la facture n’est pas annulée.');
  }
  if (rendu) {
    const choix = prompt('Argent rendu par :\n' + MODES.map((m, i) => `${i + 1} = ${m}`).join('\n'), '1');
    if (choix === null) return;
    mode = MODES[Number(choix) - 1];
    if (!mode) return alert('Mode incorrect : la facture n’est pas annulée.');
  }
  if (!confirm(`Confirmer l’annulation de la facture ${id} ?\nSomme rendue : ${F(rendu)}`)) return;
  const ok = await modifierTicket(id, t => {
    if (t.statut === 'Annulée' || SC.paye(t) !== verse) return false;
    if (rendu) t.paiements = [...SC.paiements(t), { date: SC.jour(Date.now()), montant: -rendu, mode, motif: 'Annulation : ' + motif, agent: currentUser.nom }];
    t.paye = SC.paye(t);
    t.statut = 'Annulée';
    t.annulation = { date: SC.jour(Date.now()), motif, agent: currentUser.nom };
  });
  if (ok) await journal(`Facture ${id} ANNULÉE, rendu ${F(rendu)}, motif : ${motif}${ancien(c)}`);
}
/* Facture du cahier papier, déposée avant d'être saisie dans l'application. */
async function reprendreFacture() {
  const id = Number($('anc-num').value), client = $('anc-client').value.trim(), total = Number($('anc-total').value);
  const verse = Number($('anc-verse').value) || 0, depot = $('anc-depot').value, premier = $('anc-premier').value, auj = SC.jour(Date.now());
  if (!(id > 0) || !client || !(total > 0) || !depot) return alert('N° de facture, client, total et date du dépôt.');
  if (depot > auj) return alert('La date du dépôt ne peut pas être dans le futur.');
  if (verse < 0 || verse > total) return alert('La somme versée doit être entre 0 et le total.');
  if (verse && (!premier || premier < depot || premier > auj)) return alert('Indiquez la date du premier versement (entre le dépôt et aujourd’hui).');
  const cmd = { id, client, tel: '', total, paye: verse, retrait: '', agent: currentUser.nom, timestamp: new Date(depot + 'T12:00').getTime(),
    statut: $('anc-livre').checked ? 'Livré' : 'En cours', reprise: auj,
    articles: [{ uid: Date.now(), nom: 'Facture du cahier', prix: total, pret: false }],
    paiements: verse ? [{ date: premier, montant: verse, mode: 'Espèces', agent: currentUser.nom }] : [] };
  let doublon = false;
  const ok = await modifier('orders', v => {
    const l = SC.liste(v);
    doublon = l.some(c => Number(c.id) === id);
    return doublon ? l : [cmd, ...l];
  });
  if (doublon) return alert(`La facture n° ${id} existe déjà.`);
  if (!ok) return;
  await journal(`Ancienne facture ${id} reprise : ${F(total)}, versé ${F(verse)}, déposée le ${dateFr(depot)}`);
  ['anc-num', 'anc-client', 'anc-total', 'anc-verse', 'anc-depot', 'anc-premier'].forEach(i => { $(i).value = ''; });
  $('anc-livre').checked = false;
  alert(`Facture n° ${id} enregistrée.`);
}
async function livrer(id) {
  const c = SC.liste(data.orders).find(x => String(x.id) === String(id));
  const du = SC.reste(c);
  if (!confirm(du ? `Il reste ${F(du)} à payer. Livrer SANS encaisser ?` : `Livrer la facture ${id} ?`)) return;
  if (await modifierTicket(id, t => { if (t.statut === 'Annulée') return false; t.statut = 'Livré'; })) await journal(`Facture ${id} livrée${du ? ' avec reste ' + F(du) : ''}`);
}
async function finirArt(id, uid) {
  if (await modifierTicket(id, t => { const a = SC.liste(t.articles).find(x => x.uid === uid); if (!a) return false; a.pret = true; })) await journal(`Article prêt, facture ${id}`);
}

/* ---------- Affichage ---------- */
const voitArgent = () => currentUser.role !== 'Zone Technique';
const peutSaisir = () => ['ADMIN', 'Caissière'].includes(currentUser.role);
const table = l => l.length ? `<table>${l.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>` : '<p class="petit">Rien pour le moment.</p>';
const boutons = c => peutSaisir() ? `${SC.paye(c) > 0 ? `<button class="btn-mini" onclick="rembourser(${Number(c.id)})">REMBOURSER</button> ` : ''}${SC.reste(c) ? `<button class="btn-mini" onclick="encaisser(${Number(c.id)})">ENCAISSER</button> ` : ''}${!['Livré', 'Annulée'].includes(c.statut) ? `<button class="btn-mini" onclick="livrer(${Number(c.id)})">LIVRER</button>` : ''}${currentUser.role === 'ADMIN' && c.statut !== 'Annulée' ? ` <button class="btn-mini" style="background:var(--danger);" onclick="annulerFacture(${Number(c.id)})">ANNULER</button>` : ''}` : '';

const dateFr = d => d ? String(d).split('-').reverse().join('/') : '-';
/* Fiche d'une facture : dates, montants et tous les versements. */
function fiche(c) {
  const premier = SC.premierVersement(c), l = SC.paiements(c);
  return `<div style="border-top:2px solid #ddd; padding:10px 0;"><b>FACTURE ${Number(c.id)} - ${esc(c.client)}</b>
    ${SC.ancienne(c, SC.jour(Date.now())) ? '<span class="status-pill pill-blocked">MOIS PRÉCÉDENT</span>' : ''}<br>
    <small>Dépôt : ${dateFr(SC.dateDepot(c))} · 1er versement : ${premier ? dateFr(premier) : 'aucun'}</small><br>
    ${c.statut === 'Annulée' ? `<b style="color:var(--danger);">ANNULÉE le ${dateFr(c.annulation?.date)} : ${esc(c.annulation?.motif)}</b><br>` : ''}
    Total ${F(c.total)} · Versé ${F(SC.paye(c))} · <b>Reste ${F(SC.reste(c))}</b>
    ${l.length ? `<details><summary class="petit">Versements (${l.length})</summary>${l.map(p => `<div class="petit">${dateFr(p.date)} : ${p.montant < 0 ? 'remboursé ' + F(-p.montant) : F(p.montant)} (${esc(p.mode || 'Espèces')})${p.motif ? ' — ' + esc(p.motif) : ''}</div>`).join('')}</details>` : ''}
    <div style="margin-top:6px;">${boutons(c)}</div></div>`;
}
function renderImpayes() {
  const auj = SC.jour(Date.now()), l = SC.impayes(data.orders).sort((a, b) => a.timestamp - b.timestamp);
  const bloc = (titre, factures) => factures.length ? `<h4 style="margin-top:15px;">${titre} : ${F(factures.reduce((s, c) => s + SC.reste(c), 0))}</h4>${factures.map(fiche).join('')}` : '';
  $('impayes-liste').innerHTML = bloc('Mois précédents', l.filter(c => SC.ancienne(c, auj))) + bloc('Mois en cours', l.filter(c => !SC.ancienne(c, auj))) || '<p>Aucun impayé.</p>';
  const n = $('cherche-num').value;
  const c = n && SC.liste(data.orders).find(x => String(x.id) === n);
  $('cherche-resultat').innerHTML = c ? fiche(c) : n ? '<p class="petit">Facture introuvable.</p>' : '';
}
/* Message au client : la caissière l'envoie depuis WhatsApp ou les SMS de son téléphone. */
const messagePret = c => `Bonjour ${c.client}, ${c.prevenu ? 'rappel : ' : ''}vos habits (facture n° ${c.id}) sont prêts chez SUPER CLEAN PRESSING. Merci de venir les récupérer.${SC.reste(c) ? ` Reste à payer : ${F(SC.reste(c))}.` : ''}`;
function avertir(c) {
  if (!peutSaisir() || !SC.pret(c)) return '';
  const n = SC.numeroTel(c.tel), texte = encodeURIComponent(messagePret(c)), id = Number(c.id);
  const lien = (href, nom, canal, couleur) => `<a class="btn-mini" style="display:inline-block; text-decoration:none; background:${couleur};" target="_blank" rel="noopener" href="${esc(href)}" onclick="noterMessage(${id}, '${canal}')">${nom}</a>`;
  return `<div style="margin:10px 0;"><div class="petit">${c.prevenu ? `Message préparé le ${dateFr(c.prevenu.date)} (${esc(c.prevenu.canal)})` : 'Client pas encore prévenu'}</div>
    ${n ? `${lien(`https://wa.me/${n}?text=${texte}`, '📲 WHATSAPP', 'WhatsApp', '#128C4A')} ${lien(`sms:+${n}?&body=${texte}`, '✉️ SMS', 'SMS', '#0096c7')} ` : ''}
    <button class="btn-mini" onclick="changerNumero(${id})">${n ? 'CHANGER LE N°' : '➕ AJOUTER LE NUMÉRO'}</button></div>`;
}
function noterMessage(id, canal) {
  // attendre que le lien soit ouvert avant de redessiner l'écran
  setTimeout(async () => {
    if (await modifierTicket(id, t => { t.prevenu = { date: SC.jour(Date.now()), canal, agent: currentUser.nom }; })) await journal(`Message « habits prêts » (${canal}), facture ${id}`);
  }, 800);
}
async function changerNumero(id) {
  const tel = prompt(`Numéro du client (facture ${id}) :`);
  if (tel === null) return;
  if (!SC.numeroTel(tel)) return alert('Numéro incorrect : 9 chiffres, ou avec l’indicatif du pays.');
  if (await modifierTicket(id, t => { t.tel = tel.trim(); })) await journal(`Numéro ajouté, facture ${id}`);
}
function renderAtelier() {
  const peutFinir = ['ADMIN', 'Zone Technique'].includes(currentUser.role);
  const l = SC.liste(data.orders).filter(c => !['Livré', 'Annulée'].includes(c.statut));
  const rang = c => !SC.pret(c) ? 2 : c.prevenu ? 1 : 0, aPrevenir = l.filter(c => rang(c) === 0).length;
  l.sort((a, b) => rang(a) - rang(b));
  $('atelier-liste').innerHTML = (peutSaisir() && aPrevenir ? `<p style="margin:0 20px; font-weight:900; color:var(--danger);">📣 Clients à prévenir : ${aPrevenir}</p>` : '') + l.map(c => `<div class="card">${SC.pret(c) ? '<b style="color:green;">✅ PRÊT À RETIRER</b><br>' : ''}<b>FACTURE ${Number(c.id)} - ${esc(c.client)}</b><br><small>Retrait : ${esc(c.retrait || '-')}</small>
    ${voitArgent() ? `<div class="solde-badge">À PAYER : ${F(SC.reste(c))}</div>` : ''}
    <div style="margin:10px 0;">${SC.liste(c.articles).map(a => `<div class="item-row"><span>${esc(a.nom)}</span> ${a.pret ? '<b style="color:green;">PRÊT</b>' : peutFinir ? `<button class="btn-mini" onclick="finirArt(${Number(c.id)}, ${Number(a.uid)})">PRÊT ?</button>` : 'En cours'}</div>`).join('')}</div>
    ${avertir(c)}${boutons(c)}</div>`).join('') || '<p style="margin:20px;">Aucun habit en attente.</p>';
}
function texteRapport() {
  const d = $('rap-jour').value || SC.jour(Date.now()), b = SC.bilan(data.orders, data.achats, d);
  return { d, b, lignes: [['Total facturé', F(b.facture)], ['Encaissé', F(b.encaisse)], ['— dont anciennes factures', F(b.surAnciennes)], ...(b.rembourse ? [['Remboursé (déjà déduit)', F(b.rembourse)]] : []), ...Object.entries(b.parMode).map(([k, v]) => ['— ' + k, F(v)]), ['Dépenses', F(b.depenses)], ['Encaissé − dépenses', F(b.benefice)],
    ...b.anciens.map(p => [`Facture ${p.facture} ${p.client} (du ${dateFr(p.depot)})`, F(p.montant)])] };
}
function renderBord() {
  const m = $('bord-mois').value || SC.jour(Date.now()).slice(0, 7);
  const b = SC.bilan(data.orders, data.achats, m), a = SC.bilan(data.orders, data.achats, SC.moisPrecedent(m));
  const du = SC.impayes(data.orders).reduce((s, c) => s + SC.reste(c), 0);
  const bloc = (titre, o) => `<h3 style="margin-top:20px;">${titre}</h3>` + table(o.map(([k, v]) => [k, F(v)]));
  $('perf-display').innerHTML = table([['Facturé', F(b.facture)], ['Encaissé', F(b.encaisse)], ['— dont anciennes factures', F(b.surAnciennes)], ['Remboursé (déjà déduit)', F(b.rembourse)], ['Dépenses', F(b.depenses)], ['Bénéfice', F(b.benefice)], ['Bénéfice du mois précédent', F(a.benefice)], ['Reste à encaisser (total)', F(du)]])
    + bloc('Modes de paiement', Object.entries(b.parMode)) + bloc('Dépenses', Object.entries(b.parCategorie)) + bloc('Meilleurs clients', b.clients);
}
function rafraichir() {
  if (!currentUser) return;
  renderAtelier();
  $('stock-display').innerHTML = stocks().map(s => `<div class="item-row"><span>${esc(s.nom)}</span> <b>${Number(s.qte)} ${esc(s.unite)}</b></div>`).join('');
  $('upd-stock-item').innerHTML = stocks().map(s => `<option value="${esc(s.id)}">${esc(s.nom)}</option>`).join('');
  if (!voitArgent()) return; // le laveur ne voit aucun montant
  $('rapport-details').innerHTML = table(texteRapport().lignes);
  renderBord();
  $('saisie-ancienne').classList.toggle('hidden', !peutSaisir());
  renderImpayes();
  $('logs-container').innerHTML = SC.liste(data.logs).sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 300).map(l => `<div class="item-row">${esc(l.quand || l.date || '')} · ${esc(l.qui || l.user || '')} : ${esc(l.texte || l.action || '')}</div>`).join('');
  $('staff-list').innerHTML = personnel().map(s => `<div class="item-row"><span><b>${esc(s.nom)}</b> (${esc(ROLES[s.role] || s.role)}) <span class="status-pill ${s.actif ? 'pill-active' : 'pill-blocked'}">${s.actif ? 'Actif' : 'Bloqué'}</span></span> ${s.login !== currentUser.login ? `<button class="btn-mini" onclick="basculer('${esc(s.uid)}')">${s.actif ? 'BLOQUER' : 'ACTIVER'}</button>` : ''}</div>`).join('');
}

/* ---------- Administration ---------- */
async function basculer(uid) {
  const s = personnel().find(x => x.uid === uid);
  try { await db.ref('users/' + uid).set({ nom: s.nom, login: s.login, role: s.role, actif: !s.actif }); }
  catch (e) { return alert('Refusé : ' + e.message); }
  await journal('Accès modifié : ' + s.login);
}
async function ajouterEmploye() {
  const nom = $('ns-nom').value.trim(), login = $('ns-log').value.trim().toLowerCase(), pass = $('ns-pass').value, role = $('ns-role').value;
  if (!nom || !saisieValide(login, pass)) return alert('Écrivez le nom. ' + REGLE_SAISIE);
  if (personnel().some(s => s.login === login)) return alert('Identifiant déjà utilisé.');
  // seconde instance : créer un employé ne déconnecte pas l'administrateur
  const second = firebase.apps.find(a => a.name === 'creation') || firebase.initializeApp(CONFIG, 'creation');
  try {
    await second.auth().setPersistence('none');
    const uid = await creerAcces(second.auth(), login, pass);
    await db.ref('users/' + uid).set({ nom, login, role, actif: true });
    await second.auth().signOut();
  } catch (e) { return alert('Compte non créé. Essayez un autre identifiant. (' + e.message + ')'); }
  ['ns-nom', 'ns-log', 'ns-pass'].forEach(i => { $(i).value = ''; });
  await journal('Compte créé : ' + login);
  alert('Compte créé : ' + login);
}
async function ajouterArticle() {
  const c = $('new-art-cat').value.trim().toUpperCase(), n = $('new-art-nom').value.trim(), p = Number($('new-art-prix').value);
  if (!c || !n || !(p > 0)) return alert('Catégorie, désignation et prix.');
  if (/[.#$\/\[\]]/.test(c + n)) return alert('Évitez les signes . # $ / [ ]');
  if (await modifier('GRILLE', v => { const g = v || {}; g[c] = { ...g[c], [n]: p }; return g; })) { initListes(); await journal(`Tarif : ${n} = ${F(p)}`); }
}
async function ajouterProduit() {
  const nom = $('new-stock-nom').value.trim(), unite = $('new-stock-unite').value;
  if (!nom) return alert('Écrivez le nom du produit.');
  if (stocks().some(s => s.nom.toLowerCase() === nom.toLowerCase())) return alert('Ce produit existe déjà.');
  if (await modifier('stocks', v => [...fusionStocks(v), { id: 'p' + Date.now(), nom, qte: 0, unite }])) { $('new-stock-nom').value = ''; await journal(`Nouveau produit : ${nom}`); }
}
async function majStock() {
  const id = $('upd-stock-item').value, q = Number($('upd-stock-qte').value);
  if (!q) return alert('Indiquez une quantité.');
  if (await modifier('stocks', v => fusionStocks(v).map(s => s.id === id ? { ...s, qte: Number(s.qte) + q } : s))) { $('upd-stock-qte').value = ''; await journal(`Stock ${id} : ${q}`); }
}

$('btn-login').onclick = () => unique(connexion);
$('premier').onchange = () => { $('u-nom').classList.toggle('hidden', !$('premier').checked); $('btn-login').textContent = $('premier').checked ? 'CRÉER MON COMPTE' : 'CONNEXION'; };
$('btn-ajouter').onclick = ajouterAuPanier;
$('select-article').onchange = () => {
  const [min, max] = $('select-article').value.split('-');
  $('prix-final').value = max ? '' : min;
  $('prix-final').placeholder = max ? `Saisir le prix : ${min} à ${max} F` : 'Prix ajusté';
};
$('paye-caisse').oninput = renderPanier;
$('tel-client').onchange = () => { const t = $('tel-client').value.trim(); if (t.length < 8) return; const f = SC.liste(data.orders).find(c => c.tel && c.tel.includes(t)); if (f) $('client-nom').value = f.client; };
$('btn-valider').onclick = () => unique(validerCommande);
$('btn-depense').onclick = () => unique(enregistrerAchat);
$('rap-jour').onchange = rafraichir; $('bord-mois').onchange = rafraichir;
$('cherche-num').oninput = renderImpayes;
$('btn-ancienne').onclick = () => unique(reprendreFacture);
$('btn-wa').onclick = () => { const r = texteRapport(); window.open('https://wa.me/?text=' + encodeURIComponent(`SUPER CLEAN - ${r.d}\n` + r.lignes.map(l => l.join(' : ')).join('\n'))); };
$('btn-employe').onclick = () => unique(ajouterEmploye);
$('btn-article').onclick = () => unique(ajouterArticle);
$('btn-stock').onclick = () => unique(majStock);
$('btn-produit').onclick = () => unique(ajouterProduit);
demarrer();
