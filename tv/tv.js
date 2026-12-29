/* 현장 모니터 전용 화면(2026-12-29). 소개 영상 → 우수개선 최신 8건(전·후 사진) → 안전·디지털 관리를 계속 반복한다.
   - 게스트 입장으로 우수개선만 받는다. 확인표는 이 화면 안에만 두어 같은 PC의 직원 로그인과 섞이지 않는다.
   - 담당자 이름과 금액은 화면에 넣지 않는다(고객사도 본다).
   - 영상과 사진은 받아서 메모리에 두므로 인터넷이 잠깐 끊겨도 계속 재생된다.
   - 키보드: 오른쪽/왼쪽 화살표는 다음/이전 화면, F는 전체 화면. */
(() => {
  const CASES = 8, CASE_MS = 11000, HOW_MS = 10000, VISIT_MS = 12000, REFRESH_MS = 3600000, RETRY_MS = 60000;
  const VIDEO = 'intro-60.mp4?v=1';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  /* ---------- 화면 크기와 시계 ---------- */
  function fit() {
    const s = Math.min(innerWidth / 1920, innerHeight / 1080);
    $('stage').style.transform = 'scale(' + s + ') translate(-50%, -50%)';
  }
  addEventListener('resize', fit);
  fit();
  function tick() {
    const d = new Date(), two = (n) => String(n).padStart(2, '0');
    $('clock').textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + '일월화수목금토'[d.getDay()] + ') ' + two(d.getHours()) + ':' + two(d.getMinutes());
  }
  setInterval(tick, 5000);
  tick();

  /* ---------- 서버 ---------- */
  let token = null;
  async function post(action, payload) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 120000);
    try {
      const res = await fetch(window.APP_CONFIG.API_URL, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: stop.signal,
        body: JSON.stringify({ action, token, reqId: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10), payload })
      });
      return await res.json();
    } finally { clearTimeout(timer); }
  }
  async function enter() {
    token = null;
    const r = await post('guestLogin', {});
    if (!r.ok) throw new Error(r.message);
    token = r.data.token;
  }
  async function call(action, payload) {
    if (!token) await enter();
    let r = await post(action, payload);
    if (!r.ok && r.code === 'AUTH_EXPIRED') { await enter(); r = await post(action, payload); }
    if (!r.ok) throw Object.assign(new Error(r.message), { code: r.code });
    return r.data;
  }

  /* ---------- 우수개선 최신 8건 ---------- */
  const photos = new Map(); /* 사진 ID → 화면에 바로 쓸 수 있게 풀어 둔 그림 주소 */
  let cases = [];
  /* 이 화면에서만 바로잡는 사진(원본은 그대로). turn: 시계 방향 각도, pos: 칸을 채울 때 보여 줄 쪽 */
  const TWEAK = {
    '1cfSXhYPt-jcquhSepdDUAiHITenqsge2': { pos: 'bottom' }, /* 안전펜스 개선 후: 아래쪽 볼라드가 보이게 */
    '1KJoz_7X1JuJn-5O2Ix3xgbPyrfOvo6TT': { turn: 180 }, /* MCV 대차 개선 전 */
    '1K5FKBkEa52O7-YOOTQ19VPjdfU5M5RLL': { turn: 90 } /* 장비 점검일지 개선 전 */
  };
  function turned(img, deg) {
    const c = document.createElement('canvas'), side = deg % 180 !== 0, g = c.getContext('2d');
    c.width = side ? img.naturalHeight : img.naturalWidth;
    c.height = side ? img.naturalWidth : img.naturalHeight;
    g.translate(c.width / 2, c.height / 2);
    g.rotate(deg * Math.PI / 180);
    g.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    return c.toDataURL('image/jpeg', 0.92);
  }
  const oneLine = (s) => String(s || '').replace(/\s*\n\s*-?\s*/g, ' ').replace(/\s+/g, ' ').trim();

  /* 문제점은 '- '로 나눈 줄만 줄을 바꾸고, 문장 중간의 줄바꿈은 잇는다 */
  const lines = (s) => String(s || '').split(/\n\s*-\s*/).map(oneLine).filter(Boolean).join('\n');

  async function yearCases(year) {
    const d = await call('bestList', { year: String(year) });
    return d.items.filter((x) => x.detail.best === 'Y' && x.issuePhotos[0] && x.counterPhotos[0]);
  }
  async function fetchPhoto(id) {
    if (photos.has(id)) return true;
    const b64 = (await call('photoGet', { ids: [id], size: 1600 })).photos[id];
    if (!b64) return false;
    const src = 'data:' + (b64.startsWith('iVBOR') ? 'image/png' : b64.startsWith('UklGR') ? 'image/webp' : 'image/jpeg') + ';base64,' + b64;
    const img = new Image();
    img.src = src;
    try { await img.decode(); } catch (e) { return false; }
    const fix = TWEAK[id];
    photos.set(id, fix && fix.turn ? turned(img, fix.turn) : src);
    return true;
  }
  async function loadCases() {
    const year = new Date().getFullYear();
    let list = [], failed = 0;
    /* 새해에는 올해 파일이 아직 없거나 건수가 모자라므로 작년 것으로 채운다 */
    try { list = await yearCases(year); } catch (e) { if (e.code === undefined) throw e; failed++; }
    if (list.length < CASES) try { list = list.concat(await yearCases(year - 1)); } catch (e) { if (e.code === undefined || failed) throw e; }
    list.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : Number(b.id.split('-')[1]) - Number(a.id.split('-')[1])));
    const next = [];
    for (const x of list) {
      if (next.length >= CASES) break;
      const ok = await Promise.all([fetchPhoto(x.issuePhotos[0]), fetchPhoto(x.counterPhotos[0])]);
      if (ok[0] && ok[1]) next.push(x);
    }
    cases = next;
    const used = new Set(next.flatMap((x) => [x.issuePhotos[0], x.counterPhotos[0]]));
    [...photos.keys()].forEach((id) => { if (!used.has(id)) photos.delete(id); });
  }
  async function keepFresh() {
    let wait = REFRESH_MS;
    try { await loadCases(); if (at <= 0) list = round(); /* 소개 영상이 도는 동안 도착하면 이번 바퀴부터 넣는다 */ } catch (e) { console.warn('우수개선 받기 실패, 1분 뒤 다시 시도:', e.message); wait = RETRY_MS; }
    setTimeout(keepFresh, wait);
  }

  function caseSlide(x, i, n) {
    const d = x.detail, title = oneLine(d.counter);
    const s = el('section', 'scene case'), head = el('div', 'head'), meta = el('div', 'meta');
    meta.append(el('span', 'tag', '현장 우수개선'), el('span', '', x.date.slice(0, 7).replace('-', '. ') + (d.process ? '  |  ' + oneLine(d.process) : '')), el('span', 'count', (i + 1) + ' / ' + n));
    head.append(meta, el('h1', title.length > 32 ? 'long' : '', title));
    const side = (cls, name, id, cap) => {
      const box = el('div', cls), shot = el('div', 'shot');
      ['blur', 'main'].forEach((c) => { const img = el('img', c); img.src = photos.get(id); img.alt = ''; shot.append(img); });
      /* 가로 사진은 칸을 꽉 채우고(위아래가 조금 잘림), 세로 사진은 전체가 보이게 둔다 */
      const main = shot.lastChild, fill = () => main.classList.toggle('fill', main.naturalWidth / main.naturalHeight > 1.2);
      if (TWEAK[id] && TWEAK[id].pos) main.style.objectPosition = TWEAK[id].pos;
      if (main.complete && main.naturalWidth) fill(); else main.onload = fill;
      shot.append(el('b', '', name));
      box.append(shot, el('p', 'cap', cap));
      return box;
    };
    const pair = el('div', 'pair');
    pair.append(side('before', '개선 전', x.issuePhotos[0], lines(d.issue)), side('after', '개선 후', x.counterPhotos[0], lines(d.qual) || title));
    s.append(head, pair);
    return s;
  }

  /* ---------- 안전·디지털 관리 ---------- */
  const ICON = {
    qr: '<path d="M5 5h12v12H5zM31 5h12v12H31zM5 31h12v12H5zM10 10h2v2h-2zM36 10h2v2h-2zM10 36h2v2h-2zM24 5v10M24 21h6M24 28v4M31 31h5v5M43 31v5M31 43h5M43 42v1M5 24h12"/>',
    phone: '<rect x="13" y="3" width="22" height="42" rx="3"/><path d="M21 39h6M18 21l4 4 8-9"/>',
    screen: '<path d="M4 7h40v27H4zM17 43h14M24 34v9M12 26l7-7 6 5 10-11"/>',
    walk: '<path d="M8 6h26v36H8zM15 16l3 3 5-6M15 29l3 3 5-6M28 17h1M28 30h1M39 14v28"/>',
    camera: '<path d="M4 14h10l4-6h12l4 6h10v26H4z"/><circle cx="24" cy="26" r="8"/>',
    fix: '<path d="M42 12l-7 7-6-6 7-7a11 11 0 0 0-14 14L6 36l6 6 16-16a11 11 0 0 0 14-14z"/>',
    sign: '<path d="M8 4h22l10 10v30H8zM30 4v10h10M15 35c4-9 6-9 6-3s3 2 5-1 3 3 8 1M15 20h12"/>',
    book: '<path d="M24 11C18 6 10 6 4 8v31c6-2 14-2 20 3 6-5 14-5 20-3V8c-6-2-14-2-20 3zM24 11v31"/>',
    bell: '<path d="M10 35V21a14 14 0 0 1 28 0v14l4 4H6zM20 44h8"/>',
    folder: '<path d="M4 9h15l5 6h20v25H4zM14 27h20"/>'
  };
  const HOW = [
    { tag: '장비 안전', title: '운반장비 점검, QR로 찍고 바로 기록', lead: '종이 점검일지 대신 휴대폰으로 점검하고 웹에서 관리합니다.',
      steps: [['qr', 'QR 스캔', '장비에 붙은 QR을 휴대폰으로 찍습니다'], ['phone', '항목 점검', '점검 결과를 현장에서 바로 입력합니다'], ['screen', '실시간 확인', '점검 누락을 관리자가 웹에서 확인합니다']] },
    { tag: '현장 안전', title: '근무일마다 돌아가며 SOT 안전점검', lead: '찾은 위험요소는 개선이 끝날 때까지 진도를 관리합니다.',
      steps: [['walk', '현장 점검', '현장관리자가 순번대로 점검합니다'], ['camera', '사진 등록', '위험요소를 사진과 함께 남깁니다'], ['fix', '개선 관리', '조치 진행 상황을 확인합니다'], ['sign', '월 결재', '한 달 결과를 관리자가 결재합니다']] },
    { tag: '정보 공유', title: '필요한 정보는 휴대폰에서 바로', lead: '팀 사이트에서 표준과 소식을 함께 봅니다.',
      steps: [['book', '작업표준서', '공정별 표준을 현장에서 확인합니다'], ['bell', '공지·알림', '중요한 소식을 휴대폰 알림으로 받습니다'], ['folder', '안전·교육 자료', '자료실에서 언제든 다시 봅니다']] }
  ];
  function howSlide(x) {
    const s = el('section', 'scene how'), ul = el('ol', 'steps');
    x.steps.forEach(([icon, name, text]) => {
      const li = el('li');
      li.innerHTML = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">' + ICON[icon] + '</svg>';
      li.append(el('strong', '', name), el('span', '', text));
      ul.append(li);
    });
    s.append(el('span', 'tag', x.tag), el('h1', '', x.title), el('p', 'lead', x.lead), ul);
    return s;
  }
  function visitSlide() {
    const s = el('section', 'scene visit'), h1 = el('h1'), dl = el('dl'), qr = el('div', 'qr'), img = el('img');
    h1.append('군산 사내물류팀', el('br'), '사이트에서 만나요');
    [['직원', '사번으로 로그인해 실적과 개선을 올려 주세요'], ['방문 고객', '게스트로 둘러보기에서 우수개선을 볼 수 있습니다']].forEach(([a, b]) => dl.append(el('dt', '', a), el('dd', '', b)));
    img.src = 'site-qr.svg'; img.alt = '';
    qr.append(img, el('p', '', 'gunsan-inplant.btriple.com'));
    s.append(el('span', 'tag', '팀 사이트'), h1, dl, qr);
    return s;
  }

  /* ---------- 소개 영상: 통째로 받아 두고 반복한다 ---------- */
  const video = $('video');
  async function loadVideo() {
    try {
      const res = await fetch(VIDEO);
      if (!res.ok) throw new Error(String(res.status));
      video.src = URL.createObjectURL(await res.blob());
    } catch (e) { setTimeout(loadVideo, RETRY_MS); }
  }

  /* ---------- 순서대로 재생 ---------- */
  let list = [], at = -1, timer = 0, shown = null;
  const started = Date.now();
  let firstVer = null;

  function round() {
    const out = [];
    if (video.src) out.push({ video: true });
    cases.forEach((x, i) => out.push({ make: () => caseSlide(x, i, cases.length), ms: CASE_MS }));
    HOW.forEach((x) => out.push({ make: () => howSlide(x), ms: HOW_MS }));
    out.push({ make: visitSlide, ms: VISIT_MS });
    return out;
  }
  function show(node) {
    const old = shown;
    shown = node;
    if (node !== $('s-video')) { $('slides').append(node); void node.offsetWidth; }
    node.classList.add('on');
    if (old && old !== node) {
      old.classList.remove('on');
      setTimeout(() => { if (old === $('s-video')) video.pause(); else old.remove(); }, 800);
    }
  }
  /* 사이트를 새로 배포했으면 한 바퀴가 끝났을 때 새 화면으로 바꾼다. 하루에 한 번은 새로 열어 오래 켜 둔 화면을 정리한다.
     인터넷이 안 되면 새로 열지 않는다(빈 화면이 되지 않게). */
  async function reloadIfNew() {
    try {
      const v = (await (await fetch('../version.json?t=' + Date.now(), { cache: 'no-store' })).json()).v;
      if (firstVer === null) firstVer = v;
      else if (v !== firstVer || Date.now() - started > 86400000) location.reload();
    } catch (e) { /* 다음 바퀴에 다시 확인한다 */ }
  }
  function go(step) {
    clearTimeout(timer);
    video.onended = video.onerror = null;
    at += step;
    if (at < 0) at = 0;
    if (at >= list.length) { list = round(); at = 0; reloadIfNew(); }
    const x = list[at];
    if (x.video) {
      show($('s-video'));
      video.currentTime = 0;
      video.onended = video.onerror = () => go(1);
      video.play().catch(() => {});
      timer = setTimeout(() => go(1), ((video.duration || 67) + 8) * 1000); /* 영상이 멈춰도 다음으로 넘어간다 */
      return;
    }
    show(x.make());
    timer = setTimeout(() => go(1), x.ms);
  }

  addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'f' || e.key === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  });
  /* 켜져 있는 동안 화면 꺼짐을 막는다 */
  const awake = () => { if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').catch(() => {}); };
  document.addEventListener('visibilitychange', awake);
  awake();

  keepFresh();
  /* 영상 준비를 최대 20초 기다리고, 늦으면 안내 화면부터 시작한다 */
  Promise.race([loadVideo(), new Promise((r) => setTimeout(r, 20000))]).then(() => go(1));
})();
