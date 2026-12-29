/* 월 입력(직장) 화면 부품(2026-11-17): 다기능 습숙표(P1), 장비면허 명부(P2), 작업표준서(TIS) 올리기(Q1·자료실). */
const SheetJs = (() => {
  let p = null;
  return () => {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!p) {
      p = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        UI.setLib(s, 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
        s.onload = () => resolve(window.XLSX);
        s.onerror = () => { p = null; reject(new Error('엑셀 읽기 도구를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.')); };
        document.head.append(s);
      });
    }
    return p;
  };
})();

/* ---------- P1 다기능 습숙표 (Flexibility Chart) ----------
   공정(행) × 인원(열). 칸을 누를 때마다 습숙 단계가 0→1→2→3→4→0으로 바뀐다(2×2 칸: 1 3 / 2 4).
   4단계를 모두 채운 칸만 습숙으로 세어 공정당 습숙인원수, 인당 습숙공정수를 계산한다(목표는 각각 인원·공정 수의 40%). */
const P1_STEPS = [
  ['1단계', '작업내용을 안다.'],
  ['2단계', '조립공장 아이템 취부공정을 안다. 그러나 택타임을 못 맞춘다.'],
  ['3단계', '택타임 내에 품질, 안전을 확보하면서 스스로 작업을 할 수 있다.'],
  ['4단계', '표준작업을 교육할 수 있다.']
];
function p1Mark(level) {
  /* 엑셀 양식과 같은 순서: 왼쪽 위 1, 왼쪽 아래 2, 오른쪽 위 3, 오른쪽 아래 4 */
  return h('span', { class: 'p1-mark', 'aria-hidden': 'true' }, [1, 3, 2, 4].map((n) => h('i', { class: n <= level ? 'on' : '' }, String(n))));
}

