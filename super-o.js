/* SUPER O : écrans et enregistrement. Calculs dans logic.js et logic-o.js. */
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const F = n => Number(n || 0).toLocaleString('fr-FR') + ' F';
const CONFIG = {
  apiKey: 'AIzaSyCk8J1YK7wzxV2HrL_W03JsLmFhJ1CLbgg',
  authDomain: 'super-clean-pressing-21f21.firebaseapp.com',
  databaseURL: 'https://super-clean-pressing-21f21-default-rtdb.firebaseio.com',
  projectId: 'super-clean-pressing-21f21',
  appId: '1:309200018722:web:80ec62fb73a1afc50ed97b'
};
const MODES = ['Espèces', 'Orange Money', 'MTN MoMo', 'Wave'];
const CATEGORIES = ['Emballage', 'Électricité', 'Eau', 'Carburant', 'Salaires', 'Entretien machine', 'Autres'];
const ROLES = { ADMIN: 'Administrateur général', controleur: 'Contrôleur', producteur: 'Producteur', commercial: 'Commercial' };
const ONGLETS = [
  ['prod', '🏭 PRODUCTION', ['ADMIN', 'controleur', 'producteur']],
  ['ventes', '🛒 VENTES', ['ADMIN', 'commercial']],
  ['retours', '↩️ RETOURS', ['ADMIN', 'controleur', 'commercial']],
  ['photos', '📷 PHOTOS', ['ADMIN', 'controleur', 'producteur', 'commercial']],
  ['controle', '🔎 CONTRÔLE', ['ADMIN', 'controleur']],
  ['bilan', '📈 BILAN', ['ADMIN', 'controleur']],
  ['comptes', '👑 ADMIN', ['ADMIN']]
];
const courriel = login => `${login}@superclean.local`;
let db, connecte = false, moi = null, monUid = null, data = {};
const tarifs = () => data.tarifs || SO.TARIFS;
const voit = (...r) => r.includes(moi.role);
const erreur = t => { $('login-error').textContent = t; };
const table = l => l.length ? `<table>${l.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>` : '<p class="petit">Rien pour le moment.</p>';
const enBallots = s => { const b = SO.ballots(Math.abs(s)); return `${s < 0 ? '- ' : ''}${b.ballots} ballots${b.reste ? ' + ' + b.reste + ' sachets' : ''}`; };

async function ecrire(fn) {
  if (!connecte) { alert('Pas de connexion : rien n’a été enregistré. Réessayez.'); return false; }
  try { return (await fn()) !== false; } catch (e) { alert('Enregistrement refusé : ' + e.message); return false; }
}
let occupe = false;
const unique = fn => async () => { if (occupe) return; occupe = true; try { await fn(); } finally { occupe = false; } };

