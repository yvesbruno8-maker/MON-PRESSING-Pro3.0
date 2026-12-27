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
  ['rapport', '📊 JOUR', ['ADMIN', 'Coordonnateur', 'Caissière']],
  ['bord', '📈 BORD', ['ADMIN', 'Coordonnateur']],
  ['impayes', '⏳ DUS', ['ADMIN', 'Coordonnateur', 'Caissière']],
  ['stocks', '🧼 STOCKS', ['ADMIN', 'Coordonnateur', 'Zone Technique']],
  ['logs', '📜 LOGS', ['ADMIN', 'Coordonnateur']],
  ['admin', '👑 ADMIN', ['ADMIN']]
];

let data = { orders: [], staff: [], achats: [], logs: [], stocks: null, GRILLE: null };
let currentUser = null, panier = [], db = null, connecte = false, pret = false;
const CLOUD_URL = localStorage.getItem('sc_fb_url_v55') || '';
const STOCKS_DEPART = [{ id: 'savon', nom: 'Savon', qte: 100, unite: 'L' }, { id: 'housses', nom: 'Housses', qte: 500, unite: 'pcs' }];
const grille = () => data.GRILLE || GRILLE_OFFICIELLE;
const stocks = () => data.stocks ? SC.liste(data.stocks) : STOCKS_DEPART;

/* ---------- Enregistrement ----------
   Chaque écriture repart de la valeur en ligne (transaction) : deux téléphones ne s'écrasent plus. */
async function modifier(cle, fn) {
  if (db) {
    if (!connecte) { alert('Pas de connexion : rien n’a été enregistré. Réessayez.'); return false; }
    try {
      const r = await db.ref(cle).transaction(v => fn(v));
      return r.committed;
    } catch (e) { alert('Enregistrement refusé : ' + e.message); return false; }
  }
  const v = fn(data[cle]);
  if (v === undefined) return false;
  data[cle] = v;
  localStorage.setItem('sc_local', JSON.stringify(data));
  rafraichir();
  return true;
}
const journal = texte => modifier('logs', v => [{ quand: new Date().toLocaleString('fr-FR'), qui: currentUser.nom, texte }, ...SC.liste(v)].slice(0, 300));
const modifierTicket = (id, fn) => modifier('orders', v => {
  const l = SC.liste(v), c = l.find(x => String(x.id) === String(id));
  if (!c || fn(c) === false) return; // annule si le ticket a changé
  return l;
});

function demarrer() {
  if (CLOUD_URL) {
    try {
      firebase.initializeApp({ databaseURL: CLOUD_URL });
      db = firebase.database();
      db.ref('.info/connected').on('value', s => {
        connecte = !!s.val();
        $('sync-status').className = 'sync-tag ' + (connecte ? 'online' : 'offline');
        $('sync-status').textContent = connecte ? 'SYNCHRO : LIVE' : 'HORS LIGNE';
      });
      db.ref('/').on('value', s => { data = { orders: [], staff: [], achats: [], logs: [], stocks: null, GRILLE: null, ...s.val() }; pret = true; ecranConnexion(); rafraichir(); },
        e => { $('login-error').textContent = 'Accès refusé par Firebase : ' + e.message; });
    } catch (e) { $('login-error').textContent = 'Adresse Firebase incorrecte ou service injoignable.'; }
  } else {
    data = { ...data, ...JSON.parse(localStorage.getItem('sc_local') || '{}') };
    pret = true;
  }
  ecranConnexion();
}

