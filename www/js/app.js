(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const LANES = ['A', 'B', 'C'];
  const BATCH = 100;

  firebase.initializeApp(FIREBASE_CONFIG);
  const db = firebase.firestore();
  const col = db.collection('races');

  let races = [], cur = null, curId = null, unsubRace = null;

  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const blank = n => Array(n).fill('');
  const mkBabak = () => ({ rows: BATCH, lanes: { A: blank(BATCH), B: blank(BATCH), C: blank(BATCH) } });
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); setTimeout(() => t.classList.add('hidden'), 2200); };
  const err = e => { console.error(e); toast('Gagal: ' + (e.message || e)); };

  function show(id) {
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === id));
  }

  /* ---------- DASBOR ---------- */
  col.orderBy('createdAt', 'desc').onSnapshot(snap => {
    races = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderDash();
  }, err);

  function renderDash() {
    const box = $('#race-list');
    if (!races.length) {
      box.innerHTML = '<div class="empty">Belum ada race.<br>Tekan tombol <b>+</b> untuk membuat race baru.</div>';
      return;
    }
    box.innerHTML = races.map(r => `
      <div class="card" data-id="${r.id}">
        <h3>${esc(r.name || 'Tanpa nama')}</h3>
        <p>${esc(r.date || '-')} · ${(r.racers || []).length} peserta · ${Object.keys(r.babak || {}).length || 3} babak</p>
      </div>`).join('');
  }
  $('#race-list').addEventListener('click', e => {
    const c = e.target.closest('.card'); if (c) openRace(c.dataset.id);
  });

  /* ---------- Modal race baru ---------- */
  $('#fab').onclick = () => {
    $('#m-name').value = '';
    $('#m-date').value = new Date().toISOString().slice(0, 10);
    $('#modal').classList.remove('hidden');
    setTimeout(() => $('#m-name').focus(), 100);
  };
  $('#m-cancel').onclick = () => $('#modal').classList.add('hidden');
  $('#m-save').onclick = async () => {
    const name = $('#m-name').value.trim();
    if (!name) return toast('Isi nama race dulu');
    try {
      const ref = await col.add({
        name, date: $('#m-date').value, racers: [],
        babak: { b2: mkBabak(), b3: mkBabak(), b4: mkBabak() },
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      $('#modal').classList.add('hidden');
      openRace(ref.id);
    } catch (e) { err(e); }
  };

  /* ---------- DETAIL RACE ---------- */
  function openRace(id) {
    curId = id; cur = null; activeB = 2;
    if (unsubRace) unsubRace();
    switchTab('peserta');
    show('view-race');
    unsubRace = col.doc(id).onSnapshot(snap => {
      if (!snap.exists) return closeRace();
      cur = snap.data();
      normalize();
      render();
    }, err);
  }
  function closeRace() {
    if (unsubRace) unsubRace(); unsubRace = null; cur = curId = null;
    show('view-dash');
  }
  $('#btn-back').onclick = closeRace;
  document.addEventListener('deviceready', () => {
    document.addEventListener('backbutton', ev => {
      if (!$('#modal').classList.contains('hidden')) { $('#modal').classList.add('hidden'); return; }
      if ($('#view-race').classList.contains('active')) closeRace(); else navigator.app.exitApp();
    }, false);
  }, false);

  $('#btn-rename').onclick = async () => {
    const n = prompt('Nama race:', cur && cur.name);
    if (n && n.trim()) col.doc(curId).update({ name: n.trim() }).catch(err);
  };
  $('#btn-delete').onclick = async () => {
    if (!confirm('Hapus race ini beserta semua datanya?')) return;
    const id = curId; closeRace();
    col.doc(id).delete().catch(err);
  };

  document.querySelectorAll('.tab').forEach(t => t.onclick = () => switchTab(t.dataset.tab));
  function switchTab(name) {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    document.querySelectorAll('.tabpane').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
  }

  function render() {
    $('#race-title').textContent = cur.name || 'Race';
    renderRacers();
    renderLanes();
  }

  /* ---------- Peserta ---------- */
  function renderRacers() {
    const rs = cur.racers || [];
    $('#racer-count').textContent = rs.length + ' peserta';
    $('#racer-list').innerHTML = rs.map((r, i) => `
      <li><span class="n">${i + 1}</span><span class="name">${esc(r.name)}</span>
      <button data-id="${r.id}" aria-label="Hapus">✕</button></li>`).join('');
  }
  async function addRacer() {
    const inp = $('#inp-racer'), name = inp.value.trim();
    if (!name) return;
    inp.value = '';
    col.doc(curId).update({ racers: firebase.firestore.FieldValue.arrayUnion({ id: uid(), name }) }).catch(err);
  }
  $('#btn-add-racer').onclick = addRacer;
  $('#inp-racer').addEventListener('keydown', e => { if (e.key === 'Enter') addRacer(); });
  $('#racer-list').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const r = cur.racers.find(x => x.id === b.dataset.id);
    if (!confirm('Hapus peserta "' + r.name + '"? Posisinya di jalur juga akan dikosongkan.')) return;
    const upd = { racers: cur.racers.filter(x => x.id !== r.id) };
    Object.keys(cur.babak).forEach(k => {
      const b = cur.babak[k], lanes = {};
      LANES.forEach(L => lanes[L] = b.lanes[L].map(v => v === r.id ? '' : v));
      upd['babak.' + k] = { rows: b.rows, lanes };
    });
    col.doc(curId).update(upd).catch(err);
  });

  /* ---------- Babak ---------- */
  let activeB = 2;
  const bk = n => 'b' + n;
  const nums = () => Object.keys(cur.babak).map(k => +k.slice(1)).sort((a, b) => a - b);

  function normalize() {
    if (!cur.babak) {           // data lama: pindahkan jalur lama ke Babak 2
      cur.babak = {};
      if (cur.lanes) cur.babak.b2 = { rows: cur.rows || BATCH, lanes: cur.lanes };
    }
    [2, 3, 4].forEach(n => { if (!cur.babak[bk(n)]) cur.babak[bk(n)] = mkBabak(); });
    Object.values(cur.babak).forEach(b => LANES.forEach(L => { if (!b.lanes[L]) b.lanes[L] = blank(b.rows); }));
    if (!cur.babak[bk(activeB)]) activeB = 2;
  }
  const saveBabak = n => col.doc(curId).update({ ['babak.' + bk(n)]: cur.babak[bk(n)] }).catch(err);

  function renderBabakTabs() {
    $('#babak-tabs').innerHTML = nums().map(n =>
      `<button class="chip ${n === activeB ? 'active' : ''}" data-n="${n}">Babak ${n}</button>`).join('') +
      '<button class="chip add" data-add="1">+ Babak</button>';
  }
  $('#babak-tabs').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    if (b.dataset.add) {
      const n = Math.max(...nums()) + 1;
      cur.babak[bk(n)] = mkBabak(); activeB = n;
      saveBabak(n); renderBabakTabs(); renderLanes();
      return;
    }
    activeB = +b.dataset.n; renderBabakTabs(); renderLanes();
    $('#tab-jalur').scrollTop = 0;
  });

  function renderLanes() {
    renderBabakTabs();
    const B = cur.babak[bk(activeB)];
    const opts = '<option value="">—</option>' + (cur.racers || []).map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('');
    const ids = new Set((cur.racers || []).map(r => r.id));
    let html = '';
    for (let i = 0; i < B.rows; i++) {
      html += `<div class="lane-row"><div class="no">${i + 1}</div>`;
      LANES.forEach(L => {
        const v = B.lanes[L][i] || '';
        const ok = v && ids.has(v);
        html += `<select data-l="${L}" data-i="${i}" class="${ok ? 'filled' : ''}">${opts.replace(`value="${v}"`, `value="${v}" selected`)}</select>`;
      });
      html += '</div>';
    }
    const pane = $('#tab-jalur'), top = pane.scrollTop;
    $('#lane-rows').innerHTML = html;
    pane.scrollTop = top;
  }
  $('#lane-rows').addEventListener('change', e => {
    const s = e.target; if (s.tagName !== 'SELECT') return;
    s.classList.toggle('filled', !!s.value);
    cur.babak[bk(activeB)].lanes[s.dataset.l][+s.dataset.i] = s.value;
    saveBabak(activeB);
  });
  $('#btn-more').onclick = () => {
    const B = cur.babak[bk(activeB)];
    B.rows += BATCH; LANES.forEach(L => B.lanes[L] = B.lanes[L].concat(blank(BATCH)));
    saveBabak(activeB); renderLanes(); toast('+' + BATCH + ' baris ditambahkan');
  };
})();