/* ---------- Connexion ---------- */
function demarrer() {
  try {
    firebase.initializeApp(CONFIG);
    db = firebase.database();
    db.ref('.info/connected').on('value', s => {
      connecte = !!s.val();
      $('sync-status').className = 'sync-tag ' + (connecte ? 'online' : 'offline');
      $('sync-status').textContent = connecte ? 'SYNCHRO : LIVE' : 'HORS LIGNE';
    });
    firebase.auth().onAuthStateChanged(u => { if (u) suivreProfil(u.uid); });
  } catch (e) { erreur('Service injoignable. Vérifiez Internet puis rechargez la page.'); }
}
/* L'administrateur général du Pressing l'est aussi pour SUPER O. */
async function suivreProfil(uid) {
  if (monUid === uid) return;
  monUid = uid;
  const lire = cle => new Promise((ok, non) => db.ref(cle + '/' + uid).on('value', s => ok(s.val()), non));
  try {
    const p = await lire('users');
    if (p && p.actif && p.role === 'ADMIN') return ouvrir({ uid, ...p });
    db.ref('usersO/' + uid).on('value', s => {
      const o = s.val();
      if (moi) { if (!o || !o.actif || o.role !== moi.role) sortir(); return; }
      if (!o) return refuser('Ce compte n’a pas accès à SUPER O.');
      if (!o.actif) return refuser('COMPTE BLOQUÉ !');
      ouvrir({ uid, ...o });
    }, () => refuser('Accès refusé. Les nouvelles règles sont-elles publiées ?'));
  } catch (e) { refuser('Accès refusé. Les nouvelles règles sont-elles publiées ?'); }
}
async function refuser(texte) { db.ref('usersO/' + monUid).off(); db.ref('users/' + monUid).off(); monUid = null; erreur(texte); await firebase.auth().signOut(); }
async function sortir() { await firebase.auth().signOut(); location.reload(); }
async function connexion() {
  const login = $('u-login').value.trim().toLowerCase(), pass = $('u-pass').value;
  erreur('');
  if (!login || !pass) return erreur('Remplissez tous les champs.');
  try { suivreProfil((await firebase.auth().signInWithEmailAndPassword(courriel(login), pass)).user.uid); }
  catch (e) { erreur(e.code === 'auth/network-request-failed' ? 'Pas de connexion Internet.' : 'Identifiants incorrects.'); }
}
function ouvrir(u) {
  moi = u;
  $('auth-screen').classList.add('hidden'); $('app').classList.remove('hidden');
  $('u-name-top').textContent = u.nom; $('u-role-top').textContent = ROLES[u.role] || u.role;
  $('lien-pressing').classList.toggle('hidden', u.role !== 'ADMIN');
  const miens = ONGLETS.filter(o => o[2].includes(u.role));
  $('main-nav').innerHTML = miens.map(o => `<button id="btn-${o[0]}">${o[1]}</button>`).join('');
  miens.forEach(o => { $('btn-' + o[0]).onclick = () => tab(o[0]); });
  const opt = l => l.map(x => `<option>${esc(x)}</option>`).join('');
  $('v-mode').innerHTML = opt(MODES); $('d-categorie').innerHTML = opt(CATEGORIES);
  $('prod-jour').value = SC.jour(Date.now()); $('bil-mois').value = SC.jour(Date.now()).slice(0, 7);
  if (miens.length) tab(miens[0][0]);
  Photos.ouvrir({ db, chemin: 'supero/photos', moi: u, roles: ROLES, envoi: true, suppression: u.role === 'ADMIN', connecte: () => connecte });
  const cles = { releves: ['ADMIN', 'controleur', 'producteur'], ventes: ['ADMIN', 'controleur', 'commercial'], tarifs: ['ADMIN', 'controleur', 'commercial'], depenses: ['ADMIN', 'controleur'], inventaires: ['ADMIN', 'controleur'], retours: ['ADMIN', 'controleur', 'commercial'], bareme: ['ADMIN', 'controleur'] };
  Object.keys(cles).filter(k => voit(...cles[k])).forEach(k => db.ref('supero/' + k).on('value', s => { data[k] = s.val(); rafraichir(k); }, e => alert('Lecture refusée : ' + e.message)));
  if (voit('ADMIN')) db.ref('usersO').on('value', s => { data.users = s.val(); rafraichir(); });
  rafraichir('releves'); rafraichir('tarifs'); rafraichir('bareme');
}
function tab(nom) {
  document.querySelectorAll('.tab-content').forEach(t => t.classList.add('hidden'));
  document.querySelectorAll('.nav-bar button').forEach(b => b.classList.toggle('active', b.id === 'btn-' + nom));
  $('section-' + nom).classList.remove('hidden');
}