/* ---------- Comptes ---------- */
async function empreinte(login, pass) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(login + '|' + pass));
  return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
}
const aucunAdmin = () => !SC.liste(data.staff).some(s => s.role === 'ADMIN' && (s.hash || (s.pass && s.pass !== '0000')));
function ecranConnexion() {
  if (currentUser) return;
  const premier = pret && aucunAdmin();
  $('premier').classList.toggle('hidden', !premier);
  $('u-nom').classList.toggle('hidden', !premier);
  $('btn-login').textContent = !pret ? 'CHARGEMENT…' : premier ? 'CRÉER MON COMPTE' : 'CONNEXION';
}
async function connexion() {
  if (!pret) return;
  const login = $('u-login').value.trim(), pass = $('u-pass').value, err = t => { $('login-error').textContent = t; };
  if (!login || !pass) return err('Remplissez tous les champs.');
  const hash = await empreinte(login, pass);
  if (aucunAdmin()) {
    const nom = $('u-nom').value.trim();
    if (!nom || pass.length < 6) return err('Nom obligatoire, mot de passe de 6 caractères minimum.');
    const compte = { nom, login, hash, role: 'ADMIN', actif: true };
    // l'ancien compte "admin / 0000" et les doublons d'identifiant disparaissent
    if (!await modifier('staff', v => [compte, ...SC.liste(v).filter(s => s.login !== login && s.pass !== '0000')])) return;
    return ouvrir(compte);
  }
  const u = SC.liste(data.staff).find(s => s.login === login && (s.hash === hash || (!s.hash && s.pass === pass && pass !== '0000')));
  if (!u) return err('Identifiants incorrects.');
  if (!u.actif) return err('COMPTE BLOQUÉ !');
  if (!u.hash) await modifier('staff', v => SC.liste(v).map(s => s.login === login ? { nom: s.nom, login, hash, role: s.role, actif: s.actif } : s));
  ouvrir(u);
}
function ouvrir(u) {
  currentUser = u;
  $('auth-screen').classList.add('hidden'); $('app').classList.remove('hidden');
  $('u-name-top').textContent = u.nom; $('u-role-top').textContent = ROLES[u.role] || u.role;
  const miens = ONGLETS.filter(o => o[2].includes(u.role));
  $('main-nav').innerHTML = miens.map(o => `<button id="btn-${o[0]}" onclick="tab('${o[0]}')">${o[1]}</button>`).join('');
  $('admin-stock-control').classList.toggle('hidden', u.role !== 'ADMIN');
  $('rap-jour').value = SC.jour(Date.now()); $('bord-mois').value = SC.jour(Date.now()).slice(0, 7);
  initListes(); rafraichir();
  if (miens.length) tab(miens[0][0]);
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
    `<optgroup label="${esc(c)}">${Object.entries(arts).map(([a, p]) => `<option value="${Number(p)}">${esc(a)}</option>`).join('')}</optgroup>`).join('');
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
  panier.push({ uid: Date.now(), nom: s.options[s.selectedIndex].text, prix: p, pret: false });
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
  if (ok) await journal(`Encaissement facture ${id} : ${F(montant)} (${mode})`);
}
async function livrer(id) {
  const c = SC.liste(data.orders).find(x => String(x.id) === String(id));
  const du = SC.reste(c);
  if (!confirm(du ? `Il reste ${F(du)} à payer. Livrer SANS encaisser ?` : `Livrer la facture ${id} ?`)) return;
  if (await modifierTicket(id, t => { t.statut = 'Livré'; })) await journal(`Facture ${id} livrée${du ? ' avec reste ' + F(du) : ''}`);
}
async function finirArt(id, uid) {
  if (await modifierTicket(id, t => { const a = SC.liste(t.articles).find(x => x.uid === uid); if (!a) return false; a.pret = true; })) await journal(`Article prêt, facture ${id}`);
}

/* ---------- Affichage ---------- */
const voitArgent = () => currentUser.role !== 'Zone Technique';
const peutSaisir = () => ['ADMIN', 'Caissière'].includes(currentUser.role);
const table = l => l.length ? `<table>${l.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>` : '<p class="petit">Rien pour le moment.</p>';
const boutons = c => peutSaisir() ? `${SC.reste(c) ? `<button class="btn-mini" onclick="encaisser(${Number(c.id)})">ENCAISSER</button> ` : ''}${c.statut !== 'Livré' ? `<button class="btn-mini" onclick="livrer(${Number(c.id)})">LIVRER</button>` : ''}` : '';

