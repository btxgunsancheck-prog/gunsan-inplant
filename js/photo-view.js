/* 사진·첨부 파일 보기(2026-12-24): 드라이브 링크를 쓰지 않고, 로그인한 화면이 서버에서 직접 받아 보여 준다.
   화면에 들어온 사진만 여러 장씩 묶어 받고, 한 번 받은 사진은 앱을 닫거나 로그아웃할 때까지 기억한다.
   '로그인 상태 유지'를 켠 기기는 작은 사진을 기기에 보관해 다음에 바로 보여 주고, 로그아웃하면 지운다. */
const Photos = (() => {
  const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const PACK = { 480: 6, 1000: 6, 1600: 1 }; /* 큰 사진일수록 적게 묶는다 */
  const KEEP = 300, MAX = 2;                 /* 동시 요청 3개 중 1개는 늘 다른 일을 위해 비워 둔다 */
  const got = new Map();   /* '크기|ID' -> 그림 주소(blob:) */
  const asked = new Map(); /* '크기|ID' -> 받는 중인 약속 */
  const wait = { 480: [], 1000: [], 1600: [] };
  let running = 0, timer = 0, round = 0;

  const toBlob = (b64) => new Blob([UI.fromBase64(b64)], { type: b64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg' });
  function keep(key, url) {
    got.set(key, url);
    if (got.size > KEEP) { const old = got.keys().next().value; URL.revokeObjectURL(got.get(old)); got.delete(old); }
  }
  /* 기기 보관함(로그인 상태 유지일 때만) */
  const BOX = 'gi-photos', BOX_MAX = 400;
  const boxOn = () => 'caches' in window && Store.backend() === localStorage;
  const boxUrl = (key) => '/__photo/' + key.replace('|', '/');
  async function boxGet(key) {
    if (!boxOn() || key.startsWith('1600|')) return null;
    try {
      const hit = await (await caches.open(BOX)).match(boxUrl(key));
      return hit ? URL.createObjectURL(await hit.blob()) : null;
    } catch (e) { return null; }
  }
  async function boxPut(key, blob, mine) {
    if (!boxOn() || key.startsWith('1600|')) return;
    try {
      const box = await caches.open(BOX);
      if (mine !== round) return;
      await box.put(boxUrl(key), new Response(blob, { headers: { 'Content-Type': blob.type } }));
      if (mine !== round) { await caches.delete(BOX); return; }
      const keys = await box.keys();
      if (keys.length > BOX_MAX) await Promise.all(keys.slice(0, keys.length - BOX_MAX).map((k) => box.delete(k)));
    } catch (e) { /* 저장 공간이 없으면 보관하지 않는다 */ }
  }
  const boxDrop = () => { try { if ('caches' in window) caches.delete(BOX).catch(() => {}); } catch (e) { /* 무시 */ } };
  /* 서버가 준 그림(Base64)을 기억하고 주소를 돌려준다 */
  function store(id, size, b64) {
    const key = size + '|' + id, blob = toBlob(b64), url = URL.createObjectURL(blob);
    keep(key, url);
    boxPut(key, blob, round);
    return url;
  }
  function pump() {
    while (running < MAX) {
      const size = [1600, 480, 1000].find((s) => wait[s].length); /* 눌러서 크게 보는 사진이 먼저 */
      if (!size) return;
      const pack = wait[size].splice(0, PACK[size]);
      const mine = round;
      running++;
      Api.call('photoGet', { ids: pack.map((x) => x.id), size }).then((r) => {
        pack.forEach((x) => {
          const b64 = mine === round && r.photos[x.id];
          if (!b64) { x.reject(new Error('사진을 불러오지 못했습니다.')); return; }
          x.resolve(store(x.id, size, b64));
        });
      }, (e) => pack.forEach((x) => x.reject(e))).finally(() => { running--; pump(); });
    }
  }
  function get(id, size) {
    const key = size + '|' + id;
    if (got.has(key)) { const url = got.get(key); got.delete(key); got.set(key, url); return Promise.resolve(url); }
    if (asked.has(key)) return asked.get(key);
    const mine = round;
    const p = boxGet(key).then((saved) => {
      if (mine !== round) throw new Error('로그아웃했습니다.');
      if (saved) { keep(key, saved); return saved; }
      if (got.has(key)) return got.get(key); /* 그사이 글과 함께 도착한 사진 */
      return new Promise((resolve, reject) => {
        wait[size].push({ id, resolve, reject });
        clearTimeout(timer);
        timer = setTimeout(pump, size === 1600 ? 0 : 30); /* 같은 화면의 사진이 모이도록 잠깐 기다린다 */
      });
    });
    asked.set(key, p);
    const done = () => { if (asked.get(key) === p) asked.delete(key); };
    p.then(done, done);
    return p;
  }

  const load = (img) => {
    if (img.loadPhoto) { const f = img.loadPhoto; img.loadPhoto = null; img.photoJob = f(); }
    return img.photoJob;
  };
  const seer = 'IntersectionObserver' in window ? new IntersectionObserver((list) => list.forEach((x) => {
    if (x.isIntersecting) { seer.unobserve(x.target); load(x.target); }
  }), { rootMargin: '800px' }) : null;

  /* 화면에 보일 때 fetchUrl()로 사진을 받는 img. 인쇄 전에는 loadAll이 남은 사진을 모두 받는다. */
  const lazy = (img, fetchUrl) => {
    img.classList.add('photo-wait');
    img.loadPhoto = () => fetchUrl().then((url) => { img.src = url; return img.decode ? img.decode().catch(() => {}) : null; }, () => { img.classList.add('thumb-failed'); img.title = '사진을 불러오지 못했습니다'; })
      .then(() => img.classList.remove('photo-wait'));
    if (seer) seer.observe(img); else load(img);
    return img;
  };

  return {
    get, lazy, BLANK,
    /* 글·목록과 함께 온 작은 사진 */
    seed(t) { Object.keys(t.photos).forEach((id) => { if (!got.has(t.size + '|' + id)) store(id, t.size, t.photos[id]); }); },
    /* 화면에 보일 때 스스로 사진을 받는 img */
    img(id, size, attrs) {
      const key = size + '|' + id;
      const img = h('img', Object.assign({ alt: '첨부 사진' }, attrs, { src: got.get(key) || BLANK }));
      return got.has(key) ? img : lazy(img, () => get(id, size));
    },
    /* 크게 보기의 img를 바꾼다. 받는 동안은 이미 받은 작은 사진을 보여 준다. */
    show(img, id) {
      img.dataset.photo = id;
      const small = got.get('1600|' + id) || got.get('1000|' + id) || got.get('480|' + id);
      img.src = small || BLANK;
      img.parentNode.classList.toggle('loading', !got.has('1600|' + id));
      get(id, 1600).then((url) => { if (img.dataset.photo === id) { img.src = url; img.parentNode.classList.remove('loading'); } }, (e) => {
        if (img.dataset.photo !== id || !img.isConnected) return;
        img.parentNode.classList.remove('loading');
        UI.toast(e.message, true);
      });
    },
    /* 아직 안 받은 사진(인쇄에만 나오는 사진 포함)을 모두 받는다 */
    loadAll(root) { return Promise.all(Array.from(root.querySelectorAll('img.photo-wait')).map(load)); },
    clear() {
      round++;
      Object.values(wait).forEach((q) => q.splice(0).forEach((x) => x.reject(new Error('로그아웃했습니다.'))));
      got.forEach((url) => URL.revokeObjectURL(url));
      got.clear();
      asked.clear();
      boxDrop();
    }
  };
})();

Object.assign(UI, {
  thumb(id) { return Photos.img(id, 480, { class: 'thumb', onclick: () => UI.photoBox(id) }); },
  photoBox(id) {
    const img = h('img', { alt: '확대 사진' });
    const box = h('div', { class: 'lightbox', onclick: () => box.remove(), role: 'dialog', 'aria-label': '사진 크게 보기' }, img);
    document.body.append(box);
    Photos.show(img, id);
  },
  fileChip(t) {
    const f = UI.fileInfo(t);
    const label = h('span', null, f.name);
    const btn = h('button', { class: 'file-chip', type: 'button', title: f.name + ' 내려받기', onclick: async () => {
      btn.disabled = true;
      label.textContent = '받는 중';
      try {
        const first = await Api.call('fileGet', { id: f.id, part: 0 });
        let done = 1;
        const rest = await Promise.all(Array.from({ length: first.parts - 1 }, (_, i) => Api.call('fileGet', { id: f.id, part: i + 1 }).then((r) => {
          label.textContent = '받는 중 ' + Math.round(++done / first.parts * 100) + '%';
          return r;
        })));
        UI.saveBytes([first].concat(rest).map((r) => UI.fromBase64(r.data)), f.name);
      } catch (e) { UI.toast(e.message, true); }
      label.textContent = f.name;
      btn.disabled = false;
    } }, h('b', null, ((f.name.match(/\.([A-Za-z0-9]+)$/) || [])[1] || 'FILE').toUpperCase().slice(0, 5)), label);
    return btn;
  },
  /* 인쇄 버튼: 사진을 모두 받은 다음 인쇄 창을 연다 */
  async print() {
    const app = document.getElementById('app');
    if (app.querySelector('img.photo-wait')) { UI.toast('사진을 불러온 뒤 인쇄 창을 엽니다.'); await Photos.loadAll(app); }
    window.print();
  }
});

/* 브라우저 메뉴나 Ctrl+P로 인쇄하면 사진을 기다릴 수 없으므로, 덜 받은 사진이 있으면 인쇄 뒤에 알린다. */
(() => {
  let missing = false;
  window.addEventListener('beforeprint', () => { const app = document.getElementById('app'); missing = !!app.querySelector('img.photo-wait'); if (missing) Photos.loadAll(app); });
  window.addEventListener('afterprint', () => { if (missing) UI.toast('아직 받지 못한 사진이 있었습니다. 화면의 인쇄 버튼을 눌러 다시 인쇄해 주세요.', true); });
})();
