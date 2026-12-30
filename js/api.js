/* 저장소와 서버 통신. 동시 요청 3개, BUSY와 통신 오류는 1, 2, 4초 간격으로 재시도한다.
   요청마다 번호(reqId)를 붙여 다시 보내도 서버가 한 번만 저장하게 하고, 응답이 너무 늦으면 기다리기를 멈춘다. */
const PREFIX = 'gi_';

const Store = {
  backend() {
    try { return localStorage.getItem(PREFIX + 'remember') === '1' ? localStorage : sessionStorage; } catch (e) { return null; }
  },
  get(key) {
    try { const v = Store.backend().getItem(PREFIX + key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  },
  set(key, value) {
    try { Store.backend().setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { /* 저장 공간 부족은 무시한다 */ }
  },
  remove(key) { try { Store.backend().removeItem(PREFIX + key); } catch (e) { /* 무시 */ } },
  setRemember(on) {
    try {
      if (on) localStorage.setItem(PREFIX + 'remember', '1');
      else localStorage.removeItem(PREFIX + 'remember');
    } catch (e) { /* 무시 */ }
  },
  clearAll() {
    [localStorage, sessionStorage].forEach((s) => {
      try { Object.keys(s).filter((k) => k.startsWith(PREFIX)).forEach((k) => s.removeItem(k)); } catch (e) { /* 무시 */ }
    });
  },
  draftGet(key) { try { return JSON.parse(localStorage.getItem(PREFIX + 'draft_' + key)); } catch (e) { return null; } },
  draftSet(key, v) { try { localStorage.setItem(PREFIX + 'draft_' + key, JSON.stringify(v)); } catch (e) { /* 무시 */ } },
  draftClear(key) { try { localStorage.removeItem(PREFIX + 'draft_' + key); } catch (e) { /* 무시 */ } }
};

class ApiError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const Api = (() => {
  const MAX = 3;
  const DELAYS = [1000, 2000, 4000];
  let active = 0;
  const queue = [];
  /* 자료실 파일 조각은 따로 8개까지 동시에 받는다(12MB까지 한 번에 끝난다, 2026-12-30). 다른 요청은 막지 않는다. */
  const FILE_MAX = 8;
  let fileActive = 0;
  const fileQueue = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* 응답을 기다리는 시간(밀리초). 큰 파일과 오래 걸리는 계산은 서버 한도(6분)에 가깝게 기다린다. */
  const WAIT = 60000, PHOTO_WAIT = 120000, LONG_WAIT = 330000;
  const PHOTO = /^(photoUpload|uploadPhoto|photoDraft|photoAttach|photoGet|bestPhoto|licensePhotoAdd|kpiPhoto|suggestPhoto|licensePhoto|licenseThumbs)$/;
  const LONG = /^(libraryUpload|libraryBigPart|libraryBigFinish|libraryFile|fileGet|shareOff|planFile|uploadOriginal|uploadFile|uploadSave|uploadInventory|historyImport|importUsers|qrImport|licenseImport|kpiNewYear|kpiReopen|targetSave)$/;
  const waitFor = (action) => (LONG.test(action) ? LONG_WAIT : PHOTO.test(action) ? PHOTO_WAIT : WAIT);

  /* 실패로 끝난 요청의 번호를 잠시 기억한다. 사람이 같은 내용으로 다시 눌러도 서버가 두 번 저장하지 않는다(서버 기억 10분). */
  const unsure = new Map();
  const signOf = (action, body) => {
    let x = 2166136261;
    for (let i = 0; i < body.length; i++) x = Math.imul(x ^ body.charCodeAt(i), 16777619) >>> 0;
    return action + ':' + body.length + ':' + x;
  };
  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

  async function once(action, body, reqId) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), waitFor(action));
    try {
      const res = await fetch(window.APP_CONFIG.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: '{"action":' + JSON.stringify(action) + ',"token":' + JSON.stringify(Store.get('token')) + ',"reqId":' + JSON.stringify(reqId) + ',"payload":' + body + '}',
        signal: stop.signal
      });
      return await res.json();
    } catch (e) {
      if (stop.signal.aborted) throw new ApiError('TIMEOUT', '응답이 늦어 기다리기를 멈췄습니다. 저장하던 중이었다면 목록을 먼저 확인해 주세요.');
      return null;
    } finally { clearTimeout(timer); }
  }

  async function attempt(action, payload) {
    const body = JSON.stringify(payload || {});
    const sign = signOf(action, body);
    const kept = unsure.get(sign);
    const reqId = kept && Date.now() - kept.t < 540000 ? kept.id : newId();
    const keep = () => unsure.set(sign, { id: reqId, t: Date.now() });
    for (let i = 0; ; i++) {
      let json = null;
      try { json = await once(action, body, reqId); } catch (e) { keep(); throw e; }
      if (json && json.ok) {
        unsure.delete(sign);
        /* 응답에 함께 온 작은 사진은 사진 보관함에 넣고 뺀다(화면 저장 공간에 남지 않게) */
        if (json.data && json.data.thumbs && json.data.thumbs.photos) { Photos.seed(json.data.thumbs); delete json.data.thumbs; }
        return json.data;
      }
      if (json && json.code !== 'BUSY') {
        unsure.delete(sign);
        if (json.code === 'AUTH_EXPIRED') App.expired();
        throw new ApiError(json.code, json.message);
      }
      if (i >= DELAYS.length) {
        keep();
        throw new ApiError(json ? 'BUSY' : 'ERROR', json ? json.message : '통신이 원활하지 않습니다. 잠시 후 다시 시도해 주세요.');
      }
      await sleep(DELAYS[i]);
    }
  }

  function pump() {
    while (active < MAX && queue.length) {
      const job = queue.shift();
      active++;
      attempt(job.action, job.payload).then(job.resolve, job.reject).finally(() => { active--; pump(); });
    }
    while (fileActive < FILE_MAX && fileQueue.length) {
      const job = fileQueue.shift();
      fileActive++;
      attempt(job.action, job.payload).then(job.resolve, job.reject).finally(() => { fileActive--; pump(); });
    }
  }

  /* 서버 깨우기(2026-12-28). 로그인 화면이 뜨거나 비밀번호 칸을 누를 때 빈 요청을 미리 보내, 로그인을 눌렀을 때 연결과 서버 준비를 기다리지 않게 한다. */
  let woke = 0;
  function wake() {
    if (Date.now() - woke < 45000) return;
    woke = Date.now();
    fetch(window.APP_CONFIG.API_URL).catch(() => { woke = 0; });
  }

  /* 홈의 '내 할 일'을 바꾸는 저장. 성공하면 홈 값을 다시 받는다(받아 둔 예전 값이 남지 않게, 2026-12-15). */
  const HOME_CHANGE = /^(kpiClose|kpiReopen|kpiSave|kpiConfirm|kpiExclude|uploadSave|uploadInventory|historyImport|awardRate|awardPick|awardProposal|awardReview)$/;

  return {
    wake,
    call(action, payload) {
      const done = new Promise((resolve, reject) => { (action === 'libraryFile' ? fileQueue : queue).push({ action, payload, resolve, reject }); pump(); });
      if (HOME_CHANGE.test(action)) done.then(() => App.refreshInit()).catch(() => {});
      return done;
    }
  };
})();