function renderAtelier() {
  const peutFinir = ['ADMIN', 'Zone Technique'].includes(currentUser.role);
  const l = SC.liste(data.orders).filter(c => c.statut !== 'Livré');
  $('atelier-liste').innerHTML = l.map(c => `<div class="card"><b>FACTURE ${Number(c.id)} - ${esc(c.client)}</b><br><small>Retrait : ${esc(c.retrait || '-')}</small>
    ${voitArgent() ? `<div class="solde-badge">À PAYER : ${F(SC.reste(c))}</div>` : ''}
    <div style="margin:10px 0;">${SC.liste(c.articles).map(a => `<div class="item-row"><span>${esc(a.nom)}</span> ${a.pret ? '<b style="color:green;">PRÊT</b>' : peutFinir ? `<button class="btn-mini" onclick="finirArt(${Number(c.id)}, ${Number(a.uid)})">PRÊT ?</button>` : 'En cours'}</div>`).join('')}</div>
    ${boutons(c)}</div>`).join('') || '<p style="margin:20px;">Aucun habit en attente.</p>';
}
function texteRapport() {
  const d = $('rap-jour').value || SC.jour(Date.now()), b = SC.bilan(data.orders, data.achats, d);
  return { d, b, lignes: [['Total facturé', F(b.facture)], ['Encaissé', F(b.encaisse)], ...Object.entries(b.parMode).map(([k, v]) => ['— ' + k, F(v)]), ['Dépenses', F(b.depenses)], ['Encaissé − dépenses', F(b.benefice)]] };
}
function renderBord() {
  const m = $('bord-mois').value || SC.jour(Date.now()).slice(0, 7);
  const b = SC.bilan(data.orders, data.achats, m), a = SC.bilan(data.orders, data.achats, SC.moisPrecedent(m));
  const du = SC.impayes(data.orders).reduce((s, c) => s + SC.reste(c), 0);
  const bloc = (titre, o) => `<h3 style="margin-top:20px;">${titre}</h3>` + table(o.map(([k, v]) => [k, F(v)]));
  $('perf-display').innerHTML = table([['Facturé', F(b.facture)], ['Encaissé', F(b.encaisse)], ['Dépenses', F(b.depenses)], ['Bénéfice', F(b.benefice)], ['Bénéfice du mois précédent', F(a.benefice)], ['Reste à encaisser (total)', F(du)]])
    + bloc('Modes de paiement', Object.entries(b.parMode)) + bloc('Dépenses', Object.entries(b.parCategorie)) + bloc('Meilleurs clients', b.clients);
}
function rafraichir() {
  if (!currentUser) return;
  // un compte bloqué ou supprimé est déconnecté aussitôt
  const moi = SC.liste(data.staff).find(s => s.login === currentUser.login);
  if (!moi || !moi.actif || moi.role !== currentUser.role) return location.reload();
  renderAtelier();
  $('stock-display').innerHTML = stocks().map(s => `<div class="item-row"><span>${esc(s.nom)}</span> <b>${Number(s.qte)} ${esc(s.unite)}</b></div>`).join('');
  $('upd-stock-item').innerHTML = stocks().map(s => `<option value="${esc(s.id)}">${esc(s.nom)}</option>`).join('');
  if (!voitArgent()) return; // le laveur ne voit aucun montant
  $('rapport-details').innerHTML = table(texteRapport().lignes);
  renderBord();
  $('impayes-liste').innerHTML = SC.impayes(data.orders).map(c => `<div class="item-row"><span><b>${Number(c.id)}</b> ${esc(c.client)}<br>${F(SC.reste(c))}</span><span>${boutons(c)}</span></div>`).join('') || '<p>Aucun impayé.</p>';
  $('logs-container').innerHTML = SC.liste(data.logs).map(l => `<div class="item-row">${esc(l.quand || l.date || '')} · ${esc(l.qui || l.user || '')} : ${esc(l.texte || l.action || '')}</div>`).join('');
  $('staff-list').innerHTML = SC.liste(data.staff).map((s, i) => `<div class="item-row"><span><b>${esc(s.nom)}</b> (${esc(ROLES[s.role] || s.role)}) <span class="status-pill ${s.actif ? 'pill-active' : 'pill-blocked'}">${s.actif ? 'Actif' : 'Bloqué'}</span></span> ${s.login !== currentUser.login ? `<button class="btn-mini" onclick="basculer(${i})">${s.actif ? 'BLOQUER' : 'ACTIVER'}</button>` : ''}</div>`).join('');
}

