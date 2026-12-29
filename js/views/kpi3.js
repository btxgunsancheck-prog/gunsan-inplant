/* 월 입력(직장): P1 다기능 습숙도, P2 장비면허, P3 교육이행, Q1 표준서. 실적 업로드(관제): 이상발생·비가동, 순환재고, 개선사항. */
(() => {
  const SHEETJS = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
  let sheetLib = null;
  const loadSheet = () => sheetLib || (sheetLib = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    UI.setLib(s, SHEETJS); s.onload = resolve; s.onerror = reject;
    document.head.append(s);
  }));
  const pad = (n) => String(n).padStart(2, '0');
  const thisYm = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
  const ymOptions = () => {
    const d = new Date(), out = [];
    for (let m = d.getMonth() + 1; m >= 1; m--) out.push(d.getFullYear() + '-' + pad(m));
    /* 지난해 파일이 있으면 지난해 달도 고를 수 있다(1월에 작년 12월 입력). 마감된 달은 서버가 막는다. */
    const prev = d.getFullYear() - 1;
    if ((App.home.kpiYears || []).includes(String(prev))) for (let m = 12; m >= 1; m--) out.push(prev + '-' + pad(m));
    return out;
  };
  /* 직장은 자기 직만, KPI 관리자와 전 직 보기 권한자는 전 직 */
  const inputDepts = () => (UI.hasAny(['KPI_MANAGER', 'MONTHLY_VIEW']) ? KpiData.DEPTS : KpiData.DEPTS.filter((x) => UI.has('KPI_CHECK:' + x)));

  function p3Form(body, ym, dept, data) {
    const ro = data.closed || data.canEdit === false;
    const rows = ((data.detail && data.detail.rows) || []).map((r) => Object.assign({}, r));
    if (!rows.length && data.canEdit === false) { body.replaceChildren(UI.empty('입력한 교육 내역이 없습니다.', 'board', true)); return; }
    if (!rows.length) rows.push({ date: ym + '-01', topic: '', target: '', attend: '' });
    const box = h('div', { class: 'list-edit' });
    const draw = () => box.replaceChildren(...rows.map((r, i) => h('div', { class: 'edu-row' },
      h('input', { type: 'date', value: r.date, 'aria-label': '교육일자', oninput: (e) => { r.date = e.target.value; } }),
      h('input', { value: r.topic, placeholder: '주제', 'aria-label': '주제', oninput: (e) => { r.topic = e.target.value; } }),
      h('input', { value: r.target, inputmode: 'numeric', placeholder: '대상인원', 'aria-label': '대상인원', oninput: (e) => { r.target = e.target.value; } }),
      h('input', { value: r.attend, inputmode: 'numeric', placeholder: '참석인원', 'aria-label': '참석인원', oninput: (e) => { r.attend = e.target.value; } }),
      h('button', { class: 'picker-x', type: 'button', 'aria-label': '행 빼기', onclick: () => { rows.splice(i, 1); draw(); } }, '×'))));
    draw();
    const have = ((data.detail && data.detail.photos) || []).length;
    const picker = PhotoPicker(Math.max(0, 3 - have), '교육 자료', null, { file: true });
    const btn = h('button', { class: 'btn wide', type: 'button', disabled: ro });
    btn.textContent = '저장';
    const wrap = h('div', { class: 'narrow' },
      ro ? h('p', { class: 'sub' }, data.canEdit === false ? '보기 전용입니다. 입력은 그 직 직장과 KPI 관리자가 합니다.' : '마감된 월이라 수정할 수 없습니다.') : '',
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, '교육 내역'), box),
      data.canEdit !== false && [h('button', { class: 'btn ghost', type: 'button', onclick: () => { rows.push({ date: ym + '-01', topic: '', target: '', attend: '' }); draw(); } }, '행 추가'),
        picker.el, btn]);
    if (data.canEdit === false) box.querySelectorAll('input, button').forEach((x) => { if (x.tagName === 'BUTTON') x.remove(); else x.disabled = true; });
    const progress = ProgressBox(wrap);
    btn.onclick = async () => {
      btn.disabled = true;
      let ticket;
      try { ticket = (await Api.call('kpiMonthlySave', { ym, dept, code: 'P3', detail: { rows } })).ticket; }
      catch (e) { UI.toast(e.message, true); btn.disabled = false; return; }
      const finish = () => { UI.toast('저장했습니다.'); btn.disabled = false; };
      const jobs = picker.files.map((file) => ({ file }));
      if (jobs.length) sendPhotos(jobs, ticket, progress, finish); else finish();
    };
    body.replaceChildren(wrap);
  }

  /* 표준서(Q1): 작업표준서 엑셀(TIS)을 올리면 공정 목록을 읽어 제/개정을 반영하고 파일은 자료실에 둔다. 아래 목록에서 한 줄씩 고칠 수도 있다. */
  function q1Form(body, dept, alive) {
    const list = h('div');
    const reload = () => { list.replaceChildren(UI.skeleton(3)); q1List(list, dept, alive); };
    const canEdit = UI.has('KPI_MANAGER') || UI.checkDepts().includes(dept);
    fill(body,
      canEdit && [h('h2', { class: 'block-h' }, '작업표준서(TIS) 올리기'),
      h('p', { class: 'sub' }, '직의 작업표준서 엑셀 파일을 올리면 TIS 시트(공정) 수만큼 표준서 실적이 잡히고, 파일은 자료실에서 누구나 내려받을 수 있습니다.'),
      window.TisUpload({ depts: [dept], dept, onDone: reload })],
      h('h2', { class: 'block-h' }, dept + ' 표준서 목록'), list);
    reload();
  }

  function q1List(body, dept, alive) {
    const load = () => {
      Api.call('standardList', { dept }).then((d) => {
        if (!alive()) return;
        const today = new Date();
        const no = h('input', { placeholder: '번호', 'aria-label': '번호' });
        const proc = h('input', { placeholder: '공정', 'aria-label': '공정' });
        const title = h('input', { placeholder: '제목', 'aria-label': '제목' });
        const kind = UI.select('kind', ['제정', '개정'], '제정');
        const date = h('input', { type: 'date', 'aria-label': '일자', value: today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate()) });
        const save = async () => {
          try { await Api.call('standardSave', { dept, no: no.value, process: proc.value, title: title.value, kind: kind.value, date: date.value }); UI.toast('저장했습니다.'); load(); }
          catch (e) { UI.toast(e.message, true); }
        };
        fill(body,
          d.canEdit && h('details', { class: 'config' }, h('summary', null, '한 줄씩 직접 추가'),
            h('div', { class: 'toolbar wrap-row' }, no, proc, title, kind, date, h('button', { class: 'btn', type: 'button', onclick: save }, '추가'))),
          h('p', { class: 'sub' }, '제정 ' + d.rows.filter((r) => r.v[4] !== '개정').length + '건, 개정 기록 ' + d.rows.filter((r) => r.v[4] === '개정').length + '건'),
          h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
            h('thead', null, h('tr', null, ['번호', '공정', '제목', '구분', '일자', ''].map((x) => h('th', null, x)))),
            h('tbody', null, d.rows.map((r) => h('tr', null, [0, 2, 3, 4, 5].map((i) => h('td', null, r.v[i])),
              h('td', null, d.canEdit && h('button', { class: 'link', type: 'button', onclick: async () => {
                if (!confirm('표준서 "' + r.v[3] + '"(' + r.v[4] + ', ' + r.v[5] + ')을 지울까요? 지우면 되돌릴 수 없습니다.')) return;
                try { await Api.call('standardDelete', { rowNo: r.rowNo, expect: r.v.slice(0, 6) }); load(); } catch (e) { UI.toast(e.message, true); load(); }
              } }, '삭제'))))))));
      }, (e) => { if (alive()) body.replaceChildren(UI.error(e.message, load)); });
    };
    load();
  }

  Router.add('/kpi/monthly', (params, app, alive) => {
    const depts = inputDepts();
    if (!depts.length || UI.has('VIEW_EXEC')) { app.replaceChildren(UI.placeholder('입력 권한이 없습니다')); return; }
    const names = { P1: '다기능 습숙도', P2: '장비면허', P3: '교육이행', Q1: '표준서' };
    const q = new URLSearchParams(Router.path().split('?')[1] || '');
    let code = names[q.get('tab')] ? q.get('tab') : 'P1';
    const deptSel = UI.select('dept', depts, depts[0]);
    const ymSel = UI.select('ym', ymOptions(), thisYm());
    const tabs = h('div', { class: 'tabs center-tabs' });
    const body = h('div');
    /* 습숙표에 저장하지 않은 입력이 있으면 월·직·탭을 바꾸기 전에 묻는다. */
    const mayLeave = () => !body.dirty || confirm('저장하지 않은 습숙표 입력이 있습니다. 버리고 옮길까요?');
    let shown = { dept: deptSel.value, ym: ymSel.value };
    const paint = () => {
      body.dirty = false;
      shown = { dept: deptSel.value, ym: ymSel.value };
      tabs.replaceChildren(...Object.keys(names).map((c) => h('button', { type: 'button', class: 'tab' + (c === code ? ' on' : ''), onclick: () => { if (c !== code && mayLeave()) { code = c; paint(); } } }, names[c])));
      body.replaceChildren(UI.skeleton(4));
      /* 장비면허·표준서는 월과 상관없는 명부라 월 선택을 막는다. 장비면허는 소속을 표 안에서 고른다. */
      ymSel.disabled = code === 'Q1' || code === 'P2';
      deptSel.disabled = code === 'P2';
      if (code === 'Q1') { q1Form(body, deptSel.value, alive); return; }
      if (code === 'P2') { window.LicenseBox(body, alive); return; }
      Api.call('kpiMonthlyGet', { ym: ymSel.value, dept: deptSel.value, code }).then((d) => {
        if (!alive()) return;
        if (code === 'P1') window.P1Grid(body, ymSel.value, deptSel.value, d, alive); else p3Form(body, ymSel.value, deptSel.value, d, alive);
      }, (e) => { if (alive()) body.replaceChildren(UI.error(e.message, paint)); });
    };
    deptSel.onchange = ymSel.onchange = () => { if (mayLeave()) paint(); else { deptSel.value = shown.dept; ymSel.value = shown.ym; } };
    app.replaceChildren(UI.hero('월 입력(직장)', '직장 입력형 지표: 다기능 습숙도, 장비면허, 교육이행, 표준서'), h('section', { class: 'section' }, h('div', { class: 'wrap wide' },
      h('div', { class: 'toolbar center-tools no-print' }, deptSel, ymSel), h('div', { class: 'no-print' }, tabs), body)));
    paint();
  });

  /* ---------- 실적 업로드 ---------- */
  const COLUMN_NAMES = { headerRow: '머리글 행', date: '날짜', no: '이상신고No.', kind: '발생구분', dept: '담당직', part: '품번/수량', process: '발생공정', type: '이상유형', issue: '문제', counter: '대책', note: '비고', worker: '작업자' };

  function toDate(v) {
    if (v === null || v === undefined || v === '') return '';
    if (v instanceof Date) return v.getFullYear() + '-' + pad(v.getMonth() + 1) + '-' + pad(v.getDate());
    if (typeof v === 'number') { const c = window.XLSX.SSF.parse_date_code(v); return c ? c.y + '-' + pad(c.m) + '-' + pad(c.d) : ''; }
    const m = String(v).trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/);
    return m ? m[1] + '-' + pad(m[2]) + '-' + pad(m[3]) : '';
  }

  function calendar(info, reload) {
    const [y, m] = info.ym.split('-').map(Number);
    const first = new Date(y, m - 1, 1).getDay();
    const last = new Date(y, m, 0).getDate();
    const days = new Set(info.days);
    /* 생산계획이 있는 달은 계획에 대수가 있는 날만 생산일, 나머지는 휴무. 없는 달은 직접 지정한 휴무일을 쓴다. */
    const byPlan = Array.isArray(info.planDays);
    const plan = new Set(info.planDays || []);
    const hol = new Set(info.holidays);
    const isOff = (iso) => (byPlan ? !plan.has(iso) : hol.has(iso));
    const canToggle = info.canHoliday && !byPlan;
    const cells = [];
    ['일', '월', '화', '수', '목', '금', '토'].forEach((d) => cells.push(h('div', { class: 'cal-h' }, d)));
    for (let i = 0; i < first; i++) cells.push(h('div'));
    for (let d = 1; d <= last; d++) {
      const iso = info.ym + '-' + pad(d);
      const state = days.has(iso) ? 'done' : isOff(iso) ? 'off' : iso <= info.today ? 'miss' : '';
      const label = { off: '휴무', done: '업로드', miss: '미업로드', '': '' }[state];
      cells.push(h(canToggle ? 'button' : 'div', {
        class: 'cal-d ' + state, type: canToggle ? 'button' : null,
        onclick: canToggle ? async () => {
          try { await Api.call('holidaySave', { date: iso, on: !hol.has(iso) }); reload(); } catch (e) { UI.toast(e.message, true); }
        } : null
      }, h('span', null, d), h('small', null, label)));
    }
    return h('div', null, h('h2', { class: 'block-h' }, m + '월 업로드 현황'), h('div', { class: 'calendar' }, cells),
      byPlan ? h('p', { class: 'hint' }, m + '월 생산계획에 맞춰 생산일은 업로드 대상, 나머지는 휴무로 표시합니다.')
        : h('p', { class: 'hint' }, m + '월 생산계획이 아직 없습니다.' + (info.canHoliday ? ' 날짜를 누르면 휴무일로 지정하거나 해제합니다.' : '')));
  }

  /* xlsx 안의 그림을 행별로 뽑는다(2026-12-15). 엑셀 파일은 zip이라 브라우저 기본 기능(DecompressionStream)으로 풀고,
     시트 → 그림 영역(drawing) → 이미지 순서로 따라가 그림이 놓인 시작 행에 붙인다. 결과: Map(엑셀 행 번호(1부터) → [{ bytes, ext }]) */
  async function unzipAll(buf) {
    const u = new Uint8Array(buf), dv = new DataView(buf), td = new TextDecoder();
    let e = u.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('zip이 아닙니다.');
    const n = dv.getUint16(e + 10, true);
    let q = dv.getUint32(e + 16, true);
    const files = {};
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(q, true) !== 0x02014b50) break;
      const nl2 = dv.getUint16(q + 28, true), el = dv.getUint16(q + 30, true), cl = dv.getUint16(q + 32, true);
      files[td.decode(u.subarray(q + 46, q + 46 + nl2))] = { method: dv.getUint16(q + 10, true), size: dv.getUint32(q + 20, true), off: dv.getUint32(q + 42, true) };
      q += 46 + nl2 + el + cl;
    }
    const get = async (name) => {
      const f = files[name];
      if (!f) return null;
      const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true);
      const raw = u.subarray(start, start + f.size);
      if (f.method === 0) return raw;
      return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    };
    return { has: (name) => !!files[name], get };
  }

  async function xlsxPhotos(buf, sheetName) {
    const out = new Map();
    const u8 = new Uint8Array(buf, 0, 2);
    if (u8[0] !== 0x50 || u8[1] !== 0x4b) return out;
    const z = await unzipAll(buf);
    if (!z.has('xl/workbook.xml')) return out;
    const td = new TextDecoder();
    const xml = async (name) => { const b = await z.get(name); return b ? new DOMParser().parseFromString(td.decode(b), 'application/xml') : null; };
    const resolve = (base, target) => {
      if (target.startsWith('/')) return target.slice(1);
      const parts = base.split('/'); parts.pop();
      target.split('/').forEach((t) => { if (t === '..') parts.pop(); else if (t !== '.') parts.push(t); });
      return parts.join('/');
    };
    const rels = async (file) => {
      const dir = file.slice(0, file.lastIndexOf('/') + 1), base = file.slice(file.lastIndexOf('/') + 1);
      const d = await xml(dir + '_rels/' + base + '.rels');
      const m = {};
      if (d) [...d.getElementsByTagName('Relationship')].forEach((r) => { m[r.getAttribute('Id')] = { type: r.getAttribute('Type'), to: resolve(file, r.getAttribute('Target')) }; });
      return m;
    };
    const wb = await xml('xl/workbook.xml');
    const sh = [...wb.getElementsByTagName('sheet')].find((x) => x.getAttribute('name') === sheetName);
    if (!sh) return out;
    const rid = sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || sh.getAttribute('r:id');
    const wbRels = await rels('xl/workbook.xml');
    if (!wbRels[rid]) return out;
    const sheetFile = wbRels[rid].to;
    const sheetRels = await rels(sheetFile);
    const dr = Object.values(sheetRels).find((r) => /\/drawing$/.test(r.type));
    if (!dr) return out;
    const drawing = await xml(dr.to);
    const drRels = await rels(dr.to);
    if (!drawing) return out;
    for (const a of [...drawing.documentElement.children]) {
      const from = a.getElementsByTagNameNS('*', 'from')[0], blip = a.getElementsByTagNameNS('*', 'blip')[0];
      if (!from || !blip) continue;
      const row = Number(from.getElementsByTagNameNS('*', 'row')[0].textContent) + 1;
      const rel = drRels[blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || blip.getAttribute('r:embed')];
      if (!rel) continue;
      const bytes = await z.get(rel.to);
      if (!bytes) continue;
      if (!out.has(row)) out.set(row, []);
      out.get(row).push({ bytes, ext: (rel.to.split('.').pop() || 'png').toLowerCase() });
    }
    return out;
  }
  const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp' };
  window.XlsTools = { loadSheet, unzipAll };   /* 우수개선 일괄 올리기(best-import.js)에서 같이 쓴다 */

  /* 직접 입력: 휴대폰으로 사진을 찍거나 고르고 내용을 적어 1건씩 올린다(KPI 실적 작성과 같은 방식). 파일 업로드와 따로 쓸 수 있다. */
  function abnormalManual(today, reload) {
    const date = h('input', { type: 'date', value: today, max: today, 'aria-label': '발생일' });
    const kind = h('select', { 'aria-label': '발생구분' }, ['이상신고', '비가동'].map((x) => h('option', { value: x }, x)));
    const dept = h('select', { 'aria-label': '담당직' }, KpiData.DEPTS.map((x) => h('option', { value: x }, x)));
    const worker = h('input', { 'aria-label': '작업자', placeholder: '작업자 이름' });
    const part = h('input', { 'aria-label': '품번', placeholder: '품번' });
    const qty = h('input', { 'aria-label': '수량', placeholder: '수량', inputmode: 'numeric' });
    const process = h('input', { 'aria-label': '발생공정', placeholder: '발생공정' });
    const type = h('input', { 'aria-label': '이상유형', placeholder: '이상유형' });
    const no = h('input', { 'aria-label': '이상신고No.', placeholder: '비우면 자동 번호' });
    const issue = h('textarea', { rows: 3, 'aria-label': '문제', placeholder: 'ISSUE (문제)' });
    const counter = h('textarea', { rows: 3, 'aria-label': '대책', placeholder: 'COUNTERMEASURE (대책)' });
    const note = h('input', { 'aria-label': '비고' });
    const pics = h('input', { type: 'file', accept: 'image/*', multiple: true, 'aria-label': '사진' });
    const count = h('p', { class: 'hint' }, '사진은 최대 5장입니다. 휴대폰에서는 카메라로 바로 찍거나 앨범에서 고를 수 있습니다.');
    pics.onchange = () => { count.textContent = pics.files.length ? '사진 ' + Math.min(5, pics.files.length) + '장을 올립니다.' + (pics.files.length > 5 ? ' (5장까지만)' : '') : '사진은 최대 5장입니다.'; };
    const result = h('p', { class: 'sub' });
    const save = h('button', { class: 'btn', type: 'button', onclick: async () => {
      if (!issue.value.trim()) { result.textContent = '문제 내용을 입력해 주세요.'; return; }
      save.disabled = true;
      try {
        const ids = [];
        const files = [...pics.files].slice(0, 5);
        for (let i = 0; i < files.length; i++) {
          result.textContent = '사진을 올리는 중입니다. (' + (i + 1) + '/' + files.length + ')';
          ids.push((await Api.call('uploadPhoto', { date: date.value, data: await ImageTool.compress(files[i]) })).fileId);
        }
        result.textContent = '저장하는 중입니다.';
        const r = await Api.call('abnormalAdd', { date: date.value, kind: kind.value, dept: dept.value, worker: worker.value, part: [part.value.trim(), qty.value.trim()].filter(Boolean).join(' / '), process: process.value, type: type.value, no: no.value, issue: issue.value, counter: counter.value, note: note.value, photos: ids });
        UI.toast('저장했습니다. (' + r.no + ')');
        reload();
      } catch (e) { result.textContent = e.message; save.disabled = false; }
    } }, '저장');
    const recent = h('div');
    Api.call('abnormalList', { ym: today.slice(0, 7) }).then((d) => {
      const mine = d.items.filter((x) => x.manual);
      if (!mine.length) return;
      recent.replaceChildren(h('h3', { class: 'block-h' }, '이번 달 직접 입력한 건'), ...mine.map((x) => h('article', { class: 'item' },
        h('p', { class: 'sub' }, x.date + ' · ' + x.dept + ' · ' + x.kind + ' · ' + x.no + (x.photos.length ? ' · 사진 ' + x.photos.length + '장' : '')),
        h('p', { class: 'pre' }, x.issue),
        h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
          if (!confirm('이 건을 지울까요?')) return;
          try { await Api.call('abnormalDelete', { id: x.id, year: today.slice(0, 4) }); UI.toast('지웠습니다.'); reload(); } catch (e) { UI.toast(e.message, true); }
        } }, '삭제'))));
    }, () => {});
    return h('div', { class: 'abn-manual' },
      h('div', { class: 'cfg-grid' }, UI.field('발생일', date), UI.field('발생구분', kind), UI.field('담당직', dept), UI.field('작업자', worker),
        UI.field('품번', part), UI.field('수량', qty), UI.field('발생공정', process), UI.field('이상유형', type), UI.field('이상신고No.', no)),
      UI.field('문제', issue), UI.field('대책', counter), UI.field('비고', note), UI.field('사진', pics), count,
      h('div', { class: 'row-btns' }, save), result, recent);
  }

  /* 실적 작성 메뉴(kpi.js)의 '이상발생' 탭에서 쓴다. */
  window.AbnormalManual = abnormalManual;

  /* 이상발생: 기간을 고르지 않는다. 파일 전체에서 올해 자료를 읽어, 마감한 달과 이미 올라간 날짜는 빼고 나머지를 월별로 올린다.
     올릴 날짜 = 그 달의 생산일(생산계획 또는 지정 휴무 기준)과 파일에 건이 있는 날. 이상이 없는 날은 0건으로 처리한다. */
  function abnormalTab(host, info, reload) {
    const file = h('input', { type: 'file', accept: '.xlsx,.xls,.xlsb,.csv' });
    const sheetSel = h('select', { 'aria-label': '시트 선택', hidden: true });
    const preview = h('div');
    let workbook = null;
    const c = info.config;
    const year = info.today.slice(0, 4);
    sheetSel.onchange = () => build();

    file.onchange = async () => {
      const f = file.files[0];
      if (!f) return;
      preview.replaceChildren(UI.skeleton(3));
      try {
        await loadSheet();
        workbook = window.XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
        sheetSel.replaceChildren(...workbook.SheetNames.map((n) => h('option', { value: n }, n)));
        const pick = workbook.SheetNames.find((n) => n.includes(year));
        if (pick) sheetSel.value = pick;
        sheetSel.hidden = false;
        build();
      } catch (e) { preview.replaceChildren(h('p', { class: 'form-error' }, '파일을 읽지 못했습니다. 엑셀 파일인지 확인해 주세요.')); }
    };

    const dayList = (ym, cutoff) => {
      const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
      const out = [];
      for (let d = 1; d <= last; d++) { const iso = ym + '-' + pad(d); if (iso <= cutoff) out.push(iso); }
      return out;
    };

    async function build() {
      const X = window.XLSX;
      const ws = workbook.Sheets[sheetSel.value];
      const grid = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
      const rng = ws['!ref'] ? X.utils.decode_range(ws['!ref']) : { s: { r: 0, c: 0 } };
      const top = rng.s.r, left = rng.s.c; /* grid[i]의 엑셀 행 번호 = top + i + 1, grid 열 번호 = 엑셀 열 - left */
      const col = (k) => (c[k] ? X.utils.decode_col(c[k]) - left : -1);
      const cell = (r, k) => { const i = col(k); return i < 0 ? '' : String(r[i] === undefined ? '' : r[i]).trim(); };
      const all = grid.map((r, i) => ({ xl: top + i + 1, r })).slice(c.headerRow - top).map(({ xl, r }) => ({ xl, date: toDate(r[col('date')]), no: cell(r, 'no'), kind: cell(r, 'kind'), dept: cell(r, 'dept'), part: cell(r, 'part'), process: cell(r, 'process'), type: cell(r, 'type'), issue: cell(r, 'issue'), counter: cell(r, 'counter'), note: cell(r, 'note'), worker: cell(r, 'worker') }))
        .filter((r) => r.date && r.kind && r.date.slice(0, 4) === year && r.date <= info.today);
      if (!all.length) { preview.replaceChildren(h('p', { class: 'form-error' }, '올해(' + year + '년) 이상발생 자료가 없습니다. 시트를 확인해 주세요.')); return; }
      const lastDate = all.reduce((m, r) => (r.date > m ? r.date : m), '');
      const firstYm = all.reduce((m, r) => (r.date < m ? r.date : m), '9999').slice(0, 7);
      const infos = {};
      for (let m = Number(firstYm.slice(5)); m <= Number(info.today.slice(5, 7)); m++) {
        const ym = year + '-' + pad(m);
        try { infos[ym] = await Api.call('uploadInfo', { ym }); } catch (e) { preview.replaceChildren(h('p', { class: 'form-error' }, e.message)); return; }
      }
      let pics = new Map();
      try { pics = await xlsxPhotos(await file.files[0].arrayBuffer(), sheetSel.value); } catch (e) { pics = new Map(); }
      const toToday = h('input', { type: 'checkbox' });
      const result = h('p', { class: 'sub' });
      const box = h('div');
      const plan = () => {
        const cutoff = toToday.checked ? info.today : lastDate;
        return Object.keys(infos).sort().filter((ym) => ym <= cutoff.slice(0, 7)).map((ym) => {
          const mi = infos[ym];
          const shut = (mi.closed || info.closed || []).includes(ym);
          const done = new Set(mi.days), plans = new Set(mi.planDays || []), hol = new Set(mi.holidays || []);
          const off = (d) => (Array.isArray(mi.planDays) ? !plans.has(d) : hol.has(d));
          const inMonth = all.filter((r) => r.date.slice(0, 7) === ym);
          const hasRow = new Set(inMonth.map((r) => r.date));
          const dates = shut ? [] : dayList(ym, cutoff).filter((d) => !done.has(d) && (hasRow.has(d) || !off(d)));
          const set = new Set(dates);
          const rows = inMonth.filter((r) => set.has(r.date));
          return { ym, shut, dates, rows, skipRows: inMonth.length - rows.length, photos: rows.reduce((n, r) => n + (pics.get(r.xl) || []).length, 0) };
        });
      };
      const apply = h('button', { class: 'btn', type: 'button', onclick: async () => {
        const todo = plan().filter((x) => x.dates.length);
        if (!todo.length) { result.textContent = '올릴 내용이 없습니다.'; return; }
        apply.disabled = true;
        result.textContent = '반영하는 중입니다.';
        let okMonths = 0;
        try {
          let fileId = '';
          const f = file.files[0];
          if (f.size <= 10485760) {
            const bytes = new Uint8Array(await f.arrayBuffer());
            let bin = '';
            for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
            fileId = (await Api.call('uploadOriginal', { name: f.name, date: todo[0].dates[0], data: btoa(bin) })).fileId;
          } else UI.toast('10MB를 넘어 원본 파일은 저장하지 않았습니다.');
          let nd = 0, nr = 0, np = 0;
          const total = todo.reduce((n, x) => n + x.photos, 0);
          for (const x of todo) {
            const send = [];
            for (const row of x.rows) {
              const ids = [];
              for (const pic of (pics.get(row.xl) || []).slice(0, 5)) {
                result.textContent = '사진을 올리는 중입니다. (' + (np + 1) + '/' + total + ')';
                try {
                  const data = await ImageTool.compress(new File([pic.bytes], 'p.' + pic.ext, { type: MIME[pic.ext] || 'image/png' }));
                  ids.push((await Api.call('uploadPhoto', { date: row.date, data })).fileId);
                } catch (err) { /* 읽을 수 없는 그림은 건너뛴다 */ }
                np++;
              }
              send.push(Object.assign({}, row, { photos: ids }));
            }
            result.textContent = '반영하는 중입니다.';
            const r = await Api.call('uploadSave', { dates: x.dates, rows: send, fileId, overwrite: false });
            okMonths++; nd += r.dates; nr += r.rows;
          }
          UI.toast('완료: ' + okMonths + '개월, ' + nd + '일, ' + nr + '건, 사진 ' + np + '장을 반영했습니다.');
          reload();
        } catch (e) { result.textContent = (okMonths ? okMonths + '개월은 반영했고, 그 뒤에서 멈췄습니다. ' : '') + e.message; apply.disabled = false; }
      } }, '반영');
      const paint = () => {
        const list = plan();
        const total = list.reduce((s, x) => s + x.rows.length, 0), days = list.reduce((s, x) => s + x.dates.length, 0);
        apply.disabled = !days;
        fill(box,
          h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
            h('thead', null, h('tr', null, ['월', '올릴 날짜', '올릴 건수', '사진', '제외한 건수', '상태'].map((x) => h('th', null, x)))),
            h('tbody', null, list.map((x) => h('tr', null, h('td', null, x.ym), h('td', { class: 'num' }, x.dates.length), h('td', { class: 'num' }, x.rows.length), h('td', { class: 'num' }, x.photos), h('td', { class: 'num' }, x.skipRows),
              h('td', null, x.shut ? '마감(제외)' : x.dates.length ? '신규' : '올릴 것 없음')))))),
          h('p', { class: 'sub' }, '총 ' + days + '일, ' + total + '건을 올립니다. 이미 올라간 날짜와 마감한 달은 건너뜁니다.'));
      };
      toToday.onchange = paint;
      paint();
      /* 사진만 보충: 이미 올라간(마감한 달 포함) 건에 이상신고No.로 사진을 붙인다. 내용·숫자는 바꾸지 않는다. */
      const withPics = all.filter((r) => r.no && (pics.get(r.xl) || []).length);
      const suppResult = h('p', { class: 'sub' });
      const supp = h('button', { class: 'btn ghost', type: 'button', disabled: !withPics.length, onclick: async () => {
        supp.disabled = true;
        suppResult.textContent = '확인하는 중입니다.';
        try {
          const need = new Set((await Api.call('abnormalPhotoNeed', { year, nos: withPics.map((r) => r.no) })).need);
          const todo = withPics.filter((r) => need.has(r.no));
          if (!todo.length) { suppResult.textContent = '사진을 붙일 건이 없습니다. (이미 사진이 있거나 사이트에 없는 건입니다)'; supp.disabled = false; return; }
          const total = todo.reduce((n, r) => n + Math.min(5, pics.get(r.xl).length), 0);
          let np = 0, done = 0, miss = 0, batch = [];
          const flush = async () => {
            if (!batch.length) return;
            const r = await Api.call('abnormalPhotoAttach', { year, items: batch });
            done += r.attached; miss += r.missing.length; batch = [];
          };
          for (const row of todo) {
            const ids = [];
            for (const pic of pics.get(row.xl).slice(0, 5)) {
              suppResult.textContent = '사진을 올리는 중입니다. (' + (np + 1) + '/' + total + ')';
              try {
                const data = await ImageTool.compress(new File([pic.bytes], 'p.' + pic.ext, { type: MIME[pic.ext] || 'image/png' }));
                ids.push((await Api.call('uploadPhoto', { date: row.date, data })).fileId);
              } catch (err) { /* 읽을 수 없는 그림은 건너뛴다 */ }
              np++;
            }
            if (ids.length) batch.push({ no: row.no, photos: ids });
            if (batch.length >= 20) await flush();
          }
          await flush();
          suppResult.textContent = '완료: ' + done + '건에 사진을 붙였습니다.' + (miss ? ' (사이트에 없는 ' + miss + '건은 건너뜀)' : '');
          UI.toast(suppResult.textContent);
        } catch (e) { suppResult.textContent = e.message; }
        supp.disabled = false;
      } }, '사진만 보충 (사진 ' + withPics.length + '건)');
      fill(preview, box,
        h('label', { class: 'check' }, toToday, h('span', null, '파일의 마지막 날짜(' + lastDate + ') 이후 오늘까지도 이상 없음(0건)으로 처리합니다')),
        h('div', { class: 'row-btns' }, apply), result,
        h('p', { class: 'hint' }, '이미 올라간 건(마감한 달 포함)에 사진이 없으면, 아래 버튼으로 사진만 붙일 수 있습니다. 내용과 숫자는 바뀌지 않습니다.'),
        h('div', { class: 'row-btns' }, supp), suppResult);
    }

    const cfgInputs = {};
    const cfg = h('details', { class: 'config' }, h('summary', null, '열 위치 설정'),
      h('div', { class: 'cfg-grid' }, Object.keys(COLUMN_NAMES).map((k) => { cfgInputs[k] = h('input', { value: c[k], 'aria-label': COLUMN_NAMES[k] }); return UI.field(COLUMN_NAMES[k], cfgInputs[k]); })),
      h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
        const body = {};
        Object.keys(cfgInputs).forEach((k) => { body[k] = cfgInputs[k].value; });
        try { await Api.call('uploadConfigSave', body); UI.toast('저장했습니다.'); reload(); } catch (e) { UI.toast(e.message, true); }
      } }, '열 위치 저장'));
    fill(host, calendar(info, reload),
      h('h2', { class: 'block-h' }, '파일 올리기'),
      UI.field('엑셀 파일', file), sheetSel, preview, cfg);
  }

  /* 순환재고: 재고정확도 파일의 Data 시트를 '재고실사계획년월'별로 나눠 계산한다.
     품목기준 = 1 - 불일치 건 / 실사 건(파일 Sheet1과 같은 방식), 금액기준 = 1 - |차이금액 합| / 전산금액 합,
     재고보정 = |차이금액 합|(백만원). 금액기준·재고보정·클레임은 반영 전에 고칠 수 있다. */
  function inventoryTab(host, info, reload) {
    const file = h('input', { type: 'file', accept: '.xlsx,.xls,.xlsb,.csv' });
    const preview = h('div');
    const num = (v) => { const n = Number(String(v === undefined || v === null ? '' : v).replace(/,/g, '')); return isNaN(n) ? 0 : n; };
    const ymOf = (v) => {
      if (v instanceof Date) return v.getFullYear() + '-' + pad(v.getMonth() + 1);
      const m = String(v || '').trim().match(/^(\d{4})[-./](\d{1,2})/);
      return m ? m[1] + '-' + pad(m[2]) : '';
    };
    file.onchange = async () => {
      const f = file.files[0];
      if (!f) return;
      preview.replaceChildren(UI.skeleton(3));
      let grid = null;
      try {
        await loadSheet();
        const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
        for (const name of wb.SheetNames) {
          const g = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
          if (g.length && g[0].map(String).includes('일치여부')) { grid = g; break; }
        }
      } catch (e) { grid = null; }
      if (!grid) { preview.replaceChildren(h('p', { class: 'form-error' }, '일치여부 열이 있는 시트를 찾지 못했습니다. 재고정확도 파일인지 확인해 주세요.')); return; }
      const head = grid[0].map((x) => String(x).trim());
      const at = (n) => head.indexOf(n);
      const need = ['재고실사계획년월', '일치여부', '전산금액', '차이금액'];
      if (need.some((n) => at(n) < 0)) { preview.replaceChildren(h('p', { class: 'form-error' }, '필요한 열(' + need.join(', ') + ')이 없습니다.')); return; }
      const year = info.today.slice(0, 4), nowYm = info.today.slice(0, 7);
      const byYm = {};
      grid.slice(1).forEach((r) => {
        const ym = ymOf(r[at('재고실사계획년월')]);
        if (!ym || String(r[at('일치여부')]).trim() === '') return;
        const x = (byYm[ym] = byYm[ym] || { total: 0, miss: 0, sys: 0, diff: 0 });
        x.total++;
        if (String(r[at('일치여부')]).trim() !== '일치') x.miss++;
        x.sys += num(r[at('전산금액')]);
        x.diff += num(r[at('차이금액')]);
      });
      const inYear = Object.keys(byYm).filter((m) => m.slice(0, 4) === year && m <= nowYm).sort();
      /* 누적 파일에는 마감한 달도 들어 있다. 서버는 마감한 달이 섞이면 전체를 거절하므로 빼고 올린다. */
      const shut = inYear.filter((m) => (info.closed || []).includes(m));
      const months = inYear.filter((m) => !shut.includes(m));
      const skipped = shut.length ? h('p', { class: 'work-note' }, '마감한 달은 제외했습니다: ' + shut.join(', ') + '. 고치려면 먼저 마감을 해제해 주세요.') : null;
      if (!months.length) { fill(preview, skipped, h('p', { class: 'form-error' }, inYear.length ? '반영할 수 있는 달이 없습니다.' : '올해 반영할 월이 없습니다.')); return; }
      const r4 = (n) => Math.round(n * 10000) / 10000;
      const rows = months.map((m) => {
        const x = byYm[m];
        return { ym: m, total: x.total, miss: x.miss, item: r4(1 - x.miss / x.total), amount: r4(x.sys ? 1 - Math.abs(x.diff) / x.sys : 1), adjust: r4(Math.abs(x.diff) / 1e6), claim: 0 };
      });
      const existing = months.filter((m) => info.inventoryMonths.includes(m));
      const input = (r, k) => h('input', { class: 'cell', value: r[k], inputmode: 'decimal', 'aria-label': k, oninput: (e) => { r[k] = e.target.value; } });
      const over = h('input', { type: 'checkbox' });
      const result = h('p', { class: 'sub' });
      const apply = h('button', { class: 'btn', type: 'button', onclick: async () => {
        if (existing.length && !over.checked) { result.textContent = '덮어쓰기에 체크해 주세요.'; return; }
        apply.disabled = true;
        result.textContent = '반영하는 중입니다.';
        try {
          let fileId = '';
          const f2 = file.files[0];
          if (f2.size <= 10485760) {
            const bytes = new Uint8Array(await f2.arrayBuffer());
            let bin = '';
            for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
            fileId = (await Api.call('uploadOriginal', { kind: 'inventory', name: f2.name, date: months[months.length - 1] + '-01', data: btoa(bin) })).fileId;
          }
          const r = await Api.call('uploadInventory', { rows: rows.map((x) => ({ ym: x.ym, item: x.item, amount: x.amount, adjust: x.adjust, claim: x.claim })), fileId, overwrite: over.checked });
          UI.toast('완료: ' + r.months + '개월을 반영했습니다.');
          reload();
        } catch (e) { result.textContent = e.message; apply.disabled = false; }
      } }, '반영');
      fill(preview,
        skipped,
        h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
          h('thead', null, h('tr', null, ['연월', '실사 건', '불일치 건', '품목기준', '금액기준', '재고보정(백만원)', '클레임(백만원)', '상태'].map((x) => h('th', null, x)))),
          h('tbody', null, rows.map((r) => h('tr', null, h('td', null, r.ym), h('td', { class: 'num' }, r.total), h('td', { class: 'num' }, r.miss),
            h('td', { class: 'num' }, (r.item * 100).toFixed(2) + '%'), h('td', null, input(r, 'amount')), h('td', null, input(r, 'adjust')), h('td', null, input(r, 'claim')),
            h('td', null, existing.includes(r.ym) ? '덮어쓰기' : '신규')))))),
        h('p', { class: 'hint' }, '금액기준은 1 = 100%입니다. 금액기준, 재고보정, 클레임은 반영 전에 고칠 수 있습니다.'),
        existing.length > 0 && h('label', { class: 'check' }, over, h('span', null, '이미 올라간 ' + existing.length + '개월을 덮어씁니다')),
        h('div', { class: 'row-btns' }, apply), result);
    };
    fill(host, h('h2', { class: 'block-h' }, '순환재고 파일 올리기'),
      h('p', { class: 'sub' }, '재고정확도 파일을 올리면 월별로 나눠 계산합니다. 올해 반영된 월: ' + (info.inventoryMonths.join(', ') || '없음')),
      UI.field('엑셀 파일', file), preview);
  }

  function historyTable(info) {
    return h('div', null, h('h2', { class: 'block-h' }, '업로드 이력'), h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
      h('thead', null, h('tr', null, ['대상일자', '업로더', '행 수', '일시', '원본'].map((x) => h('th', null, x)))),
      h('tbody', null, info.history.map((r) => h('tr', null, h('td', null, r.date), h('td', null, r.by), h('td', { class: 'num' }, r.rows), h('td', null, r.at),
        h('td', null, r.hasFile && h('button', { class: 'link', type: 'button', onclick: async () => {
          try {
            const f = await Api.call('uploadFile', { id: r.id });
            const a = h('a', { href: 'data:application/octet-stream;base64,' + f.data, download: f.name });
            a.click();
          } catch (e) { UI.toast(e.message, true); }
        } }, '원본 보기'))))))));
  }

  Router.add('/kpi/upload', (params, app, alive) => {
    if (!UI.hasAny(['UPLOAD_ABNORMAL', 'UPLOAD_INVENTORY', 'ADMIN', 'VIEW_EXEC']) && !UI.canWriteBest()) { app.replaceChildren(UI.placeholder('권한이 없습니다')); return; }
    const body = h('div', { class: 'wrap' }, UI.skeleton(6));
    const q = new URLSearchParams(Router.path().split('?')[1] || '');
    let tab = q.get('tab') || '';
    let bestForm = null;
    const load = () => {
      Api.call('uploadInfo', {}).then((info) => {
        if (!alive()) return;
        const names = {};
        if (info.tabs.abnormal) names.abnormal = '이상발생·비가동(일별)';
        if (info.tabs.inventory) names.inventory = '순환재고(월별)';
        /* 개선사항(C1): 관제와 관리자 직급이 등록한다(2026-11-17 실적 작성에서 옮김). */
        if (info.tabs.best) names.best = '개선사항';
        if (!names[tab]) tab = Object.keys(names)[0] || '';
        const content = h('div');
        const uploader = info.tabs.abnormal || info.tabs.inventory || UI.has('VIEW_EXEC');
        fill(body,
          Object.keys(names).length > 1 && h('div', { class: 'tabs center-tabs' }, Object.keys(names).map((k) => h('button', { class: 'tab' + (k === tab ? ' on' : ''), type: 'button', onclick: () => { tab = k; load(); } }, names[k]))),
          content, tab !== 'best' && uploader ? historyTable(info) : null);
        if (tab === 'abnormal') abnormalTab(content, info, load);
        else if (tab === 'inventory') inventoryTab(content, info, load);
        else if (tab === 'best') {
          bestForm = bestForm || window.KpiBestForm();
          fill(content, h('h2', { class: 'block-h' }, '개선사항 등록'),
            h('p', { class: 'sub' }, '사내물류팀 단위로 저장되어 팀 전체 현황(C1 개선사항)에 바로 반영됩니다. 과장·팀장이 검토해 우수개선현황에 올립니다.'), bestForm,
            UI.hasAny(['BEST_REVIEW', 'ADMIN']) && window.BestImport ? window.BestImport() : null);
        } else if (!Object.keys(names).length) content.append(h('p', { class: 'sub center' }, '업로드 이력만 볼 수 있습니다.'));
      }, (e) => { if (alive()) body.replaceChildren(UI.error(e.message, load)); });
    };
    app.replaceChildren(UI.hero('실적 업로드(관제)'), h('section', { class: 'section' }, body));
    load();
  });
})();
