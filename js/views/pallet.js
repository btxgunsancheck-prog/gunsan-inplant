/* 팔레트 실적(Q3, 2026-11-17): 전담 작업자가 사진과 작업 내용을 등록하면 바로 팀 전체 KPI(팔레트 개선/보수)에 반영된다.
   구분은 신규제작, 개선(개조), 보수. 팀장·과장·공장은 잘못된 건을 집계에서 빼거나 되돌린다. 열람은 전원(외부 열람 제외). */
(() => {
  const KINDS = ['신규제작', '개선(개조)', '보수', '도색'];
  const KIND_CLASS = { 신규제작: 'good', '개선(개조)': 'warn', 보수: '', 도색: '' };
  /* 연간계약(2026-12-21): 등급별 수량과 작업 시간을 같은 실적에 받아 KPI 건수와 계약 정산을 따로 모은다. 정산월은 26일~다음 달 25일. */
  const GRADE_NAME = { A: '구조물', B: '3단 이상', C: '평대차 대형·2단', D: '1단·평대차', E: '부분품' };
  const CGRADES = { 신규제작: ['A', 'B', 'C', 'D', 'E'], 도색: ['A', 'B', 'C', 'D'] };
  const WORK_KINDS = ['개선(개조)', '보수']; /* 계약 제외: 수량과 작업 시간만 남긴다 */
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const toMin = (s) => { const [a, b] = String(s).split(':'); return Number(a) * 60 + Number(b); };
  const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
  /* 시작~종료에서 점심(12:00~13:00)과 쉬는 시간(15:00~15:10)을 뺀 분. 서버와 같은 계산. */
  const netMin = (s, e) => e - s - overlap(s, e, 720, 780) - overlap(s, e, 900, 910);
  const dowOf = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const dayLabel = (d) => d.slice(5).replace('-', '/') + '(' + DOW[dowOf(d)] + ')';
  const hText = (min) => Math.floor(min / 60) + '시간' + (min % 60 ? ' ' + (min % 60) + '분' : '');
  const won = (n) => Number(n).toLocaleString('ko-KR') + '원';
  const settleMonth = (d) => { let y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); if (Number(d.slice(8, 10)) >= 26) { m++; if (m > 12) { m = 1; y++; } } return y + '-' + String(m).padStart(2, '0'); };
  const itemsText = (lines) => {
    const g = {};
    lines.forEach((l) => { (g[l.grade] = g[l.grade] || { qty: l.qty, items: [] }).items.push(l.item); });
    return Object.keys(g).sort().map((k) => k + '등급 ' + g[k].qty + '대(' + g[k].items.join('+') + ')').join(', ');
  };
  const PAGE = 20;
  const canWrite = () => !UI.has('VIEW_EXEC') && UI.hasAny(['PALLET_WRITE', 'ADMIN']);

  /* 설계비 포함 여부는 팀장(정산 권한)만 정한다. 정산 화면에서도 같은 것을 쓴다. */
  function designControl(it, c, done) {
    const grades = c.lines.filter((l) => l.item === '제작').map((l) => l.grade);
    if (!grades.length) return null;
    const boxes = grades.map((g) => h('input', { type: 'checkbox', checked: c.lines.some((l) => l.item === '설계' && l.grade === g) }));
    const save = h('button', { class: 'btn mini' + (c.designPending ? '' : ' ghost'), type: 'button', onclick: async () => {
      const design = {};
      grades.forEach((g, i) => { design[g] = boxes[i].checked; });
      save.disabled = true;
      try { await Api.call('palletDesign', { id: it.id, design }); UI.toast('설계비를 확인했습니다.'); done(); } catch (e) { UI.toast(e.message, true); save.disabled = false; }
    } }, c.designPending ? '설계비 확인' : '설계비 다시 저장');
    return h('div', { class: 'pal-design no-print' },
      h('span', { class: 'chip ' + (c.designPending ? 'warn' : '') }, c.designPending ? '설계비 확인 필요' : '설계비 확인됨'),
      ...grades.map((g, i) => h('label', { class: 'pal-chk' }, boxes[i], g + '등급 설계비 포함')), save);
  }
  window.PalletDesign = designControl;

  /* 카드 아래 계약 줄: 등급·수량, 공수, 도면. 금액은 정산 권한자에게만 온다. */
  function contractLine(it, done) {
    const c = it.contract;
    if (!c) return null;
    const work = WORK_KINDS.includes(c.kind);
    const parts = [work ? '수량 ' + c.lines[0].qty + '대' : itemsText(c.lines), '공수 ' + c.hours + 'h' + (c.times.some((t) => t.sp) ? '(특근 포함)' : '')];
    if (!work) parts.push(c.ym ? '정산 ' + c.ym.replace('-', '년 ') + '월' : '정산 대상 아님');
    if (c.ym && c.amount !== undefined) parts.push(won(c.amount));
    const boss = c.amount !== undefined;
    if (!boss && c.designPending && c.kind !== '도색') parts.push('설계비 팀장 확인 대기');
    const dl = c.dwg.map((f) => h('button', { class: 'btn ghost mini', type: 'button', onclick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { const r = await Api.call('palletDwgFile', { id: it.id, fileId: f.id }); UI.saveBytes([UI.fromBase64(r.data)], r.name); } catch (err) { UI.toast(err.message, true); }
      b.disabled = false;
    } }, '도면 ' + f.name));
    return h('div', { class: 'pal-contract' }, h('p', { class: 'sub' }, (work ? '작업 · ' : '계약 · ') + parts.join(' · ')), boss && c.kind !== '도색' ? designControl(it, c, done) : null, dl.length ? h('div', { class: 'row-btns no-print' }, ...dl) : null);
  }

  const photoRow = (ids) => (ids.length ? UI.attachments(ids) : h('p', { class: 'sub' }, '사진 없음'));

  Router.add('/pallet', (params, app, alive) => {
    const thisYear = new Date().getFullYear();
    let year = thisYear, month = '', kind = '', page = 1, data = null;
    const ySel = UI.select('year', [String(thisYear), String(thisYear - 1)], String(year));
    const mSel = h('select', { 'aria-label': '월' }, h('option', { value: '' }, '전체 월'), Array.from({ length: 12 }, (_, i) => h('option', { value: String(i + 1).padStart(2, '0') }, (i + 1) + '월')));
    const seg = h('div', { class: 'seg small' });
    const sum = h('div', { class: 'pal-sum' });
    const list = h('div', { class: 'pal-list' }, UI.skeleton(5));
    const pager = h('div');

    function card(it, no) {
      const judge = async (exclude) => {
        let reason = '';
        if (exclude) {
          reason = prompt('집계에서 빼는 사유를 입력해 주세요.') || '';
          if (!reason.trim()) return;
        } else if (!confirm('이 건을 다시 집계에 넣을까요?')) return;
        try { await Api.call('palletJudge', { id: it.id, exclude, reason }); UI.toast(exclude ? '집계에서 뺐습니다.' : '집계에 다시 넣었습니다.'); load(); }
        catch (e) { UI.toast(e.message, true); }
      };
      const out = it.status === '제외';
      const noPhoto = !CGRADES[it.kind] ? !it.beforePhotos.length && !it.afterPhotos.length : !it.afterPhotos.length;
      return h('article', { class: 'pal-card' + (out ? ' out' : '') },
        h('header', { class: 'pal-head' },
          h('strong', null, 'No.' + no), h('span', { class: 'chip ' + (KIND_CLASS[it.kind] || '') }, it.kind),
          h('span', { class: 'sub' }, it.date + (it.category ? ' · ' + it.category : '') + (it.process ? ' · ' + it.process : '') + (it.product ? ' · ' + it.product : '')),
          out ? h('span', { class: 'chip bad' }, '집계 제외') : null,
          noPhoto && !out && it.date >= (data.contract || {}).start ? h('span', { class: 'chip bad' }, '사진 없음') : null),
        out && it.reason ? h('p', { class: 'sub' }, '제외 사유: ' + it.reason) : null,
        h('div', { class: 'pal-cols' },
          h('div', null, h('h4', null, words(it.kind).before), h('p', { class: 'pre' }, it.before || '-'), photoRow(it.beforePhotos)),
          h('div', null, h('h4', null, words(it.kind).after), h('p', { class: 'pre' }, it.after || '-'), photoRow(it.afterPhotos))),
        contractLine(it, () => load()),
        h('p', { class: 'sub' }, [it.owner && '담당 ' + it.owner, it.proposer && '제안 ' + it.proposer, it.doneDate && '완료 ' + it.doneDate, it.progress, '등록 ' + it.author].filter(Boolean).join(' · ')),
        (it.canEdit || data.canJudge) ? h('div', { class: 'row-btns no-print' },
          it.canEdit ? h('a', { class: 'btn ghost', href: '#/pallet/edit/' + it.id }, '수정') : null,
          data.canJudge ? h('button', { class: 'btn ghost', type: 'button', onclick: () => judge(!out) }, out ? '집계에 다시 넣기' : '집계에서 빼기') : null) : null);
    }

    function draw() {
      seg.replaceChildren(...[''].concat(KINDS).map((k) => h('button', { type: 'button', class: 'seg-btn' + (k === kind ? ' on' : ''), onclick: () => { kind = k; page = 1; draw(); } }, k || '전체')));
      const shown = data.items.filter((it) => !kind || it.kind === kind);
      const counts = {};
      KINDS.forEach((k) => { counts[k] = data.items.filter((it) => it.kind === k && it.status === '확인').length; });
      sum.replaceChildren(...KINDS.map((k) => h('div', { class: 'pal-stat' }, h('span', { class: 'sub' }, k), h('strong', null, counts[k] + '건'))),
        h('div', { class: 'pal-stat' }, h('span', { class: 'sub' }, '합계(집계 반영)'), h('strong', null, KINDS.reduce((s, k) => s + counts[k], 0) + '건')));
      const total = shown.length;
      const slice = shown.slice((page - 1) * PAGE, page * PAGE);
      const waiting = data.canClose ? data.items.filter((it) => it.contract && it.contract.designPending && it.contract.kind !== '도색' && it.status !== '제외').length : 0;
      list.replaceChildren(...(waiting ? [h('p', { class: 'form-error no-print' }, '설계비 확인이 필요한 건이 ' + waiting + '건 있습니다.')] : []), ...(slice.length ? slice.map((it, i) => card(it, total - ((page - 1) * PAGE + i))) : [UI.empty('등록된 팔레트 실적이 없습니다.', 'data')]));
      fill(pager, UI.pager(page, PAGE, total, (p) => { page = p; draw(); window.scrollTo(0, 0); }));
    }

    const load = () => Api.call('palletList', { year: String(year), month: month ? year + '-' + month : '' }).then((d) => {
      if (!alive()) return;
      data = d;
      draw();
    }, (e) => { if (alive()) list.replaceChildren(UI.error(e.message, load)); });
    ySel.onchange = () => { year = Number(ySel.value); page = 1; load(); };
    mSel.onchange = () => { month = mSel.value; page = 1; load(); };
    app.replaceChildren(UI.hero('팔레트 실적', '팔레트 신규제작, 개선(개조), 보수, 도색 실적입니다. 등록하면 팀 전체 KPI에 바로 반영됩니다.'),
      h('section', { class: 'section print-page' }, h('div', { class: 'wrap wide' },
        h('div', { class: 'toolbar no-print wrap-row' }, ySel, mSel,
          canWrite() ? h('a', { class: 'btn', href: '#/pallet/new' }, '실적 등록') : null,
          !UI.has('VIEW_EXEC') && UI.has('PALLET_CLOSE') ? h('a', { class: 'btn ghost', href: '#/pallet/settle' }, '계약 정산') : null,
          h('a', { class: 'btn ghost', href: '#/kpi/team/Q3' }, 'KPI 보기'),
          h('button', { class: 'btn ghost pc-only', type: 'button', onclick: () => UI.print() }, '인쇄')),
        h('div', { class: 'no-print' }, seg), sum, list, pager)));
    load();
  });

  /* 신규제작은 고객사 시방서를 받아 만들므로 '개선 전·후' 대신 '시방서·제작'으로 부른다. */
  const words = (kind) => (kind === '신규제작'
    ? { before: '시방서', after: '제작', beforeHint: '예: 타이어 적재대차 2단, 적재하중 500kg', afterHint: '예: 시방서대로 2대 제작 완료' }
    : { before: '개선 전', after: '개선 후', beforeHint: '예: 굴착기 엔진 투입대차 바퀴 불량', afterHint: '예: 불량 바퀴 교체 완료' });

  /* 수량·작업 시간 상자. 신규제작·도색은 계약 항목(등급, 도면)이 함께 나오고, 개선(개조)·보수는 수량과 작업 시간만 받는다. */
  function contractBox(d, it, getKind, getDate) {
    const cfg = d.contract || { start: '2026-12-26', holidays: [], companyDays: [] };
    const isWork = (dt) => { const w = dowOf(dt); return w !== 0 && w !== 6 && !cfg.holidays.includes(dt) && !cfg.companyDays.includes(dt.slice(5)); };
    const c0 = it && it.contract;
    let lines = [], rows = [];
    if (c0) {
      const g = {};
      c0.lines.forEach((l) => { g[l.grade] = g[l.grade] || { grade: l.grade, qty: l.qty }; });
      lines = Object.keys(g).sort().map((k) => g[k]);
      rows = c0.times.map((t) => ({ date: t.date, start: t.start, end: t.end, people: t.people, on: true, off: !!t.sp }));
    }
    const el = h('div', { class: 'pal-contract-box' });
    const linesBox = h('div'), spanBox = h('div'), rowsBox = h('div'), dwgBox = h('div'), totalBox = h('p', { class: 'sub' }), warn = h('p', { class: 'form-error', role: 'alert' });
    const dwgInput = h('input', { type: 'file', accept: '.dwg,.dxf', multiple: true, 'aria-label': '도면 파일' });
    const isWorkOnly = () => WORK_KINDS.includes(getKind());
    const active = () => !!CGRADES[getKind()] || isWorkOnly();
    const early = () => getDate() < cfg.start;
    // 예전에 수량·시간 없이 올린 건을 고칠 때는 비워 둬도 된다.
    const skip = () => !!it && !c0 && (early() || isWorkOnly()) && !rows.length;
    const designOn = () => getKind() === '신규제작';
    const fromCat = /^([A-E])등급/.exec((it && it.category) || '');

    function drawLines() {
      const kind = getKind(), grades = CGRADES[kind] || [];
      const qtyInput = (l) => h('input', { type: 'number', min: 1, max: 999, value: l.qty, 'aria-label': '수량', onchange: (e) => { l.qty = Number(e.target.value) || 0; total(); } });
      if (isWorkOnly()) {
        lines = [{ grade: '', qty: lines.length ? lines[0].qty : 1 }];
        linesBox.replaceChildren(h('div', { class: 'pal-line' }, qtyInput(lines[0]), h('span', { class: 'sub' }, '대')));
        return;
      }
      lines.forEach((l) => { if (l.grade && !grades.includes(l.grade)) l.grade = grades.length === 1 ? grades[0] : ''; });
      if (!lines.length && grades.length) lines.push({ grade: grades.length === 1 ? grades[0] : (fromCat && grades.includes(fromCat[1]) ? fromCat[1] : ''), qty: 1 });
      linesBox.replaceChildren(...lines.map((l, i) => h('div', { class: 'pal-line' },
        h('select', { 'aria-label': '등급', onchange: (e) => { l.grade = e.target.value; } },
          h('option', { value: '' }, '등급 선택'), ...grades.map((g) => h('option', { value: g, selected: g === l.grade }, g + ' · ' + GRADE_NAME[g]))),
        qtyInput(l), h('span', { class: 'sub' }, '대'),
        lines.length > 1 ? h('button', { class: 'btn ghost mini', type: 'button', onclick: () => { lines.splice(i, 1); drawLines(); total(); } }, '빼기') : null)),
        ...(grades.length > 1 ? [h('button', { class: 'btn ghost mini', type: 'button', onclick: () => { lines.push({ grade: '', qty: 1 }); drawLines(); } }, '+ 등급 줄 추가')] : []));
    }

    const sDate = h('input', { type: 'date', 'aria-label': '시작 날짜' }), sTime = h('input', { type: 'time', value: '08:00', 'aria-label': '시작 시각' });
    const eDate = h('input', { type: 'date', 'aria-label': '종료 날짜' }), eTime = h('input', { type: 'time', value: '18:10', 'aria-label': '종료 시각' });
    const ppl = h('input', { type: 'number', min: 1, max: 99, value: 2, 'aria-label': '인원' });
    function expand() {
      warn.textContent = '';
      if (!sDate.value || !eDate.value || !sTime.value || !eTime.value) { warn.textContent = '시작과 종료의 날짜·시각을 모두 입력해 주세요.'; return; }
      if (eDate.value + eTime.value <= sDate.value + sTime.value) { warn.textContent = '종료가 시작보다 늦어야 합니다.'; return; }
      const n = Math.round((Date.parse(eDate.value) - Date.parse(sDate.value)) / 86400000);
      if (n > 30) { warn.textContent = '한 번에 넣을 수 있는 기간은 30일까지입니다.'; return; }
      const people = Number(ppl.value) || 0;
      if (people < 1) { warn.textContent = '인원을 입력해 주세요.'; return; }
      const offDays = [];
      for (let i = 0; i <= n; i++) {
        const dt = addDays(sDate.value, i);
        const st = dt === sDate.value ? sTime.value : '08:00', en = dt === eDate.value ? eTime.value : '18:10';
        if (toMin(st) >= toMin(en)) continue;
        const off = !isWork(dt);
        if (off) offDays.push(dayLabel(dt));
        rows.push({ date: dt, start: st, end: en, people, on: off ? null : true, off });
      }
      if (offDays.length) warn.textContent = offDays.join(', ') + '은(는) 주말·휴일입니다. 해당 줄에서 "특근했음" 또는 "특근 안 함"을 반드시 골라 주세요.';
      drawRows();
    }
    function drawRows() {
      rows.sort((a, b) => (a.date + a.start < b.date + b.start ? -1 : 1));
      rowsBox.replaceChildren(...rows.map((r, i) => {
        const net = h('span', { class: 'sub pal-net' });
        const upd = () => { const m = r.on && toMin(r.end) > toMin(r.start) ? netMin(toMin(r.start), toMin(r.end)) : 0; net.textContent = r.on === null ? '선택 필요' : (r.on ? hText(Math.max(0, m)) : '넣지 않음'); total(); };
        const chk = r.off
          ? h('select', { 'aria-label': '특근 여부(필수)', class: 'pal-sp', onchange: (e) => { r.on = e.target.value === '' ? null : e.target.value === '1'; upd(); } },
            h('option', { value: '', selected: r.on === null }, '특근 여부 선택'), h('option', { value: '1', selected: r.on === true }, '특근했음'), h('option', { value: '0', selected: r.on === false }, '특근 안 함'))
          : h('input', { type: 'checkbox', checked: r.on, 'aria-label': '근무했음', onchange: (e) => { r.on = e.target.checked; upd(); } });
        const out = h('div', { class: 'pal-trow' + (r.off ? ' off' : '') },
          h('label', { class: 'pal-chk' }, r.off ? null : chk, h('b', null, dayLabel(r.date)), r.off ? h('span', { class: 'chip warn mini' }, '주말·휴일') : null, r.off ? chk : null),
          h('input', { type: 'time', class: 'pal-st', value: r.start, 'aria-label': '시작', onchange: (e) => { r.start = e.target.value; upd(); } }), h('span', { class: 'pal-sep' }, '~'),
          h('input', { type: 'time', class: 'pal-en', value: r.end, 'aria-label': '종료', onchange: (e) => { r.end = e.target.value; upd(); } }),
          h('span', { class: 'pal-pp' }, h('input', { type: 'number', min: 1, max: 99, value: r.people, 'aria-label': '인원', onchange: (e) => { r.people = Number(e.target.value) || 0; upd(); } }), h('span', { class: 'sub' }, '명')),
          net, h('button', { class: 'btn ghost mini pal-del', type: 'button', onclick: () => { rows.splice(i, 1); drawRows(); } }, '빼기'));
        upd();
        return out;
      }));
      total();
    }
    function total() {
      let min = 0;
      rows.forEach((r) => { if (r.on && toMin(r.end) > toMin(r.start)) min += netMin(toMin(r.start), toMin(r.end)) * (r.people || 0); });
      const qty = lines.reduce((s, l) => s + (l.qty || 0), 0);
      totalBox.textContent = min ? '총 공수 ' + (Math.round(min / 6) / 10) + 'h(인원 x 시간)' + (qty > 1 ? ' · 대당 약 ' + (Math.round(min / qty / 6) / 10) + 'h' : '') + ' · 점심(12~13시)과 쉬는 시간(15:00~15:10)은 뺍니다.' : '작업 시간을 넣어 주세요.';
    }
    function drawDwg() {
      const old = c0 ? c0.dwg : [];
      dwgBox.replaceChildren(...(designOn() ? [UI.field('설계 도면(CAD, 선택)', dwgInput, 'dwg 또는 dxf, 10MB까지. 등록자와 팀장만 받습니다.')] : []),
        ...old.map((f) => h('div', { class: 'row-btns' }, h('span', { class: 'sub' }, '올린 도면: ' + f.name),
          h('button', { class: 'btn ghost mini', type: 'button', onclick: async () => {
            if (!confirm('이 도면을 지울까요?')) return;
            try { await Api.call('palletDwgDelete', { id: it.id, fileId: f.id }); c0.dwg = c0.dwg.filter((x) => x.id !== f.id); UI.toast('도면을 지웠습니다.'); drawDwg(); } catch (e) { UI.toast(e.message, true); }
          } }, '지우기'))));
    }
    el.append(
      h('h4', { 'data-h': 'qty' }, '작업 수량'),
      linesBox,
      h('h4', { 'data-h': 'time' }, '작업 시작·종료 시간'),
      h('p', { class: 'sub' }, '시작·종료·인원을 넣고 "넣기"를 눌러 주세요(필수). 여러 대도 전체 시간을 한 번만 넣습니다.'),
      h('div', { class: 'pal-span' },
        h('div', { class: 'pal-dt' }, h('span', { class: 'sub' }, '시작'), sDate, sTime),
        h('div', { class: 'pal-dt' }, h('span', { class: 'sub' }, '종료'), eDate, eTime),
        h('div', { class: 'pal-dt pal-dt-ppl' }, h('span', { class: 'sub' }, '인원'), ppl, h('span', { class: 'sub' }, '명'), h('button', { class: 'btn', type: 'button', onclick: expand }, '넣기'))),
      warn, rowsBox, totalBox, dwgBox, h('p', { class: 'sub', id: 'pal-ym' }));
    const host = h('div', { class: 'pal-contract-host' }, el);
    function refresh() {
      const on = active();
      host.hidden = false;
      el.hidden = !on;
      if (!on) return;
      el.querySelector('#pal-ym').textContent = isWorkOnly() ? getKind() + '은(는) 계약 정산에 들어가지 않습니다.' : early()
        ? cfg.start + ' 전 일자는 정산에 들어가지 않습니다.'
        : '정산월: ' + settleMonth(getDate()).replace('-', '년 ') + '월';
      const make = getKind() === '신규제작';
      el.querySelector('[data-h=qty]').textContent = (make ? '분류·제작 수량' : isWorkOnly() ? '작업 수량' : '분류·작업 수량');
      el.querySelector('[data-h=time]').textContent = make ? '제작 시작·종료 시간' : '작업 시작·종료 시간';
      drawLines();
      if (!rows.length) { sDate.value = eDate.value = getDate(); } // 넣은 줄이 없으면 일자를 따라간다
      drawDwg();
    }
    return {
      el: host, refresh, active, dwgFiles: () => Array.from(dwgInput.files || []),
      // 신규제작·도색은 '분류' 칸 대신 여기서 고른 등급이 분류가 된다.
      category() {
        const gs = [...new Set(lines.map((l) => l.grade).filter(Boolean))].sort();
        return gs.length === 1 ? gs[0] + '등급(' + GRADE_NAME[gs[0]] + ')' : (gs.length ? gs.join('·') + '등급' : '');
      },
      validate() {
        if (!active() || skip()) return '';
        if (!isWorkOnly() && (!lines.length || lines.some((l) => !l.grade))) return '등급을 골라 주세요.';
        if (lines.some((l) => !(l.qty >= 1))) return '수량을 입력해 주세요.';
        if (!rows.length) return '작업 시간은 필수입니다. 시작·종료·인원을 넣고 "넣기"를 눌러 주세요.';
        if (rows.some((r) => r.on === null)) return '주말·휴일 줄마다 "특근했음" 또는 "특근 안 함"을 골라 주세요.';
        const on = rows.filter((r) => r.on);
        if (!on.length) return '특근 안 함만 있어 넣을 작업 시간이 없습니다. 작업한 날의 시간을 넣어 주세요.';
        if (on.some((r) => toMin(r.end) <= toMin(r.start) || !(r.people >= 1))) return '작업 시간의 시작·종료·인원을 확인해 주세요.';
        if (on.some((r) => r.date > getDate())) return '작업 날짜가 등록 일자보다 늦은 줄이 있습니다.';
        if (this.dwgFiles().some((f) => f.size > 10 * 1048576)) return '도면은 한 파일 10MB까지 올릴 수 있습니다.';
        return '';
      },
      collect: () => (active() && !skip() ? {
        lines: lines.map((l) => ({ grade: l.grade, qty: l.qty })),
        times: rows.filter((r) => r.on).map((r) => ({ date: r.date, start: r.start, end: r.end, people: r.people, sp: r.off ? 1 : 0 }))
      } : null)
    };
  }

  /* 등록·수정 화면 */
  function formView(app, alive, id) {
    if (!canWrite()) { app.replaceChildren(UI.placeholder('팔레트 실적을 등록할 권한이 없습니다')); return; }
    const body = h('div', { class: 'wrap' }, UI.skeleton(6));
    app.replaceChildren(UI.hero(id ? '팔레트 실적 수정' : '팔레트 실적 등록', '사진과 작업 내용을 입력하면 팀 전체 KPI에 바로 반영됩니다.'), h('section', { class: 'section' }, body));
    const year = id ? id.split('-')[0] : String(new Date().getFullYear());
    Api.call('palletList', { year }).then((d) => {
      if (!alive()) return;
      const it = id ? d.items.find((x) => x.id === id) : null;
      if (id && (!it || !it.canEdit)) { body.replaceChildren(UI.empty('고칠 수 있는 건을 찾지 못했습니다.', 'notfound')); return; }
      const v = it || Store.draftGet('pallet') || {};
      let kind = v.kind && KINDS.includes(v.kind) ? v.kind : '';
      let cbox = null, relabel = null;
      const kindSeg = h('div', { class: 'tabs', role: 'tablist', 'aria-label': '구분' });
      const catBox = h('div');
      const byGrade = () => kind === '신규제작' || kind === '도색';
      const catVal = () => (catBox.querySelector('[name=category]') || {}).value || val('category');
      const drawCat = (reset) => {
        const cur = reset ? '' : catVal();
        const list = (d.options && d.options[kind]) || [];
        const opts = list.includes(cur) || !cur ? list : list.concat([cur]);
        catBox.replaceChildren(UI.field('분류', opts.length ? UI.select('category', opts, cur, '선택') : h('input', { name: 'category', value: cur, placeholder: kind ? '' : '구분을 먼저 고르세요' })));
      };
      const drawKind = (reset) => { drawCat(reset); catBox.hidden = byGrade(); kindSeg.replaceChildren(...KINDS.map((k) => h('button', { type: 'button', class: 'tab' + (k === kind ? ' on' : ''), role: 'tab', 'aria-selected': String(k === kind), onclick: () => { if (k === kind) return; kind = k; drawKind(true); saveDraft(); } }, k))); if (cbox) cbox.refresh(); if (relabel) relabel(); };
      const val = (k) => v[k] || '';
      drawKind();
      const form = h('form', { class: 'narrow write-form' });
      cbox = contractBox(d, it, () => kind, () => (form.elements.date && form.elements.date.value) || val('date') || App.home.today);
      const keepBefore = it ? it.beforePhotos.slice() : [], keepAfter = it ? it.afterPhotos.slice() : [];
      const before = PhotoPicker(Math.max(0, 3 - keepBefore.length), '개선 전 사진', null, { file: true });
      const after = PhotoPicker(Math.max(0, 3 - keepAfter.length), '개선 후 사진', null, { file: true });
      const kept = (ids, kindName) => (ids.length ? h('div', { class: 'field' }, h('span', { class: 'field-label', 'data-kept': kindName }, '등록된 사진'),
        h('div', { class: 'picker-row' }, ids.map((fid) => h('div', { class: 'picker-item' }, UI.isFileToken(fid) ? h('span', { class: 'file-tile' }, h('b', null, 'FILE'), h('small', null, UI.fileInfo(fid).name)) : Photos.img(fid, 480, { alt: '등록된 사진' }),
          h('button', { type: 'button', class: 'picker-x', 'aria-label': '사진 빼기', onclick: async () => {
            if (!confirm('이 사진을 뺄까요?')) return;
            try { await Api.call('palletPhotoDelete', { id, kind: kindName, fileId: fid }); UI.toast('사진을 뺐습니다.'); formView(app, alive, id); } catch (e) { UI.toast(e.message, true); }
          } }, '×'))))) : null);
      const submit = h('button', { class: 'btn wide', type: 'submit' }, id ? '저장' : '등록');
      const progress = h('div');
      fill(form,
        h('div', { class: 'field' }, h('span', { class: 'field-label' }, '구분'), kindSeg),
        UI.field('일자', h('input', { name: 'date', type: 'date', required: true, max: App.home.today, value: val('date') || App.home.today })),
        h('div', { class: 'best-grid' },
          UI.field('공정', h('input', { name: 'process', value: val('process'), placeholder: '예: 23A60' })),
          UI.field('품목', h('input', { name: 'product', value: val('product'), placeholder: '예: 타이어' })),
          catBox),
        cbox.el,
        UI.field('개선 전 내용', h('textarea', { name: 'before', rows: 3, required: true, value: val('before'), placeholder: '예: 굴착기 엔진 투입대차 바퀴 불량' })),
        kept(keepBefore, 'before'), before.el,
        UI.field('개선 후 내용', h('textarea', { name: 'after', rows: 3, value: val('after'), placeholder: '예: 불량 바퀴 교체 완료' })),
        kept(keepAfter, 'after'), after.el,
        h('details', { class: 'optional', open: window.innerWidth >= 834 || ['owner', 'proposer', 'doneDate', 'progress'].some((k) => val(k)) },
          h('summary', null, '담당자·제안자·완료일 (선택)'),
          h('div', { class: 'best-grid' },
            UI.field('담당자', h('input', { name: 'owner', value: val('owner') })),
            UI.field('제안자', h('input', { name: 'proposer', value: val('proposer') })),
            UI.field('완료일', h('input', { name: 'doneDate', type: 'date', value: val('doneDate') })),
            UI.field('현황', UI.select('progress', ['진행중', '완료'], val('progress'), '선택')))),
        h('div', { class: 'submit-bar' }, submit), progress);
      relabel = () => {
        const w = words(kind);
        [['before', before], ['after', after]].forEach(([k, picker]) => {
          const area = form.elements[k];
          area.closest('.field').querySelector('.field-label').textContent = w[k] + ' 내용';
          area.placeholder = w[k + 'Hint'];
          const label = picker.el.querySelector('.field-label');
          label.textContent = label.textContent.replace(/^.*(?= \(최대)/, w[k] + ' 사진');
          const old = form.querySelector('[data-kept=' + k + ']');
          if (old) old.textContent = '등록된 ' + w[k] + ' 사진';
        });
      };
      relabel();
      const collect = () => { const o = { kind }; new FormData(form).forEach((x, k) => { o[k] = x; }); if (byGrade()) o.category = cbox.category() || val('category'); return o; };
      const saveDraft = () => { if (!id) Store.draftSet('pallet', collect()); };
      form.addEventListener('input', saveDraft);
      form.addEventListener('change', saveDraft);
      form.addEventListener('change', (e) => { if (e.target && e.target.name === 'date') cbox.refresh(); });
      cbox.refresh();
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (!kind) { UI.toast('구분(신규제작, 개선(개조), 보수, 도색)을 골라 주세요.', true); return; }
        const total = (!CGRADES[kind] ? keepBefore.length + before.files.length : 0) + keepAfter.length + after.files.length;
        if (!total) { UI.toast(!CGRADES[kind] ? '사진을 1장 이상 올려 주세요.' : '완료 사진(' + words(kind).after + ' 사진)을 1장 이상 올려 주세요.', true); return; }
        const bad = cbox.validate();
        if (bad) { UI.toast(bad, true); return; }
        submit.disabled = true;
        submit.textContent = '저장 중';
        let res;
        try { res = await Api.call('palletSave', Object.assign(collect(), id ? { id } : {}, { contract: cbox.collect() })); }
        catch (err) { UI.toast(err.message, true); submit.disabled = false; submit.textContent = id ? '저장' : '등록'; return; }
        if (!id) Store.draftClear('pallet');
        const finish = () => { UI.toast(id ? '저장했습니다.' : '등록했습니다. 팀 KPI에 반영됩니다.'); location.hash = '#/pallet'; };
        for (const f of cbox.dwgFiles()) {
          try { await Api.call('palletDwgUpload', { id: res.id, name: f.name, data: await UI.fileBase64(f) }); } catch (err) { UI.toast('도면 ' + f.name + ': ' + err.message, true); }
        }
        const jobs = before.files.map((file) => ({ file, kind: 'before' })).concat(after.files.map((file) => ({ file, kind: 'after' })));
        if (jobs.length) sendPhotos(jobs, res.ticket, ProgressBox(progress), finish); else finish();
      };
      body.replaceChildren(form);
    }, (e) => { if (alive()) body.replaceChildren(UI.error(e.message, () => formView(app, alive, id))); });
  }
  Router.add('/pallet/new', (params, app, alive) => formView(app, alive, ''));
  Router.add('/pallet/edit/:id', (params, app, alive) => formView(app, alive, params.id));
})();