window.P1Grid = function (body, ym, dept, data, alive) {
  const src = data.detail || data.prev || null;
  const fromLevels = src && Array.isArray(src.levels);
  let procs = src ? (src.processes || []).map((x) => x.name) : (data.standardProcesses || []).slice();
  let people = src ? (src.people || []).map((x) => x.name) : data.roster.slice();
  const srcPeople = people.slice();
  /* 직장은 평가하는 사람이라 평가 대상에서 뺀다(마감된 달의 기록은 그대로 둔다) */
  if (!data.closed) people = people.filter((x) => !(data.chiefs || []).includes(x));
  const srcCol = people.map((x) => srcPeople.indexOf(x));
  if (!procs.length) procs = [''];
  if (!people.length) people = [''];
  let levels = procs.map((p, i) => people.map((q, j) => (fromLevels && src.levels[i] ? Number(src.levels[i][srcCol[j]]) || 0 : 0)));
  const ro = data.closed || data.canEdit === false;
  const box = h('div');
  const r1 = (n) => Math.round(n * 10) / 10;

  function calc() {
    const P = procs.map((p, i) => ({ i, name: p })).filter((x) => x.name.trim());
    const Q = people.map((q, j) => ({ j, name: q })).filter((x) => x.name.trim());
    const pc = (i) => Q.filter((q) => levels[i][q.j] === 4).length;
    const qc = (j) => P.filter((p) => levels[p.i][j] === 4).length;
    const tA = Q.length * 0.4, tB = P.length * 0.4;
    const avgA = P.length ? P.reduce((s, p) => s + pc(p.i), 0) / P.length : 0;
    const avgB = Q.length ? Q.reduce((s, q) => s + qc(q.j), 0) / Q.length : 0;
    const okPeople = Q.filter((q) => qc(q.j) >= tB).length;
    return { P, Q, pc, qc, tA, tB, avgA, avgB, okPeople, value: tA + tB ? (avgA + avgB) / (tA + tB) : 0 };
  }

  function draw() {
    const c = calc();
    const judge = (ok) => h('span', { class: 'chip ' + (ok ? 'good' : 'bad') }, ok ? '달성' : '미달성');
    const nameInput = (list, i, ph) => (ro ? h('span', null, list[i]) : h('input', { class: 'p1-name', value: list[i], placeholder: ph, 'aria-label': ph,
      oninput: (e) => { list[i] = e.target.value; body.dirty = true; }, onchange: () => draw() }));
    const delBtn = (fn, label) => (ro ? null : h('button', { class: 'picker-x', type: 'button', 'aria-label': label, onclick: fn }, '×'));
    const head = h('tr', null,
      h('th', { class: 'p1-corner' }, '공정 \\ 인원'),
      people.map((q, j) => h('th', { class: 'p1-person' }, nameInput(people, j, '성명'),
        delBtn(() => { people.splice(j, 1); levels.forEach((row) => row.splice(j, 1)); body.dirty = true; draw(); }, '인원 빼기'))),
      h('th', { class: 'num' }, '계획'), h('th', { class: 'num' }, '실시'), h('th', null, '판정'));
    const rows = procs.map((p, i) => h('tr', null,
      h('th', { class: 'p1-proc' }, nameInput(procs, i, '공정명'), delBtn(() => { procs.splice(i, 1); levels.splice(i, 1); body.dirty = true; draw(); }, '공정 빼기')),
      people.map((q, j) => h('td', { class: 'p1-cell' }, h('button', {
        type: 'button', class: 'p1-btn lv' + levels[i][j], disabled: ro, 'aria-label': (p || '공정') + ' / ' + (q || '인원') + ' ' + levels[i][j] + '단계',
        onclick: () => { levels[i][j] = (levels[i][j] + 1) % 5; body.dirty = true; draw(); },
        oncontextmenu: (e) => { e.preventDefault(); if (ro) return; levels[i][j] = (levels[i][j] + 4) % 5; body.dirty = true; draw(); }
      }, p1Mark(levels[i][j])))),
      h('td', { class: 'num' }, p.trim() ? r1(c.tA).toFixed(1) : ''),
      h('td', { class: 'num' }, p.trim() ? c.pc(i).toFixed(1) : ''),
      h('td', null, p.trim() ? judge(c.pc(i) >= c.tA) : '')));
    const foot = [
      h('tr', { class: 'p1-foot' }, h('th', null, '인당 습숙공정수 계획'), people.map((q) => h('td', { class: 'num' }, q.trim() ? r1(c.tB).toFixed(1) : '')), h('td', { colspan: 3 })),
      h('tr', { class: 'p1-foot' }, h('th', null, '인당 습숙공정수 실시'), people.map((q, j) => h('td', { class: 'num' }, q.trim() ? c.qc(j).toFixed(1) : '')), h('td', { colspan: 3 })),
      h('tr', { class: 'p1-foot' }, h('th', null, '판정'), people.map((q, j) => h('td', null, q.trim() ? judge(c.qc(j) >= c.tB) : '')), h('td', { colspan: 3 }))
    ];
    const pct = (n) => (Math.round(n * 1000) / 10) + '%';
    fill(box,
      h('div', { class: 'p1-summary' },
        [['공정당 습숙인원수', r1(c.avgA) + ' / 목표 ' + r1(c.tA)], ['인당 습숙공정수', r1(c.avgB) + ' / 목표 ' + r1(c.tB)],
          ['목표 달성 인원', c.okPeople + ' / ' + c.Q.length + '명'], ['다기능 습숙도(KPI)', pct(c.value)]]
          .map(([a, b]) => h('div', null, h('span', { class: 'sub' }, a), h('strong', null, b)))),
      /* 단계 설명: 표를 채우면서 바로 볼 수 있게 표 위에, 위의 숫자 칸과 같은 너비로 네 칸(2026-12-29) */
      h('div', { class: 'p1-legend' }, h('ol', null, P1_STEPS.map(([a, b], i) => h('li', null, p1Mark(i + 1), h('div', null, h('strong', null, a), h('span', null, b))))),
        !ro && h('p', { class: 'sub' }, '칸을 누를 때마다 단계가 하나씩 올라갑니다(4단계 다음은 0). PC에서는 오른쪽 버튼으로 한 단계 내립니다. 4단계를 모두 채운 칸만 습숙으로 셉니다.')),
      h('div', { class: 'table-wrap p1-wrap' }, h('table', { class: 'data p1-table' }, h('thead', null, head), h('tbody', null, rows, foot))),
      !ro && h('div', { class: 'row-btns no-print' },
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { procs.push(''); levels.push(people.map(() => 0)); body.dirty = true; draw(); } }, '공정 추가'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { people.push(''); levels.forEach((row) => row.push(0)); body.dirty = true; draw(); } }, '인원 추가')));
  }

  const save = h('button', { class: 'btn wide', type: 'button', disabled: ro, onclick: async () => {
    const keepP = procs.map((p, i) => i).filter((i) => procs[i].trim());
    const keepQ = people.map((q, j) => j).filter((j) => people[j].trim());
    if (!keepP.length || !keepQ.length) { UI.toast('공정과 인원을 입력해 주세요.', true); return; }
    save.disabled = true;
    try {
      await Api.call('kpiMonthlySave', { ym, dept, code: 'P1', detail: {
        processes: keepP.map((i) => procs[i].trim()), people: keepQ.map((j) => people[j].trim()),
        levels: keepP.map((i) => keepQ.map((j) => levels[i][j]))
      } });
      body.dirty = false;
      UI.toast('저장했습니다.');
    } catch (e) { UI.toast(e.message, true); }
    save.disabled = false;
  } }, '저장');
  const note = data.canEdit === false ? '보기 전용입니다. 입력은 그 직 직장과 KPI 관리자가 합니다.' : ro ? '마감된 월이라 수정할 수 없습니다.'
    : !data.detail && data.prev ? '지난달 내용을 불러왔습니다. 바뀐 부분만 고치고 저장해 주세요.'
      : src && !fromLevels ? '예전 방식으로 저장된 자료라 단계 칸이 비어 있습니다. 칸을 눌러 새로 입력해 주세요.'
        : !src ? '처음 입력하는 달입니다. 공정은 표준서 목록, 인원은 직 명단에서 가져왔습니다.' : '';
  draw();
  body.replaceChildren(h('div', { class: 'p1-sheet print-page' },
    h('div', { class: 'p1-title' }, h('h2', null, '다기능 습숙표 (Flexibility Chart)'), h('span', { class: 'sub' }, dept + ' · ' + ym.replace('-', '년 ') + '월')),
    note && h('p', { class: 'sub no-print' }, note), box,
    h('div', { class: 'row-btns no-print' }, data.canEdit !== false && save, h('button', { class: 'btn ghost pc-only', type: 'button', onclick: () => UI.print() }, '인쇄'))));
};

