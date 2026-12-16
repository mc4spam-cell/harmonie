(() => {
  'use strict';
  const H = Harmony;
  const $ = s => document.querySelector(s);
  const pretty = s => s.replace(/b/g, '♭').replace(/#/g, '♯');
  // i18n : raccourci t() avec repli silencieux si i18n absent (clé = texte final).
  const t = (k, ...a) => (window.i18n ? window.i18n.t(k, ...a) : k);
  const FN = new Proxy({}, { get: (_, k) => t('fn.' + k) });
  const STORE = 'harmonie.v1';

  // ---------- État ----------
  // Réglages généraux à plat ; un bloc par instrument dans S.parts :
  //   on, bars (mesures), color, play (façon de jouer), vari (variation), vol, dyn (dynamique), seed (changée par « Régénérer »).

  const PART_IDS = ['chords', 'double', 'bass', 'mel', 'drums'];
  const newSeed = () => (Math.random() * 1e9) | 0;
  const defaultParts = () => ({
    chords: { on: true, bars: 8, color: .5, play: 'style', pattern: 'straight', dens: .5, reg: 0, dur: .5, air: 0, timbre: 'auto', vari: .15, vol: .8, dyn: .5, seed: newSeed() },
    double: { on: false, bars: 0, color: .5, play: 'style', pattern: 'straight', where: 'all', dens: .5, reg: 0, dur: .5, air: 0, timbre: 'guitar', vari: .15, vol: .6, dyn: .5, seed: newSeed() },
    bass: { on: true, bars: 0, color: .5, play: 'style', rhythm: 'auto', durVar: 0, vari: .15, vol: .8, dyn: .5, seed: newSeed() },
    mel: { on: false, bars: 0, color: .5, play: 'mid', air: .25, octave: 0, contour: 'free', glide: 0, where: 'all', refrain: 0, refrainSeed: newSeed(), vari: .3, vol: .8, dyn: .5, seed: newSeed() },
    drums: { on: true, bars: 4, breaks: 0, color: .5, play: 'mid', varStyle: 'straight', vari: .15, vol: .8, dyn: .5, seed: newSeed() },
  });

  // bridge : pont (type 'none' = pas de pont), sa longueur, et la forme jouée (AB ou AABA).
  const S = Object.assign({ tonic: 'C', minor: false, style: 'jazz', tempo: H.STYLES.jazz.tempo, mood: 'neutre', chords: [] }, load());
  S.bridge = Object.assign({ type: 'none', bars: 4, form: 'AB' }, S.bridge);
  if (!H.METERS[S.meter]) S.meter = '4/4'; // signature rythmique
  if (S.meterOwn == null) S.meterOwn = true; // motifs écrits pour la mesure (valse, 6/8, 7/8, 12/8 blues) plutôt que dérivés du 4/4
  // Migration : l'ancien sélecteur ne connaissait que piano/bass/guitar, on retombe sur les variantes par défaut.
  if (!S.instrView) S.instrView = 'piano';
  else if (S.instrView === 'bass') S.instrView = 'bass4';
  else if (S.instrView === 'guitar') S.instrView = 'guitar6';
  // Source utilisée pour la vue Partition : au choix parmi les 4 parties.
  if (!['chords', 'double', 'bass', 'mel'].includes(S.scoreSrc)) S.scoreSrc = 'chords';
  migrate();
  if (!H.STYLES[S.style]) {
    S.style = { jazz: 'jazz', bossa: 'bossa-nova', rock: 'rock-classique', electro: 'electro', hiphop: 'boom-bap', downtempo: 'downtempo',
      frenchtouch: 'house', metal: 'heavy-metal', punk: 'punk', sludge: 'sludge', stoner: 'stoner-rock' }[S.style] || 'rock-classique';
  }

  // Reprend les réglages enregistrés par les versions à un seul panneau.
  function migrate() {
    const d = defaultParts(), old = S;
    if (!S.parts) {
      if (old.color != null) d.chords.color = old.color;
      if (old.bars) d.chords.bars = old.bars;
      if (old.comp) d.chords.play = old.comp;
      if (old.bass === 'off') d.bass.on = false; else if (old.bass) d.bass.play = old.bass;
      if (old.bassSeed) d.bass.seed = old.bassSeed;
      if (old.mel != null) d.mel.on = !!old.mel;
      if (old.melDensity) d.mel.play = old.melDensity;
      if (old.melSeed) d.mel.seed = old.melSeed;
      if (old.drums != null) d.drums.on = !!old.drums;
      S.parts = d;
      for (const k of ['color', 'bars', 'comp', 'rate', 'bass', 'bassSeed', 'mel', 'melDensity', 'melSeed', 'drums']) delete S[k];
    } else for (const id of PART_IDS) S.parts[id] = Object.assign(d[id], S.parts[id]);
    // Ancien « rate » numérique → nouveau motif rythmique.
    for (const id of ['chords', 'double']) if (S.parts[id].rate != null) { delete S.parts[id].rate; S.parts[id].pattern = S.parts[id].pattern || 'straight'; }
  }

  // bright : brillance générale du son (0..1). Les anciens réglages « selon l'ambiance » deviennent explicites.
  if (S.bright == null) S.bright = .5;
  if (S.parts.bass.play === 'third') S.parts.bass.play = 'arp'; // « Fondamentale et tierces » est devenu « Arpège »
  if (!H.MOODS[S.mood]) S.mood = 'neutre';
  if (S.parts.drums.play === 'auto') S.parts.drums.play = H.moodPreset(S.mood).drums.play;
  const moodTempo = () => Math.round(H.STYLES[S.style].tempo * H.moodPreset(S.mood).tempo);

  // Choisir une ambiance pose ses réglages (mode, tempo, brillance, instruments) ; ils restent modifiables ensuite.
  function applyMood(id) {
    const M = H.moodPreset(id);
    S.mood = id;
    S.bright = M.bright;
    for (const part of PART_IDS) Object.assign(S.parts[part], M[part]);
    if (M.minor != null && M.minor !== S.minor) {
      const pc = key().pc;
      S.minor = M.minor;
      S.tonic = H.TONICS[S.minor ? 'minor' : 'major'].find(t => H.makeKey(t).pc === pc);
    }
    S.tempo = moodTempo();
  }

  let sel = -1, playingIdx = -1, repl = [], next = [];
  const undoStack = [];

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* stockage indisponible */ }
  }
  const key = () => H.makeKey(S.tonic, S.minor);
  const keyFor = ch => H.keyOf(S, ch); // tonalité de l'accord : celle du morceau, ou celle du pont
  const info = ch => H.chordInfo(ch, keyFor(ch));
  // Centre de voicing : registre global de la partie + éventuel décalage d'octave propre à l'accord (ch.oct).
  const chordCenter = (ch, reg) => 59 + 7 * (reg || 0) + 12 * (ch.oct || 0);
  // Ancrage de la basse aux mêmes bornes que bassLine (dépend de bass.color, bornes 0.1 et 0.9).
  function bassAnchor(midi) {
    const c = S.parts.bass.color, ec = Math.max(.1, Math.min(.9, c)), cr = (ec - .1) / .8;
    const lo = cr <= .5 ? Math.round(28 - 5 * cr * 2) : 23;
    const hi = cr <= .5 ? 64 : Math.round(64 + 8 * (cr - .5) * 2);
    let r = midi;
    while (r > hi) r -= 12;
    while (r < lo) r += 12;
    return r;
  }
  // Ce que le moteur harmonique attend : la couleur et la longueur sont celles du panneau Accords.
  const meter = () => H.meterInfo(S.meter);
  const hstate = () => ({ tonic: S.tonic, minor: S.minor, style: S.style, mood: S.mood, meter: S.meter, color: S.parts.chords.color, bars: S.parts.chords.bars, chords: S.chords });

  // Coalesce : un même contrôle poussé plusieurs fois à la suite ne garde qu'un snapshot (le plus ancien) ;
  // Ctrl-Z revient alors avant la rafale, pas au coup précédent. Appels sans tag jamais coalescés.
  let lastUndoTag = null, lastUndoAt = 0;
  function pushUndo(tag) {
    const now = Date.now();
    if (tag && tag === lastUndoTag && now - lastUndoAt < 1000) { lastUndoAt = now; return; }
    undoStack.push(JSON.stringify(S));
    if (undoStack.length > 20) undoStack.shift();
    lastUndoTag = tag || null;
    lastUndoAt = now;
  }
  function undo() {
    if (!undoStack.length) return;
    // Purge toutes les clés top-level avant de restaurer, sinon les clés ajoutées depuis le snapshot survivraient.
    for (const k of Object.keys(S)) delete S[k];
    Object.assign(S, JSON.parse(undoStack.pop()));
    sel = Math.min(sel, S.chords.length - 1);
    Player.volumes();
    changed(true);
  }

  // Les accords sont rangés grille d'abord, pont ensuite (marqués sec: 'B').
  const gridChords = () => S.chords.filter(c => c.sec !== 'B');
  const newBridge = () => (S.bridge.type === 'none' ? [] : H.bridge(hstate(), { type: S.bridge.type, bars: S.bridge.bars }));

  // Ordre de jeu, en indices dans S.chords : la grille seule, ou la forme choisie avec le pont.
  function playOrder() {
    const A = [], B = [];
    S.chords.forEach((c, i) => (c.sec === 'B' ? B : A).push(i));
    if (!B.length) return A;
    return S.bridge.form === 'AABA' ? A.concat(A, B, A) : A.concat(B);
  }
  // Pour la basse et la mélodie : les accords tels qu'ils défilent.
  const pstate = () => Object.assign(hstate(), { chords: playOrder().map(i => S.chords[i]) });

  function generate() {
    if (S.chords.length) pushUndo();
    S.chords = H.generate(hstate()).chords;
    S.chords = S.chords.concat(newBridge());
    sel = 0;
    changed(true);
  }
  // Refait (ou retire) le pont sans toucher à la grille.
  function regenBridge() {
    pushUndo();
    S.chords = gridChords();
    S.chords = S.chords.concat(newBridge());
    sel = Math.min(sel, S.chords.length - 1);
    changed(true);
  }

  // « Régénérer » d'un instrument : nouvelle grille pour les accords, nouvelle graine pour les autres.
  function regenPart(id) {
    if (id === 'chords') return generate();
    pushUndo();
    S.parts[id].seed = newSeed();
    S.parts[id].on = true;
    save();
    renderControls();
    toast(t('toast.partRegen', PART_UI()[id].name));
  }
  function regenAll() {
    pushUndo();
    for (const id of PART_IDS) S.parts[id].seed = newSeed();
    S.chords = [];
    generate();
  }

  function changed(controls) {
    save();
    if (controls) renderControls();
    renderGrid();
    renderDisc();
    renderMap();
    renderScore();
    renderDetail();
  }

  // ---------- Rendu ----------

  // Les intitulés et les hints sont des clés résolues au vol : les listes sont figées, les textes suivent la langue.
  const BARS_MOTIF = () => [0, 1, 2, 4, 8].map(n => [n, t('barsMotif.' + n)]);
  const PART_UI = () => ({
    chords: {
      name: t('part.chords.name'), regen: t('part.chords.regen'),
      plays: ['style', 'block', 'up', 'down', 'updown', 'random'].map(k => [k, t('part.chords.play.' + k)]),
      bars: [4, 8, 12, 16].map(n => [n, t('chordBars.' + n)]),
      extra: [
        { k: 'reg', label: t('part.chords.reg'), hint: t('part.chords.reg.hint'),
          options: [[-1, t('part.chords.reg.low')], [0, t('part.chords.reg.mid')], [1, t('part.chords.reg.high')]] },
        { k: 'timbre', label: t('part.chords.timbre'), hint: t('part.chords.timbre.hint'),
          options: ['auto', 'keys', 'guitar', 'pad', 'pluck', 'organ', 'dist', 'brass', 'synth'].map(k => [k, t('timbre.' + k)]) },
        { k: 'dens', label: t('part.chords.dens'), hint: t('part.chords.dens.hint'), range: true },
        { k: 'dur',  label: t('part.chords.dur'), hint: t('part.chords.dur.hint'), range: true },
        { k: 'air',  label: t('part.chords.air'), hint: t('part.chords.air.hint'), range: true },
      ],
      hint: { bars: t('part.chords.hint.bars'), color: t('part.chords.hint.color'), vari: t('part.chords.hint.vari') },
    },
    double: {
      name: t('part.double.name'), regen: t('part.double.regen'),
      plays: ['style', 'block', 'up', 'down', 'updown', 'random'].map(k => [k, t('part.chords.play.' + k)]),
      extra: [
        { k: 'reg', label: t('part.chords.reg'), hint: t('part.chords.reg.hint'),
          options: [[-1, t('part.chords.reg.low')], [0, t('part.chords.reg.mid')], [1, t('part.chords.reg.high')]] },
        { k: 'timbre', label: t('part.double.timbre'), hint: t('part.double.timbre.hint'),
          options: ['auto', 'keys', 'guitar', 'pad', 'pluck', 'organ', 'dist', 'brass', 'synth'].map(k => [k, t('timbre.' + k)]) },
        { k: 'dens', label: t('part.chords.dens'), hint: t('part.chords.dens.hint'), range: true },
        { k: 'dur',  label: t('part.chords.dur'), hint: t('part.chords.dur.hint'), range: true },
        { k: 'air',  label: t('part.chords.air'), hint: t('part.chords.air.hint'), range: true },
      ],
      hint: { color: t('part.chords.hint.color'), vari: t('part.chords.hint.vari') },
    },
    bass: {
      name: t('part.bass.name'), regen: t('part.bass.regen'),
      plays: ['style', 'root', 'fifth', 'octave', 'arp', 'walk', 'pedal', 'riff', 'line', 'random'].map(k => [k, t('part.bass.play.' + k)]),
      bars: BARS_MOTIF(),
      extra: [{ k: 'rhythm', label: t('part.bass.rhythm'), hint: t('part.bass.rhythm.hint'), show: P => P.play !== 'style',
        options: ['auto', 'whole', 'half', 'quarter', 'eighth', 'triplet', 'sixteenth', 'synco', 'pump', 'antic', 'ghost', 'kick'].map(k => [k, t('part.bass.rhythm.' + k)]) },
        { k: 'durVar', label: t('part.bass.durVar'), hint: t('part.bass.durVar.hint'), range: true }],
      hint: { bars: t('part.bass.hint.bars'), color: t('part.bass.hint.color'), vari: t('part.bass.hint.vari'), dyn: t('part.bass.hint.dyn') },
    },
    mel: {
      name: t('part.mel.name'), regen: t('part.mel.regen'),
      plays: ['slow', 'mid', 'fast'].map(k => [k, t('part.mel.play.' + k)]),
      bars: BARS_MOTIF(),
      extra: [
        { k: 'octave', label: t('part.mel.octave'), hint: t('part.mel.octave.hint'),
          options: [-2, -1, 0, 1, 2].map(n => [n, t('part.mel.octave.' + n)]) },
        { k: 'contour', label: t('part.mel.contour'), hint: t('part.mel.contour.hint'),
          options: ['free', 'up', 'down'].map(k => [k, t('part.mel.contour.' + k)]) },
        { k: 'where', label: t('part.mel.where'), hint: t('part.mel.where.hint'),
          options: ['all', 'odd', 'even', 'tonic'].map(k => [k, t('part.mel.where.' + k)]) },
        { k: 'refrain', label: t('part.mel.refrain'), hint: t('part.mel.refrain.hint'),
          options: [0, 2, 4, 8].map(n => [n, t('periodic.' + n)]) },
        { k: 'air', label: t('part.mel.air'), hint: t('part.mel.air.hint'), range: true },
        { k: 'glide', label: t('part.mel.glide'), hint: t('part.mel.glide.hint'), range: true },
      ],
      hint: { bars: t('part.mel.hint.bars'), color: t('part.mel.hint.color'), vari: t('part.mel.hint.vari') },
    },
    drums: {
      name: t('part.drums.name'), regen: t('part.drums.regen'),
      plays: ['soft', 'mid', 'high'].map(k => [k, t('part.drums.play.' + k)]),
      barsLabel: t('part.drums.fills'),
      bars: [1, 2, 4, 8, 16].map(n => [n, t('part.drums.fills.' + n)]),
      extra: [
        { k: 'varStyle', label: t('part.drums.varStyle'), hint: t('part.drums.varStyle.hint'),
          options: ['straight', 'ghost', 'syncop', 'laidback', 'busy'].map(k => [k, t('varStyle.' + k)]) },
        { k: 'breaks', label: t('part.drums.breaks'), hint: t('part.drums.breaks.hint'),
          options: [0, 4, 8, 16].map(n => [n, t('periodic.' + n)]) },
      ],
      hint: { bars: t('part.drums.hint.bars'), color: t('part.drums.hint.color'), vari: t('part.drums.hint.vari'), dyn: t('part.drums.hint.dyn') },
    },
  });
  const SLIDERS = () => ['color', 'vari', 'vol', 'dyn'].map(k => [k, t('slider.' + k)]);
  const ARP_PATTERNS = () => ['straight', 'slow', 'gallop', 'charleston', 'tresillo', 'alberti'].map(k => [k, t('pattern.' + k)]);
  const options = (list, cur) => list.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('');

  function renderParts() {
    const UI = PART_UI(), SL = SLIDERS(), PT = ARP_PATTERNS();
    $('#parts').innerHTML = PART_IDS.map(id => {
      const P = S.parts[id], U = UI[id];
      const slider = (k, l, hint) => `<label title="${hint}">${l}</label>
        <div class="row"><input type="range" min="0" max="100" value="${Math.round(P[k] * 100)}" data-k="${k}" aria-label="${l} — ${U.name}" title="${hint}"><output>${Math.round(P[k] * 100)}</output></div>`;
      const isArpPlay = p => p.play !== 'style' && p.play !== 'block';
      const rate = (id === 'chords' || id === 'double') && isArpPlay(P) ? `<label title="${t('part.pattern.hint')}">${t('part.pattern')}</label><select data-k="pattern" title="${t('part.pattern.hint')}">${options(PT, P.pattern)}</select>` : '';
      return `<section class="part${P.on ? '' : ' off'}" data-part="${id}">
        <header>
          <button class="switch" role="switch" aria-checked="${P.on}" aria-label="${U.name}" data-k="on"><i></i></button>
          <h3>${U.name}</h3>
          <button class="regen" data-k="regen" title="${U.regen}">${t('part.regen')}</button>
        </header>
        <div class="rows">
          <label>${t('part.play')}</label><select data-k="play">${options(U.plays, P.play)}</select>${rate}
          ${id === 'double'
            ? `<label title="${t('part.double.where.hint')}">${t('part.double.where')}</label><select data-k="where" title="${t('part.double.where.hint')}">${options(['all', 'odd', 'even', 'first', 'second'].map(k => [k, t('part.double.where.' + k)]), P.where)}</select>`
            : `<label title="${U.hint.bars}">${U.barsLabel || t('part.bars')}</label><select data-k="bars" title="${U.hint.bars}">${options(U.bars, P.bars)}</select>`}
          ${(U.extra || []).map(x => (x.range ? slider(x.k, x.label, x.hint) : `<label title="${x.hint}">${x.label}</label><select data-k="${x.k}" title="${x.hint}" ${x.show && !x.show(P) ? 'disabled' : ''}>${options(x.options, P[x.k])}</select>`)).join('')}
          ${SL.filter(([k]) => !(id === 'double' && k === 'color')).map(([k, l]) => slider(k, l, U.hint[k] || '')).join('')}
        </div>
      </section>`;
    }).join('');
  }

  function renderControls() {
    const fam = H.STYLES[S.style].family;
    // Les étiquettes de familles passent par t() ; les noms de styles restent dans la langue d'origine du moteur (noms propres / anglicismes universels).
    $('#family').innerHTML = H.FAMILIES.map(([k]) => `<button data-v="${k}" class="${k === fam ? 'on' : ''}">${t('family.' + k)}</button>`).join('');
    $('#style').innerHTML = Object.keys(H.STYLES).filter(k => H.STYLES[k].family === fam).map(k =>
      `<button data-v="${k}" class="${k === S.style ? 'on' : ''}">${H.STYLES[k].label}</button>`).join('');
    $('#tonic').innerHTML = H.TONICS[S.minor ? 'minor' : 'major'].map(tn =>
      `<option value="${tn}" ${tn === S.tonic ? 'selected' : ''}>${pretty(tn)}</option>`).join('');
    for (const b of $('#mode').children) b.classList.toggle('on', (b.dataset.v === '1') === S.minor);
    $('#tempo').value = S.tempo;
    // Les étiquettes de mesure (2/4, 3/4…) sont de pure notation musicale, elles ne sont pas traduites.
    $('#meter').innerHTML = Object.keys(H.METERS).map(k => `<option value="${k}">${k}</option>`).join('');
    $('#meter').value = S.meter;
    $('#meterOwn').checked = S.meterOwn;
    $('#meterOwn').disabled = !METER_KITS[S.meter];
    $('#meterOwnLbl').title = METER_COMPS[S.meter] ? t('ctl.ownPatterns.has', METER_COMPS[S.meter].label) : t('ctl.ownPatterns.none');
    // Le menu Ambiance est reconstruit à chaque appel pour suivre la langue.
    $('#mood').innerHTML = `<option value="neutre">${t('mood.neutre')}</option>` + H.MOOD_GROUPS.map(([g]) => `<optgroup label="${t('moodGroup.' + g)}">${
      Object.keys(H.MOODS).filter(k => H.MOODS[k].group === g).map(k => `<option value="${k}">${t('mood.' + k)}</option>`).join('')}</optgroup>`).join('');
    $('#mood').value = S.mood;
    $('#bright').value = Math.round(S.bright * 100);
    const other = S.minor ? t('key.major') : t('key.minor');
    const bridgeLabel = k => k === 'rel' ? t('bridge.relative', other) : k === 'par' ? t('bridge.parallel', other) : t('bridge.types.' + k);
    $('#bridgeType').innerHTML = options([['none', t('bridge.none')]].concat(Object.keys(H.BRIDGES).map(k => [k, bridgeLabel(k)])), S.bridge.type);
    $('#bridgeBars').value = S.bridge.bars;
    $('#bridgeForm').value = S.bridge.form;
    $('#bridgeBars').disabled = $('#bridgeForm').disabled = $('#bridgeNew').disabled = S.bridge.type === 'none';
    $('#undo').disabled = !undoStack.length;
    renderParts();
  }

  // keyName : « C majeur » / « A minor » / « ля минор »…
  const keyName = k => `${pretty(k.tonic)} ${k.minor ? t('key.minor') : t('key.major')}`;
  // scaleName utilise la clé i18n (modeKey) renvoyée par chordInfo pour obtenir le nom traduit du mode.
  const scaleName = c => c.modeKey ? t('scale.' + c.modeKey) : c.mode;

  function renderGrid() {
    const hasBridge = S.chords.some(c => c.sec === 'B');
    let inBridge = false;
    const L = meter().L;
    $('#grid').style.setProperty('--cols', 4 * L);
    $('#grid').style.setProperty('--cols-narrow', 2 * L);
    $('#grid').innerHTML = S.chords.map((ch, i) => {
      const c = info(ch);
      let head = '';
      if (hasBridge && i === 0) head = `<div class="sect">${t('grid.sectionA', keyName(key()))}</div>`;
      if (ch.sec === 'B' && !inBridge) {
        inBridge = true;
        head = `<div class="sect">${t('grid.bridge', keyName(keyFor(ch)), t('bridge.form.' + (S.bridge.form === 'AABA' ? 'aaba' : 'ab') + '.short'))}</div>`;
      }
      // Octave scientifique : la basse ancrée aux bornes pilotées par bass.color (comme le fait bassLine).
      const v = H.voicing(ch, keyFor(ch));
      const octLabel = pretty(c.root) + (Math.floor(bassAnchor(v.bass + 12 * (ch.oct || 0)) / 12) - 1);
      return `${head}<button class="card fn-${ch.func}${ch.beats * 2 < L ? ' narrow' : ''}${i === sel ? ' sel' : ''}${i === playingIdx ? ' playing' : ''}"
        style="grid-column: span ${Math.min(2 * L, Math.round(ch.beats * 2))}" data-i="${i}" title="${ch.why}">
        <span class="roman">${ch.roman}</span><span class="name">${pretty(c.name)}</span>
        <span class="mode">${pretty(c.root)} ${scaleName(c)}</span>
        <span class="oct">${octLabel}</span></button>`;
    }).join('');
  }

  // ---------- Disque harmonique ----------
  // Le morceau sur le cycle des quintes, tonique en haut : accords majeurs et dominantes sur l'anneau extérieur,
  // accords mineurs sur l'anneau intérieur (à la place de leur relatif majeur). La taille d'un point suit la durée
  // passée sur l'accord, les flèches suivent l'ordre de jeu.

  const FIFTHS_MAJ = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F'];
  const FIFTHS_MIN = ['Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'Ebm', 'Bbm', 'Fm', 'Cm', 'Gm', 'Dm'];
  const fifthIdx = pc => (pc * 7) % 12;
  function discNode(ch) {
    const pc = info(ch).rootPc, minor = ['m', 'mt', 'ø', 'o'].includes(ch.t);
    return (minor ? 1 : 0) + '-' + fifthIdx(minor ? (pc + 3) % 12 : pc);
  }

  function renderDisc() {
    const el = $('#disc');
    el.hidden = S.view !== 'disc';
    $('#grid').hidden = !!S.view && S.view !== 'grid';
    for (const b of $('#view').children) b.classList.toggle('on', b.dataset.v === (S.view || 'grid'));
    if (el.hidden) return;

    const home = key(), homeIdx = fifthIdx(home.minor ? (home.pc + 3) % 12 : home.pc);
    const C = 210, R = [160, 104];
    const at = (ring, idx, r) => {
      const a = ((idx - homeIdx) * 30 - 90) * Math.PI / 180;
      return [C + (r || R[ring]) * Math.cos(a), C + (r || R[ring]) * Math.sin(a)];
    };
    const f = x => x.toFixed(1);

    // points : un par case du disque occupée
    const nodes = new Map();
    let total = 0;
    S.chords.forEach((ch, i) => {
      const id = discNode(ch);
      if (!nodes.has(id)) nodes.set(id, { id, ring: +id[0], idx: +id.slice(2), beats: 0, fn: {}, names: new Set(), first: i, bridgeOnly: true });
      const N = nodes.get(id);
      N.beats += ch.beats;
      N.fn[ch.func] = (N.fn[ch.func] || 0) + ch.beats;
      N.names.add(pretty(info(ch).name));
      if (ch.sec !== 'B') N.bridgeOnly = false;
      total += ch.beats;
    });
    for (const N of nodes.values()) {
      N.r = 15 + 13 * Math.sqrt(N.beats / total);
      N.main = Object.keys(N.fn).sort((a, b) => N.fn[b] - N.fn[a])[0];
      [N.x, N.y] = at(N.ring, N.idx);
    }

    // flèches : enchaînements dans l'ordre de jeu, retour au début compris
    const order = playOrder(), edges = new Map(), share = { T: 0, SD: 0, D: 0 };
    order.forEach((i, k) => {
      const j = order[(k + 1) % order.length], a = discNode(S.chords[i]), b = discNode(S.chords[j]);
      share[S.chords[i].func] += S.chords[i].beats;
      if (a === b) return;
      const id = a + '>' + b;
      if (!edges.has(id)) edges.set(id, { a: nodes.get(a), b: nodes.get(b), n: 0, bridge: S.chords[i].sec === 'B' || S.chords[j].sec === 'B' });
      edges.get(id).n++;
    });
    const arrows = Array.from(edges.values()).map(e => {
      const mx = (e.a.x + e.b.x) / 2, my = (e.a.y + e.b.y) / 2, cx = mx + (C - mx) * .35, cy = my + (C - my) * .35;
      const trim = (P, r) => { const dx = cx - P.x, dy = cy - P.y, d = Math.hypot(dx, dy) || 1; return [P.x + dx / d * r, P.y + dy / d * r]; };
      const [x1, y1] = trim(e.a, e.a.r + 2), [x2, y2] = trim(e.b, e.b.r + 6);
      return `<path class="edge${e.bridge ? ' bridge' : ''}" d="M${f(x1)} ${f(y1)} Q${f(cx)} ${f(cy)} ${f(x2)} ${f(y2)}" stroke-width="${Math.min(4, .8 + e.n * .7)}" marker-end="url(#arrow)"/>`;
    }).join('');

    // secteur des accords de la tonalité : IV, I, V et leurs relatifs
    const wedge = (r1, r2) => {
      const p = (deg, r) => { const a = deg * Math.PI / 180; return f(C + r * Math.cos(a)) + ' ' + f(C + r * Math.sin(a)); };
      return `M${p(-135, r2)} A${r2} ${r2} 0 0 1 ${p(-45, r2)} L${p(-45, r1)} A${r1} ${r1} 0 0 0 ${p(-135, r1)} Z`;
    };
    const labels = [0, 1].map(ring => (ring ? FIFTHS_MIN : FIFTHS_MAJ).map((name, idx) => {
      if (nodes.has(ring + '-' + idx)) return '';
      const [x, y] = at(ring, idx);
      return `<text class="lbl" x="${f(x)}" y="${f(y)}">${pretty(name)}</text>`;
    }).join('')).join('');
    const dots = Array.from(nodes.values()).map(N => {
      const label = pretty((N.ring ? FIFTHS_MIN : FIFTHS_MAJ)[N.idx]), here = S.chords[sel] && discNode(S.chords[sel]) === N.id;
      return `<g class="node fn-${N.main}${N.bridgeOnly ? ' bridge' : ''}${here ? ' sel' : ''}${playingIdx >= 0 && discNode(S.chords[playingIdx]) === N.id ? ' playing' : ''}" data-node="${N.id}" data-i="${N.first}">
        <title>${Array.from(N.names).join(', ')} — ${N.beats} temps</title>
        <circle cx="${f(N.x)}" cy="${f(N.y)}" r="${f(N.r)}"/><text x="${f(N.x)}" y="${f(N.y)}">${label}</text></g>`;
    }).join('');

    const tot = share.T + share.SD + share.D || 1, pct = k => Math.round(share[k] * 100 / tot);
    const names = new Set(S.chords.map(ch => info(ch).name)), second = S.chords.filter(ch => ch.kind !== 'deg').length;
    const B = S.chords.find(c => c.sec === 'B'), keyName = k => `${pretty(k.tonic)} ${k.minor ? 'mineur' : 'majeur'}`;
    el.innerHTML = `
      <svg viewBox="0 0 420 420" role="img" aria-label="Disque harmonique du morceau">
        <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>
        <path class="wedge" d="${wedge(74, 192)}"/>
        <circle class="ring" cx="${C}" cy="${C}" r="${R[0]}"/><circle class="ring" cx="${C}" cy="${C}" r="${R[1]}"/>
        ${labels}${arrows}${dots}
      </svg>
      <div class="disc-info">
        <div class="d-name">${keyName(home)}</div>
        <p class="why">${H.STYLES[S.style].label} · ${S.tempo} bpm${B ? ` · pont en ${keyName(keyFor(B))}` : ''}</p>
        <div class="share">${['T', 'SD', 'D'].map(k => `<i class="fn-${k}" style="flex:${share[k] || .001}"></i>`).join('')}</div>
        <div class="legend">${['T', 'SD', 'D'].map(k => `<span class="fn-${k}">${FN[k]} ${pct(k)} %</span>`).join('')}</div>
        <p class="hint">${names.size} accords distincts sur ${nodes.size} positions du disque${second ? ` · ${second} dominante${second > 1 ? 's' : ''} secondaire${second > 1 ? 's' : ''} ou accord${second > 1 ? 's' : ''} de passage` : ''}.</p>
        <p class="hint">La tonique est en haut ; la zone teintée réunit les accords de la tonalité. Plus un point est gros, plus on y reste ; ce qui sort de la zone est un emprunt ou une modulation. Les traits pointillés passent par le pont. Clique un point pour sélectionner l'accord.</p>
      </div>`;
  }

  // ---------- Carte harmonique ----------
  // Tous les accords de la tonalité rangés par fonction (tonique → sous-dominante → dominante), les emprunts
  // en dessous, les dominantes secondaires accrochées à l'accord qu'elles visent. Les flèches de l'accord survolé
  // donnent la probabilité de chaque suite selon le style ; le chemin du morceau est tracé par-dessus.

  let mapFocus = null, mapPin = null, mapClick = 'listen', mapAll = false, mapData = null, mapPrev = null;
  const mapId = ch => (ch.kind === 'deg' ? ch.deg : ch.kind + ':' + ch.target);
  const secOf = ch => (ch && ch.sec === 'B' ? 'B' : 'A');
  const MAP_COLS = {
    major: { T: [['I', 'iii', 'vi'], ['bIII']], SD: [['ii', 'IV'], ['iv', 'bVI', 'bVII', 'bII', '#ivø']], D: [['V'], ['v']] },
    minor: { T: [['i', 'bIII'], []], SD: [['iiø', 'iv', 'bVI'], ['IV', 'bII']], D: [['V', 'v', 'bVII'], ['bV']] },
  };
  const MAP_X = { T: 175, SD: 495, D: 815 }, MAP_ROW = 104, MAP_TOP = 92;
  const FN_HINT = new Proxy({}, { get: (_, k) => t('fnHint.' + k) });

  function mapLayout() {
    const cur = S.chords[sel], section = secOf(cur);
    const ref = section === 'B' ? S.chords.find(c => c.sec === 'B') : {};
    const M = H.harmonyMap(hstate(), ref), cols = MAP_COLS[M.minor ? 'minor' : 'major'];
    const nodes = new Map();
    for (const n of M.nodes) nodes.set(n.id, { id: n.id, ch: n.ch, fn: n.ch.func, borrowed: n.borrowed, sat: false, beats: 0, pos: [] });

    // degrés : bande diatonique centrée, puis emprunts sur deux sous-colonnes
    const diaRows = Math.max(...Object.values(cols).map(c => c[0].length));
    const borRows = Math.max(...Object.values(cols).map(c => Math.ceil(c[1].length / 2)));
    const borTop = MAP_TOP + diaRows * MAP_ROW + 40;
    for (const fn in cols) {
      const [dia, bor] = cols[fn], x = MAP_X[fn];
      dia.forEach((id, k) => Object.assign(nodes.get(id), { x, y: MAP_TOP + 50 + (k + (diaRows - dia.length) / 2) * MAP_ROW, r: 40 }));
      bor.forEach((id, k) => {
        const two = bor.length > 1, cx = two ? x + (k % 2 ? 72 : -72) : x;
        Object.assign(nodes.get(id), { x: cx, y: borTop + 46 + Math.floor(k / 2) * (MAP_ROW - 10) + (two && k % 2 ? 40 : 0), r: 33 });
      });
    }

    // morceau : la section de l'accord sélectionné, dans l'ordre de jeu
    const order = [];
    S.chords.forEach((c, i) => { if (secOf(c) === section) order.push(i); });
    const satCh = M.sec.slice();
    order.forEach(i => { const c = S.chords[i]; if (c.kind !== 'deg') satCh.push(c); });
    for (const c of satCh) {
      const id = mapId(c);
      if (nodes.has(id) || !nodes.has(c.target)) continue;
      nodes.set(id, { id, ch: c, fn: c.func, sat: true, target: c.target, beats: 0, pos: [] });
    }
    order.forEach((i, k) => {
      const N = nodes.get(mapId(S.chords[i]));
      if (N) { N.beats += S.chords[i].beats; N.pos.push(k + 1); }
    });
    // satellites : ceux du morceau, plus tous ceux de l'accord observé ou si l'on montre tout ;
    // empilés à gauche de leur cible
    const focus = mapFocus || mapPin || (cur ? mapId(cur) : null);
    const near = focus && focus.includes(':') ? focus.split(':')[1] : focus;
    for (const [id, Nd] of nodes) if (Nd.sat && !Nd.beats && !mapAll && Nd.target !== near) nodes.delete(id);
    const stack = {};
    for (const Nd of nodes.values()) if (Nd.sat) (stack[Nd.target] = stack[Nd.target] || []).push(Nd);
    for (const t in stack) stack[t].forEach((Nd, k, all) => {
      const T = nodes.get(t);
      Object.assign(Nd, { x: T.x - T.r - 48, y: T.y + (k - (all.length - 1) / 2) * 38, r: 0, w: 64, h: 34 });
    });
    const path = new Map();
    if (order.length > 1) order.forEach((i, k) => {
      const a = mapId(S.chords[i]), b = mapId(S.chords[order[(k + 1) % order.length]]);
      if (a === b || !nodes.has(a) || !nodes.has(b)) return;
      const e = path.get(a + '>' + b) || { a, b, n: 0 };
      e.n++;
      path.set(a + '>' + b, e);
    });
    const height = borTop + 46 + Math.max(1, borRows) * (MAP_ROW - 10) + 30;
    return { M, nodes, path, order, section, height, borTop, ref };
  }

  // Courbe de a vers b, décalée sur le côté : l'aller et le retour ne se superposent pas.
  function mapCurve(A, B, bend) {
    const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1, nx = dy / d, ny = -dx / d;
    const k = (bend == null ? .16 : bend) * Math.min(d, 380);
    const cx = (A.x + B.x) / 2 + nx * k, cy = (A.y + B.y) / 2 + ny * k;
    const ext = (N, r) => { const ux = cx - N.x, uy = cy - N.y, u = Math.hypot(ux, uy) || 1; return [N.x + ux / u * r, N.y + uy / u * r]; };
    const rad = N => (N.sat ? 22 : N.r);
    const [x1, y1] = ext(A, rad(A) + 3), [x2, y2] = ext(B, rad(B) + 7);
    const at = t => [(1 - t) * (1 - t) * x1 + 2 * t * (1 - t) * cx + t * t * x2, (1 - t) * (1 - t) * y1 + 2 * t * (1 - t) * cy + t * t * y2];
    return { d: `M${x1.toFixed(1)} ${y1.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`, at };
  }

  function renderMap() {
    const el = $('#map');
    el.hidden = S.view !== 'map';
    if (el.hidden) return;
    const L = mapData = mapLayout(), N = L.nodes, f = x => x.toFixed(1);
    if (mapPin && !N.has(mapPin)) mapPin = null;
    const selId = S.chords[sel] ? mapId(S.chords[sel]) : null;
    const focus = mapFocus || mapPin || selId;
    const name = ch => pretty(H.chordInfo(ch, keyFor(L.section === 'B' ? L.ref : {})).name);

    // flèches : toutes (en option, très légères), celles du morceau, et celles de l'accord observé
    let html = '';
    const colBg = ['T', 'SD', 'D'].map(fn => `<g class="fn-${fn}"><rect class="col" x="${MAP_X[fn] - 150}" y="18" width="300" height="${L.height - 30}" rx="16"/>
      <text class="colh" x="${MAP_X[fn]}" y="44">${FN[fn]}</text><text class="colsub" x="${MAP_X[fn]}" y="64">${FN_HINT[fn]}</text></g>`).join('');
    html += colBg + `<line class="sep" x1="30" x2="950" y1="${L.borTop}" y2="${L.borTop}"/><text class="seph" x="36" y="${L.borTop + 16}">${t('map.borrowed')}</text>`;

    if (mapAll) for (const e of L.M.edges) {
      if (e.from === e.to) continue;
      const c = mapCurve(N.get(e.from), N.get(e.to));
      html += `<path class="e-all" d="${c.d}" stroke-width="${f(.5 + 3 * e.p)}" style="opacity:${f(.08 + .5 * e.p)}"/>`;
    }
    for (const Nd of N.values()) if (Nd.sat) {
      const c = mapCurve(Nd, N.get(Nd.target), .05);
      html += `<path class="e-res" d="${c.d}" marker-end="url(#mArrowRes)"/>`;
    }
    for (const [id, e] of L.path) {
      const c = mapCurve(N.get(e.a), N.get(e.b));
      html += `<path class="e-song" data-e="${id}" d="${c.d}" stroke-width="${f(Math.min(6, 2 + e.n))}" marker-end="url(#mArrowSong)"/>`;
    }
    let labels = '';
    const F = N.get(focus);
    if (F) {
      const outs = F.sat ? [{ to: F.target, p: 1 }] : L.M.edges.filter(e => e.from === focus && e.to !== focus);
      outs.sort((a, b) => a.p - b.p);
      for (const e of outs) {
        const T = N.get(e.to), c = mapCurve(F, T), [lx, ly] = c.at(.78);
        html += `<path class="e-focus fn-${T.fn}" d="${c.d}" stroke-width="${f(1.2 + 7 * e.p)}" marker-end="url(#mArrow-${T.fn})"/>`;
        if (e.p >= .03) labels += `<g class="pct fn-${T.fn}"><rect x="${f(lx - 19)}" y="${f(ly - 10)}" width="38" height="20" rx="10"/><text x="${f(lx)}" y="${f(ly)}">${Math.round(e.p * 100)}%</text></g>`;
      }
    }

    const nodesHtml = Array.from(N.values()).map(Nd => {
      const used = Nd.beats > 0, cls = `mnode fn-${Nd.fn}${Nd.borrowed ? ' bor' : ''}${Nd.sat ? ' sat' : ''}${used ? ' used' : ''}${Nd.id === selId ? ' sel' : ''}${Nd.id === focus ? ' focus' : ''}`;
      const tip = `${name(Nd.ch)} (${Nd.ch.roman}) — ${Nd.ch.why}`;
      const pos = used ? `<text class="pos" x="${f(Nd.x)}" y="${f(Nd.y + (Nd.sat ? 27 : Nd.r + 14))}">${Nd.pos.slice(0, 6).join(' · ')}${Nd.pos.length > 6 ? '…' : ''}</text>` : '';
      const shape = Nd.sat
        ? `<rect x="${f(Nd.x - Nd.w / 2)}" y="${f(Nd.y - Nd.h / 2)}" width="${Nd.w}" height="${Nd.h}" rx="10"/>`
        : `<circle cx="${f(Nd.x)}" cy="${f(Nd.y)}" r="${Nd.r}"/>`;
      return `<g class="${cls}" data-id="${Nd.id}"><title>${tip}</title>${shape}
        <text class="ro" x="${f(Nd.x)}" y="${f(Nd.y - (Nd.sat ? 7 : 10))}">${Nd.ch.roman}</text>
        <text class="nm" x="${f(Nd.x)}" y="${f(Nd.y + (Nd.sat ? 8 : 9))}"${name(Nd.ch).length > (Nd.sat ? 6 : 7) ? ' style="font-size:' + (Nd.sat ? 10.5 : 12) + 'px"' : ''}>${name(Nd.ch)}</text>${pos}</g>`;
    }).join('');

    const hasB = S.chords.some(c => c.sec === 'B'), k = keyFor(L.section === 'B' ? L.ref : {});
    const arrow = (id, cls) => `<marker id="${id}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse"><path class="${cls}" d="M0 0L10 5L0 10z"/></marker>`;
    el.innerHTML = `
      <div class="map-bar">
        ${hasB ? `<div class="seg" id="mapSec"><button data-v="A" class="${L.section === 'A' ? 'on' : ''}">${t('map.gridA')}</button><button data-v="B" class="${L.section === 'B' ? 'on' : ''}">${t('map.bridgeB')}</button></div>` : ''}
        <span class="hint">${keyName(k)} · ${H.STYLES[S.style].label}</span>
        <span class="spacer"></span>
        <button id="mapAll" class="toggle${mapAll ? ' on' : ''}" title="${t('map.allTransitions.title')}">${t('map.allTransitions')}</button>
      </div>
      <div class="map-wrap">
        <div class="map-scroll"><svg viewBox="0 0 980 ${L.height}" role="img" aria-label="${t('map.aria')}">
          <defs>${arrow('mArrowSong', 'a-song')}${arrow('mArrowRes', 'a-res')}${['T', 'SD', 'D'].map(fn => arrow('mArrow-' + fn, 'a-' + fn)).join('')}</defs>
          ${html}${nodesHtml}${labels}
        </svg></div>
        <span class="hs-arrow hs-left" aria-hidden="true">‹</span>
        <span class="hs-arrow hs-right" aria-hidden="true">›</span>
      </div>
      <div class="map-foot">
        <div class="map-cap" id="mapCap">${mapCaption(F, L)}</div>
        <div class="legend"><span class="l-song">${t('map.legend.song')}</span><span class="l-bor">${t('map.legend.borrowed')}</span><span class="l-sat">${t('map.legend.sat')}</span></div>
      </div>`;
    markMap(playingIdx);
  }

  function mapCaption(F, L) {
    if (!F) return '';
    const c = H.chordInfo(F.ch, keyFor(L.section === 'B' ? L.ref : {}));
    const outs = F.sat ? [] : L.M.edges.filter(e => e.from === F.id && e.to !== F.id).sort((a, b) => b.p - a.p).slice(0, 4);
    const sug = outs.map(e => `${L.nodes.get(e.to).ch.roman} ${Math.round(e.p * 100)} %`).join(' · ');
    const plural = F.pos.length > 1 ? 's' : '';
    return `<b>${pretty(c.name)}</b> <span class="fn-${F.fn} rt">${F.ch.roman} · ${FN[F.fn]}</span> — ${F.ch.why}
      ${F.beats ? `<br><span class="hint">${t('map.caption.inSong', plural, F.pos.join(', '), F.beats)}</span>` : ''}
      ${sug ? `<br><span class="hint">${t('map.caption.sequels', sug)}</span>` : ''}`;
  }

  // Pendant la lecture : l'accord joué s'allume, le dernier enchaînement s'anime.
  function markMap(i) {
    const svg = document.querySelector('#map svg');
    if (!svg || !mapData) return;
    const ch = i >= 0 ? S.chords[i] : null, id = ch && secOf(ch) === mapData.section ? mapId(ch) : null;
    svg.querySelectorAll('.mnode').forEach(el => el.classList.toggle('playing', el.dataset.id === id));
    svg.querySelectorAll('.e-song').forEach(el => el.classList.toggle('live', !!id && el.dataset.e === mapPrev + '>' + id));
    mapPrev = id;
  }

  function mapNodeClick(id) {
    const Nd = mapData.nodes.get(id);
    if (!Nd) return;
    const cur = S.chords[sel];
    const fresh = () => JSON.parse(JSON.stringify(Nd.ch));
    const curOct = cur ? (cur.oct || 0) : 0;
    if (mapClick === 'insert' && cur) {
      pushUndo();
      S.chords.splice(sel + 1, 0, Object.assign(fresh(), { beats: meter().L / 2, oct: curOct }));
      sel++;
      mapPin = null;
      changed(true);
    } else if (mapClick === 'replace' && cur) {
      pushUndo();
      S.chords[sel] = Object.assign(fresh(), { beats: cur.beats, oct: curOct });
      mapPin = null;
      changed(true);
    } else {
      const k = mapData.order.find(i => mapId(S.chords[i]) === id);
      if (k != null) { mapPin = null; select(k, false); } else { mapPin = id; renderMap(); }
    }
    if (!Player.playing()) Player.chord(Object.assign({}, Nd.ch, { oct: curOct }));
  }

  function keyboard(c) {
    const cls = pc => (pc === c.rootPc ? 'root' : c.pcs.includes(pc) ? 'ct' : c.scalePcs.includes(pc) ? 'st' : '');
    const white = [0, 2, 4, 5, 7, 9, 11].map(pc => `<i class="w ${cls(pc)}"></i>`).join('');
    const black = [[1, 1], [3, 2], [6, 4], [8, 5], [10, 6]].map(([pc, k]) =>
      `<i class="b ${cls(pc)}" style="left:calc(${(k * 100 / 7).toFixed(3)}% - 4.5%)"></i>`).join('');
    return `<div class="kb">${white}${black}</div>
      <div class="legend"><span class="l-root">${t('kb.root')}</span><span class="l-ct">${t('kb.chord')}</span><span class="l-st">${t('kb.mode')}</span></div>`;
  }

  // ---------- Vues instrument : guitare et basse avec doigtés ----------
  // Doigts de la main gauche : 1 index, 2 majeur, 3 annulaire, 4 auriculaire ; 0 = corde à vide.

  // Accordages standards, du grave à l'aigu. Chaque entrée = MIDI de la corde à vide + nom court affiché.
  const TUNINGS = {
    guitar6: { midi: [40, 45, 50, 55, 59, 64], names: ['E', 'A', 'D', 'G', 'B', 'e'] },      // mi la ré sol si mi
    guitar7: { midi: [35, 40, 45, 50, 55, 59, 64], names: ['B', 'E', 'A', 'D', 'G', 'B', 'e'] }, // si grave mi la ré sol si mi
    bass4:   { midi: [28, 33, 38, 43], names: ['E', 'A', 'D', 'G'] },                          // mi la ré sol
    bass5:   { midi: [23, 28, 33, 38, 43], names: ['B', 'E', 'A', 'D', 'G'] },                 // si mi la ré sol
    uke:     { midi: [55, 60, 64, 69], names: ['G', 'C', 'E', 'A'] },                          // sol do mi la (low-G)
  };
  // Alias historique conservé pour un code qui l'utilisait.
  const GUITAR = TUNINGS.guitar6.midi;
  const BASS4 = TUNINGS.bass4.midi;
  const PC_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const shapeCache = new Map();

  // Doigts pour une position (frets[i] : case jouée sur la corde i, 0 à vide, -1 étouffée).
  // Jusqu'à quatre cases : un doigt chacune, de la plus basse à la plus haute. Au-delà : barré de l'index sur la plus basse.
  function fingersFor(frets) {
    const fretted = frets.map((f, i) => ({ f, i })).filter(x => x.f > 0).sort((a, b) => a.f - b.f || a.i - b.i);
    const fingers = frets.map(f => (f > 0 ? 0 : null));
    if (fretted.length <= 4) {
      fretted.forEach((x, k) => { fingers[x.i] = k + 1; });
      return { fingers, barre: null, used: fretted.length };
    }
    const minF = fretted[0].f, atMin = fretted.filter(x => x.f === minF), rest = fretted.filter(x => x.f > minF);
    if (atMin.length < 2 || rest.length > 3) return null;
    const from = Math.min(...atMin.map(x => x.i)), to = frets.reduce((hi, f, i) => (f >= 0 ? i : hi), 0);
    for (let i = from; i <= to; i++) if (frets[i] === 0) return null; // pas de corde à vide sous un barré
    atMin.forEach(x => { fingers[x.i] = 1; });
    // si rien ne tombe juste au-dessus du barré, on garde le majeur libre (forme de mi mineur barrée : 1 3 4 1 1 1)
    const first = rest.length <= 2 && rest.length && rest[0].f >= minF + 2 ? 3 : 2;
    rest.forEach((x, k) => { fingers[x.i] = k + first; });
    return { fingers, barre: { fret: minF, from, to }, used: 1 + rest.length };
  }

  // Meilleure position de l'accord sur le manche : fondamentale à la basse, cordes jouées sans trou, tierce (ou sus)
  // et septième présentes, écart de quatre cases au plus ; on préfère les positions basses, les cordes à vide et les accords complets.
  function guitarShape(c, iv, tuning) {
    tuning = tuning || GUITAR;
    const N = tuning.length, id = N + ':' + c.rootPc + ':' + iv.join(',');
    if (shapeCache.has(id)) return shapeCache.get(id);
    const want = new Set(c.pcs), root = c.rootPc, ivm = iv.map(x => x % 12);
    const third = ivm.find(x => x >= 2 && x <= 5), seventh = ivm.find(x => x === 10 || x === 11);
    const ess = [0, third, seventh].filter(x => x != null).map(x => (root + x) % 12);
    const minStrings = Math.min(N <= 4 ? 3 : 4, want.size + 1);
    let best = null, bestScore = -Infinity;
    const evaluate = frets => {
      const sounding = [];
      frets.forEach((f, i) => { if (f >= 0) sounding.push(i); });
      if (sounding.length < minStrings || sounding[sounding.length - 1] - sounding[0] + 1 !== sounding.length) return;
      if ((tuning[sounding[0]] + frets[sounding[0]]) % 12 !== root) return;
      const got = new Set(sounding.map(i => (tuning[i] + frets[i]) % 12));
      if (ess.some(pc => !got.has(pc))) return;
      const fretted = frets.filter(f => f > 0), lo = fretted.length ? Math.min(...fretted) : 0, hi = fretted.length ? Math.max(...fretted) : 0;
      if (hi - lo > 3) return;
      const fg = fingersFor(frets);
      if (!fg) return;
      // cordes à vide appréciées en première position seulement ; plus haut, elles donnent des doigtés inhabituels
      const perString = want.size <= 2 && sounding.length > 3 ? -1 : 1.5; // accord de puissance : deux ou trois cordes
      const score = got.size * 3 + sounding.length * perString - (hi - lo) * 1.2 - lo * .35 + frets.filter(f => f === 0).length * (lo <= 3 ? .4 : -.6) - fg.used * .25 - (fg.barre ? .3 : 0);
      if (score > bestScore) { bestScore = score; best = { frets: frets.slice(), fingers: fg.fingers, barre: fg.barre }; }
    };
    for (let start = 0; start <= 9; start++) {
      const opts = tuning.map(open => {
        const o = [-1];
        if (want.has(open % 12)) o.push(0);
        for (let f = Math.max(1, start); f <= start + 3; f++) if (want.has((open + f) % 12)) o.push(f);
        return o;
      });
      const cur = [];
      const rec = si => { if (si === N) return evaluate(cur); for (const f of opts[si]) { cur[si] = f; rec(si + 1); } };
      rec(0);
    }
    shapeCache.set(id, best);
    return best;
  }

  const noteName = (c, pc) => {
    const k = c.pcs.indexOf(pc);
    if (k >= 0) return pretty(c.notes[k]);
    const j = c.scalePcs.indexOf(pc);
    return pretty(j >= 0 ? c.scaleNotes[j] : PC_NAMES[pc]);
  };
  const DEGREE = { 0: '1', 1: '♭9', 2: '9', 3: '♭3', 4: '3', 5: '4', 6: '♭5', 7: '5', 8: '♯5', 9: '6', 10: '♭7', 11: '7' };

  // Diagramme horizontal, comme pour la basse : mi aigu en haut, mi grave en bas, sillet à gauche.
  function guitarView(c, iv, tuningKey) {
    const T = TUNINGS[tuningKey || 'guitar6'], tun = T.midi, N = tun.length;
    const sh = guitarShape(c, iv, tun);
    if (!sh) return `<p class="hint">${t('fretboard.noShape')}</p>`;
    const fretted = sh.frets.filter(f => f > 0), top = fretted.length ? Math.max(...fretted) : 0;
    const base = top <= 5 ? 1 : Math.min(...fretted), NUT = 40, W = 44, Y = s => 16 + (N - 1 - s) * 20, cx = f => NUT + (f - base + .5) * W;
    const height = 16 + (N - 1) * 20 + 30; // place pour le numéro de case en bas
    let g = '';
    for (let s = 0; s < N; s++) g += `<line class="string" x1="${NUT}" x2="${NUT + 5 * W}" y1="${Y(s)}" y2="${Y(s)}"/>`;
    g += `<line class="fret${base === 1 ? ' nut' : ''}" x1="${NUT}" x2="${NUT}" y1="${Y(N - 1)}" y2="${Y(0)}"/>`;
    for (let k = 1; k <= 5; k++) {
      g += `<line class="fret" x1="${NUT + k * W}" x2="${NUT + k * W}" y1="${Y(N - 1)}" y2="${Y(0)}"/>`;
      g += `<text class="fr" x="${NUT + (k - .5) * W}" y="${Y(0) + 20}">${base + k - 1}</text>`;
    }
    if (sh.barre) {
      const y1 = Y(sh.barre.to), y2 = Y(sh.barre.from);
      g += `<rect class="barre" x="${cx(sh.barre.fret) - 9}" y="${y1 - 9}" width="18" height="${y2 - y1 + 18}" rx="9"/>`;
    }
    sh.frets.forEach((f, s) => {
      const pc = (tun[s] + Math.max(0, f)) % 12, deg = DEGREE[(pc - c.rootPc + 12) % 12];
      if (f < 0) g += `<text class="mark" x="${NUT - 18}" y="${Y(s)}">×</text>`;
      else if (f === 0) g += `<circle class="open${pc === c.rootPc ? ' root' : ''}" cx="${NUT - 18}" cy="${Y(s)}" r="5"><title>${noteName(c, pc)} (${deg}) ${t('fretboard.open')}</title></circle>`;
      else if (!(sh.barre && f === sh.barre.fret && sh.fingers[s] === 1 && s !== sh.barre.to)) {
        g += `<g class="dot${pc === c.rootPc ? ' root' : ''}"><title>${noteName(c, pc)} (${deg}) — ${t('fretboard.finger', sh.fingers[s])}</title><circle cx="${cx(f)}" cy="${Y(s)}" r="9"/><text x="${cx(f)}" y="${Y(s)}">${sh.fingers[s]}</text></g>`;
      }
      if (f >= 0) g += `<text class="nn" x="${NUT + 5 * W + 16}" y="${Y(s)}">${noteName(c, pc)}</text><text class="dg" x="${NUT + 5 * W + 40}" y="${Y(s)}">${deg}</text>`;
    });
    for (let s = 0; s < N; s++) g += `<text class="sn" x="10" y="${Y(s)}">${T.names[s]}</text>`;
    const tab = sh.frets.map(f => (f < 0 ? 'x' : f)).join(' ');
    return `<div class="fretboard"><svg viewBox="0 0 320 ${height}" class="gtr" role="img" aria-label="${t('fretboard.aria.guitar')}">${g}</svg>
      <div class="fb-info"><div class="tab">${tab}</div></div></div>`;
  }

  // Basse : une case par doigt autour de la fondamentale (sur la corde de mi/si, ou de la plus haute si elle tombe trop haut).
  function bassView(c, iv, tuningKey) {
    const T = TUNINGS[tuningKey || 'bass4'], tun = T.midi, N = tun.length;
    // Choix de la corde d'ancrage : on cherche la plus grave qui met la fondamentale à ≤ 7 cases.
    let s0 = 0, rf = (c.rootPc - (tun[0] % 12) + 12) % 12;
    while (rf > 7 && s0 < N - 1) { s0++; rf = (c.rootPc - (tun[s0] % 12) + 12) % 12; }
    const minor3 = iv.some(x => x % 12 === 3) && !iv.some(x => x % 12 === 4);
    const base = Math.max(1, minor3 ? rf : rf - 1), frets = [0, base, base + 1, base + 2, base + 3];
    const tones = new Set(iv.map(x => (c.rootPc + x) % 12)), X = k => 30 + k * 48, Y = s => 22 + (N - 1 - s) * 24;
    const height = 22 + (N - 1) * 24 + 30;
    let g = '';
    for (let s = 0; s < N; s++) g += `<line class="string" x1="${X(0)}" x2="${X(4) + 24}" y1="${Y(s)}" y2="${Y(s)}"/><text class="sn" x="12" y="${Y(s)}">${T.names[s]}</text>`;
    g += `<line class="fret nut" x1="${X(0) + 24}" x2="${X(0) + 24}" y1="${Y(N - 1)}" y2="${Y(0)}"/>`;
    for (let k = 1; k <= 4; k++) g += `<line class="fret" x1="${X(k) + 24}" x2="${X(k) + 24}" y1="${Y(N - 1)}" y2="${Y(0)}"/><text class="fr" x="${X(k)}" y="${Y(0) + 22}">${frets[k]}</text>`;
    const order = [];
    for (let s = 0; s < N; s++) frets.forEach((f, k) => {
      if (k === 0 && base > 1) return;
      const pc = (tun[s] + f) % 12;
      if (!tones.has(pc)) return;
      const finger = f === 0 ? 0 : f - base + 1, deg = DEGREE[(pc - c.rootPc + 12) % 12], isRoot = pc === c.rootPc;
      if (s >= s0) order.push({ s, f, deg, isRoot });
      g += `<g class="dot${isRoot ? ' root' : ''}${f === 0 ? ' open' : ''}"><title>${noteName(c, pc)} (${deg}) — ${f === 0 ? t('fretboard.open') : t('fretboard.finger', finger)}</title>
        <circle cx="${X(k)}" cy="${Y(s)}" r="9"/><text x="${X(k)}" y="${Y(s)}">${finger}</text></g>`;
    });
    const path = order.filter(o => o.s > s0 || (o.s === s0 && o.f >= rf)).sort((a, b) => a.s - b.s || a.f - b.f).slice(0, 5).map(o => o.deg).join(' – ');
    const strName = T.names[s0];
    return `<div class="fretboard"><svg viewBox="0 0 270 ${height}" class="bass" role="img" aria-label="${t('fretboard.aria.bass')}">${g}</svg>
      <div class="fb-info"><p class="hint">${t('fretboard.oneFinger', base, strName)}</p>
      <p class="hint">${t('fretboard.arp', path)}</p></div></div>`;
  }

  // Sélecteur Piano/Basse 4/Basse 5/Guitare 6/Guitare 7/Ukulele.
  const INSTR_VIEWS = ['piano', 'bass4', 'bass5', 'guitar6', 'guitar7', 'uke'];
  function instrumentSelector() {
    return `<div class="seg" id="instrView">${INSTR_VIEWS.map(v =>
      `<button data-v="${v}" class="${v === S.instrView ? 'on' : ''}">${t('instr.' + v)}</button>`).join('')}</div>`;
  }
  function instrumentDiagram(c, ch) {
    const iv = H.Q[ch.q].iv, v = S.instrView;
    const view = v === 'bass4' || v === 'bass5' ? bassView(c, iv, v)
      : v === 'guitar6' || v === 'guitar7' || v === 'uke' ? guitarView(c, iv, v)
      : keyboard(c);
    const legend = S.instrView === 'piano' ? '' : `<div class="legend"><span class="l-root">${t('kb.root')}</span><span class="l-ct">${t('kb.chord')}</span><span class="l-fg">${t('fretboard.legend')}</span></div>`;
    return view + legend;
  }

  // ---------- Vue Partition ----------
  // Rendu SVG continu : grande portée pour piano, tablature pour basse/guitare/ukulele.
  // Largeur ∝ durée (mesures ouvertes par des barres), surlignage de l'accord courant qui bouge pendant la lecture.

  // Position diatonique d'un MIDI sur la portée : chaque demi-ton diatonique est un cran de 5 px.
  const DIAT_PC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6]; // C D E F G A B
  const diatIdx = m => 7 * Math.floor(m / 12) + DIAT_PC[m % 12];
  const ACCID_PC = { 1: '♯', 3: '♭', 6: '♯', 8: '♯', 10: '♭' };

  // Voicing d'affichage : basse (une note dans la plage ~C2-B2) et un accord serré au-dessus du do central.
  function displayVoicing(c) {
    const root = c.rootPc, bass = 36 + root;
    const treble = c.pcs.map(pc => { let m = 60; while (m % 12 !== pc) m++; return m; }).sort((a, b) => a - b);
    return { bass, treble: treble.slice(0, 5) };
  }

  const BEAT_W = 54, PAD_L = 48, PAD_R = 24;

  // Source affichée pour la vue Partition : l'utilisateur choisit librement parmi les 4 parties.
  function scoreTrack() { return S.scoreSrc; }
  const TRACK_PART = { chords: 'chords', double: 'double', bass: 'bass', mel: 'mel' };
  const trackOn = tk => S.parts[TRACK_PART[tk]]?.on;

  // Tessiture jouable de l'instrument affiché : piano = plage standard ; cordes = corde grave à vide → corde aiguë + 17 cases.
  function instrRange(v) {
    if (v === 'piano') return [21, 108];
    const T = TUNINGS[v];
    return T ? [T.midi[0], T.midi[T.midi.length - 1] + 17] : null;
  }

  // Ramène chaque note dans la tessiture de l'instrument. Décalage global par octaves si la médiane est hors plage
  // (garde les intervalles — cas « mélodie jouée en C6 sur basse »), puis note par note pour les survivants
  // (cas « partition en C2/C3 avec un C6 isolé » : seul le C6 descend en C4).
  function fitToRange(perOcc, R) {
    const all = perOcc.flat().map(n => n.m);
    if (!all.length) return 0;
    const median = all.slice().sort((a, b) => a - b)[Math.floor(all.length / 2)];
    let shift = 0;
    while (median + shift > R[1]) shift -= 12;
    while (median + shift < R[0]) shift += 12;
    perOcc.forEach(list => list.forEach(n => {
      const m0 = n.m;
      let m = m0 + shift;
      while (m > R[1]) m -= 12;
      while (m < R[0]) m += 12;
      n.m = m;
      // Marqueur par note seulement si elle a dû bouger plus que le décalage global
      // (le décalage global est affiché une fois au-dessus de la partition).
      if (m !== m0 + shift) n.m0 = m0;
    }));
    return shift;
  }
  // Orthographe diésée ou bémolisée selon la tonalité de la grille (cycle des quintes).
  const PITCH_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const PITCH_FLAT  = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb']);
  const noteLabel = m => {
    const names = FLAT_KEYS.has(S.tonic) ? PITCH_FLAT : PITCH_SHARP;
    return names[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
  };

  // Notes réellement jouées par la piste cible, par occurrence dans l'ordre de jeu.
  // Même source que la lecture et l'export MIDI (stepEvents) : ce qu'on voit est ce qu'on entend.
  function collectScoreNotes(track) {
    const tl = timeline(), order = playOrder(), perOcc = order.map(() => []);
    let j = -1;
    for (let q = 0; q < tl.length; q++) {
      if (tl[q].start) j++;
      for (const ev of stepEvents(q, tl)) {
        if (ev.track !== track || ev.m == null) continue;
        perOcc[j].push({ m: ev.m, off: tl[q].k + (ev.off || 0), dur: ev.dur || 1 });
      }
    }
    const R = instrRange(S.instrView);
    perOcc.shift = R ? fitToRange(perOcc, R) : 0;
    return perOcc;
  }

  // Place une pile de notes simultanées sur une tablature : pour chaque note on choisit la case la plus basse accessible,
  // en départageant par la corde la plus aiguë (jeu plus naturel). Aucune corde n'est réutilisée dans une même pile.
  function stackOnTab(midis, tun) {
    const used = new Set(), out = [];
    midis.slice().sort((a, b) => a - b).forEach(m => {
      let best = null;
      for (let s = tun.length - 1; s >= 0; s--) {
        if (used.has(s)) continue;
        const f = m - tun[s];
        if (f < 0 || f > 17) continue;
        if (!best || f < best.f) best = { s, f, m };
      }
      if (best) { out.push(best); used.add(best.s); }
    });
    return out;
  }

  // Groupe des notes par offset (en croches) dans l'accord.
  function groupByOffset(notes) {
    const m = new Map();
    for (const n of notes) {
      const k = Math.round(n.off * 10) / 10;
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(n);
    }
    return m;
  }


  function ledger(x, y, top, bot) {
    let s = '';
    if (y < top - 2) for (let ly = top - 10; ly >= y - 2; ly -= 10) s += `<line class="ledger" x1="${x - 8}" x2="${x + 8}" y1="${ly}" y2="${ly}"/>`;
    else if (y > bot + 2) for (let ly = bot + 10; ly <= y + 2; ly += 10) s += `<line class="ledger" x1="${x - 8}" x2="${x + 8}" y1="${ly}" y2="${ly}"/>`;
    return s;
  }

  function scorePiano(order, perOcc) {
    // Grande portée : treble lignes 40..60, basse 100..120. Do central entre les deux.
    const TRE_TOP = 40, TRE_BOT = 60, BAS_TOP = 100, BAS_BOT = 120, HH = 150;
    const yTre = m => TRE_BOT - (diatIdx(m) - diatIdx(64)) * 2.5; // 2 crans par ligne (ligne à ligne = 5)
    const yBas = m => BAS_TOP - (diatIdx(m) - diatIdx(57)) * 2.5;
    // Note : chaque cran diatonique = 2.5 px pour que 2 crans = 5 px (ligne-ligne).

    let total = 0;
    const pos = order.map((i, j) => {
      const ch = S.chords[i], w = ch.beats * BEAT_W, x = PAD_L + total * BEAT_W;
      total += ch.beats;
      return { i, j, ch, x, w };
    });
    const W = PAD_L + total * BEAT_W + PAD_R;
    let g = '';
    // Lignes de portée
    for (let k = 0; k < 5; k++) {
      g += `<line class="stf" x1="${PAD_L}" x2="${W - PAD_R}" y1="${TRE_TOP + k * 5}" y2="${TRE_TOP + k * 5}"/>`;
      g += `<line class="stf" x1="${PAD_L}" x2="${W - PAD_R}" y1="${BAS_TOP + k * 5}" y2="${BAS_TOP + k * 5}"/>`;
    }
    // Clés (caractères Unicode musicaux) et barre de système
    g += `<text class="clef" x="${PAD_L - 32}" y="${TRE_BOT - 1}">𝄞</text>`;
    g += `<text class="clef bass" x="${PAD_L - 32}" y="${BAS_TOP + 10}">𝄢</text>`;
    g += `<line class="barline" x1="${PAD_L}" x2="${PAD_L}" y1="${TRE_TOP}" y2="${BAS_BOT}"/>`;
    g += `<line class="barline" x1="${PAD_L - 2}" x2="${PAD_L - 2}" y1="${TRE_TOP}" y2="${BAS_BOT}"/>`;
    // Mesures
    const bar = meter().L;
    for (let b = bar; b < total; b += bar) {
      const x = PAD_L + b * BEAT_W;
      g += `<line class="barline" x1="${x}" x2="${x}" y1="${TRE_TOP}" y2="${BAS_BOT}"/>`;
    }
    g += `<line class="barline final" x1="${W - PAD_R}" x2="${W - PAD_R}" y1="${TRE_TOP}" y2="${BAS_BOT}"/>`;
    // Accords
    pos.forEach(p => {
      const c = info(p.ch);
      g += `<rect class="hit" data-i="${p.i}" x="${p.x}" y="${TRE_TOP - 20}" width="${p.w}" height="${BAS_BOT - TRE_TOP + 22}"/>`;
      g += `<text class="chname fn-${p.ch.func}" x="${p.x + p.w / 2}" y="${TRE_TOP - 10}">${pretty(c.name)}</text>`;
      const played = perOcc && perOcc[p.j] && perOcc[p.j].length ? perOcc[p.j] : null;
      if (played) {
        // Rendu des notes réellement jouées, groupées par offset (en croches dans l'accord).
        const durByNote = new Map();
        for (const n of played) {
          const k = Math.round(n.off * 10) / 10 + ':' + n.m;
          if (!durByNote.has(k) || n.dur > durByNote.get(k)) durByNote.set(k, n.dur);
        }
        const groups = groupByOffset(played);
        for (const [off, notes] of groups) {
          const nx = p.x + Math.min(p.w - 10, Math.max(10, off * (BEAT_W / 2) + 8));
          notes.forEach(n => {
            const m = n.m;
            const useBass = m < 60, y = useBass ? yBas(m) : yTre(m), top = useBass ? BAS_TOP : TRE_TOP, bot = useBass ? BAS_BOT : TRE_BOT;
            const acc = ACCID_PC[m % 12], d = durByNote.get(off + ':' + m) || 0;
            const durPx = Math.max(0, Math.min(d * (BEAT_W / 2), p.x + p.w - 4 - nx));
            if (durPx > 6) g += `<line class="dur fn-${p.ch.func}" x1="${nx + 6}" x2="${nx + 6 + durPx - 8}" y1="${y}" y2="${y}"/>`;
            g += ledger(nx, y, top, bot);
            if (acc) g += `<text class="acc" x="${nx - 8}" y="${y + 2}">${acc}</text>`;
            g += `<ellipse class="note fn-${p.ch.func}${m % 12 === c.rootPc ? ' root' : ''}" cx="${nx}" cy="${y}" rx="5" ry="3.8" transform="rotate(-18 ${nx} ${y})"/>`;
            if (n.m0 != null) g += `<text class="transp" x="${nx}" y="${y - 7}">${noteLabel(n.m0)}</text>`;
          });
        }
      } else {
        // Repli : accord théorique (quand la partie est muette, filtre `where`, etc.)
        const v = displayVoicing(c), nx = p.x + Math.min(14, p.w / 2);
        const by = yBas(v.bass), bAcc = ACCID_PC[v.bass % 12];
        g += ledger(nx, by, BAS_TOP, BAS_BOT);
        if (bAcc) g += `<text class="acc" x="${nx - 8}" y="${by + 2}">${bAcc}</text>`;
        g += `<ellipse class="note fn-${p.ch.func} root ghost" cx="${nx}" cy="${by}" rx="5" ry="3.8" transform="rotate(-18 ${nx} ${by})"/>`;
        v.treble.forEach(m => {
          const y = yTre(m), acc = ACCID_PC[m % 12];
          g += ledger(nx, y, TRE_TOP, TRE_BOT);
          if (acc) g += `<text class="acc" x="${nx - 8}" y="${y + 2}">${acc}</text>`;
          g += `<ellipse class="note fn-${p.ch.func} ghost${m % 12 === c.rootPc ? ' root' : ''}" cx="${nx}" cy="${y}" rx="5" ry="3.8" transform="rotate(-18 ${nx} ${y})"/>`;
        });
      }
    });
    return { g, W, H: HH, pos };
  }

  function scoreTab(order, tuningKey, perOcc) {
    const T = TUNINGS[tuningKey], tun = T.midi, N = tun.length;
    const TOP = 30, ROW = 20, HH = TOP + (N - 1) * ROW + 24;
    const Y = s => TOP + (N - 1 - s) * ROW; // s=0 (grave) en bas

    let total = 0;
    const pos = order.map((i, j) => {
      const ch = S.chords[i], w = ch.beats * BEAT_W, x = PAD_L + total * BEAT_W;
      total += ch.beats;
      return { i, j, ch, x, w };
    });
    const W = PAD_L + total * BEAT_W + PAD_R;
    let g = '';
    // Cordes
    for (let s = 0; s < N; s++) {
      g += `<line class="tbstr" x1="${PAD_L}" x2="${W - PAD_R}" y1="${Y(s)}" y2="${Y(s)}"/>`;
      g += `<text class="tbsn" x="${PAD_L - 10}" y="${Y(s) + 3}">${T.names[s]}</text>`;
    }
    // Étiquette TAB
    g += `<text class="tabmark" x="12" y="${TOP + 4}">T</text><text class="tabmark" x="12" y="${TOP + 14}">A</text><text class="tabmark" x="12" y="${TOP + 24}">B</text>`;
    // Barres de mesure
    g += `<line class="barline" x1="${PAD_L}" x2="${PAD_L}" y1="${Y(N - 1)}" y2="${Y(0)}"/>`;
    const bar = meter().L;
    for (let b = bar; b < total; b += bar) {
      const x = PAD_L + b * BEAT_W;
      g += `<line class="barline" x1="${x}" x2="${x}" y1="${Y(N - 1)}" y2="${Y(0)}"/>`;
    }
    g += `<line class="barline final" x1="${W - PAD_R}" x2="${W - PAD_R}" y1="${Y(N - 1)}" y2="${Y(0)}"/>`;
    // Numéros de case par accord
    const fretAt = (p, nx, s, f, rootPc, ghost, durPx, m0) => {
      const y = Y(s), pc = (tun[s] + f) % 12, isRoot = pc === rootPc;
      const bar = durPx > 6 ? `<line class="dur fn-${p.ch.func}" x1="${nx + 8}" x2="${nx + 8 + durPx - 10}" y1="${y}" y2="${y}"/>` : '';
      const tag = m0 != null ? `<text class="transp" x="${nx}" y="${y - 10}">${noteLabel(m0)}</text>` : '';
      return bar + tag +
        `<rect class="tbbg${ghost ? ' ghost' : ''}" x="${nx - 8}" y="${y - 7}" width="16" height="14" rx="3"/>` +
        `<text class="tbn fn-${p.ch.func}${isRoot ? ' root' : ''}${ghost ? ' ghost' : ''}" x="${nx}" y="${y + 3.5}">${f}</text>`;
    };
    pos.forEach(p => {
      const c = info(p.ch), iv = H.Q[p.ch.q].iv;
      g += `<rect class="hit" data-i="${p.i}" x="${p.x}" y="${TOP - 20}" width="${p.w}" height="${Y(0) - TOP + 22}"/>`;
      g += `<text class="chname fn-${p.ch.func}" x="${p.x + p.w / 2}" y="${TOP - 10}">${pretty(c.name)}</text>`;
      const played = perOcc && perOcc[p.j] && perOcc[p.j].length ? perOcc[p.j] : null;
      if (played) {
        // Durée par note (en croches). Clip à la fin de l'accord.
        const durByOff = new Map();
        for (const n of played) {
          const k = Math.round(n.off * 10) / 10;
          if (!durByOff.has(k) || n.dur > durByOff.get(k)) durByOff.set(k, n.dur);
        }
        const groups = groupByOffset(played);
        for (const [off, notes] of groups) {
          const nx = p.x + Math.min(p.w - 10, Math.max(10, off * (BEAT_W / 2) + 10));
          const d = durByOff.get(off) || 0;
          const durPx = Math.max(0, Math.min(d * (BEAT_W / 2), p.x + p.w - 4 - nx));
          const m0ByM = new Map(notes.filter(n => n.m0 != null).map(n => [n.m, n.m0]));
          stackOnTab(notes.map(n => n.m), tun).forEach(h => { g += fretAt(p, nx, h.s, h.f, c.rootPc, false, durPx, m0ByM.get(tun[h.s] + h.f)); });
        }
      } else {
        // Repli : forme harmonique (quand la partie est muette ou saute cet accord).
        let frets;
        if (tuningKey === 'bass4' || tuningKey === 'bass5') {
          let s0 = 0, rf = (c.rootPc - (tun[0] % 12) + 12) % 12;
          while (rf > 7 && s0 < N - 1) { s0++; rf = (c.rootPc - (tun[s0] % 12) + 12) % 12; }
          frets = new Array(N).fill(-1); frets[s0] = rf;
        } else {
          const sh = guitarShape(c, iv, tun);
          frets = sh ? sh.frets : new Array(N).fill(-1);
        }
        const nx = p.x + Math.min(14, p.w / 2);
        frets.forEach((f, s) => { if (f >= 0) g += fretAt(p, nx, s, f, c.rootPc, true); });
      }
    });
    return { g, W, H: HH, pos };
  }

  // Défilement continu de la partition : la tête de lecture reste fixe au centre, la musique glisse derrière.
  // Pendant le pré-décompte, la position reste négative donc clampée à 0 (début de partition sous la tête).
  let scoreRaf = null;
  function scoreScrollTick() {
    const view = document.querySelector('#score .score-view');
    const wrap = view?.querySelector('.score-canvas-wrap');
    if (!view || !wrap) { scoreRaf = null; return; }
    const svg = wrap.querySelector('svg.score-canvas');
    if (!svg) { scoreRaf = null; return; }
    const p = Player.pos();
    if (p == null) { view.classList.remove('playing'); scoreRaf = null; return; }
    view.classList.add('playing');
    const totalEighths = playOrder().reduce((s, i) => s + S.chords[i].beats * 2, 0) || 1;
    const e = p < 0 ? 0 : (p % totalEighths);
    const scale = svg.clientWidth / svg.viewBox.baseVal.width;
    wrap.scrollLeft = (PAD_L + e * (BEAT_W / 2)) * scale;
    scoreRaf = requestAnimationFrame(scoreScrollTick);
  }
  function startScoreScroll() { if (scoreRaf == null) scoreScrollTick(); }
  function stopScoreScroll() {
    if (scoreRaf) cancelAnimationFrame(scoreRaf);
    scoreRaf = null;
    document.querySelector('#score .score-view')?.classList.remove('playing');
    // Re-cale la partition sur l'accord sélectionné (ou le premier) et replace le surlignage jaune en conséquence.
    if (S.view === 'score') renderScore();
  }

  function scoreCurrentIdx() {
    const order = playOrder();
    if (!order.length) return -1;
    if (playingIdx >= 0 && order.includes(playingIdx)) return playingIdx;
    if (sel >= 0 && order.includes(sel)) return sel;
    return order[0];
  }

  function scrollSvgTo(wrap, p) {
    if (!wrap || !p) return;
    const svg = wrap.querySelector('svg.score-canvas');
    if (!svg) return;
    const ratio = svg.clientWidth / svg.viewBox.baseVal.width;
    const target = (p.x + p.w / 2) * ratio - wrap.clientWidth / 2;
    wrap.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }

  function sourceUI() {
    const tk = scoreTrack(), on = trackOn(tk);
    const opts = [['chords', 'chords1'], ['double', 'chords2'], ['bass', 'bass'], ['mel', 'mel']];
    const chooser = `<div class="seg" id="scoreSrc">${opts.map(([v, k]) =>
      `<button data-v="${v}" class="${S.scoreSrc === v ? 'on' : ''}">${t('score.src.' + k)}</button>`).join('')}</div>`;
    return `<div class="score-src">
      <span class="score-src-lbl">${t('score.src.label')}</span>
      ${chooser}
      ${on ? '' : `<span class="score-src-off">${t('score.src.off')}</span>`}
    </div>`;
  }

  function renderScore() {
    const el = $('#score');
    el.hidden = S.view !== 'score';
    document.body.classList.toggle('view-score', S.view === 'score');
    if (el.hidden) return;
    const order = playOrder();
    if (!order.length) {
      el.innerHTML = `<div class="score-head">${instrumentSelector()}${sourceUI()}</div><div class="score-empty">—</div>`;
      return;
    }
    const v = S.instrView, tk = scoreTrack();
    const perOcc = trackOn(tk) ? collectScoreNotes(tk) : null;
    const { g, W, H: HH, pos } = v === 'piano' ? scorePiano(order, perOcc) : scoreTab(order, v, perOcc);
    const bulk = perOcc?.shift || 0;
    const bulkLine = bulk ? `<div class="score-transp">${t(bulk < 0 ? 'score.transp.down' : 'score.transp.up').replace('{n}', Math.abs(bulk) / 12)}</div>` : '';
    const curIdx = scoreCurrentIdx(), cur = curIdx >= 0 ? S.chords[curIdx] : null;
    const curP = pos.find(p => p.i === curIdx);
    const hl = '';
    const diag = cur ? instrumentDiagram(info(cur), cur) : '';
    el.innerHTML = `
      <div class="score-head">
        <div class="score-play"><span class="score-src-lbl">${t('score.play.label')}</span>${instrumentSelector()}</div>
        ${sourceUI()}
        <label class="score-count" title="${t('score.countIn.title')}"><input type="checkbox" id="scoreCountIn" ${S.countIn ? 'checked' : ''}> ${t('score.countIn')}</label>
      </div>
      ${bulkLine}
      <div class="score-view${Player.playing() ? ' playing' : ''}">
        <div class="score-canvas-wrap">
          <svg class="score-canvas" viewBox="0 0 ${W} ${HH}" preserveAspectRatio="xMinYMid meet" style="min-width:${W}px; height:${HH}px">
            ${hl}${g}
          </svg>
        </div>
        <div class="score-playhead"></div>
      </div>
      <div class="score-pos">${diag}</div>`;
    if (!Player.playing()) scrollSvgTo(el.querySelector('.score-canvas-wrap'), curP);
    else scoreScrollTick(); // repositionne immédiatement après un re-render en cours de lecture
  }

  function markScore(i) {
    const el = document.querySelector('#score');
    if (!el || el.hidden) return;
    const svg = el.querySelector('svg.score-canvas');
    if (!svg) return;
    const hit = i >= 0 ? svg.querySelector(`rect.hit[data-i="${i}"]`) : null;
    const hl = svg.querySelector('rect.hl');
    if (hit && hl) {
      hl.setAttribute('x', hit.getAttribute('x'));
      hl.setAttribute('width', hit.getAttribute('width'));
    }
    const cur = i >= 0 ? S.chords[i] : (sel >= 0 ? S.chords[sel] : null);
    const diag = document.querySelector('#score .score-pos');
    if (diag && cur) diag.innerHTML = instrumentDiagram(info(cur), cur);
    if (hit) {
      const wrap = el.querySelector('.score-canvas-wrap');
      scrollSvgTo(wrap, { x: +hit.getAttribute('x'), w: +hit.getAttribute('width') });
    }
  }

  function chip(s, i, kind) {
    const c = info(s.ch);
    return `<button class="chip fn-${s.ch.func}" data-${kind}="${i}" title="${s.ch.why}"><b>${pretty(c.name)}</b><small>${s.ch.roman}</small></button>`;
  }

  function groups(list, field, order, kind, labels) {
    return order.filter(g => list.some(s => s[field] === g)).map(g =>
      `<div class="group"><div class="gl">${labels ? (labels[g] || g) : g}</div><div class="chips">${
        list.map((s, i) => (s[field] === g ? chip(s, i, kind) : '')).join('')}</div></div>`).join('');
  }

  // Durées proposées pour un accord, en noires : demi-mesure (coupée sur un temps), une mesure, deux mesures.
  function durations() {
    const m = meter();
    return [[m.split / 2, m.split * 2 === m.L ? t('detail.halfBar') : t('detail.beatStart')], [m.L / 2, t('detail.1bar')], [m.L, t('detail.2bar')]];
  }

  function renderDetail() {
    const ch = S.chords[sel];
    if (!ch) { $('#detail').innerHTML = ''; return; }
    const c = info(ch);
    repl = H.suggestReplace(hstate(), sel);
    next = H.suggestNext(hstate(), sel);
    // Les groupes d'alternatives sont indexés par leur libellé français (clé envoyée par le moteur).
    // On passe une fonction de traduction au rendu pour que l'intitulé affiché suive la langue courante.
    const replOrder = ['Autre couleur', 'Même fonction', 'Vers l’accord suivant'];
    const replLabel = { 'Autre couleur': t('replGroup.otherColor'), 'Même fonction': t('replGroup.sameFn'), 'Vers l’accord suivant': t('replGroup.toNext') };
    const nextOrder = ['attendu', 'coloré', 'surprenant'];
    const nextLabel = { attendu: t('nextTier.expected'), 'coloré': t('nextTier.colorful'), surprenant: t('nextTier.surprising') };
    $('#detail').innerHTML = `
      <div class="d-top">
        <div>
          <div class="d-head">
            <div class="d-name">${pretty(c.name)}</div>
            <div class="d-meta fn-${ch.func}"><span class="badge">${ch.roman}</span><span class="badge">${FN[ch.func]}</span></div>
            ${instrumentSelector()}
          </div>
          <p class="why">${ch.why}</p>
          <div class="row" style="flex-wrap:wrap">
            <span class="hint">${t('detail.duration')}</span>
            <div class="seg" id="beats">${durations().map(([b, l]) => `<button data-v="${b}" class="${b === ch.beats ? 'on' : ''}">${l}</button>`).join('')}</div>
            <span class="hint">${t('detail.octave')}</span>
            <div class="seg" id="oct">${[-2, -1, 0, 1, 2].map(o => `<button data-v="${o}" class="${o === (ch.oct || 0) ? 'on' : ''}">${o > 0 ? '+' + o : o}</button>`).join('')}</div>
            <button id="listen">${t('detail.listen')}</button>
            <button id="del" ${ch.sec !== 'B' && gridChords().length < 2 ? 'disabled' : ''}>${t('detail.delete')}</button>
          </div>
        </div>
        <div>
          <h4>${t('detail.notes')}</h4>
          <div class="notes">${c.notes.map(pretty).join('  ')}</div>
          ${instrumentDiagram(c, ch)}
          <h4>${t('detail.mode')}</h4>
          <div class="modeline">${pretty(c.root)} ${scaleName(c)}</div>
          <div class="notes">${c.scaleNotes.map(pretty).join('  ')}</div>
        </div>
      </div>
      <div class="d-sug">
        <div><h4>${t('detail.replaceBy')}</h4>${groups(repl, 'group', replOrder, 'repl', replLabel) || `<p class="hint">${t('detail.noAlternative')}</p>`}</div>
        <div><h4>${t('detail.continueWith')}</h4>${groups(next, 'tier', nextOrder, 'next', nextLabel)}</div>
      </div>`;
  }

  function select(i, sound) {
    sel = Math.max(0, Math.min(S.chords.length - 1, i));
    renderGrid();
    renderDisc();
    renderMap();
    renderScore();
    renderDetail();
    if (sound && !Player.playing()) Player.chord(S.chords[sel]);
  }

  // ---------- Arpèges ----------

  const isArp = () => S.parts.chords.play !== 'style' && S.parts.chords.play !== 'block';

  // Notes de l'arpège : le voicing prolongé à l'octave, parcouru selon le sens choisi.
  function arpCycle(v) {
    const n = Math.max(4, v.notes.length + 1), play = S.parts.chords.play;
    const asc = v.notes.concat(v.notes.map(m => m + 12)).slice(0, n);
    if (play === 'down') return asc.reverse();
    if (play === 'updown') return asc.concat(asc.slice(1, -1).reverse());
    return asc;
  }
  // q : croche dans la boucle. Tous les tirages en dépendent, pour que l'export MIDI redonne ce qu'on entend.
  // Variation : certaines mesures retournent l'arpège ou le font partir d'une autre note.
  const arpStrikes = H.arpStrikes;
  // Alberti : grave - aigu - médian - aigu, sur les notes du voicing.
  function albertiNote(v, j) {
    const n = v.notes, L = n.length;
    if (L < 2) return n[0];
    const seq = [n[0], n[L - 1], n[Math.floor(L / 2)], n[L - 1]];
    return seq[j % 4];
  }
  function arpNote(v, k, q, part) {
    part = part || S.parts.chords;
    const bar = Math.floor(q / meter().L);
    let cyc = arpCycle(v);
    if (H.rand(part.seed, bar, 31) < part.vari * .5) cyc = cyc.slice().reverse();
    if (part.play === 'random') return cyc[Math.floor(H.rand(part.seed, q, k + 40) * cyc.length)];
    const shift = H.rand(part.seed, bar, 33) < part.vari * .4 ? Math.floor(H.rand(part.seed, bar, 32) * cyc.length) : 0;
    return cyc[(k + shift) % cyc.length];
  }

  // ---------- Mélodie et basse écrites ----------
  // Recalculées seulement quand la grille, la tonalité ou leurs réglages changent : elles restent les mêmes d'une boucle à l'autre.

  const gridSig = () => [playOrder().map(i => S.chords[i]).map(c => [c.semis, c.q, c.mode, c.beats, c.up, c.km, c.oct || 0]), S.tonic, S.minor];
  function cached(cache, sig, make) {
    const k = JSON.stringify(sig);
    if (cache.key !== k) {
      const list = make();
      const byStep = new Map(); // croche -> notes qui y commencent (les triolets tombent entre les doubles)
      for (const n of list) { const q = Math.floor(n.t / 2 + 1e-6); if (!byStep.has(q)) byStep.set(q, []); byStep.get(q).push(n); }
      Object.assign(cache, { key: k, list, byStep });
    }
    return cache;
  }
  const melCache = { key: '' }, bassCache = { key: '' };
  function melNotes() {
    const M = S.parts.mel;
    return cached(melCache, [gridSig(), M.seed, M.refrainSeed, M.refrain, M.play, M.bars, M.color, M.vari, M.air, M.octave, M.contour],
      () => {
        const base = { density: M.play, bars: M.bars, color: M.color, vari: M.vari, air: M.air, octave: M.octave, contour: M.contour };
        const couplet = H.melody(pstate(), Object.assign({ seed: M.seed }, base));
        if (!M.refrain) return couplet;
        // Deuxième mélodie avec un seed dédié, et on choisit note par note selon la mesure.
        const refrain = H.melody(pstate(), Object.assign({ seed: M.refrainSeed || (M.seed ^ 0x9E3779B9) }, base));
        const B16 = meter().B16;
        const isRefrain = t => Math.floor(Math.floor(t / B16) / M.refrain) % 2 === 1;
        const out = [];
        for (const n of couplet) if (!isRefrain(n.t)) out.push(n);
        for (const n of refrain) if (isRefrain(n.t)) out.push(n);
        return out.sort((a, b) => a.t - b.t);
      });
  }
  // 'style' : la basse vient du motif d'accompagnement ; sinon une ligne écrite par le moteur.
  const bassWritten = () => S.parts.bass.play !== 'style';
  function bassNotes() {
    const B = S.parts.bass;
    // calée sur la grosse caisse, la ligne dépend aussi de tout ce qui façonne la batterie
    const D = S.parts.drums, drumSig = B.rhythm === 'kick' ? [S.style, D.play, D.bars, D.color, D.vari, D.dyn, D.seed] : 0;
    return cached(bassCache, [gridSig(), B.seed, B.play, B.rhythm, B.bars, B.color, B.vari, drumSig],
      () => H.bassLine(pstate(), { seed: B.seed, variant: B.play, rhythm: B.rhythm, bars: B.bars, color: B.color, vari: B.vari, kick: bar => drumBar(bar).k }));
  }

  // Dynamique : 0 = tout au même niveau ; plus haut, les temps forts ressortent, les notes en l'air s'effacent,
  // et les accents déjà écrits dans les motifs sont creusés. pos16 : double croche dans la boucle.
  function dynVel(part, base, pos16) {
    const P = S.parts[part];
    const m = meter(), b = pos16 % m.B16; // accent selon la place dans la mesure : premier temps, autres temps, croches, doubles
    const a = (b === 0 ? .25 : m.starts16.includes(b) ? .08 : pos16 % 2 === 0 ? -.1 : -.2) + (H.rand(P.seed, pos16, 70) - .5) * .3;
    // dyn = 0 → doux sans accent (40 %), 0,5 → naturel (80 %), 1 → fort avec accents marqués (120 %).
    return Math.max(.08, Math.min(1.3, base * (.4 + .8 * P.dyn) * (1 + P.dyn * a * 1.3)));
  }

  // ---------- Audio ----------

  const TIMBRES = {
    keys: { oscs: [['sine', 0, 1], ['triangle', 0, .45], ['sine', 12, .1]], a: .006, d: .9, s: .25, r: .25, cut: 2600 },
    guitar: { oscs: [['sawtooth', 0, .45], ['square', 0, .2]], a: .004, d: .35, s: .3, r: .1, cut: 1900 },
    pad: { oscs: [['sawtooth', -.07, .4], ['sawtooth', .07, .4]], a: .03, d: .5, s: .6, r: .3, cut: 1500 },
    dist: { oscs: [['sawtooth', 0, .5], ['square', 0, .3], ['sawtooth', -12, .3]], a: .004, d: .5, s: .6, r: .08, cut: 2600 },
    lead: { oscs: [['triangle', 0, .8], ['sine', 12, .2], ['sawtooth', 0, .12]], a: .01, d: .6, s: .7, r: .15, cut: 3200 },
    synth: { oscs: [['sawtooth', 0, .5], ['square', -12, .2]], a: .005, d: .3, s: .4, r: .12, cut: 2400 },
    strings: { oscs: [['sawtooth', -.05, .35], ['sawtooth', .05, .35], ['triangle', 0, .3]], a: .08, d: .6, s: .8, r: .35, cut: 2200 },
    pluck: { oscs: [['sawtooth', 0, .4], ['triangle', 12, .2]], a: .003, d: .25, s: .15, r: .15, cut: 3000 },
    organ: { oscs: [['square', 0, .3], ['sine', 12, .3], ['triangle', 0, .3]], a: .02, d: .4, s: .8, r: .1, cut: 2600 },
    brass: { oscs: [['sawtooth', 0, .5], ['square', 0, .25], ['triangle', 7, .15]], a: .03, d: .25, s: .75, r: .2, cut: 2000 },
    // harmoniques et attaque marquée : la basse doit rester lisible sur de petits haut-parleurs, notes répétées comprises
    bass: { oscs: [['sine', 0, 1], ['triangle', 0, .4], ['sawtooth', 0, .18], ['sine', 12, .15]], a: .004, d: .22, s: .45, r: .06, cut: 1100 },
  };

  // Motifs sur 8 croches : c = [vélocité, durée en croches] pour l'accord, b = [note, vélocité, durée] pour la basse.
  const PATTERNS = {
    jazz: { timbre: 'keys', swing: .33, c: { 0: [.8, 2.6], 3: [.6, 1] }, b: { 0: ['r', .9, 1.9], 2: ['3', .8, 1.9], 4: ['5', .85, 1.9], 6: ['3', .8, 1.9] } },
    bossa: { timbre: 'keys', swing: 0, c: { 0: [.7, 2], 3: [.6, 2], 6: [.6, 1.6] }, b: { 0: ['r', .9, 2.6], 3: ['r', .5, .8], 4: ['5', .85, 2.6], 7: ['5', .5, .8] } },
    rock: { timbre: 'guitar', swing: 0, c: { 0: [.8, .9], 1: [.5, .9], 2: [.6, .9], 3: [.5, .9], 4: [.8, .9], 5: [.5, .9], 6: [.6, .9], 7: [.5, .9] },
      b: { 0: ['r', .9, .9], 1: ['r', .7, .9], 2: ['r', .8, .9], 3: ['r', .7, .9], 4: ['r', .9, .9], 5: ['r', .7, .9], 6: ['r', .8, .9], 7: ['r', .7, .9] } },
    electro: { timbre: 'pad', swing: 0, c: { 0: [.7, 2.8], 3: [.6, 2.8], 6: [.6, 1.8] }, b: { 0: ['r', .9, 1.5], 3: ['r', .8, 1.5], 6: ['r', .8, 1.2] } },
    downtempo: { timbre: 'keys', swing: .1, c: { 0: [.7, 6], 6: [.45, 2] }, b: { 0: ['r', .9, 3], 5: ['r', .6, 1], 6: ['5', .7, 1.8] } },
    disco: { timbre: 'keys', swing: 0, c: { 0: [.7, 1], 3: [.6, 1], 5: [.5, .8], 6: [.65, 1.5] },
      b: { 0: ['r', .9, .9], 1: ['8', .7, .9], 2: ['r', .8, .9], 3: ['8', .7, .9], 4: ['r', .9, .9], 5: ['8', .7, .9], 6: ['r', .8, .9], 7: ['8', .7, .9] } },
    metal: { timbre: 'dist', swing: 0, c: { 0: [.8, .7], 1: [.55, .7], 2: [.55, .7], 3: [.55, .7], 4: [.8, .7], 5: [.55, .7], 6: [.55, .7], 7: [.55, .7] }, b: { 0: ['r', .9, .7], 1: ['r', .7, .7], 2: ['r', .7, .7], 3: ['r', .7, .7], 4: ['r', .9, .7], 5: ['r', .7, .7], 6: ['r', .7, .7], 7: ['r', .7, .7] } },
    punk: { timbre: 'dist', swing: 0, c: { 0: [.85, .9], 1: [.7, .9], 2: [.7, .9], 3: [.7, .9], 4: [.85, .9], 5: [.7, .9], 6: [.7, .9], 7: [.7, .9] }, b: { 0: ['r', .9, .9], 1: ['r', .7, .9], 2: ['r', .7, .9], 3: ['r', .7, .9], 4: ['r', .9, .9], 5: ['r', .7, .9], 6: ['r', .7, .9], 7: ['r', .7, .9] } },
    sludge: { timbre: 'dist', swing: 0, c: { 0: [.9, 3.8], 4: [.7, 2], 6: [.6, 1.8] }, b: { 0: ['r', .95, 3.8], 4: ['r', .8, 2], 6: ['r', .7, 1.8] } },
    stoner: { timbre: 'dist', swing: .2, c: { 0: [.85, 2.6], 3: [.6, .9], 4: [.75, 1.8], 6: [.6, .9], 7: [.5, .9] },
      b: { 0: ['r', .95, 2.6], 3: ['r', .7, .9], 4: ['r', .85, 1.8], 6: ['5', .7, .9], 7: ['r', .6, .9] } },
    pop: { timbre: 'keys', swing: 0, c: { 0: [.75, 2.8], 3: [.55, 1], 4: [.7, 1.8], 6: [.55, 1.6] }, b: { 0: ['r', .9, 2.8], 3: ['r', .6, .9], 4: ['r', .85, 2], 6: ['5', .7, 1.6] } },
    ballad: { timbre: 'pad', swing: 0, c: { 0: [.7, 7.6] }, b: { 0: ['r', .9, 7.6] } },
    hymn: { timbre: 'keys', swing: 0, c: { 0: [.75, 3.8], 4: [.6, 3.8] }, b: { 0: ['r', .9, 7.6] } },
    baroque: { timbre: 'pluck', swing: 0, c: { 0: [.75, 1.8], 2: [.55, 1.8], 4: [.7, 1.8], 6: [.55, 1.8] }, b: { 0: ['r', .9, 1.9], 2: ['3', .75, 1.9], 4: ['5', .8, 1.9], 6: ['3', .75, 1.9] } },
    folk: { timbre: 'guitar', swing: 0, c: { 0: [.8, 1.8], 2: [.6, .9], 3: [.5, .9], 4: [.75, .9], 5: [.5, .9], 6: [.6, .9], 7: [.5, .9] }, b: { 0: ['r', .9, 3.5], 4: ['5', .8, 3.5] } },
    country: { timbre: 'guitar', swing: 0, offbeat: true, c: { 2: [.7, .9], 6: [.7, .9] }, b: { 0: ['r', .95, 1.8], 4: ['5', .85, 1.8] } },
    boogie: { timbre: 'keys', swing: .33, c: { 0: [.7, 1.6], 3: [.6, 1], 4: [.7, 1.6], 7: [.6, 1] },
      b: { 0: ['r', .9, .9], 1: ['r', .7, .9], 2: ['3', .85, .9], 3: ['3', .7, .9], 4: ['5', .9, .9], 5: ['5', .7, .9], 6: ['3', .85, .9], 7: ['3', .7, .9] } },
    manouche: { timbre: 'guitar', swing: .33, c: { 0: [.6, .9], 2: [.85, .5], 4: [.6, .9], 6: [.85, .5] }, b: { 0: ['r', .9, 1.8], 4: ['5', .85, 1.8] } },
    reggae: { timbre: 'guitar', swing: .12, offbeat: true, c: { 2: [.75, .7], 6: [.75, .7] }, b: { 0: ['r', .9, 1.5], 3: ['r', .7, .9], 4: ['5', .8, 1.4], 7: ['r', .6, .8] } },
    ska: { timbre: 'guitar', swing: 0, offbeat: true, c: { 1: [.7, .5], 3: [.7, .5], 5: [.7, .5], 7: [.7, .5] }, b: { 0: ['r', .9, 1.8], 2: ['3', .8, 1.8], 4: ['5', .85, 1.8], 6: ['3', .8, 1.8] } },
    funk: { timbre: 'guitar', swing: 0, c: { 0: [.8, .6], 2: [.5, .4], 3: [.7, .6], 5: [.6, .5], 6: [.5, .4] },
      b: { 0: ['r', .95, 1.2], 2: ['r', .6, .5], 3: ['8', .8, .8], 5: ['r', .7, .8], 6: ['5', .8, .8], 7: ['r', .6, .6] } },
    montuno: { timbre: 'keys', swing: 0, c: { 0: [.7, .9], 2: [.6, .9], 3: [.7, .9], 5: [.65, .9], 6: [.6, .9], 7: [.6, .9] }, b: { 0: ['r', .8, 2.5], 3: ['5', .9, 2.6], 6: ['r', .9, 1.8] } },
    tango: { timbre: 'keys', swing: 0, c: { 0: [.9, .8], 2: [.7, .8], 4: [.8, .8], 6: [.7, .8], 7: [.5, .5] }, b: { 0: ['r', .95, 1.6], 2: ['r', .7, 1.6], 4: ['5', .85, 1.6], 6: ['r', .7, 1.6] } },
    trance: { timbre: 'synth', swing: 0, offbeat: true, c: { 1: [.6, .7], 3: [.6, .7], 5: [.6, .7], 7: [.6, .7] }, b: { 1: ['r', .85, .8], 3: ['r', .85, .8], 5: ['r', .85, .8], 7: ['r', .85, .8] } },
    stab: { timbre: 'keys', swing: 0, offbeat: true, c: { 3: [.65, .7], 6: [.55, .7] }, b: { 0: ['r', .9, 1.4], 3: ['r', .7, .8], 5: ['8', .6, .6], 6: ['r', .8, 1.2] } },
    trap: { timbre: 'keys', swing: 0, c: { 0: [.7, 7.6] }, b: { 0: ['r', 1, 3.5], 5: ['r', .8, 1], 6: ['8', .7, 1.5] } },
    djent: { timbre: 'dist', swing: 0, c: { 0: [.9, .6], 3: [.8, .6], 6: [.8, .6], 7: [.6, .5] }, b: { 0: ['r', .95, .6], 3: ['r', .85, .6], 6: ['r', .85, .6], 7: ['r', .7, .5] } },
    hiphop: { timbre: 'keys', swing: .18, c: { 0: [.75, 4.6], 5: [.5, 2.6] }, b: { 0: ['r', .95, 2.6], 3: ['r', .6, .8], 6: ['5', .7, 1.4] } },
  };

  // Le style nomme son motif d'accompagnement et son kit ; il peut remplacer le timbre du motif.
  // Timbre réellement joué par les accords : hors motif du style, un pad devient un piano électrique (plaqués, arpèges).
  // La lecture et le programme MIDI de la piste Accords s'en servent tous les deux.
  const chordTimbre = () => {
    const over = S.parts.chords.timbre;
    if (over && over !== 'auto') return over;
    const P = pattern();
    return S.parts.chords.play !== 'style' && P.timbre === 'pad' ? 'keys' : P.timbre;
  };

  // Si l'option est active et que la mesure a ses propres motifs, ils remplacent ceux du style (le timbre reste celui du style).
  const ownMeter = () => S.meterOwn && !!METER_KITS[S.meter];
  const pattern = () => {
    const st = H.STYLES[S.style], P = PATTERNS[st.comp], timbre = st.timbre || P.timbre;
    if (ownMeter()) return Object.assign({}, METER_COMPS[S.meter], { timbre });
    return st.timbre ? Object.assign({}, P, { timbre: st.timbre }) : P;
  };
  const kit = () => (ownMeter() ? METER_KITS[S.meter] : DRUMS[H.STYLES[S.style].drums]);

  // ---------- Motifs propres à certaines mesures ----------
  // Accompagnement : positions en croches dans la mesure (0 .. L-1). Batterie : lignes de B16 doubles croches par mesure.
  const allEighths = (L, beat, off, len) => { const o = {}; for (let e = 0; e < L; e++) o[e] = [e % 3 ? off : beat, len]; return o; };
  // Motifs et kits propres à certaines mesures impaires ; sinon, repli sur le motif 4/4 redistribué.
  const METER_COMPS = {
    '3/4': { swing: 0, offbeat: true, label: 'Valse', c: { 2: [.7, 1.6], 4: [.7, 1.6] }, b: { 0: ['r', .95, 1.8] } },
  };
  const METER_KITS = {
    '3/4': { // valse : grosse caisse sur le 1, caisse claire sur le 2 et le 3
      kick: [120, 45, .25],
      soft: { k: 'x...........', b: '....x...x...' },
      mid: { k: 'x...........', s: '....o...o...', h: 'x...x...x...' },
      high: { k: 'x.......x...', s: '....x...x...', h: 'x.x.x.x.x.x.', fill: { s: '....x.x.xxxx' } },
    },
  };

  // ---------- Batterie ----------
  // Une ligne par instrument, 16 doubles croches par mesure (32 = motif sur deux mesures).
  // X accent, x normal, o note fantôme. k grosse caisse, s caisse claire, r rimshot, h charley fermé,
  // o charley ouvert, d ride, b balais, c clap, a shaker. fill : lignes remplacées toutes les 4 mesures.
  // kick : [fréquence de départ, d'arrivée, durée].
  const CLAVE = 'x.....x.....x.......x.....x.....';
  const DRUMS = {
    jazz: {
      kick: [110, 50, .16],
      soft: { b: 'x...x...x...x...', h: '....o.......o...', k: 'o.......o.......' },
      mid: { d: 'x...x.o.x...x.o.', h: '....x.......x...', k: 'o...o...o...o...', s: '..............o.................' },
      high: { d: 'X...x.x.X...x.x.', h: '....x.......x...', k: 'x.....o...x.....o.......x.....o.', s: '......o.......x...o.......x.....',
        fill: { s: '....x.x.x.x.X.x.', k: 'x...........x...' } },
    },
    bossa: {
      kick: [120, 48, .2],
      soft: { a: 'o.o.o.o.o.o.o.o.', r: CLAVE, k: 'o.......o.......' },
      mid: { h: 'x.o.x.o.x.o.x.o.', r: CLAVE, k: 'x.....o.x.....o.' },
      high: { h: 'x.x.x.x.x.x.x.x.', a: 'oooooooooooooooo', r: CLAVE, k: 'x.....x.x.....x.',
        fill: { r: 'x..x..x..x..x.x.' } },
    },
    rock: {
      kick: [150, 45, .28],
      soft: { h: 'o.o.o.o.o.o.o.o.', r: '....x.......x...', k: 'x.......x.x.....' },
      mid: { h: 'x.o.x.o.x.o.x.o.', s: '....x.......x...', k: 'x.......x.x.....' },
      high: { h: 'X.x.X.x.X.x.X.x.', o: '..............x.', s: '....X.......X...', k: 'x.....x.x.x...x.',
        fill: { s: '....X.....x.xxxx', k: 'x.......x.......', o: '................' } },
    },
    electro: {
      kick: [170, 42, .34],
      soft: { k: 'x...x...x...x...', h: '..o...o...o...o.' },
      mid: { k: 'x...x...x...x...', c: '....x.......x...', h: 'o...o...o...o...', o: '..x...x...x...x.' },
      high: { k: 'X...X...X...X.x.', c: '....x.......x...', h: 'ooxoooxoooxoooxo', o: '..x...x...x...x.',
        fill: { c: '....x.......xxxx', k: 'X...X...X.......' } },
    },
    hiphop: {
      kick: [140, 40, .4],
      soft: { k: 'x.........x.....', r: '....x.......x...', h: 'o.o.o.o.o.o.o.o.' },
      mid: { k: 'x......o..x..x..', s: '....x.......x...', h: 'x.o.x.o.x.o.x.o.' },
      high: { k: 'x..x..x...x..x..', s: '....X.......X..o', h: 'x.xxx.x.x.xxx.xx', o: '......x.........',
        fill: { s: '....X.....o.X.xx', k: 'x..x......x.....' } },
    },
  };
  Object.assign(DRUMS, {
    downtempo: {
      kick: [130, 40, .38],
      soft: { k: 'x.........x.....', r: '....x.......x...', h: 'o.o.o.o.o.o.o.o.' },
      mid: { k: 'x.........xx....', s: '....x.......x...', h: 'x.o.x.o.x.o.x.o.', o: '......x.........' },
      high: { k: 'x..x......x..x..', s: '....x..o....x...', h: 'x.xxx.xxx.xxx.xx',
        fill: { s: '....x.......x.xx' } },
    },
    disco: {
      kick: [170, 42, .32],
      soft: { k: 'x...x...x...x...', h: '..o...o...o...o.' },
      mid: { k: 'x...x...x...x...', c: '....x.......x...', h: 'oo.ooo.ooo.ooo.o', o: '..x...x...x...x.' },
      high: { k: 'X...X...X...X...', c: '....x..o....x...', h: 'xo.oxo.oxo.oxo.o', o: '..x...x...x...x.', a: 'oooooooooooooooo',
        fill: { c: '....x.......x.xx' } },
    },
    metal: {
      kick: [160, 50, .14],
      soft: { k: 'x.....x.x.......', s: '........x.......', h: 'x.x.x.x.x.x.x.x.' },
      mid: { k: 'x.x...x.x.x...x.', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      high: { k: 'xxxxxxxxxxxxxxxx', s: '....X.......X...', o: 'x...x...x...x...',
        fill: { s: '....X...x.x.xxxx' } },
    },
    punk: {
      kick: [150, 48, .16],
      soft: { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      mid: { k: 'x.....x.x.x.....', s: '....x.......x...', h: 'X.x.X.x.X.x.X.x.' },
      high: { k: 'x...x...x...x...', s: '..x...x...x...x.', o: 'x...x...x...x...',
        fill: { s: 'x.x.x.x.x.x.xxxx' } },
    },
    sludge: {
      kick: [130, 40, .4],
      soft: { k: 'x...............', s: '........x.......', h: 'o...o...o...o...' },
      mid: { k: 'x.....x...x.....', s: '........x.......', o: 'x...x...x...x...' },
      high: { k: 'x..x..x...x..x..', s: '........X.....o.', o: 'X...x...X...x...',
        fill: { s: '........X...x.xx', k: 'x.....x.........' } },
    },
    stoner: {
      kick: [140, 42, .3],
      soft: { k: 'x.......x.x.....', s: '....x.......x...', h: 'o.o.o.o.o.o.o.o.' },
      mid: { k: 'x.....x.x.x.....', s: '....x.......x...', h: 'X.x.X.x.X.x.X.x.' },
      high: { k: 'x..x..x.x.x..x..', s: '....X..o....X...', o: 'x...x...x...x...', h: '..x...x...x...x.',
        fill: { s: '....X.....x.xxxx' } },
    },
  });
  const SON = 'x.....x.....x.......x...x.......'; // clave de son 3-2
  Object.assign(DRUMS, {
    trap: {
      kick: [150, 35, .5],
      soft: { k: 'x.........x.....', c: '........x.......', h: 'x.x.x.x.x.x.x.x.' },
      mid: { k: 'x......x..x.....', c: '........x.......', h: 'x.x.x.xxx.x.x.x.' },
      high: { k: 'x..x...x..x..x..', c: '........x.......', h: 'xxxxxxxxx.xxxxxx', o: '..............x.',
        fill: { c: '........x...xxxx' } },
    },
    drill: {
      kick: [150, 35, .5],
      soft: { k: 'x.........x.....', c: '......x.......x.', h: 'x..x..x.x..x..x.' },
      mid: { k: 'x.....x......x..', c: '......x.......x.', h: 'x..x..x.x..x..x.' },
      high: { k: 'x..x..x......x.x', c: '......x.......x.', h: 'x.xx.xx.x.xx.xxx', o: '..........x.....',
        fill: { c: '......x.....x.xx' } },
    },
    halftime: {
      kick: [140, 38, .45],
      soft: { k: 'x...............', s: '........x.......', h: 'o...o...o...o...' },
      mid: { k: 'x.....x.........', s: '........x.......', h: 'x.x.x.x.x.x.x.x.' },
      high: { k: 'x..x..x...x.....', s: '........X.....o.', h: 'x.xxx.x.x.xxx.x.', o: '......x.........',
        fill: { s: '........X...x.xx' } },
    },
    dnb: {
      kick: [160, 45, .2],
      soft: { k: 'x.........x.....', r: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      mid: { k: 'x.........x.....', s: '....x..o.o..x...', h: 'x.x.x.x.x.x.x.x.' },
      high: { k: 'x.x.......xx....', s: '....x..x.x..x..x', h: 'x.x.x.x.x.x.x.x.', o: '......x.......x.',
        fill: { s: '....x..x.x..xxxx' } },
    },
    breaks: {
      kick: [150, 45, .25],
      soft: { k: 'x.........x.....', r: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      mid: { k: 'x......x..x.....', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx' },
      high: { k: 'x..x...x..x...x.', s: '....x..o.o..x...', h: 'x.xxx.xxx.xxx.xx', o: '......x.........',
        fill: { s: '....x..x.x..x.xx' } },
    },
    techno: {
      kick: [180, 45, .3],
      soft: { k: 'x...x...x...x...', h: '..o...o...o...o.' },
      mid: { k: 'X...X...X...X...', o: '..x...x...x...x.', c: '....o.......o...', a: 'oooooooooooooooo' },
      high: { k: 'X...X...X...X...', o: '..x...x...x...x.', c: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', r: '..x..x....x..x..',
        fill: { c: '....x.......xxxx' } },
    },
    funk: {
      kick: [150, 45, .25],
      soft: { k: 'x.....x...x.....', r: '....x.......x...', h: 'x.o.x.o.x.o.x.o.' },
      mid: { k: 'x..x......x..x..', s: '....x..o.o..x...', h: 'x.xxx.xxx.xxx.xx' },
      high: { k: 'x..x..x...x..x.x', s: '....X..o.o..X..o', h: 'xxxxxxxxxxxxxxxx', o: '......x.......x.',
        fill: { s: '....X..o.o.xX.xx' } },
    },
    shuffle: {
      kick: [140, 45, .25],
      soft: { h: 'o.o.o.o.o.o.o.o.', k: 'x.......x.......', r: '....x.......x...' },
      mid: { h: 'x.o.x.o.x.o.x.o.', k: 'x.......x.x.....', s: '....x.......x...' },
      high: { d: 'X.x.X.x.X.x.X.x.', k: 'x.....x.x.....x.', s: '....X.o.....X.o.',
        fill: { s: '....X...x.x.x.x.' } },
    },
    reggae: {
      kick: [120, 42, .35],
      soft: { k: '........x.......', r: '........x.......', h: 'o.o.o.o.o.o.o.o.' },
      mid: { k: '........x.......', r: '........x.......', h: 'x.o.x.o.x.o.x.o.' },
      high: { k: 'x...x...x...x...', s: '........x.......', h: 'x.x.x.x.x.x.x.x.', o: '..x...........x.',
        fill: { s: '........x.x.x.xx' } },
    },
    ska: {
      kick: [150, 48, .2],
      soft: { k: 'x.......x.......', r: '....x.......x...', h: '..o...o...o...o.' },
      mid: { k: 'x.......x.......', s: '....x.......x...', h: '..x...x...x...x.' },
      high: { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.', o: '..............x.',
        fill: { s: '....x...x.x.x.xx' } },
    },
    dembow: {
      kick: [150, 42, .3],
      soft: { k: 'x.......x.......', r: '...x..x....x..x.' },
      mid: { k: 'x...x...x...x...', s: '...x..x....x..x.', h: 'x.x.x.x.x.x.x.x.' },
      high: { k: 'x...x...x...x...', s: '...x..x....x..x.', h: 'x.x.x.x.x.x.x.x.', a: 'oooooooooooooooo',
        fill: { s: '...x..x....xx.xx' } },
    },
    latin: {
      kick: [130, 48, .2],
      soft: { a: 'o.o.o.o.o.o.o.o.', r: SON },
      mid: { d: 'x.x.x.x.x.x.x.x.', r: SON, k: '......x.....x...', a: 'oooooooooooooooo' },
      high: { d: 'x.x.xx.xx.xx.x.x', r: SON, k: '......x.....x...', a: 'oooooooooooooooo', s: '..o.......o.....',
        fill: { s: '..o.....x.x.xx.x' } },
    },
    afrobeat: {
      kick: [140, 45, .22],
      soft: { k: 'x.......x.x.....', a: 'x.o.x.o.x.o.x.o.', r: '....x.......x...' },
      mid: { k: 'x..x....x.x.....', s: '....x..o......x.', h: 'x.xxx.xxx.xxx.xx', a: 'oooooooooooooooo' },
      high: { k: 'x..x..x.x.x..x..', s: '....x..x......x.', h: 'x.xxx.xxx.xxx.xx', a: 'oooooooooooooooo', o: '......x.......x.',
        fill: { s: '....x..x.x.x..xx' } },
    },
    cumbia: {
      kick: [130, 48, .22],
      soft: { a: 'x.xxx.xxx.xxx.xx', k: 'x.......x.......' },
      mid: { a: 'x.xxx.xxx.xxx.xx', k: 'x...x...x...x...', r: '..x...x...x...x.' },
      high: { a: 'x.xxx.xxx.xxx.xx', k: 'x...x...x...x...', r: '..x...x...x...x.', d: 'x...x...x...x...',
        fill: { s: '........x.x.xx.x' } },
    },
    world: {
      kick: [110, 50, .25],
      soft: { a: 'x.o.x.o.x.o.x.o.' },
      mid: { a: 'x.xxx.xxx.xxx.xx', k: 'x.......x.......' },
      high: { a: 'x.xxx.xxx.xxx.xx', k: 'x.....x.x.......', r: '..x..x....x..x..',
        fill: { r: '..x..x..x.x.x.xx' } },
    },
    acoustic: {
      kick: [120, 50, .22],
      soft: { a: 'o.o.o.o.o.o.o.o.' },
      mid: { k: 'x.......x.......', r: '....x.......x...', a: 'o.o.o.o.o.o.o.o.' },
      high: { k: 'x.....x.x.......', s: '....x.......x...', a: 'x.o.x.o.x.o.x.o.',
        fill: { s: '....x.....x.x.xx' } },
    },
    orch: { // peu ou pas de batterie : silence, puis grosse caisse et cymbale façon timbales
      kick: [90, 45, .5],
      soft: {},
      mid: { k: 'o...............' },
      high: { k: 'x.......o.......', o: 'x...............' },
    },
    blast: {
      kick: [160, 50, .12],
      soft: { k: 'x.x...x.x.x...x.', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
      mid: { k: 'xxxxxxxxxxxxxxxx', s: '....X.......X...', o: 'x...x...x...x...' },
      high: { k: 'xxxxxxxxxxxxxxxx', s: 'x.x.x.x.x.x.x.x.', o: 'x...x...x...x...',
        fill: { s: 'x.x.x.x.xxxxxxxx' } },
    },
    djent: {
      kick: [160, 50, .14],
      soft: { k: 'x..x..x.........', s: '........x.......', h: 'x.x.x.x.x.x.x.x.' },
      mid: { k: 'x..x..x..x.x..x.', s: '........x.......', o: 'x...x...x...x...' },
      high: { k: 'x.xx.xx.x.xx.x.x', s: '....X.......X...', o: 'x...x...x...x...',
        fill: { s: '....X...x.x.xxxx' } },
    },
  });
  const DRUM_VEL = { X: 1, x: .75, o: .35 };
  const GM_DRUM = { k: 36, s: 38, r: 37, h: 42, o: 46, d: 51, c: 39, a: 70, b: 40 }; // balais : faute d'équivalent GM, caisse claire douce (40)

  const mapLine = (line, fn, W) => Array.from(line || '.'.repeat(W || 16), fn).join('');

  // Fills de caisse claire par niveau de jeu ; en swing, rien sur les doubles croches impaires.
  const FILLS = {
    straight: {
      soft: ['............o.x.', '..........o...xx', '............x.x.'],
      mid: ['........x.x.xxxx', '....x.....x.xxxx', '..........xxx.xx'],
      high: ['....X...x.x.xxxx', 'x.x.x.x.xxxxxxxx', '......xxx.xxxxXX'],
    },
    jazz: {
      soft: ['............o.x.', '..........o.o.x.'],
      mid: ['........x.x.x.x.', '..........x.x.X.'],
      high: ['....x.x.x.x.X.x.', 'x...x.x.x.x.x.X.'],
    },
  };

  // Memo 1 slot : stepEvents appelle drumBar deux fois par croche. Comme le motif ne change pas dans la mesure,
  // on garde la dernière réponse. Invalidation implicite au moindre changement de seed/réglage via la clé.
  let _drumBarLast = { key: '', pat: null };
  function drumBar(bar) {
    const D = S.parts.drums;
    const sigKey = bar + '|' + D.seed + '|' + D.play + '|' + D.bars + '|' + D.breaks + '|' + D.color + '|' + D.vari + '|' + D.dyn + '|' + D.varStyle + '|' + S.style + '|' + S.meter + '|' + (S.meterOwn ? 1 : 0);
    if (_drumBarLast.key === sigKey) return _drumBarLast.pat;
    const pat2 = _drumBarCompute(bar);
    _drumBarLast = { key: sigKey, pat: pat2 };
    return pat2;
  }
  function _drumBarCompute(bar) {
    const D = S.parts.drums, level = D.play, M = kit()[level], pat = {}, N = D.bars, jazz = pattern().swing >= .3; // jazz : kits en swing ternaire
    // own : motif écrit pour la mesure (W doubles croches) ; sinon motif 4/4 (16), redistribué ensuite par toMeter
    const m = meter(), own = ownMeter(), W = own ? m.B16 : 16, beatAt = new Set(own ? m.starts16 : [0, 4, 8, 12]);
    const ml = (line, fn) => mapLine(line, fn, W);
    for (const inst in M) if (inst !== 'fill') pat[inst] = M[inst].substr((bar * W) % M[inst].length, W);
    // fill en fin de cycle, tiré parmi ceux du style et du niveau de jeu ; charley ouvert pour relancer la mesure suivante
    if (N > 1 && bar % N === N - 1) {
      let pool;
      if (own) { // roulement sur le dernier temps, ou le fill écrit pour la mesure
        const last = m.starts16[m.starts16.length - 1];
        pool = [{ s: ml('', (c, i) => (i >= last && i % 2 === 0 ? 'x' : '.')) }].concat(M.fill ? [M.fill] : []);
      } else pool = FILLS[jazz ? 'jazz' : 'straight'][level].map(sn => ({ s: sn })).concat(M.fill ? [M.fill] : []);
      Object.assign(pat, pool[Math.floor(H.rand(D.seed, Math.floor(bar / N), 80) * pool.length)]);
      delete pat.r;
    } else if (N > 1 && bar % N === 0 && level !== 'soft' && !jazz && pat.h) pat.o = ml(pat.o, (c, i) => (i === 0 ? 'X' : c));
    if (D.color < .2) for (const inst of ['h', 'a']) // couleur très basse : charley et shaker réduits aux temps
      if (pat[inst]) pat[inst] = ml(pat[inst], (c, i) => (beatAt.has(i) ? c : '.'));
    // couleur basse : kit dépouillé, sans charley ouvert ni shaker ni notes fantômes de caisses
    if (D.color < .33) {
      delete pat.o; delete pat.a;
      for (const inst of ['k', 's']) if (pat[inst]) pat[inst] = ml(pat[inst], c => (c === 'o' ? '.' : c));
    }
    // notes fantômes (couleur haute) : doubles de charley, ou caisse claire sur les croches en l'air en swing
    const rich = D.color > .66;
    if (rich && jazz) pat.s = ml(pat.s, (c, i) => (c === '.' && i % 4 === 2 ? 'o' : c));
    else if (rich && pat.h) pat.h = ml(pat.h, c => (c === '.' ? 'o' : c));
    if (rich && !jazz && !pat.o && pat.h) { pat.o = ml('', (c, i) => (i === W - 2 ? 'x' : '.')); pat.h = ml(pat.h, (c, i) => (i === W - 2 ? '.' : c)); }
    // dynamique très haute : charley ouvert sur les temps, puis tout est appuyé
    if (D.dyn > .92 && level === 'high' && !jazz && pat.h) {
      const h = pat.h;
      pat.o = ml(pat.o, (c, i) => (beatAt.has(i) && h[i] !== '.' ? 'x' : c));
      pat.h = ml(h, (c, i) => (beatAt.has(i) ? '.' : c));
    }
    if (D.dyn > .85) for (const inst in pat) pat[inst] = ml(pat[inst], c => (c === 'x' ? 'X' : c === 'o' ? 'x' : c));
    // variation : tirée par mesure du cycle, donc la même à chaque tour
    if (D.vari > 0) {
      const r = (i, salt) => H.rand(D.seed, (bar % N) * W + i, salt), keeper = pat.h ? 'h' : pat.d ? 'd' : pat.a ? 'a' : null;
      if (keeper) pat[keeper] = ml(pat[keeper], (c, i) => (c !== '.' && !beatAt.has(i) && r(i, 51) < D.vari * .2 ? '.' : c));
      if (pat.k) pat.k = ml(pat.k, (c, i) => (c === '.' && i && i % 2 === 0 && r(i, 52) < D.vari * .1 ? 'o' : c));
      if (pat.s) pat.s = ml(pat.s, (c, i) => (c === '.' && (jazz ? i % 4 === 2 : !beatAt.has(i)) && r(i, 53) < D.vari * .08 ? 'o' : c));
    }
    // À vari = 1, perturbations franches sur des TEMPS FORTS : chaque mesure gagne/perd un coup audible.
    // Alterne un coup de caisse claire d'un temps fort à l'autre, et bouge un kick par mesure.
    if (D.vari >= .95) {
      const flip = (line, pos, on, off) => {
        if (pos >= line.length) return line;
        const cur = line[pos];
        const n = cur === '.' ? on : off;
        return line.substring(0, pos) + n + line.substring(pos + 1);
      };
      if (pat.s && beatAt.size > 1) {
        // Un des temps forts (hors temps 1) est forcé/enlevé, en alternant par mesure.
        const beats = [...beatAt].filter(b => b !== 0);
        const target = beats[bar % beats.length];
        pat.s = flip(pat.s, target, 'x', '.');
      }
      if (pat.k && beatAt.size > 1) {
        const beats = [...beatAt].filter(b => b !== 0);
        const target = beats[(bar + 1) % beats.length];
        pat.k = flip(pat.k, target, 'x', '.');
      }
    }
    // Style de variation — se combine avec vari ci-dessus et avec le fill (choisi par D.bars).
    if (D.varStyle && D.varStyle !== 'straight') {
      const r = (i, salt) => H.rand(D.seed, (bar % N) * W + i, salt);
      if (D.varStyle === 'ghost') {
        if (pat.s) pat.s = ml(pat.s, (c, i) => (c === '.' && !beatAt.has(i) && r(i, 71) < .3 ? 'o' : c));
        if (pat.k) pat.k = ml(pat.k, (c, i) => (c === '.' && (i % 2) && r(i, 72) < .15 ? 'o' : c));
      } else if (D.varStyle === 'syncop') {
        if (pat.k) pat.k = ml(pat.k, (c, i) => (c === '.' && (i % 4 === 3) && r(i, 73) < .4 ? 'x' : c));
        if (pat.s) pat.s = ml(pat.s, (c, i) => (c === 'x' && (i === 0) && r(i, 74) < .35 ? '.' : c));
      } else if (D.varStyle === 'laidback') {
        if (pat.s) pat.s = ml(pat.s, (c, i) => (c === '.' && beatAt.has(i - 1) && r(i, 75) < .35 ? 'o' : c));
      } else if (D.varStyle === 'busy') {
        const keeper2 = pat.h ? 'h' : pat.d ? 'd' : pat.a ? 'a' : null;
        if (keeper2) pat[keeper2] = ml(pat[keeper2], (c, i) => (c === '.' && r(i, 76) < .4 ? 'x' : c));
      }
    }
    return own ? pat : toMeter(pat);
  }

  // Les motifs sont écrits en 4/4 (quatre temps de 4 doubles croches). Pour une autre mesure, chaque temps reprend un temps
  // du motif d'origine (meter.map). Un temps ternaire (noire pointée, 6 doubles) garde son appui et sa croche en l'air ;
  // les instruments qui marquent la pulsation (charleys, ride, shaker, balais) y jouent les trois croches.
  const PULSE = new Set(['h', 'd', 'a', 'b']);
  function toMeter(pat) {
    const m = meter();
    if (m.id === '4/4') return pat;
    const out = {};
    for (const inst in pat) {
      out[inst] = m.groups.map((g, k) => {
        const src = pat[inst].substr(m.map[k] * 4, 4);
        if (g === 2) return src;
        return PULSE.has(inst) ? src[0] + '.' + src[2] + '.' + src[2] + '.' : src[0] + '..' + src[2] + '..';
      }).join('');
    }
    return out;
  }

  // Position dans le motif d'accompagnement (écrit en 8 croches de 4/4) qui correspond à la croche pos de la mesure.
  function compPos(pos) {
    const m = meter();
    if (m.id === '4/4') return pos;
    let k = 0;
    while (k + 1 < m.starts.length && m.starts[k + 1] <= pos) k++;
    const o = pos - m.starts[k], src = m.map[k] * 2;
    if (m.groups[k] === 2) return src + o;
    return o === 0 ? src : o === 2 ? src + 1 : -1; // temps ternaire : appui, puis la croche en l'air sur la troisième
  }

  // ---------- Partition ----------
  // Une entrée par croche : quel accord sonne, et s'il commence là. Caché sur la signature de la grille,
  // car la lecture appelle timeline() plusieurs fois par tick.
  const tlCache = { key: '', tl: [] };
  function timeline() {
    const k = JSON.stringify([playOrder(), S.chords.map(c => c.beats)]);
    if (tlCache.key !== k) {
      const tl = [];
      for (const i of playOrder()) for (let kk = 0; kk < S.chords[i].beats * 2; kk++) tl.push({ i, k: kk, start: kk === 0 });
      Object.assign(tlCache, { key: k, tl });
    }
    return tlCache.tl;
  }

  // Tout ce qui sonne à la croche q de la boucle. Source unique pour la lecture et pour l'export MIDI.
  // off et dur sont en croches (off inclut le swing) ; strum, en secondes, égrène légèrement les accords à l'écoute.
  // track est l'identifiant de l'instrument (chords, bass, mel, drums).
  function stepEvents(q, tl) {
    const e = tl[q], ch = S.chords[e.i], P = pattern(), ev = [];
    const C = S.parts.chords, D2 = S.parts.double, B = S.parts.bass, D = S.parts.drums, M = S.parts.mel;
    const m = meter(), sw = q % 2 && !m.compound ? P.swing : 0, pos = q % m.L, cp = ownMeter() ? pos : compPos(pos), v = H.voicing(ch, keyFor(ch), chordCenter(ch, S.parts.chords.reg));
    // Nombre de mesures de la section A, calculé paresseusement (une seule fois par tick même si les deux parts le demandent).
    let _barsA = -1;
    const barsA = () => _barsA >= 0 ? _barsA : (_barsA = Math.max(1, Math.round(gridChords().reduce((s, c) => s + c.beats, 0) * 2 / m.L)));
    // Break : à la dernière mesure de chaque cycle, on « saute un temps » sur batterie et basse (dernier temps muet).
    // Les accords continuent, pour que la musique garde son harmonie et que le silence des percussions soit entendu comme une respiration.
    const breakBar = D.on && D.breaks > 0 && Math.floor(q / m.L) % D.breaks === D.breaks - 1;
    // Dernier temps = dernier groupe de la mesure, en 8ths.
    const lastBeatStart = m.L - m.groups[m.groups.length - 1];
    const inBreakBeat = breakBar && pos >= lastBeatStart;
    const add = (track, m, off, dur, vel, timbre, strum) =>
      ev.push({ track, m, off, dur, vel: dynVel(track, vel, Math.round((q + off - sw) * 2)), timbre, strum });
    // Durée / aération par partie.
    const voicingForAir = (arr, air) => (air > 0 ? arr.slice(0, Math.max(1, Math.round(arr.length * (1 - air)))) : arr);
    const durMul = p => .3 + (p.dur ?? .5) * 1.4;
    // Filtre « où joue la mélodie » : sur quels accords on l'entend.
    const melPlays = !M.where || M.where === 'all' ? true
      : M.where === 'odd'   ? (e.i % 2 === 1)
      : M.where === 'even'  ? (e.i % 2 === 0)
      : M.where === 'tonic' ? (ch.func === 'T')
      : true;
    // Variations bass : raccourcit certaines notes au hasard.
    const bassDurScale = (dAtt) => 1 - (B.durVar || 0) * H.rand(B.seed, q, 44) * .5;
    const written = (track, lookup, timbre) => {
      // le swing ne déplace que les notes posées sur la grille des doubles croches
      for (const nt of lookup.byStep.get(q) || []) {
        let base = nt.d / 2 * (nt.g ? .45 : track === 'bass' ? (nt.d <= 2 ? .7 : .85) : .95);
        if (track === 'mel') base *= 1 + (M.glide || 0) * .5; // glissando : notes qui chevauchent légèrement.
        if (track === 'bass') base *= bassDurScale();
        add(track, nt.m, (Number.isInteger(nt.t) ? sw : 0) + (nt.t - q * 2) / 2, base, nt.g ? .3 : .9, timbre);
      }
    };
    if (D.on) {
      const pat = drumBar(Math.floor(q / m.L));
      for (let sub = 0; sub < 2; sub++) for (const inst in pat) {
        const base = DRUM_VEL[pat[inst][pos * 2 + sub]];
        if (!base) continue;
        // Même courbe que dynVel : 40 % à dyn=0, 80 % à 0,5, 120 % à 1, plus un micro-jitter accru avec dyn.
        const vel = base * (.4 + .8 * D.dyn) * (1 + D.dyn * (H.rand(D.seed, q * 2 + sub, inst.charCodeAt(0)) - .5) * .35);
        ev.push({ track: 'drums', inst, off: sw + sub / 2, vel: Math.max(.08, Math.min(1.3, vel)) });
      }
    }
    if (B.on && bassWritten()) written('bass', bassNotes(), 'bass');
    if (S.parts.mel.on && melPlays) written('mel', melNotes(), 'lead');

    // Émission d'accords commune à « chords » (1) et « double » (2). Les deux partagent toutes les options
    // (play, rate, dens, reg, dur, air, vari) ; la basse du motif `style` reste attachée aux accords 1 pour
    // éviter une double ligne de basse.
    function emitChordPart(part, track, timbre) {
      if (!part.on) return;
      // « Où » : filtre par mesure. odd/even sur toute la boucle ; first/second sur la section A seule (ignore le pont).
      if (part.where && part.where !== 'all') {
        const bar = Math.floor(q / m.L), w = part.where;
        if (w === 'odd' && bar % 2 !== 0) return;
        if (w === 'even' && bar % 2 !== 1) return;
        if (w === 'first' || w === 'second') {
          const bA = barsA(), half = Math.ceil(bA / 2);
          if (bar >= bA) return; // mesures du pont : ne joue pas en mode first/second
          if (w === 'first' && bar >= half) return;
          if (w === 'second' && bar < half) return;
        }
      }
      const voi = H.voicing(ch, keyFor(ch), chordCenter(ch, part.reg || 0));
      const notes = voicingForAir(voi.notes, part.air || 0);
      const dm = durMul(part);
      if (part.play !== 'style') {
        if (part.play === 'block' && e.start) {
          notes.forEach((mm, k) => add(track, mm, 0, ch.beats * 2 * .95 * dm, .7, timbre, k * .008));
        } else if (part.play !== 'block') {
          // Motif rythmique de l'arpège. `dens` creuse l'arpège sous 0,5 (silences tirés par la graine).
          const pat = part.pattern || 'straight', len8 = Math.round(ch.beats * 2);
          const strikes = arpStrikes(pat, e.k, len8);
          const skipProb = Math.max(0, .5 - (part.dens ?? .5)) * 1.5;
          strikes.forEach((st, si) => {
            if (H.rand(part.seed, q, 70 + si) < skipProb) return;
            const room = len8 - e.k - st.off;
            const dur = Math.min(st.dur * 1.4 * dm, room * .97);
            const n = pat === 'alberti' ? albertiNote(voi, st.j) : arpNote(voi, st.j, q, part);
            add(track, n, sw + st.off, dur, .7, timbre);
          });
        }
        return;
      }
      // Mode style (comp) : lit le motif P.c, applique densité et variation propres à la partie.
      let c2 = P.c[cp] || (e.start && !P.offbeat ? [.7, 1.5] : null);
      if (part.dens < .33) {
        c2 = P.offbeat ? c2 : e.start || pos === 0 ? [.7, Math.min(ch.beats * 2 - e.k, m.L - pos) * .95] : null;
      } else {
        if (part.dens > .66 && !c2) c2 = [.4, .8];
        const r2 = H.rand(part.seed, q, 61);
        if (c2 && !e.start && r2 < part.vari * .3) c2 = null;
        else if (!c2 && r2 < part.vari * .25) c2 = [.45, .8];
        if (part.vari >= .95) {
          const barL = Math.floor(q / m.L), posL = q % m.L;
          // Deux positions déterministes par mesure : un skip et un ajout, dépendants de `bar` pour changer à chaque mesure.
          if (!e.start && posL === ((barL * 3 + 1) % m.L)) c2 = null;
          if (!e.start && posL === ((barL * 5 + 3) % m.L)) c2 = [.6, .7];
        }
      }
      if (c2) notes.forEach((mm, k) => add(track, mm, sw, c2[1] * dm, c2[0], timbre, k * .006));
    }

    emitChordPart(C, 'chords', chordTimbre());
    emitChordPart(D2, 'double', D2.timbre && D2.timbre !== 'auto' ? D2.timbre : chordTimbre());

    // Basse du motif `style` : uniquement rattachée aux accords 1 (une seule ligne de basse).
    if (C.play === 'style') {
      let b = e.start ? ['r', .95, (P.b[cp] || [0, 0, 1.5])[2]] : P.b[cp];
      if (C.dens < .33 && !e.start && pos !== m.split) b = null;
      if (b && B.on && !bassWritten()) {
        const d = b[2] * bassDurScale();
        const bNote = v.bass + (b[0] === '5' ? v.fifth : b[0] === '3' ? v.third : b[0] === '8' ? 12 : 0);
        add('bass', bassAnchor(bNote + 12 * (ch.oct || 0)), sw, d, b[1], 'bass');
      }
    } else if (e.start && B.on && !bassWritten()) {
      add('bass', bassAnchor(v.bass + 12 * (ch.oct || 0)), 0, Math.min(ch.beats, 4) * 2 * .95, .9, 'bass');
    }
    return inBreakBeat ? ev.filter(x => x.track !== 'drums' && x.track !== 'bass') : ev;
  }

  const Player = (() => {
    let ctx, out, noiseBuf, timer = null, step = 0, nextT = 0;
    const bus = {};

    function init() {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const comp = ctx.createDynamicsCompressor();
        out = ctx.createGain();
        out.gain.value = .75;
        out.connect(comp);
        comp.connect(ctx.destination);
        for (const id of PART_IDS) {
          bus[id] = ctx.createGain();
          bus[id].connect(out);
        }
        volumes();
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
    }

    // 80 % = niveau nominal ; la courbe est quadratique pour que le bas du curseur reste utilisable
    function volumes() {
      if (ctx) for (const id of PART_IDS) bus[id].gain.value = Math.pow(S.parts[id].vol / .8, 2);
    }

    // Dernière fréquence jouée par piste (pour le glide mélodique).
    const lastF = {};
    function note(midi, t, dur, vel, timbre, part) {
      const T = TIMBRES[timbre], g = ctx.createGain(), f = ctx.createBiquadFilter();
      const peak = vel * .2, end = t + dur + T.r * 2;
      f.type = 'lowpass';
      f.frequency.value = T.cut * (timbre === 'bass' ? 1 : .5 + S.bright);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(peak, t + T.a);
      g.gain.setTargetAtTime(peak * T.s, t + T.a, T.d / 3);
      g.gain.setTargetAtTime(0, t + dur, T.r / 3);
      const base = 440 * Math.pow(2, (midi - 69) / 12);
      const glide = (part === 'mel' && S.parts.mel.glide > 0) ? S.parts.mel.glide : 0;
      const prev = lastF[part];
      const glideT = Math.min(dur * .5, .05 + glide * .25);
      for (const [type, semi, lvl] of T.oscs) {
        const o = ctx.createOscillator(), og = ctx.createGain();
        o.type = type;
        const target = base * Math.pow(2, semi / 12);
        if (glide > 0 && prev && Math.abs(prev - base) > .01) {
          o.frequency.setValueAtTime(prev * Math.pow(2, semi / 12), t);
          o.frequency.exponentialRampToValueAtTime(target, t + glideT);
        } else {
          o.frequency.value = target;
        }
        og.gain.value = lvl;
        o.connect(og); og.connect(f);
        o.start(t); o.stop(end);
      }
      f.connect(g); g.connect(bus[part] || out);
      lastF[part] = base;
    }

    function env(t, peak, a, d) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
      g.connect(bus.drums);
      return g;
    }
    function noiseHit(t, peak, a, d, type, freq, q) {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
      src.buffer = noiseBuf;
      src.loop = true;
      f.type = type;
      f.frequency.value = freq;
      if (q) f.Q.value = q;
      src.connect(f); f.connect(env(t, peak, a, d));
      src.start(t, Math.random() * .5);
      src.stop(t + a + d + .05);
    }
    function toneHit(t, peak, d, type, f0, f1) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + d * .6);
      o.connect(env(t, peak, .002, d));
      o.start(t); o.stop(t + d + .05);
    }

    function drum(inst, t, v) {
      const K = kit().kick;
      if (inst === 'k') toneHit(t, .8 * v, K[2], 'sine', K[0], K[1]);
      else if (inst === 's') { noiseHit(t, .42 * v, .002, .17, 'bandpass', 2400, .6); toneHit(t, .3 * v, .09, 'triangle', 200, 140); }
      else if (inst === 'r') { toneHit(t, .3 * v, .035, 'triangle', 1650, 1500); noiseHit(t, .15 * v, .001, .02, 'bandpass', 2800, 2); }
      else if (inst === 'h') noiseHit(t, .16 * v, .001, .045, 'highpass', 7500);
      else if (inst === 'o') noiseHit(t, .15 * v, .002, .3, 'highpass', 6500);
      else if (inst === 'd') { noiseHit(t, .09 * v, .002, .5, 'highpass', 5500); toneHit(t, .035 * v, .3, 'triangle', 4300); }
      else if (inst === 'b') noiseHit(t, .1 * v, .035, .2, 'bandpass', 2600, .5);
      else if (inst === 'c') [0, .011, .022].forEach(dt => noiseHit(t + dt, .3 * v, .001, dt === .022 ? .16 : .02, 'bandpass', 1300, .9));
      else if (inst === 'a') noiseHit(t, .09 * v, .012, .05, 'highpass', 5500);
    }

    function chord(ch) {
      init();
      const v = H.voicing(ch, keyFor(ch), chordCenter(ch, S.parts.chords.reg)), t = ctx.currentTime + .03;
      if (S.parts.bass.on) note(bassAnchor(v.bass + 12 * (ch.oct || 0)), t, 1.3, .9, 'bass', 'bass');
      if (isArp()) arpCycle(v).slice(0, 8).forEach((n, i) => note(n, t + i * .11, .5, .7, 'keys', 'chords'));
      else v.notes.forEach((n, i) => note(n, t + i * .018, 1.3, .7, 'keys', 'chords'));
    }

    function schedule(n, t0) {
      const tl = timeline();
      if (!tl.length) return;
      const q = n % tl.length, sd = 30 / S.tempo;
      if (tl[q].start) setTimeout(() => { if (timer) mark(tl[q].i); }, Math.max(0, (t0 - ctx.currentTime) * 1000));
      for (const ev of stepEvents(q, tl)) {
        const t = t0 + ev.off * sd + (ev.strum || 0);
        if (ev.track === 'drums') drum(ev.inst, t, ev.vel);
        else note(ev.m, t, ev.dur * sd, ev.vel, ev.timbre, ev.track);
      }
    }

    function tick() {
      while (nextT < ctx.currentTime + .12) {
        schedule(step, nextT);
        step++;
        nextT += 30 / S.tempo;
      }
    }

    function mark(i) {
      playingIdx = i;
      // Requête par la classe `.playing` plutôt qu'une référence cachée : survit à un re-render de la grille.
      document.querySelector('#grid .card.playing')?.classList.remove('playing');
      if (i >= 0) document.querySelector(`#grid .card[data-i="${i}"]`)?.classList.add('playing');
      document.querySelector('#disc .node.playing')?.classList.remove('playing');
      const node = i >= 0 && S.chords[i] ? discNode(S.chords[i]) : null;
      if (node) document.querySelector(`#disc .node[data-node="${node}"]`)?.classList.add('playing');
      markMap(i);
      markScore(i);
    }

    let playStartT = 0;
    function start() {
      init();
      step = 0;
      const sd = 30 / S.tempo, base = ctx.currentTime + .08;
      if (S.countIn) {
        // Un clic par temps sur une mesure (`a` = clave ; premier temps plus fort).
        const L = meter().L;
        for (let e = 0; e < L; e += 2) drum('a', base + e * sd, e === 0 ? 1 : .55);
        nextT = base + L * sd;
      } else nextT = base;
      playStartT = nextT;
      timer = setInterval(tick, 25);
      tick();
      $('#play').textContent = t('transport.stop');
      if (S.view === 'score') startScoreScroll();
    }
    function stop() {
      clearInterval(timer);
      timer = null;
      mark(-1);
      $('#play').textContent = t('transport.play');
      stopScoreScroll();
    }
    function pos() {
      if (!timer) return null;
      return (ctx.currentTime - playStartT) * S.tempo / 30;
    }

    return { chord, volumes, toggle: () => (timer ? stop() : start()), playing: () => !!timer, pos };
  })();

  // ---------- Export ----------

  function gridText() {
    const line = list => {
      const L = meter().L;
      let out = '|', e8 = 0; // en croches
      list.forEach((ch, j) => {
        out += ' ' + pretty(info(ch).name) + (ch.beats * 2 === 2 * L ? ' | %' : '');
        e8 += ch.beats * 2;
        if (e8 % L === 0) out += e8 % (4 * L) === 0 && j < list.length - 1 ? ' |\n|' : ' |';
      });
      return out;
    };
    const B = S.chords.filter(c => c.sec === 'B');
    let out = `${keyName(key())} — ${H.STYLES[S.style].label} — ${S.meter} — ${S.tempo} bpm\n` + line(gridChords());
    if (B.length) out += `\n${t('grid.bridge', keyName(keyFor(B[0])), t('bridge.form.' + (S.bridge.form === 'AABA' ? 'aaba' : 'ab') + '.short'))}\n` + line(B);
    return out;
  }

  function vlq(n) {
    const b = [n & 0x7f];
    while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80);
    return b;
  }
  const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const ascii = s => Array.from(s.replace(/°/g, 'dim').normalize('NFD').replace(/[\u0300-\u036f]/g, '')).map(c => (c.charCodeAt(0) < 128 ? c.charCodeAt(0) : 63));
  const meta = (type, bytes) => [0xff, type].concat(vlq(bytes.length), bytes);

  function midiTrack(events) { // [tick, ordre, octets]
    events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let data = [], last = 0;
    for (const [tick, , bytes] of events) { data = data.concat(vlq(tick - last), bytes); last = tick; }
    data = data.concat([0, 0xff, 0x2f, 0]);
    return [0x4d, 0x54, 0x72, 0x6b].concat(u32(data.length), data);
  }

  // L'export rejoue la boucle croche par croche avec stepEvents : le fichier contient exactement ce qu'on entend
  // (motif d'accompagnement, arpèges, basse, mélodie, batterie, swing), une piste par partie activée.
  const GM_PROGRAM = { keys: 4, guitar: 27, pad: 89, dist: 29, synth: 81, strings: 48, pluck: 24, organ: 21, brass: 61 }; // piano électrique, guitare claire, pad, guitare saturée, lead, cordes, guitare nylon, accordéon, cuivres
  // Les noms de pistes MIDI suivent la langue au moment de l'export.
  const midiParts = () => [
    { track: 'chords', name: t('midi.chords'), chan: 0 },
    { track: 'double', name: 'Double', chan: 3 },
    { track: 'bass', name: t('midi.bass'), chan: 1, program: 33 },
    { track: 'mel', name: t('midi.mel'), chan: 2, program: 80 },
    { track: 'drums', name: t('midi.drums'), chan: 9 },
  ];

  // BPM qui divisent exactement 60 000 000 : µs/noire entier, donc pas de dérive à l'import
  // (évite notamment l'automation de tempo qu'Ableton Live pose quand le fichier et le projet divergent).
  const CLEAN_BPMS = [50, 60, 64, 75, 80, 96, 100, 120, 125, 150, 160, 192, 200];
  const snapTempo = bpm => CLEAN_BPMS.reduce((a, b) => Math.abs(b - bpm) < Math.abs(a - bpm) ? b : a);

  function buildMidi() {
    const bpm = snapTempo(S.tempo);
    const PPQ = 480, us = 60e6 / bpm, tl = timeline(), end = tl.length * PPQ / 2;
    // MIDI exige un dénominateur puissance de 2 ; 3 → 2, 12 → 8 (plus proche musicalement, même feel).
    const midiDen = { 3: 2, 12: 8 }[meter().den] || meter().den;
    const cond = [[0, 0, meta(0x03, ascii('Harmonie'))], [0, 0, meta(0x51, [(us >> 16) & 255, (us >> 8) & 255, us & 255])], [0, 0, meta(0x58, [meter().num, Math.log2(midiDen), midiDen === 8 ? 12 : 24, 8])]];
    let tick = 0;
    for (const i of playOrder()) { const ch = S.chords[i]; cond.push([tick, 0, meta(0x06, ascii(info(ch).name))]); tick += ch.beats * PPQ; }

    const notes = { chords: [], double: [], bass: [], mel: [], drums: [] };
    for (let q = 0; q < tl.length; q++) for (const ev of stepEvents(q, tl)) {
      const on = Math.round((q + ev.off) * PPQ / 2);
      if (ev.track === 'drums') notes.drums.push({ on, off: on + 60, m: GM_DRUM[ev.inst], vel: ev.inst === 'b' ? 45 : Math.min(127, Math.round(40 + ev.vel * 70)) });
      else notes[ev.track].push({ on, off: on + Math.max(30, Math.round(ev.dur * PPQ / 2)), m: ev.m, vel: Math.min(127, Math.round(ev.vel * 110)) });
    }

    const tracks = [cond], summary = [];
    for (const part of midiParts()) {
      const list = notes[part.track].sort((a, b) => a.on - b.on);
      if (!list.length) continue;
      // une note rejouée coupe la précédente de même hauteur ; rien ne dépasse la fin de la boucle
      const last = {};
      for (const n of list) {
        if (last[n.m] && last[n.m].off > n.on) last[n.m].off = n.on;
        last[n.m] = n;
        n.off = Math.min(n.off, end);
      }
      const program = part.program != null ? part.program
        : part.track === 'chords' ? GM_PROGRAM[chordTimbre()]
        : part.track === 'double' ? GM_PROGRAM[S.parts.double.timbre] : null;
      const evs = [[0, 0, meta(0x03, ascii(part.name))]];
      if (program != null) evs.push([0, 0, [0xc0 | part.chan, program]]);
      evs.push([0, 0, [0xb0 | part.chan, 7, Math.min(127, Math.round(100 * S.parts[part.track].vol / .8))]]); // volume de piste
      for (const n of list) if (n.off > n.on) evs.push([n.on, 1, [0x90 | part.chan, n.m, n.vel]], [n.off, 0, [0x80 | part.chan, n.m, 0]]);
      tracks.push(evs);
      summary.push(`${part.name} ${list.length}`);
    }
    const bytes = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, PPQ >> 8, PPQ & 255].concat(...tracks.map(midiTrack));
    return { bytes, summary, bpm };
  }

  function exportMidi() {
    const { bytes, summary, bpm } = buildMidi();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'audio/midi' }));
    a.download = `harmonie-${S.style}-${S.tonic.replace('#', 's')}${S.minor ? 'm' : ''}-${bpm}bpm.mid`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const note = bpm !== S.tempo ? ` · ${S.tempo} → ${bpm} bpm` : '';
    toast(t('toast.midiSummary', summary.join(' · ')) + note);
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast.h);
    toast.h = setTimeout(() => t.classList.remove('on'), 1600);
  }

  // ---------- Événements ----------

  function setStyle(v) {
    if (!v || v === S.style) return;
    pushUndo();
    S.style = v;
    S.meter = H.STYLES[v].meter || '4/4'; // chaque style part de sa mesure naturelle
    S.tempo = moodTempo();
    if (H.STYLES[v].form === 'blues') S.parts.chords.bars = 12; // pour obtenir la grille de blues
    S.chords = [];
    generate();
  }
  $('#style').addEventListener('click', e => setStyle(e.target.dataset.v));
  // Choisir une famille passe à son premier style.
  $('#family').addEventListener('click', e => {
    const f = e.target.dataset.v;
    if (f && f !== H.STYLES[S.style].family) setStyle(Object.keys(H.STYLES).find(k => H.STYLES[k].family === f));
  });
  $('#mode').addEventListener('click', e => {
    const v = e.target.dataset.v;
    if (v == null || (v === '1') === S.minor) return;
    pushUndo();
    const pc = key().pc;
    S.minor = v === '1';
    S.tonic = H.TONICS[S.minor ? 'minor' : 'major'].find(t => H.makeKey(t).pc === pc);
    S.chords = [];
    generate();
  });
  $('#tonic').addEventListener('change', e => { pushUndo(); S.tonic = e.target.value; changed(true); });
  $('#meterOwn').addEventListener('change', e => { S.meterOwn = e.target.checked; save(); });
  $('#meter').addEventListener('change', e => {
    pushUndo();
    S.meter = e.target.value;
    S.chords = [];
    generate();
    toast(t('toast.meterNew', S.meter));
  });
  $('#tempo').addEventListener('change', e => { S.tempo = Math.max(50, Math.min(220, +e.target.value || 120)); changed(true); });
  $('#mood').addEventListener('change', e => {
    pushUndo();
    applyMood(e.target.value);
    Player.volumes();
    S.chords = [];
    generate();
    toast(t('toast.moodApplied', t('mood.' + S.mood)));
  });
  $('#bright').addEventListener('input', e => { S.bright = e.target.value / 100; save(); });
  $('#bridgeType').addEventListener('change', e => { S.bridge.type = e.target.value; regenBridge(); });
  $('#bridgeBars').addEventListener('change', e => { S.bridge.bars = +e.target.value; regenBridge(); });
  $('#bridgeForm').addEventListener('change', e => { pushUndo(); S.bridge.form = e.target.value; changed(true); });
  $('#bridgeNew').addEventListener('click', regenBridge);
  $('#play').addEventListener('click', Player.toggle);
  $('#regenAll').addEventListener('click', regenAll);
  $('#undo').addEventListener('click', undo);
  $('#midi').addEventListener('click', exportMidi);

  // Presets : export/import XML sur le disque. Trois sections — général, instruments, grille.
  // Les textes générés (noms d'accords, explications, nom du morceau) ne sont pas sauvegardés,
  // ils sont recalculés au chargement par le moteur.
  const GENERAL_KEYS = ['tonic', 'minor', 'style', 'tempo', 'mood', 'meter', 'meterOwn', 'bright'];
  function presetToJson() {
    const gen = GENERAL_KEYS.reduce((o, k) => (S[k] !== undefined ? (o[k] = S[k], o) : o), {});
    return JSON.stringify({
      format: 'harmonie-preset',
      version: 1,
      general: gen,
      bridge: S.bridge || null,
      instruments: S.parts || {},
      grid: S.chords || [],
    }, null, 2);
  }
  function jsonToPreset(txt) {
    const d = JSON.parse(txt);
    if (d.format !== 'harmonie-preset') throw new Error('unexpected');
    const out = Object.assign({}, d.general || {});
    if (d.bridge) out.bridge = d.bridge;
    if (d.instruments) out.parts = d.instruments;
    out.chords = Array.isArray(d.grid) ? d.grid : [];
    return out;
  }
  $('#presetSave').addEventListener('click', () => {
    const blob = new Blob([presetToJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    // Nom par défaut proposé dans la boîte « Enregistrer sous » du navigateur ; l'utilisateur peut renommer.
    const slug = `${S.style}-${S.tonic.replace('#', 's')}${S.minor ? 'm' : ''}-${S.tempo}bpm`;
    a.download = `harmonie-${slug.replace(/[/\\:*?"<>|]/g, '_')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(t('preset.saved', a.download));
  });
  $('#presetLoad').addEventListener('click', () => $('#presetFile').click());
  $('#presetFile').addEventListener('change', async e => {
    const file = e.target.files[0];
    e.target.value = ''; // réinitialise pour pouvoir recharger le même fichier
    if (!file) return;
    try {
      const txt = await file.text();
      const data = jsonToPreset(txt);
      pushUndo();
      Object.assign(S, data);
      sel = S.chords.length ? 0 : -1;
      changed(true);
      toast(t('preset.loaded', file.name));
    } catch (err) {
      toast(t('preset.invalid'));
    }
  });

  // Panneaux d'instruments : un seul jeu d'écouteurs, l'instrument et le réglage sont lus sur l'élément.
  const partOf = el => el.closest('.part').dataset.part;
  const togglePart = id => { S.parts[id].on = !S.parts[id].on; save(); renderParts(); renderScore(); };
  $('#parts').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.k === 'on') togglePart(partOf(b));
    else if (b.dataset.k === 'regen') regenPart(partOf(b));
  });
  $('#parts').addEventListener('input', e => { // curseurs : mise à jour en direct, sans reconstruire le panneau
    if (e.target.type !== 'range') return;
    S.parts[partOf(e.target)][e.target.dataset.k] = e.target.value / 100;
    e.target.nextElementSibling.textContent = e.target.value;
    if (e.target.dataset.k === 'vol') Player.volumes();
    save();
  });
  $('#parts').addEventListener('change', e => {
    const id = partOf(e.target), k = e.target.dataset.k;
    if (e.target.type === 'range') { if (id === 'chords' && k === 'color') renderDetail(); return; }
    pushUndo(`parts:${id}:${k}`);
    S.parts[id][k] = isNaN(+e.target.value) ? e.target.value : +e.target.value;
    if (id === 'chords' && k === 'bars') return generate();
    save();
    renderParts();
  });

  $('#view').addEventListener('click', e => {
    if (!e.target.dataset.v) return;
    S.view = e.target.dataset.v;
    save();
    renderDisc();
    renderMap();
    renderScore();
    if (S.view === 'score' && Player.playing()) startScoreScroll();
    else if (S.view !== 'score') stopScoreScroll();
  });
  $('#score').addEventListener('click', e => {
    const hit = e.target.closest('rect.hit');
    if (hit) return select(+hit.getAttribute('data-i'), true);
    const b = e.target.closest('button');
    if (!b) return;
    if (b.parentElement.id === 'instrView') { S.instrView = b.dataset.v; save(); return renderScore(); }
    if (b.parentElement.id === 'scoreSrc') { S.scoreSrc = b.dataset.v; save(); return renderScore(); }
  });
  $('#score').addEventListener('change', e => {
    if (e.target.id === 'scoreCountIn') { S.countIn = e.target.checked; save(); }
  });
  $('#clickMode').addEventListener('click', e => {
    if (!e.target.dataset.v) return;
    mapClick = e.target.dataset.v;
    syncClickMode();
    renderMap();
  });
  function syncClickMode() {
    for (const b of $('#clickMode').children) b.classList.toggle('on', b.dataset.v === mapClick);
  }
  $('#disc').addEventListener('click', e => {
    const node = e.target.closest('.node');
    if (node) select(+node.dataset.i, true);
  });
  $('#map').addEventListener('click', e => {
    const n = e.target.closest('.mnode');
    if (n) return mapNodeClick(n.dataset.id);
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'mapAll') { mapAll = !mapAll; return renderMap(); }
    if (b.parentElement.id === 'mapSec') {
      const i = S.chords.findIndex(c => secOf(c) === b.dataset.v);
      if (i >= 0) { mapPin = null; select(i, false); }
    }
  });
  // Survol : les flèches suivent l'accord pointé ; on ne redessine que si l'accord change.
  $('#map').addEventListener('mouseover', e => {
    const n = e.target.closest('.mnode'), id = n ? n.dataset.id : null;
    if (id && id !== mapFocus) { mapFocus = id; renderMap(); }
  });
  $('#map').addEventListener('mouseleave', () => { if (mapFocus) { mapFocus = null; renderMap(); } });
  $('#grid').addEventListener('click', e => {
    const card = e.target.closest('.card');
    if (card) select(+card.dataset.i, true);
  });

  $('#detail').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'listen') return Player.chord(S.chords[sel]);
    if (b.id === 'del') return removeSelected();
    if (b.parentElement.id === 'instrView') { S.instrView = b.dataset.v; save(); return renderDetail(); }
    if (b.parentElement.id === 'beats') { pushUndo(); S.chords[sel].beats = +b.dataset.v; return changed(true); }
    if (b.parentElement.id === 'oct') { pushUndo(); S.chords[sel].oct = +b.dataset.v; changed(true); if (!Player.playing()) Player.chord(S.chords[sel]); return; }
    const curOct = S.chords[sel].oct || 0;
    if (b.dataset.repl != null) {
      if (mapClick === 'listen') return Player.chord(Object.assign({}, repl[+b.dataset.repl].ch, { oct: curOct }));
      pushUndo();
      S.chords[sel] = Object.assign(repl[+b.dataset.repl].ch, { oct: curOct });
    } else if (b.dataset.next != null) {
      if (mapClick === 'listen') return Player.chord(Object.assign({}, next[+b.dataset.next].ch, { oct: curOct }));
      pushUndo();
      S.chords.splice(sel + 1, 0, Object.assign(next[+b.dataset.next].ch, { oct: curOct }));
      sel++;
    } else return;
    changed(true);
    if (!Player.playing()) Player.chord(S.chords[sel]);
  });

  function removeSelected() {
    const ch = S.chords[sel];
    if (!ch || (ch.sec !== 'B' && gridChords().length < 2)) return; // la grille garde au moins un accord
    pushUndo();
    S.chords.splice(sel, 1);
    sel = Math.min(sel, S.chords.length - 1);
    changed(true);
  }

  document.addEventListener('keydown', e => {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (document.querySelector('dialog[open]')) return; // une fenêtre (raccourcis, documentation, langues) est ouverte
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return undo(); }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); Player.toggle(); }
    else if (e.key.toLowerCase() === 'g') generate();
    else if (e.key.toLowerCase() === 'b') togglePart('drums');
    else if (e.key.toLowerCase() === 'm') togglePart('mel');
    else if (e.key.toLowerCase() === 'n') regenPart('mel');
    else if (e.key === 'ArrowRight') select(sel + 1, true);
    else if (e.key === 'ArrowLeft') select(sel - 1, true);
    else if (e.key === 'Delete' || e.key === 'Backspace') removeSelected();
  });

  window.harmonieMidi = () => buildMidi(); // pour vérifier l'export sans télécharger

  // Changement de langue : relire tout le DOM dynamique pour que les libellés suivent la langue courante.
  // Le libellé du bouton Lecture est aussi mis à jour selon l'état lecture / arrêt.
  window.addEventListener('langchange', () => {
    $('#play').textContent = Player.playing() ? t('transport.stop') : t('transport.play');
    changed(true);
  });

  // ---------- Démarrage ----------

  syncClickMode();
  if (S.chords.length) { sel = 0; changed(true); } else generate();
})();