/* ---------- Production ---------- */
function montrerReleve() {
  const r = (data.releves || {})[$('prod-jour').value] || {};
  $('prod-debut').value = r.debut ?? ''; $('prod-fin').value = r.fin ?? ''; $('prod-gates').value = r.gates ?? '';
}
function resumeProduction() {
  const l = SO.liste(data.releves).reverse().slice(0, 7);
  $('prod-resume').innerHTML = '<p class="petit">7 derniers relevés</p>' + table(l.map(r => [r.date, SO.complet(r) ? `${SO.bons(r)} sachets = ${enBallots(SO.bons(r))}` : `début ${r.debut} (en cours)`]));
}
async function enregistrerReleve() {
  const jour = $('prod-jour').value, lire = id => $(id).value === '' ? null : Number($(id).value);
  const debut = lire('prod-debut'), fin = lire('prod-fin'), gates = lire('prod-gates') || 0;
  if (!jour || debut === null) return alert('Indiquez au moins le jour et le compteur au début.');
  if (fin !== null && (fin < debut || gates < 0 || gates > fin - debut)) return alert('Vérifiez les chiffres : la fin doit dépasser le début.');
  const avant = (data.releves || {})[jour];
  const producteur = moi.role === 'producteur' ? moi.nom : avant?.producteur || avant?.agent || moi.nom;
  const r = { debut, gates, producteur, agent: moi.nom, ...(fin !== null ? { fin, tsFin: Date.now() } : {}) };
  const ancien = (data.releves || {})[jour];
  if (ancien && ancien.fin === fin && ancien.tsFin) r.tsFin = ancien.tsFin; // correction sans changer la fin
  if (await ecrire(() => db.ref('supero/releves/' + jour).set(r))) alert('Relevé enregistré.');
}

/* ---------- Ventes ---------- */
const nbBallots = () => Math.max(0, Math.floor(Number($('v-ballots').value) || 0));
const calculer = () => { $('v-total').textContent = F(SO.prix(nbBallots(), tarifs())); };
async function vendre() {
  const client = $('v-client').value.trim(), n = nbBallots(), total = SO.prix(n, tarifs()), recu = Number($('v-paye').value || 0);
  if (!n) return alert('Indiquez le nombre de ballots.');
  if ($('v-paye').value === '') return alert('Indiquez la somme reçue (0 pour un crédit).');
  if (recu < 0 || recu > total) return alert('La somme reçue doit être entre 0 et le total.');
  if (recu < total && !client) return alert('Pour un crédit, écrivez le nom du client.');
  const vente = { client: client || 'Comptant', ballots: n, total, paye: recu, timestamp: Date.now(), agent: moi.nom,
    ...(recu ? { paiements: [{ date: SC.jour(Date.now()), montant: recu, mode: $('v-mode').value, agent: moi.nom }] } : {}) };
  if (!await ecrire(() => db.ref('supero/ventes').push(vente))) return;
  ['v-client', 'v-ballots', 'v-paye'].forEach(i => { $(i).value = ''; }); calculer();
  alert(`Vente enregistrée : ${n} ballots, ${F(total)}. Reste : ${F(total - recu)}`);
}
async function encaisser(id) {
  const du = SC.reste(data.ventes[id]);
  const saisi = prompt(`Reste ${F(du)}.\nSomme reçue :`, du);
  if (saisi === null) return;
  const montant = Number(saisi);
  if (!(montant > 0) || montant > du) return alert('Somme incorrecte.');
  const choix = prompt('Mode de paiement :\n' + MODES.map((m, i) => `${i + 1} = ${m}`).join('\n'), '1');
  if (choix === null) return;
  const mode = MODES[Number(choix) - 1];
  if (!mode) return alert('Mode incorrect.');
  await ecrire(async () => (await db.ref('supero/ventes/' + id).transaction(v => {
    if (!v || montant > SC.reste(v)) return;
    v.paiements = [...SC.paiements(v), { date: SC.jour(Date.now()), montant, mode, agent: moi.nom }];
    v.paye = SC.paye(v);
    return v;
  })).committed);
}

