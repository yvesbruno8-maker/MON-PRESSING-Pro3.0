/* Photos entre employés (appareil photo). L'image est réduite puis enregistrée dans la base. */
const Photos = (() => {
  const MAX = 390000; // même limite que dans database.rules.json
  const propre = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function reduire(fichier) {
    const url = URL.createObjectURL(fichier);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      for (let cote = 1000; cote >= 400; cote -= 200) {
        const k = Math.min(1, cote / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const d = c.toDataURL('image/jpeg', 0.6);
        if (d.length < MAX) return d;
      }
      throw new Error('image trop lourde');
    } finally { URL.revokeObjectURL(url); }
  }
  /* chemin : nœud de la base ; titre : texte d'aide */
  function ouvrir({ db, chemin, moi, roles, envoi, suppression, connecte }) {
    const zone = document.getElementById('section-photos'), bouton = document.getElementById('btn-photos');
    if (!zone || !bouton) return;
    zone.innerHTML = (envoi ? `<div class="card"><h3>📷 ENVOYER UNE PHOTO</h3>
        <label class="btn-main" style="display:block; text-align:center; background:var(--dark);">📷 PRENDRE UNE PHOTO
          <input type="file" id="ph-fichier" accept="image/*" capture="environment" style="display:none;"></label>
        <img id="ph-apercu" class="hidden" alt="Aperçu" style="width:100%; border-radius:12px; margin-top:12px;">
        <input id="ph-texte" maxlength="200" placeholder="Message (ex. facture 1205, tache au col)" style="margin-top:12px;">
        <button id="ph-envoyer" class="btn-main">ENVOYER</button></div>` : '')
      + '<div class="card"><h3>🖼️ PHOTOS REÇUES ET ENVOYÉES</h3><div id="ph-liste"></div></div>';
    const $p = id => document.getElementById(id);
    const libelle = bouton.textContent, cle = 'photos-vu:' + chemin + ':' + moi.uid;
    let photo = null, dernier = 0, occupe = false, vu = 0;
    try { vu = Number(localStorage.getItem(cle)) || 0; } catch (e) { /* stockage indisponible */ }
    const marquer = () => {
      vu = dernier; bouton.textContent = libelle;
      try { localStorage.setItem(cle, String(vu)); } catch (e) { /* stockage indisponible */ }
    };
    bouton.addEventListener('click', marquer);
    if (envoi) {
      $p('ph-fichier').onchange = async () => {
        const f = $p('ph-fichier').files[0];
        if (!f) return;
        try { photo = await reduire(f); $p('ph-apercu').src = photo; $p('ph-apercu').classList.remove('hidden'); }
        catch (e) { photo = null; alert('Photo illisible. Reprenez la photo.'); }
        $p('ph-fichier').value = '';
      };
      $p('ph-envoyer').onclick = async () => {
        if (occupe) return;
        if (!photo) return alert('Prenez d’abord une photo.');
        if (!connecte()) return alert('Pas de connexion : la photo n’est pas partie. Réessayez.');
        occupe = true; $p('ph-envoyer').textContent = 'ENVOI…';
        try {
          await db.ref(chemin).push({ de: moi.uid, nom: moi.nom, role: moi.role, texte: $p('ph-texte').value.trim(), img: photo, ts: Date.now() });
          photo = null; $p('ph-texte').value = ''; $p('ph-apercu').classList.add('hidden'); alert('Photo envoyée.');
        } catch (e) { alert('Envoi refusé : ' + e.message); }
        occupe = false; $p('ph-envoyer').textContent = 'ENVOYER';
      };
    }
    db.ref(chemin).orderByKey().limitToLast(15).on('value', s => {
      const l = Object.entries(s.val() || {}).sort((a, b) => b[1].ts - a[1].ts);
      dernier = l.length ? l[0][1].ts : 0;
      $p('ph-liste').innerHTML = l.map(([id, p]) => `<div style="margin-bottom:18px;">
          <b>${propre(p.nom)}</b> <span class="petit">(${propre(roles[p.role] || p.role)}) · ${propre(new Date(p.ts).toLocaleString('fr-FR'))}</span>
          ${String(p.img).startsWith('data:image/jpeg;base64,') ? `<img src="${propre(p.img)}" alt="Photo" style="width:100%; border-radius:12px; margin-top:6px;">` : ''}
          <div>${propre(p.texte)}</div>
          ${suppression ? `<button class="btn-mini" data-id="${propre(id)}">SUPPRIMER</button>` : ''}</div>`).join('') || '<p class="petit">Aucune photo.</p>';
      $p('ph-liste').querySelectorAll('button').forEach(b => { b.onclick = async () => {
        if (!confirm('Supprimer cette photo ?')) return;
        try { await db.ref(chemin + '/' + b.dataset.id).remove(); } catch (e) { alert('Refusé : ' + e.message); }
      }; });
      if (!zone.classList.contains('hidden')) marquer();
      else if (l.some(([, p]) => p.ts > vu && p.de !== moi.uid)) bouton.textContent = '🔴 PHOTOS';
    }, e => alert('Lecture des photos refusée : ' + e.message));
  }
  return { ouvrir };
})();
