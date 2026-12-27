/* Calculs de Super Clean Pressing (sans écran, testables). */
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const jour = d => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
  const liste = v => Array.isArray(v) ? v.filter(Boolean) : Object.values(v || {});

  /* Les anciens tickets n'ont pas de "paiements" : leur montant payé est daté du dépôt. */
  function paiements(c) {
    if (c.paiements) return liste(c.paiements);
    return c.paye > 0 ? [{ date: jour(c.timestamp || Date.now()), montant: c.paye, mode: c.mode || 'Espèces' }] : [];
  }
  const paye = c => paiements(c).reduce((s, p) => s + Number(p.montant || 0), 0);
  const reste = c => Math.max(0, Number(c.total || 0) - paye(c));
  const dateDepot = c => jour(c.timestamp || Date.now());
  const dateDepense = a => a.date || jour(a.timestamp || Date.now());
  const somme = (l, f) => l.reduce((s, x) => s + Number(f(x) || 0), 0);
  const groupes = (l, cle, val) => l.reduce((o, x) => { const k = cle(x); o[k] = (o[k] || 0) + Number(val(x) || 0); return o; }, {});

  /* periode : "AAAA-MM-JJ" (un jour) ou "AAAA-MM" (un mois). */
  function bilan(orders, achats, periode) {
    const dans = d => String(d).startsWith(periode);
    const tickets = liste(orders).filter(c => dans(dateDepot(c)));
    const recus = liste(orders).flatMap(paiements).filter(p => dans(p.date));
    const dep = liste(achats).filter(a => dans(dateDepense(a)));
    const encaisse = somme(recus, p => p.montant), depenses = somme(dep, a => a.montant);
    return {
      facture: somme(tickets, c => c.total), encaisse, depenses, benefice: encaisse - depenses,
      parMode: groupes(recus, p => p.mode || 'Espèces', p => p.montant),
      parCategorie: groupes(dep, a => a.categorie || 'Autres', a => a.montant),
      clients: Object.entries(groupes(tickets, c => c.client || '?', c => c.total)).sort((a, b) => b[1] - a[1]).slice(0, 5)
    };
  }
  const impayes = orders => liste(orders).filter(c => reste(c) > 0);
  const prochainNumero = orders => liste(orders).reduce((m, c) => Math.max(m, Number(c.id) || 0), 1000) + 1;
  const moisPrecedent = m => { const [a, n] = m.split('-').map(Number); return n === 1 ? `${a - 1}-12` : `${a}-${pad(n - 1)}`; };

  const api = { jour, liste, paiements, paye, reste, bilan, impayes, prochainNumero, moisPrecedent };
  if (typeof module !== 'undefined') module.exports = api; else root.SC = api;
})(this);