/* ---------- Contrôle ---------- */
async function compter() {
  if ($('inv-ballots').value === '') return alert('Indiquez le nombre de ballots comptés.');
  const ballots = Number($('inv-ballots').value);
  if (ballots < 0) return alert('Nombre incorrect.');
  const theorique = SO.stock(data.releves, data.ventes, data.inventaires);
  const inv = { ts: Date.now(), date: SC.jour(Date.now()), ballots, ecart: ballots * SO.SACHETS - theorique, premier: !data.inventaires, agent: moi.nom };
  if (await ecrire(() => db.ref('supero/inventaires').push(inv))) $('inv-ballots').value = '';
}
async function depenser() {
  const montant = Number($('d-montant').value);
  if (!(montant > 0)) return alert('Indiquez le montant.');
  const d = { date: SC.jour(Date.now()), categorie: $('d-categorie').value, motif: $('d-motif').value.trim(), montant, agent: moi.nom };
  if (!await ecrire(() => db.ref('supero/depenses').push(d))) return;
  $('d-motif').value = ''; $('d-montant').value = ''; alert('Dépense enregistrée.');
}

/* ---------- Malfaçons ---------- */
const bareme = () => ({ ...SO.BAREME, ...data.bareme });
async function signaler() {
  const sachets = Math.floor(Number($('r-sachets').value)), nature = $('r-nature').value.trim();
  if (!(sachets > 0) || !nature) return alert('Indiquez le nombre de sachets et le défaut constaté.');
  const r = { date: SC.jour(Date.now()), ts: Date.now(), sachets, nature, origine: $('r-origine').value,
    valeur: Math.round(sachets * tarifs().t1 / SO.SACHETS), declarant: moi.nom, statut: 'signalé' };
  if (!await ecrire(() => db.ref('supero/retours').push(r))) return;
  $('r-sachets').value = ''; $('r-nature').value = ''; alert('Retour signalé. Il reste à le vérifier.');
}
async function verifier(id, accepte) {
  const r = data.retours[id];
  let responsable = '';
  if (accepte) {
    responsable = prompt('Responsable, après vérification (laisser vide si indéterminé) :', '');
    if (responsable === null) return;
  } else if (!confirm('Rejeter ce retour ?')) return;
  await ecrire(() => db.ref('supero/retours/' + id).set({ ...r, statut: accepte ? 'vérifié' : 'rejeté', responsable: responsable.trim(), verificateur: moi.nom }));
}
function renderRetours() {
  const l = Object.entries(data.retours || {}).sort((a, b) => b[1].ts - a[1].ts).slice(0, 20);
  $('r-liste').innerHTML = l.map(([id, r]) => `<div class="item-row"><span><b>${Number(r.sachets)} sachets</b> · ${F(r.valeur)}<br>${esc(r.date)} · ${esc(r.nature)} (${esc(r.origine)})<br>${esc(r.statut)}${r.responsable ? ' · ' + esc(r.responsable) : ''}</span>${r.statut === 'signalé' && voit('ADMIN', 'controleur') ? `<span><button class="btn-mini" data-id="${esc(id)}" data-ok="1">VÉRIFIÉ</button> <button class="btn-mini" data-id="${esc(id)}">REJETER</button></span>` : ''}</div>`).join('') || '<p>Aucun retour.</p>';
  $('r-liste').querySelectorAll('button').forEach(b => { b.onclick = unique(() => verifier(b.dataset.id, !!b.dataset.ok)); });
}

/* ---------- Barème et salaires ---------- */
const CHAMPS = { prod: 'Production et emballage', elec: 'Électricité', transport: 'Transport / distribution', base: 'Salaire de base du personnel',
  d1: 'Prime distributeur : moins de 100 ballots', d2: 'Prime distributeur : 100 à 299', d3: 'Prime distributeur : dès 300',
  p1: 'Prime producteur : moins de 100', p2: 'Prime producteur : 100 à 299', p3: 'Prime producteur : dès 300' };
