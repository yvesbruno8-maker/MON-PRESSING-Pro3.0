/* Calculs SUPER O (sans écran, testables). Dépend de logic.js. */
(function (root) {
  const SC = typeof module !== 'undefined' ? require('./logic.js') : root.SC;
  const SACHETS = 40;
  const TARIFS = { t1: 1000, t5: 4500, t11: 10000 }; // 11 = 10 ballots + 1

  /* Prix le moins cher pour exactement n ballots avec les lots de 1, 5 et 11. */
  function prix(n, t = TARIFS) {
    const p = [0];
    for (let i = 1; i <= n; i++) p[i] = Math.min(p[i - 1] + t.t1, i >= 5 ? p[i - 5] + t.t5 : Infinity, i >= 11 ? p[i - 11] + t.t11 : Infinity);
    return p[n] || 0;
  }
  const liste = releves => Object.entries(releves || {}).map(([date, r]) => ({ date, ...r })).sort((a, b) => a.date.localeCompare(b.date));
  const complet = r => r.debut != null && r.fin != null;
  const bons = r => complet(r) ? r.fin - r.debut - (r.gates || 0) : 0;
  const ballots = sachets => ({ ballots: Math.floor(sachets / SACHETS), reste: sachets % SACHETS });
  /* Stock théorique = dernier comptage + produit depuis - vendu depuis (en sachets). */
  function stock(releves, ventes, inventaires) {
    const inv = SC.liste(inventaires).sort((a, b) => b.ts - a.ts)[0] || { ts: 0, ballots: 0 };
    const produit = liste(releves).filter(r => r.tsFin > inv.ts).reduce((s, r) => s + bons(r), 0);
    const vendu = SC.liste(ventes).filter(v => v.timestamp > inv.ts).reduce((s, v) => s + v.ballots, 0);
    return inv.ballots * SACHETS + produit - vendu * SACHETS;
  }
  /* Jours où le compteur du matin ne reprend pas celui de la veille. */
  function sauts(releves) {
    const l = liste(releves), s = [];
    for (let i = 1; i < l.length; i++) if (l[i - 1].fin != null && l[i].debut != null && l[i].debut !== l[i - 1].fin) s.push({ date: l[i].date, ecart: l[i].debut - l[i - 1].fin });
    return s;
  }
  /* Barème par ballot (modèle du promoteur). Entre 100 et 299, aucun taux distributeur n'est donné : 75 F reste appliqué jusqu'à 300. */
  const BAREME = { prod: 350, elec: 50, transport: 100, base: 150, d1: 75, d2: 75, d3: 100, p1: 25, p2: 30, p3: 40 };
  /* La tranche atteinte dans le mois s'applique à tous les ballots. */
  const taux = (n, a, b, c) => n >= 300 ? c : n >= 100 ? b : a;
  function paie(releves, ventes, retours, mois, bareme = BAREME) {
    const grouper = (l, nom, q) => l.reduce((o, x) => { o[nom(x)] = (o[nom(x)] || 0) + q(x); return o; }, {});
    const v = SC.liste(ventes).filter(x => SC.jour(x.timestamp).startsWith(mois));
    const r = liste(releves).filter(x => x.date.startsWith(mois) && complet(x));
    const distributeurs = Object.entries(grouper(v, x => x.agent, x => x.ballots))
      .map(([nom, n]) => ({ nom, ballots: n, taux: taux(n, bareme.d1, bareme.d2, bareme.d3) }));
    const producteurs = Object.entries(grouper(r, x => x.producteur || x.agent, bons))
      .map(([nom, s]) => { const n = Math.floor(s / SACHETS); return { nom, ballots: n, taux: taux(n, bareme.p1, bareme.p2, bareme.p3) }; });
    [...distributeurs, ...producteurs].forEach(x => { x.prime = x.ballots * x.taux; });
    const vendus = v.reduce((s, x) => s + x.ballots, 0), facture = v.reduce((s, x) => s + x.total, 0);
    const pertes = SC.liste(retours).filter(x => x.statut === 'vérifié' && x.date.startsWith(mois)).reduce((s, x) => s + x.valeur, 0);
    const somme = l => l.reduce((s, x) => s + x.prime, 0);
    const charges = { production: vendus * bareme.prod, electricite: vendus * bareme.elec, transport: vendus * bareme.transport,
      base: vendus * bareme.base, primesDistribution: somme(distributeurs), primesProduction: somme(producteurs), pertes };
    return { distributeurs, producteurs, vendus, facture, ...charges, benefice: facture - Object.values(charges).reduce((s, x) => s + x, 0) };
  }
  const api = { BAREME, paie, SACHETS, TARIFS, prix, liste, complet, bons, ballots, stock, sauts };
  if (typeof module !== 'undefined') module.exports = api; else root.SO = api;
})(this);