/* ---------- Administration ---------- */
async function basculer(i) {
  const login = SC.liste(data.staff)[i].login;
  if (await modifier('staff', v => SC.liste(v).map(s => s.login === login ? { ...s, actif: !s.actif } : s))) await journal('Accès modifié : ' + login);
}
async function ajouterEmploye() {
  const nom = $('ns-nom').value.trim(), login = $('ns-log').value.trim(), pass = $('ns-pass').value, role = $('ns-role').value;
  if (!nom || !login || pass.length < 6) return alert('Nom, identifiant et mot de passe (6 caractères minimum).');
  if (SC.liste(data.staff).some(s => s.login === login)) return alert('Identifiant déjà utilisé.');
  const hash = await empreinte(login, pass);
  if (!await modifier('staff', v => [...SC.liste(v), { nom, login, hash, role, actif: true }])) return;
  ['ns-nom', 'ns-log', 'ns-pass'].forEach(i => { $(i).value = ''; });
  await journal('Compte créé : ' + login);
}
async function ajouterArticle() {
  const c = $('new-art-cat').value.trim().toUpperCase(), n = $('new-art-nom').value.trim(), p = Number($('new-art-prix').value);
  if (!c || !n || !(p > 0)) return alert('Catégorie, désignation et prix.');
  if (/[.#$\/\[\]]/.test(c + n)) return alert('Évitez les signes . # $ / [ ]');
  if (await modifier('GRILLE', v => { const g = v || JSON.parse(JSON.stringify(GRILLE_OFFICIELLE)); g[c] = { ...g[c], [n]: p }; return g; })) { initListes(); await journal(`Tarif : ${n} = ${F(p)}`); }
}
async function majStock() {
  const id = $('upd-stock-item').value, q = Number($('upd-stock-qte').value);
  if (!q) return alert('Indiquez une quantité.');
  if (await modifier('stocks', v => (v ? SC.liste(v) : STOCKS_DEPART).map(s => s.id === id ? { ...s, qte: Number(s.qte) + q } : s))) { $('upd-stock-qte').value = ''; await journal(`Stock ${id} : ${q}`); }
}

$('btn-login').onclick = () => unique(connexion);
$('btn-url').onclick = () => { const u = $('fb-url-config').value.trim(); u ? localStorage.setItem('sc_fb_url_v55', u) : localStorage.removeItem('sc_fb_url_v55'); location.reload(); };
$('fb-url-config').value = CLOUD_URL;
$('btn-ajouter').onclick = ajouterAuPanier;
$('select-article').onchange = () => { $('prix-final').value = $('select-article').value; };
$('paye-caisse').oninput = renderPanier;
$('tel-client').onchange = () => { const t = $('tel-client').value.trim(); if (t.length < 8) return; const f = SC.liste(data.orders).find(c => c.tel && c.tel.includes(t)); if (f) $('client-nom').value = f.client; };
$('btn-valider').onclick = () => unique(validerCommande);
$('btn-depense').onclick = () => unique(enregistrerAchat);
$('rap-jour').onchange = rafraichir; $('bord-mois').onchange = rafraichir;
$('btn-wa').onclick = () => { const r = texteRapport(); window.open('https://wa.me/?text=' + encodeURIComponent(`SUPER CLEAN - ${r.d}\n` + r.lignes.map(l => l.join(' : ')).join('\n'))); };
$('btn-employe').onclick = () => unique(ajouterEmploye);
$('btn-article').onclick = () => unique(ajouterArticle);
$('btn-stock').onclick = () => unique(majStock);
demarrer();