function montrerBareme() {
  $('bareme-champs').innerHTML = Object.entries(CHAMPS).map(([k, t]) => `<label class="petit">${t}</label><input type="number" id="b-${k}" value="${Number(bareme()[k])}">`).join('');
}
async function changerBareme() {
  const b = Object.fromEntries(Object.keys(CHAMPS).map(k => [k, Number($('b-' + k).value)]));
  if (Object.values(b).some(x => !(x >= 0))) return alert('Vérifiez les montants.');
  if (await ecrire(() => db.ref('supero/bareme').set(b))) alert('Barème enregistré.');
}
function renderSalaires(m) {
  const p = SO.paie(data.releves, data.ventes, data.retours, m, bareme());
  const primes = (titre, l) => `<p class="petit">${titre}</p>` + table(l.map(x => [`${x.nom} : ${x.ballots} × ${x.taux} F`, F(x.prime)]));
  return primes('Primes distributeur', p.distributeurs) + primes('Primes producteur', p.producteurs)
    + '<p class="petit">Selon votre modèle (ballots vendus)</p>' + table([['Ventes facturées', F(p.facture)], ['Production et emballage', F(p.production)], ['Électricité', F(p.electricite)], ['Transport', F(p.transport)],
      ['Salaire de base du personnel', F(p.base)], ['Primes distributeur', F(p.primesDistribution)], ['Primes producteur', F(p.primesProduction)], ['Pertes (malfaçons vérifiées)', F(p.pertes)], ['Bénéfice selon le modèle', F(p.benefice)]]);
}

/* ---------- Affichage ---------- */
function rafraichir(cle) {
  if (!moi) return;
  if (cle === 'releves') montrerReleve();
  if (voit('ADMIN', 'controleur', 'producteur')) resumeProduction();
  if (cle === 'tarifs') { ['t1', 't5', 't11'].forEach(k => { $(k).value = tarifs()[k]; }); calculer(); }
  if (voit('ADMIN', 'commercial')) $('v-credits').innerHTML = Object.entries(data.ventes || {}).filter(([, v]) => SC.reste(v)).map(([id, v]) =>
    `<div class="item-row"><span><b>${esc(v.client)}</b> (${Number(v.ballots)} ballots)<br>${F(SC.reste(v))}</span><button class="btn-mini" data-id="${esc(id)}">ENCAISSER</button></div>`).join('') || '<p>Aucun crédit.</p>';
  $('v-credits').querySelectorAll('button').forEach(b => { b.onclick = unique(() => encaisser(b.dataset.id)); });
  if (voit('ADMIN', 'controleur', 'commercial')) renderRetours();
  if (cle === 'bareme' && voit('ADMIN')) montrerBareme();
  if (voit('ADMIN', 'controleur')) { renderControle(); renderBilan(); }
  if (voit('ADMIN')) {
    $('staff-list').innerHTML = Object.entries(data.users || {}).map(([uid, s]) => `<div class="item-row"><span><b>${esc(s.nom)}</b> (${esc(ROLES[s.role] || s.role)}) <span class="status-pill ${s.actif ? 'pill-active' : 'pill-blocked'}">${s.actif ? 'Actif' : 'Bloqué'}</span></span><button class="btn-mini" data-id="${esc(uid)}">${s.actif ? 'BLOQUER' : 'ACTIVER'}</button></div>`).join('');
    $('staff-list').querySelectorAll('button').forEach(b => { b.onclick = () => { const s = data.users[b.dataset.id]; ecrire(() => db.ref('usersO/' + b.dataset.id).set({ ...s, actif: !s.actif })); }; });
  }
}
function renderControle() {
  const invs = SC.liste(data.inventaires).sort((a, b) => b.ts - a.ts);
  $('ctl-stock').innerHTML = table([['Stock théorique', enBallots(SO.stock(data.releves, data.ventes, data.inventaires))]]);
  $('ctl-alertes').innerHTML = '<p class="petit">Écarts des comptages</p>' + table(invs.slice(0, 5).map(i => [i.date, i.premier ? `départ : ${i.ballots} ballots` : i.ecart ? (i.ecart < 0 ? 'manque ' : 'surplus ') + enBallots(Math.abs(i.ecart)) : 'aucun écart']))
    + '<p class="petit">Compteur qui ne reprend pas la veille</p>' + table(SO.sauts(data.releves).slice(-5).map(s => [s.date, `${s.ecart > 0 ? '+' : ''}${s.ecart} sachets`]));
}
function renderBilan() {
  const m = $('bil-mois').value || SC.jour(Date.now()).slice(0, 7);
  const r = SO.liste(data.releves).filter(x => x.date.startsWith(m) && SO.complet(x));
  const ventes = SC.liste(data.ventes), duMois = ventes.filter(v => SC.jour(v.timestamp).startsWith(m));
  const b = SC.bilan(ventes, data.depenses, m), somme = f => r.reduce((s, x) => s + f(x), 0);
  $('bil-details').innerHTML = table([['Sachets produits', somme(SO.bons)], ['Soit', enBallots(somme(SO.bons))], ['Sachets gâtés', somme(x => x.gates || 0)],
    ['Ballots vendus', duMois.reduce((s, v) => s + v.ballots, 0)], ['Facturé', F(b.facture)], ['Encaissé', F(b.encaisse)], ['Dépenses', F(b.depenses)], ['Bénéfice', F(b.benefice)],
    ['Crédits à encaisser (total)', F(SC.impayes(ventes).reduce((s, v) => s + SC.reste(v), 0))]])
    + '<p class="petit">Dépenses par catégorie</p>' + table(Object.entries(b.parCategorie).map(([k, v]) => [k, F(v)])) + renderSalaires(m);
}

