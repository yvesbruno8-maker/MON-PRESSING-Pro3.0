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
  const api = { SACHETS, TARIFS, prix, liste, complet, bons, ballots, stock, sauts };
  if (typeof module !== 'undefined') module.exports = api; else root.SO = api;
})(this);