/* ---------- P2 장비면허 보유현황 ----------
   2026-12-29: KPI ScoreCard의 '지게차면허현황' 시트와 같은 모양(좌우 두 줄, 성명·직·면허증·안전교육 이수증·비고)으로 보여 준다.
   KPI 관리자는 전체, 직장은 자기 직 인원만 보고 고친다. 사진은 비공개로 저장하고 칸에 보일 때 서버에서 묶어 받는다(로그아웃하거나 화면을 나가면 버린다). */
const LIC_SLOTS = [['photo', '면허증'], ['cert', '안전교육 이수증']];
const licNote = (v) => String(v || '').replace(/유효기간\s*[:：]?\s*\d{2,4}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}\.?/g, '').trim(); /* 유효기간은 따로 보여 주므로 비고에 적힌 같은 말은 뺀다 */
const licDept = (d) => (d === '팀' ? '직외' : d);
/* 돌아간 사진을 시계 방향으로 deg도 돌린 그림 주소 */
const licTurn = async (url, deg) => {
  if (!deg) return url;
  const img = new Image();
  await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error('사진을 불러오지 못했습니다.')); img.src = url; });
  const w = img.naturalWidth, hh = img.naturalHeight, side = deg % 180 !== 0;
  const c = document.createElement('canvas');
  c.width = side ? hh : w;
  c.height = side ? w : hh;
  const g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2);
  g.rotate(deg * Math.PI / 180);
  g.drawImage(img, -w / 2, -hh / 2);
  return c.toDataURL('image/jpeg', 0.92);
};