/* ---------- Administration ---------- */
async function creerEmploye() {
  const nom = $('ns-nom').value.trim(), login = $('ns-log').value.trim().toLowerCase(), pass = $('ns-pass').value, role = $('ns-role').value;
  if (!nom || !/^[a-z0-9._-]{3,30}$/.test(login) || pass.length < 6) return alert('Nom, identifiant (3 lettres minimum, sans espace ni accent) et mot de passe (6 caractères minimum).');
  const second = firebase.apps.find(a => a.name === 'creation') || firebase.initializeApp(CONFIG, 'creation');
  try {
    await second.auth().setPersistence('none');
    let uid;
    try { uid = (await second.auth().createUserWithEmailAndPassword(courriel(login), pass)).user.uid; }
    catch (e) { if (e.code !== 'auth/email-already-in-use') throw e; uid = (await second.auth().signInWithEmailAndPassword(courriel(login), pass)).user.uid; }
    await db.ref('usersO/' + uid).set({ nom, login, role, actif: true });
    await second.auth().signOut();
  } catch (e) { return alert('Compte non créé. Essayez un autre identifiant. (' + e.message + ')'); }
  ['ns-nom', 'ns-log', 'ns-pass'].forEach(i => { $(i).value = ''; });
  alert('Compte créé : ' + login);
}
async function changerTarifs() {
  const t = { t1: Number($('t1').value), t5: Number($('t5').value), t11: Number($('t11').value) };
  if (!(t.t1 > 0 && t.t5 > 0 && t.t11 > 0)) return alert('Indiquez les trois prix.');
  if (await ecrire(() => db.ref('supero/tarifs').set(t))) alert('Tarifs enregistrés.');
}

$('btn-login').onclick = unique(connexion);
$('btn-sortir').onclick = sortir;
$('prod-jour').onchange = montrerReleve;
$('btn-releve').onclick = unique(enregistrerReleve);
$('v-ballots').oninput = calculer;
document.querySelectorAll('.lot').forEach(b => { b.onclick = () => { $('v-ballots').value = nbBallots() + Number(b.dataset.n); calculer(); }; });
$('btn-vente').onclick = unique(vendre);
$('btn-inv').onclick = unique(compter);
$('btn-dep').onclick = unique(depenser);
$('bil-mois').onchange = () => renderBilan();
$('btn-employe').onclick = unique(creerEmploye);
$('btn-tarifs').onclick = unique(changerTarifs);
$('btn-retour').onclick = unique(signaler);
$('btn-bareme').onclick = unique(changerBareme);
demarrer();
