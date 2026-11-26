(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const LANES = ['A', 'B', 'C'];
  const BATCH = 100;

  firebase.initializeApp(firebaseConfig);
  const auth = firebase.auth();
  const db = firebase.firestore();
  const col = db.collection('races');
  const masterRacersCol = db.collection('racers');

  let races = [], cur = null, curId = null, unsubRace = null;
  let masterRacers = [], unsubRacers = null, unsubRaces = null;


  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const blank = n => Array(n).fill('');
  const mkBabak = () => ({ rows: BATCH, lanes: { A: blank(BATCH), B: blank(BATCH), C: blank(BATCH) } });
  const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); setTimeout(() => t.classList.add('hidden'), 2200); };
  const err = e => { console.error(e); toast('Gagal: ' + (e.message || e)); };

  function show(id) {
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === id));
  }

  /* ---------- AUTENTIKASI ---------- */
  const loginForm = $('#login-form');
  const loginError = $('#login-error');
  const loginSubmit = $('#login-submit');

  function authMessage(e) {
    const messages = {
      'auth/invalid-email': 'Format email tidak valid.',
      'auth/user-not-found': 'Akun tidak ditemukan.',
      'auth/wrong-password': 'Password yang dimasukkan salah.',
      'auth/invalid-credential': 'Email atau password salah.',
      'auth/too-many-requests': 'Terlalu banyak percobaan. Coba lagi nanti.',
      'auth/network-request-failed': 'Koneksi internet bermasalah.'
    };
    return messages[e.code] || e.message || 'Login gagal.';
  }

  loginForm.addEventListener('submit', async e => {
    e.preventDefault();
    loginError.textContent = '';
    loginSubmit.disabled = true;
    loginSubmit.textContent = 'Memeriksa...';
    try {
      const email = $('#login-email').value.trim();
      const password = $('#login-password').value;
      await auth.signInWithEmailAndPassword(email, password);
      $('#login-password').value = '';
    } catch (e) {
      loginError.textContent = authMessage(e);
    } finally {
      loginSubmit.disabled = false;
      loginSubmit.textContent = 'Masuk';
    }
  });

  $('#toggle-password').onclick = () => {
    const input = $('#login-password');
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    $('#toggle-password').textContent = visible ? 'Sembunyi' : 'Lihat';
  };

  $('#btn-logout').onclick = async () => {
    try { await auth.signOut(); toast('Berhasil keluar'); }
    catch (e) { err(e); }
  };

  auth.onAuthStateChanged(user => {
    if (user) {
      loginError.textContent = '';
      show('view-dash');
      startDataListeners();
    } else {
      if (unsubRace) { unsubRace(); unsubRace = null; }
      if (unsubRacers) { unsubRacers(); unsubRacers = null; }
      if (unsubRaces) { unsubRaces(); unsubRaces = null; }
      races = []; masterRacers = []; cur = curId = null;
      show('view-login');
    }
  });

  function startDataListeners() {
    if (!unsubRaces) {
      unsubRaces = col.orderBy('createdAt', 'desc').onSnapshot(snap => {
        races = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderDash();
      }, err);
    }
    if (!unsubRacers) {
      unsubRacers = masterRacersCol.onSnapshot(snap => {
        masterRacers = snap.docs.map(d => {
          const data = d.data();
          return { id: d.id, name: data.name || data.nama || data.displayName || '' };
        }).filter(r => r.name);
        renderMasterRacers();
      }, e => {
        console.error(e);
        $('#select-racer').innerHTML = '<option value="">Gagal memuat racer</option>';
        toast('Gagal mengambil data racer dari Firestore');
      });
    }
  }

  function renderMasterRacers() {
    const select = $('#select-racer');
    const previous = select.value;
    if (!masterRacers.length) {
      select.innerHTML = '<option value="">Belum ada racer terdaftar</option>';
      return;
    }
    select.innerHTML = '<option value="">Pilih nama racer...</option>' +
      masterRacers.map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('');
    if (masterRacers.some(r => r.id === previous)) select.value = previous;
  }

  /* ---------- DASBOR ---------- */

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
    if (!auth.currentUser) return show('view-login');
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
  async function addSelectedRacer() {
    if (!curId || !cur) return;
    const id = $('#select-racer').value;
    const racer = masterRacers.find(r => r.id === id);
    if (!racer) return toast('Pilih racer terlebih dahulu');
    if ((cur.racers || []).some(r => r.masterId === racer.id || r.name.toLowerCase() === racer.name.toLowerCase())) {
      return toast('Racer sudah ada di race ini');
    }
    try {
      await col.doc(curId).update({
        racers: firebase.firestore.FieldValue.arrayUnion({
          id: uid(), masterId: racer.id, name: racer.name
        })
      });
      $('#select-racer').value = '';
    } catch (e) { err(e); }
  }
  $('#btn-add-selected').onclick = addSelectedRacer;

  async function addRacer() {
    const inp = $('#inp-racer'), name = inp.value.trim();
    if (!name || !curId) return;
    if ((cur.racers || []).some(r => r.name.toLowerCase() === name.toLowerCase())) {
      return toast('Nama peserta sudah ada');
    }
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