window.LicenseBox = function (box, alive) {
  const host = h('div', { class: 'lic-host' }); /* box는 다른 탭과 함께 쓰므로 안에 따로 둔다 */
  const KINDS = ['지게차', '건설기계'];
  const today = App.home.today || new Date().toISOString().slice(0, 10);
  const got = new Map(); /* 사진 표시 -> data 주소 */
  let filter = '', data = null, closeModal = null;

  /* 작은 사진 묶어 받기: 8장씩, 동시에 2묶음 */
  let queue = [], running = 0, timer = 0;
  const pump = () => {
    while (running < 2 && queue.length) {
      const pack = queue.splice(0, 8);
      running++;
      Api.call('licenseThumbs', { items: pack.map((x) => x.item) }).then((r) => pack.forEach((x, i) => {
        if (!r.photos[i]) { x.reject(new Error('사진을 불러오지 못했습니다.')); return; }
        const url = 'data:' + (r.photos[i].startsWith('iVBOR') ? 'image/png' : 'image/jpeg') + ';base64,' + r.photos[i];
        got.set(x.tag, url);
        x.resolve(url);
      }), (e) => pack.forEach((x) => x.reject(e))).finally(() => { running--; pump(); });
    }
  };
  const fetchThumb = (tag, item) => (got.has(tag) ? Promise.resolve(got.get(tag)) : new Promise((resolve, reject) => {
    queue.push({ tag, item, resolve, reject });
    clearTimeout(timer);
    timer = setTimeout(pump, 40);
  }));
  const at = (r, slot, index) => ({ rowNo: r.rowNo, name: r.v[0], slot, index });
  const thumb = (r, slot, index, label) => {
    const tag = r.tags[slot][index], turn = (r.turns && r.turns[slot][index]) || 0, key = tag + '~' + turn;
    const img = h('img', { alt: r.v[0] + ' ' + label, src: got.get(key) || Photos.BLANK });
    if (!got.has(key)) Photos.lazy(img, () => fetchThumb(tag, at(r, slot, index)).then((url) => licTurn(url, turn)).then((url) => { got.set(key, url); return url; }));
    const btn = h('button', { class: 'lic-pic', type: 'button', title: '크게 보기', onclick: async () => {
      btn.disabled = true;
      try { const x = await Api.call('licensePhoto', at(r, slot, index)); UI.lightbox(await licTurn('data:image/jpeg;base64,' + x.data, turn)); }
      catch (e) { UI.toast(e.message, true); }
      btn.disabled = false;
    } }, img);
    return btn;
  };
  const addButton = (r, slot, label, text, after) => {
    const btn = h('button', { class: 'lic-add no-print', type: 'button', 'aria-label': r.v[0] + ' ' + label + ' 사진 첨부', onclick: () => input.click() }, text);
    const input = h('input', { type: 'file', accept: 'image/*,.heic,.heif', hidden: true, 'data-nodrop': '1', onchange: async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      btn.disabled = true;
      btn.textContent = '올리는 중';
      try { await Api.call('licensePhotoAdd', Object.assign(at(r, slot), { data: await ImageTool.compress(file) })); UI.toast(r.v[0] + '님의 ' + label + ' 사진을 올렸습니다.'); await after(); }
      catch (e) { UI.toast(e.message, true); btn.disabled = false; btn.textContent = text; }
    } });
    return [input, btn];
  };

  const load = async () => {
    try { data = await Api.call('licenseList'); } catch (e) { if (alive()) host.replaceChildren(UI.error(e.message, load)); return; }
    if (alive()) draw();
  };
  const findRow = (rowNo, name) => data.rows.find((r) => r.rowNo === rowNo && r.v[0] === name);

  /* 비고 칸: 시트처럼 메모와 유효기간을 줄을 바꿔 보여 준다 */
  const noteCell = (r) => {
    const note = licNote(r.v[4]), late = r.v[3] && r.v[3] < today;
    return h('div', { class: 'lic-note', role: 'cell' },
      r.v[2] !== KINDS[0] && h('span', null, r.v[2]),
      note && h('span', { class: r.v[3] ? '' : 'warn' }, note),
      r.v[3] && h('span', { class: late ? 'late' : '' }, '유효기간 ', h('br'), r.v[3].slice(2).replace(/-/g, '.'), late && ' (만료)'),
      !note && !r.v[3] && h('span', { class: 'sub' }, '유효기간 없음'),
      r.canEdit && h('button', { class: 'btn ghost mini no-print', type: 'button', 'aria-label': r.v[0] + ' 수정', onclick: () => openEdit(r) }, '수정'));
  };
  const photoCell = (r, slot, label) => h('div', { class: 'lic-cell ' + slot, role: 'cell', 'data-label': label },
    r.tags[slot].map((x, i) => thumb(r, slot, i, label)),
    !r.tags[slot].length && (r.canEdit ? addButton(r, slot, label, '+ 사진 첨부', load) : h('span', { class: 'sub' }, '-')));

  function draw() {
    const d = data, rows = d.rows.filter((r) => !filter || r.v[1] === filter);
    const shownDepts = [...new Set(d.rows.map((r) => r.v[1]))].sort();
    const half = Math.max(1, Math.ceil(rows.length / 2));
    const stamp = d.rows.map((r) => r.v[5]).sort().pop() || '';
    const head = (n) => h('div', { class: 'lic-row head n' + n, role: 'row' }, ['성명', '직', '면허증', '안전교육 이수증', '비고'].map((x) => h('div', { role: 'columnheader' }, x)));
    const line = (r) => h('div', { class: 'lic-row', role: 'row' },
      h('div', { class: 'lic-name', role: 'cell' }, r.v[0]), h('div', { class: 'lic-dept', role: 'cell' }, licDept(r.v[1])),
      LIC_SLOTS.map(([slot, label]) => photoCell(r, slot, label)), noteCell(r));
    const board = h('div', { class: 'lic-board', role: 'table', 'aria-label': '장비면허 보유현황' },
      head(1), rows.slice(0, half).map(line), rows.length > half && [head(2), rows.slice(half).map(line)]);
    board.style.setProperty('--lic-rows', half + 1);
    fill(host,
      h('div', { class: 'toolbar wrap-row lic-tools no-print' },
        shownDepts.length > 1 && h('select', { 'aria-label': '소속 거르기', onchange: (e) => { filter = e.target.value; draw(); } }, h('option', { value: '' }, '전체 소속'), shownDepts.map((x) => h('option', { value: x, selected: x === filter }, licDept(x)))),
        h('span', { class: 'sub' }, rows.length + '명'),
        d.canEdit && h('button', { class: 'btn', type: 'button', onclick: () => openEdit(null) }, '인원 추가'),
        h('button', { class: 'btn ghost pc-only', type: 'button', onclick: () => UI.print() }, '인쇄')),
      h('div', { class: 'lic-title' }, h('h2', null, '비트리플 사내물류팀 건설기계조종사 면허 보유현황'), h('span', { class: 'sub' }, 'DATA : ' + stamp.slice(0, 10).replace(/-/g, '/'))),
      rows.length ? board : UI.empty('등록된 인원이 없습니다.', 'board', true),
      h('p', { class: 'sub no-print' }, (d.all || d.canImport ? '' : '내 직 인원만 보입니다. ') + '면허증과 이수증은 개인정보라 지정된 관리자와 소속 직장만 볼 수 있습니다.'),
      d.canEdit && h('div', { class: 'no-print' }, bulkPhotos(d.rows.filter((r) => r.canEdit), load), d.canImport && window.LicenseImportBox ? window.LicenseImportBox(load, d.rows) : null));
  }

  /* 수정 창: 글자는 저장을 눌러야 바뀌고, 사진은 올리거나 빼는 즉시 바뀐다 */
  function openEdit(r) {
    if (closeModal) closeModal();
    const depts = (data.depts.length ? data.depts : ['물류1직', '물류2직', '물류3직', '물류4직', '팀']).slice();
    if (r && !depts.includes(r.v[1])) depts.push(r.v[1]);
    const kinds = r && !KINDS.includes(r.v[2]) ? KINDS.concat([r.v[2]]) : KINDS;
    const f = {
      name: h('input', { value: r ? r.v[0] : '', maxlength: 40 }),
      dept: h('select', null, depts.map((x) => h('option', { value: x, selected: !!r && x === r.v[1] }, licDept(x)))),
      kind: h('select', null, kinds.map((x) => h('option', { value: x, selected: !!r && x === r.v[2] }, x))),
      expires: h('input', { type: 'date', value: r ? r.v[3] : '' }),
      note: h('input', { value: r ? licNote(r.v[4]) : '', maxlength: 200, placeholder: '예: 안전교육 예정, 면허증 미발급' })
    };
    const error = h('p', { class: 'form-error', role: 'alert' });
    const pics = h('div', { class: 'lic-edit-pics' });
    const again = async () => { await load(); if (alive()) drawPics(); };
    const act = async (btn, action, slot, index, done) => {
      btn.disabled = true;
      try { await Api.call(action, at(r, slot, index)); UI.toast(done); await again(); }
      catch (e) { UI.toast(e.message, true); btn.disabled = false; }
    };
    function drawPics() {
      const cur = r && findRow(r.rowNo, r.v[0]);
      if (!cur) { fill(pics, r ? null : h('p', { class: 'sub' }, '저장하면 바로 이어서 면허증과 이수증 사진을 올릴 수 있습니다.')); return; }
      fill(pics, LIC_SLOTS.map(([slot, label], k) => h('div', { class: 'lic-edit-slot' }, h('strong', null, label),
        cur.tags[slot].map((x, i) => h('div', { class: 'lic-edit-pic' }, thumb(cur, slot, i, label), h('div', { class: 'row-btns' },
          h('button', { class: 'link', type: 'button', title: '오른쪽으로 90도 돌리기', onclick: (e) => act(e.target, 'licensePhotoTurn', slot, i, '사진을 돌렸습니다.') }, '돌리기'),
          h('button', { class: 'link', type: 'button', onclick: (e) => act(e.target, 'licensePhotoMove', slot, i, LIC_SLOTS[1 - k][1] + ' 칸으로 옮겼습니다.') }, (k ? '면허증' : '이수증') + ' 칸으로'),
          h('button', { class: 'link', type: 'button', onclick: (e) => { if (confirm(cur.v[0] + '님의 ' + label + ' 사진을 뺄까요?')) act(e.target, 'licensePhotoDelete', slot, i, '사진을 뺐습니다.'); } }, '빼기')))),
        cur.tags[slot].length < 4 && addButton(cur, slot, label, cur.tags[slot].length ? '+ 한 장 더' : '+ 사진 첨부', again))));
    }
    const save = h('button', { class: 'btn', type: 'submit' }, '저장');
    const form = h('form', { class: 'lic-modal-box', onsubmit: async (e) => {
      e.preventDefault();
      error.textContent = '';
      save.disabled = true;
      try {
        const name = f.name.value.trim();
        const x = await Api.call('licenseSave', Object.assign({ name, dept: f.dept.value, kind: f.kind.value, expires: f.expires.value, note: f.note.value.trim() }, r ? { rowNo: r.rowNo, oldName: r.v[0] } : {}));
        UI.toast('저장했습니다.');
        close();
        await load();
        const added = !r && alive() && x && findRow(x.rowNo, name);
        if (added) openEdit(added);
      } catch (err) { error.textContent = err.message; save.disabled = false; }
    } },
      h('div', { class: 'lic-modal-head' }, h('h2', null, r ? r.v[0] + ' 면허 정보' : '인원 추가'), h('button', { class: 'vmodal-x', type: 'button', 'aria-label': '닫기', onclick: () => close() }, '×')),
      h('div', { class: 'lic-form' }, UI.field('성명', f.name), UI.field('직', f.dept), UI.field('면허종류', f.kind), UI.field('유효기간', f.expires), UI.field('비고', f.note, '유효기간이 비어 있을 때 비고에 "안전교육 예정"이나 "미발급"이라고 적으면 본인과 관리자에게 알림이 갑니다.')),
      pics, error,
      h('div', { class: 'row-btns' }, save, h('button', { class: 'btn ghost', type: 'button', onclick: () => close() }, '닫기'),
        r && h('button', { class: 'link lic-del', type: 'button', onclick: async (e) => {
          if (!confirm(r.v[0] + '님을 면허 보유현황에서 지울까요? 등록한 내용과 사진이 함께 빠집니다.')) return;
          e.target.disabled = true;
          try { await Api.call('licenseDelete', { rowNo: r.rowNo, name: r.v[0] }); UI.toast('지웠습니다.'); close(); await load(); }
          catch (err) { error.textContent = err.message; e.target.disabled = false; }
        } }, '명부에서 삭제')));
    const box = h('div', { class: 'lic-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': r ? r.v[0] + ' 면허 정보' : '인원 추가' }, form);
    const from = document.activeElement;
    const onKey = (e) => { if (e.key !== 'Escape') return; const big = document.querySelector('.lightbox'); if (big) big.remove(); else close(); };
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close); document.body.classList.remove('no-scroll'); closeModal = null; if (from && from.isConnected) from.focus(); };
    closeModal = close;
    document.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', close);
    document.body.classList.add('no-scroll');
    drawPics();
    document.body.append(box);
    (r ? f.expires : f.name).focus();
  }

  host.replaceChildren(UI.skeleton(5));
  box.replaceChildren(host);
  load();
};