/* 보관한 데이터를 먼저 그린 뒤 새로 받아 바뀐 경우에만 다시 그린다. */
async function loadThenRefresh(key, fetcher, draw, onError) {
  const cached = Store.get('c_' + key);
  if (cached) draw(cached.v);
  try {
    const fresh = await fetcher();
    if (!cached || JSON.stringify(cached.v) !== JSON.stringify(fresh)) {
      Store.set('c_' + key, { t: Date.now(), v: fresh });
      draw(fresh);
    }
  } catch (e) {
    if (e.code !== 'AUTH_EXPIRED' && !cached) onError(e);
  }
}

/* 화면 오류 기록. 직원 화면에서 코드 오류가 나면 서버(작업기록)에 남겨 관리자가 원인을 찾을 수 있게 한다.
   한 번 접속에 최대 5건, 같은 오류는 한 번만 보낸다. 로그인 전이거나 통신 실패면 조용히 넘어간다. */
(function () {
  const seen = {};
  let sent = 0;
  function report(msg, src) {
    try {
      msg = String(msg || '').slice(0, 200);
      if (!Store.get('token') || sent >= 5 || !msg || seen[msg] || /ResizeObserver/.test(msg)) return;
      seen[msg] = 1;
      sent++;
      Api.call('errorLog', { msg, src, where: location.hash.slice(0, 80), ver: document.documentElement.dataset.ver || '', device: navigator.userAgent.slice(0, 120) }).catch(() => {});
    } catch (e) { /* 오류 기록 중의 오류는 무시한다 */ }
  }
  window.addEventListener('error', (e) => { if (e.message) report(e.message, String(e.filename || '').split('/').pop() + ':' + e.lineno); });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    if (r instanceof ApiError) return; /* 서버가 알려 준 오류는 서버에 이미 기록되어 있다 */
    report(r && r.message ? r.message : r, 'promise');
  });
})();