/* 사진 여러 장 한꺼번에: 파일 이름 맨 앞의 성명(예: 홍길동_이수증.jpg)으로 사람을 찾고, 이름에 '이수증'이 있으면 이수증 칸, 아니면 면허증 칸에 넣는다. */
function bulkPhotos(rows, reload) {
  const info = h('p', { class: 'sub' });
  const swap = h('input', { type: 'checkbox', checked: true });
  let jobs = [];
  const btn = h('button', { class: 'btn', type: 'button', disabled: true });
  btn.textContent = '사진 올리기';
  const input = h('input', { type: 'file', accept: 'image/*', multiple: true, onchange: () => {
    const byName = {};
    rows.forEach((r) => { if (!byName[r.v[0]]) byName[r.v[0]] = r; });
    const files = Array.from(input.files).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    const missing = [];
    jobs = [];
    files.forEach((file) => {
      const base = String(file.name).normalize('NFC').replace(/\.[^.]+$/, ''), name = base.split('_')[0].trim();
      if (byName[name]) jobs.push({ file, row: byName[name], slot: /이수증/.test(base) ? 'cert' : 'photo' }); else missing.push(file.name);
    });
    const certs = jobs.filter((j) => j.slot === 'cert').length;
    info.textContent = files.length + '장 중 ' + jobs.length + '장을 명부의 사람과 맞췄습니다(면허증 ' + (jobs.length - certs) + '장, 이수증 ' + certs + '장).' + (missing.length ? ' 맞는 사람이 없는 파일 ' + missing.length + '장: ' + missing.slice(0, 5).join(', ') + (missing.length > 5 ? ' 등' : '') : '');
    btn.disabled = !jobs.length;
  } });
  btn.onclick = async () => {
    if (!confirm(jobs.length + '장을 올릴까요?' + (swap.checked ? ' 같은 칸에 있던 옛 사진은 새 사진으로 바뀝니다.' : ''))) return;
    btn.disabled = true;
    const done = {}, failed = [];
    let ok = 0;
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i], key = j.row.rowNo + j.slot;
      info.textContent = '올리는 중 ' + (i + 1) + ' / ' + jobs.length;
      /* 한 칸에 두 장을 올릴 때는 첫 장만 옛 사진을 바꾸고 다음 장은 더한다 */
      try { await Api.call('licensePhotoAdd', { rowNo: j.row.rowNo, name: j.row.v[0], slot: j.slot, replace: swap.checked && !done[key], data: await ImageTool.compress(j.file) }); done[key] = true; ok++; }
      catch (e) { failed.push(j.file.name); }
    }
    UI.toast('사진 ' + ok + '장을 올렸습니다.' + (failed.length ? ' 실패 ' + failed.length + '장: ' + failed.slice(0, 3).join(', ') : ''), failed.length > 0);
    reload();
  };
  return h('details', { class: 'config' }, h('summary', null, '사진 여러 장 한꺼번에 올리기'),
    h('div', { class: 'narrow' },
      h('p', { class: 'sub' }, '파일 이름을 "성명_면허증.jpg", "성명_이수증.jpg"로 맞춘 뒤 여러 장을 한꺼번에 고르면 각 칸에 들어갑니다.'),
      UI.field('사진 파일(여러 장)', input), h('label', { class: 'check' }, swap, h('span', null, '같은 칸에 있던 옛 사진은 새 사진으로 바꾸기')), info, btn));
}

/* ---------- 작업표준서(TIS) 올리기: 표준서 제/개정(Q1) + 자료실 ----------
   엑셀 파일의 시트 이름에서 'TIS'가 들어간 시트를 공정으로 읽는다. 새 공정은 제정, 이미 있는 공정은 고쳤을 때만 개정으로 고른다.
   파일은 자료실(직별, 비공개)에 저장한다. opts: { depts: [..], dept, onDone } */
window.TisUpload = function (opts) {
  const depts = opts.depts;
  const deptSel = UI.select('dept', depts, opts.dept && depts.includes(opts.dept) ? opts.dept : depts[0]);
  const today = App.home.today;
  const date = h('input', { type: 'date', value: today, max: today, 'aria-label': '제/개정 일자' });
  const file = h('input', { type: 'file', accept: '.xlsx,.xlsm,.xls,.xlsb' });
  const preview = h('div');
  const MAX = 10 * 1048576;
  const canApply = (dept) => UI.has('KPI_MANAGER') || UI.checkDepts().includes(dept);
  let items = [];

  async function read() {
    const f = file.files[0];
    preview.replaceChildren();
    if (!f) return;
    if (f.size > MAX) { preview.append(h('p', { class: 'form-error' }, '파일이 10MB를 넘습니다(지금 ' + UI.size(f.size) + '). 그림 용량을 줄이거나 TIS 시트만 남겨 10MB 이하로 다시 올려 주세요.')); return; }
    preview.append(UI.skeleton(2));
    let names = [];
    let have = [];
    try {
      const X = await SheetJs();
      names = X.read(await f.arrayBuffer(), { type: 'array', bookSheets: true }).SheetNames;
      if (canApply(deptSel.value)) have = (await Api.call('standardList', { dept: deptSel.value })).rows.filter((r) => r.v[4] !== '개정').map((r) => r.v[2]);
    } catch (e) { preview.replaceChildren(h('p', { class: 'form-error' }, e.message || '파일을 읽지 못했습니다.')); return; }
    const tis = names.filter((n) => /TIS/i.test(n));
    const procOf = (n) => n.replace(/\s*TIS\s*/i, ' ').replace(/\s+/g, ' ').trim();
    items = tis.map((n, i) => {
      const process = procOf(n);
      const known = have.includes(process);
      return { no: String(i + 1), process, known, kind: known ? '' : '제정' };
    });
    const gone = have.filter((p) => !items.some((x) => x.process === p));
    const rows = items.map((it) => h('tr', null, h('td', null, it.no), h('td', null, it.process),
      h('td', null, it.known
        ? h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: (e) => { it.kind = e.target.checked ? '개정' : ''; } }), h('span', null, '고침(개정)'))
        : h('span', { class: 'chip good' }, '제정(새 공정)'))));
    fill(preview,
      tis.length ? h('p', { class: 'sub' }, '이 파일의 TIS 시트(공정) ' + tis.length + '개를 찾았습니다. 이미 있는 공정은 내용을 고친 경우에만 "고침(개정)"에 체크해 주세요.')
        : h('p', { class: 'form-error' }, 'TIS 시트를 찾지 못했습니다. 파일만 자료실에 올리고 표준서 실적은 바꾸지 않습니다.'),
      !canApply(deptSel.value) && h('p', { class: 'sub' }, '이 직의 표준서 실적을 입력할 권한이 없어 파일만 자료실에 올립니다.'),
      tis.length > 0 && h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', null, h('tr', null, ['번호', '공정(TIS 시트)', '제/개정'].map((x) => h('th', null, x)))), h('tbody', null, rows))),
      gone.length > 0 && h('p', { class: 'sub' }, '파일에 없는 기존 공정 ' + gone.length + '개(' + gone.slice(0, 5).join(', ') + (gone.length > 5 ? ' 등' : '') + ')는 그대로 둡니다. 없어진 공정이면 아래 표준서 목록에서 지워 주세요.'));
  }
  file.onchange = read;
  deptSel.onchange = () => { if (file.files[0]) read(); };
  const result = h('p', { class: 'sub' });
  const btn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const f = file.files[0];
    if (!f) { UI.toast('작업표준서 엑셀 파일을 골라 주세요.', true); return; }
    if (f.size > MAX) { UI.toast('파일이 10MB를 넘습니다(지금 ' + UI.size(f.size) + '). 10MB 이하로 줄여 다시 올려 주세요.', true); return; }
    const dept = deptSel.value;
    const apply = canApply(dept) ? items.filter((x) => x.kind) : [];
    if (!confirm(dept + ' 작업표준서를 자료실에 올립니다.' + (apply.length ? ' 표준서 실적에 제정 ' + apply.filter((x) => x.kind === '제정').length + '건, 개정 ' + apply.filter((x) => x.kind === '개정').length + '건을 더합니다.' : '') + ' 진행할까요?')) return;
    btn.disabled = true;
    try {
      result.textContent = '파일을 올리는 중입니다(' + UI.size(f.size) + '). 잠시만 기다려 주세요.';
      await Api.call('libraryUpload', { dept, category: '작업표준서', name: f.name, title: dept + ' 작업표준서(TIS)', data: await UI.fileBase64(f) });
      if (apply.length) {
        result.textContent = '표준서 실적을 반영하는 중입니다.';
        await Api.call('standardApply', { dept, date: date.value, items: apply.map((x) => ({ no: x.no, process: x.process, kind: x.kind })) });
      }
      result.textContent = '완료했습니다.';
      UI.toast('작업표준서를 올렸습니다.');
      file.value = ''; preview.replaceChildren(); items = [];
      if (opts.onDone) opts.onDone(dept);
    } catch (e) { result.textContent = e.message; }
    btn.disabled = false;
  } }, '올리기');
  return h('div', { class: 'tis-up' },
    h('div', { class: 'toolbar wrap-row' }, depts.length > 1 ? deptSel : h('strong', null, depts[0]), h('span', { class: 'sub' }, '제/개정 일자'), date),
    UI.field('작업표준서 엑셀 파일 (10MB까지)', file), preview, h('div', { class: 'row-btns' }, btn), result);
};
