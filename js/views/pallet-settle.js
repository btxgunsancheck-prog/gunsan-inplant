/* 팔레트 계약 정산(2026-12-21): 정산월(당월 26일~다음 달 25일)별 건·금액, 월 마감, 정산의뢰서 인쇄, 단가표, 시간 분석.
   모두 팔레트 정산 권한(PALLET_CLOSE, 팀장)만 쓴다. 등록 전담자는 팔레트 실적 화면에서 등록만 한다. */
(() => {
  const can = () => !UI.has('VIEW_EXEC') && UI.has('PALLET_CLOSE');
  const won = (n) => Number(n).toLocaleString('ko-KR') + '원';
  const GRADE_NAME = { A: '구조물', B: '3단 이상', C: '평대차 대형·2단', D: '1단·평대차', E: '부분품' };
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const dayLabel = (d) => d.slice(5).replace('-', '/') + '(' + DOW[new Date(d + 'T00:00:00Z').getUTCDay()] + ')';
  const denied = (app) => app.replaceChildren(UI.placeholder('팔레트 정산 권한이 없습니다. 팀장에게 요청해 주세요.'));
  const ymLabel = (ym) => ym.slice(0, 4) + '년 ' + Number(ym.slice(5)) + '월';
  const settleNow = () => { const t = App.home.today; let y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7)); if (Number(t.slice(8, 10)) >= 26) { m++; if (m > 12) { m = 1; y++; } } return y + '-' + String(m).padStart(2, '0'); };
  const monthOptions = () => {
    const out = [];
    let [y, m] = [2027, 1];
    const [cy, cm] = settleNow().split('-').map(Number);
    while (y < cy || (y === cy && m <= cm)) { out.push(y + '-' + String(m).padStart(2, '0')); m++; if (m > 12) { m = 1; y++; } }
    return out.length ? out.reverse() : ['2027-01'];
  };
  const menu = (cur) => h('div', { class: 'toolbar no-print wrap-row' },
    ...[['/pallet/settle', '정산'], ['/pallet/prices', '단가표'], ['/pallet/analysis', '시간 분석'], ['/pallet', '실적 목록']].map(([href, label]) =>
      h('a', { class: 'btn' + (href === cur ? '' : ' ghost'), href: '#' + href }, label)));

  Router.add('/pallet/settle', (params, app, alive) => {
    if (!can()) { denied(app); return; }
    const opts = monthOptions();
    let ym = opts.includes(settleNow()) ? settleNow() : opts[0];
    const sel = h('select', { 'aria-label': '정산월' }, ...opts.map((o) => h('option', { value: o, selected: o === ym }, ymLabel(o) + ' 정산')));
    const body = h('div', null, UI.skeleton(6));
    app.replaceChildren(UI.hero('팔레트 계약 정산', '신규제작·부분품·도색 실적을 정산월(26일~다음 달 25일)로 모았습니다. 보수는 정산에 들어가지 않습니다.'),
      h('section', { class: 'section print-page' }, h('div', { class: 'wrap wide' }, menu('/pallet/settle'), h('div', { class: 'toolbar no-print wrap-row' }, sel), body)));

    const load = () => Api.call('palletSettle', { ym }).then((d) => {
      if (!alive()) return;
      const active = d.items.filter((x) => !x.excluded);
      const close = async (on) => {
        const msg = on ? ymLabel(d.ym) + ' 정산을 마감할까요? 마감하면 이 달 건은 수정할 수 없습니다.' : ymLabel(d.ym) + ' 정산 마감을 해제할까요?';
        if (!confirm(msg)) return;
        try { await Api.call('palletClose', { ym: d.ym, close: on }); UI.toast(on ? '마감했습니다.' : '마감을 해제했습니다.'); load(); } catch (e) { UI.toast(e.message, true); }
      };
      const sumRows = d.summary.map((r) => h('tr', null, h('td', null, r.item + '비'), h('td', null, r.grade + '등급 · ' + GRADE_NAME[r.grade]), h('td', { class: 'num' }, r.qty + '대'), h('td', { class: 'num' }, won(r.sum / r.qty)), h('td', { class: 'num' }, won(r.sum))));
      const card = (x) => h('article', { class: 'pal-card' + (x.excluded ? ' out' : '') },
        h('header', { class: 'pal-head' }, h('strong', null, 'No.' + x.no), h('span', { class: 'chip' }, x.kind), h('span', { class: 'sub' }, [x.date, x.category, x.process, x.product].filter(Boolean).join(' · ')),
          x.excluded ? h('span', { class: 'chip bad' }, '집계 제외') : null, !x.afterPhotos.length && !x.excluded ? h('span', { class: 'chip bad' }, '완료 사진 없음') : null),
        h('p', { class: 'pre' }, x.after || x.before || '-'),
        h('p', { class: 'sub' }, x.lines.map((l) => l.item + ' ' + l.grade + '등급 ' + l.qty + '대 x ' + won(l.price)).join(' / ') + ' = ' + won(x.amount)
          + ' · 공수 ' + x.hours + 'h' + (x.times.some((t) => t.sp) ? '(특근 포함)' : '')),
        x.times.length ? h('p', { class: 'sub no-print' }, '작업: ' + x.times.map((t) => dayLabel(t.date) + ' ' + t.start + '~' + t.end + ' ' + t.people + '명').join(', ')) : null,
        x.kind !== '도색' && !x.excluded && !d.closed ? window.PalletDesign(x, x, load) : null,
        x.afterPhotos.length ? UI.attachments(x.afterPhotos) : null);
      fill(body,
        h('div', { class: 'pal-settle-head' },
          h('h2', null, '제작완료 정산의뢰서 · ' + ymLabel(d.ym)),
          h('p', { class: 'sub' }, '정산 기간 ' + d.from + ' ~ ' + d.to + (d.closed ? ' · 마감됨' : ' · 진행 중') + ' · ' + active.length + '건')),
        h('table', { class: 'pal-table' },
          h('thead', null, h('tr', null, ...['항목', '등급', '수량', '단가', '금액'].map((c) => h('th', null, c)))),
          h('tbody', null, ...(sumRows.length ? sumRows : [h('tr', null, h('td', { colspan: 5 }, '이 달에 등록된 계약 건이 없습니다.'))])),
          h('tfoot', null, h('tr', null, h('th', { colspan: 4 }, '합계'), h('th', { class: 'num' }, won(d.total))))),
        d.missingPhotos.length ? h('p', { class: 'form-error no-print' }, '완료 사진이 없는 건: No.' + d.missingPhotos.join(', No.') + ' (사진을 올려야 마감할 수 있습니다)') : null,
        d.designPending.length ? h('p', { class: 'form-error no-print' }, '설계비를 확인할 건: No.' + d.designPending.join(', No.') + ' (확인해야 마감할 수 있습니다)') : null,
        h('div', { class: 'row-btns no-print' },
          d.closed ? h('button', { class: 'btn ghost', type: 'button', onclick: () => close(false) }, '마감 해제') : h('button', { class: 'btn', type: 'button', onclick: () => close(true) }, '이 달 마감'),
          h('button', { class: 'btn ghost pc-only', type: 'button', onclick: () => window.print() }, '정산의뢰서 인쇄')),
        h('div', { class: 'pal-list' }, ...(d.items.length ? d.items.map(card) : [UI.empty('이 달에 등록된 계약 건이 없습니다.', 'data')])));
    }, (e) => { if (alive()) body.replaceChildren(UI.error(e.message, load)); });
    sel.onchange = () => { ym = sel.value; body.replaceChildren(UI.skeleton(6)); load(); };
    load();
  });

  Router.add('/pallet/prices', (params, app, alive) => {
    if (!can()) { denied(app); return; }
    const body = h('div', null, UI.skeleton(5));
    app.replaceChildren(UI.hero('팔레트 단가표', '연간계약 단가입니다. 새 단가는 적용 시작일부터 쓰이고, 이미 등록된 건의 금액은 바뀌지 않습니다.'),
      h('section', { class: 'section' }, h('div', { class: 'wrap wide' }, menu('/pallet/prices'), body)));
    const load = () => Api.call('palletPrices', {}).then((d) => {
      if (!alive()) return;
      const latest = {};
      d.rows.forEach((r) => { const k = r.item + '|' + r.grade; if (!latest[k] || r.from > latest[k].from) latest[k] = r; });
      const grades = ['A', 'B', 'C', 'D', 'E'], items = ['설계', '제작', '도색'];
      const inputs = {};
      const from = h('input', { type: 'date', value: d.today > '2027-01-01' ? d.today : '2027-01-01', min: '2026-12-26', 'aria-label': '적용 시작일' });
      const rowsEl = grades.map((g) => h('tr', null, h('th', null, g + ' · ' + GRADE_NAME[g]), ...items.map((it) => {
        const cur = latest[it + '|' + g];
        if (!cur && (it === '도색' && g === 'E')) return h('td', null, '-');
        const inp = h('input', { type: 'number', min: 0, step: 1000, value: cur ? cur.price : '', 'aria-label': it + ' ' + g + '등급 단가', class: 'num' });
        inputs[it + '|' + g] = { inp, old: cur ? cur.price : null };
        return h('td', null, inp, cur ? h('small', { class: 'sub' }, ' ' + cur.from + '~') : null);
      })));
      const save = h('button', { class: 'btn', type: 'button' }, '이 날부터 적용');
      save.onclick = async () => {
        const prices = [];
        Object.keys(inputs).forEach((k) => { const x = inputs[k]; const v = x.inp.value === '' ? null : Number(x.inp.value); if (v !== null && v !== x.old) prices.push({ item: k.split('|')[0], grade: k.split('|')[1], price: v }); });
        if (!prices.length) { UI.toast('바뀐 단가가 없습니다.', true); return; }
        if (!confirm(from.value + '부터 ' + prices.length + '개 단가를 바꿉니다. 계속할까요?')) return;
        save.disabled = true;
        try { await Api.call('palletPriceSave', { from: from.value, prices }); UI.toast('단가를 저장했습니다.'); load(); } catch (e) { UI.toast(e.message, true); save.disabled = false; }
      };
      body.replaceChildren(
        h('table', { class: 'pal-table pal-price' }, h('thead', null, h('tr', null, h('th', null, '등급'), ...items.map((i) => h('th', null, i + '비(원)')))), h('tbody', null, ...rowsEl)),
        h('p', { class: 'sub' }, '표의 숫자는 지금 적용 중인 단가입니다. 바꾸고 싶은 칸만 고친 뒤 적용 시작일을 정하세요. 신규제작은 설계비+제작비, 부분품은 E등급, 도색은 도색비로 정산합니다.'),
        h('div', { class: 'row-btns' }, UI.field('적용 시작일', from), save));
    }, (e) => { if (alive()) body.replaceChildren(UI.error(e.message, load)); });
    load();
  });

  Router.add('/pallet/analysis', (params, app, alive) => {
    if (!can()) { denied(app); return; }
    const thisYear = new Date().getFullYear();
    let year = String(Math.max(2027, thisYear)), single = false;
    const ySel = h('select', { 'aria-label': '연도' }, ...[2027, 2028, 2029].map((y) => h('option', { value: String(y), selected: String(y) === year }, y + '년')));
    const chk = h('input', { type: 'checkbox' });
    const body = h('div', null, UI.skeleton(5));
    app.replaceChildren(UI.hero('작업 시간 분석', '구분별 평균 공수입니다. 다음 해 단가를 정할 때 참고하세요.'),
      h('section', { class: 'section' }, h('div', { class: 'wrap wide' }, menu('/pallet/analysis'),
        h('div', { class: 'toolbar no-print wrap-row' }, ySel, h('label', { class: 'pal-chk' }, chk, '등급이 섞이지 않은 건만 보기')), body)));
    const load = () => Api.call('palletAnalysis', { year, singleOnly: single }).then((d) => {
      if (!alive()) return;
      // 구분마다 표를 따로 둔다. 신규제작·도색은 등급별(단가 포함), 개선(개조)·보수는 분류별(공수만).
      const num = (v) => h('td', { class: 'num' }, v);
      const table = (title, heads, rows) => [h('h3', null, title), h('table', { class: 'pal-table' },
        h('thead', null, h('tr', null, ...heads.map((c) => h('th', null, c)))),
        h('tbody', null, ...(rows.length ? rows : [h('tr', null, h('td', { colspan: heads.length }, '이 해에 분석할 건이 없습니다.'))])))];
      const graded = (kind) => table(kind, ['등급', '건수', '수량', '공수(h)', '대당 공수', '특근 공수', '단가', '공수당 단가'],
        d.rows.filter((r) => r.kind === kind).map((r) => h('tr', null, h('td', null, r.grade + ' · ' + GRADE_NAME[r.grade]),
          num(r.cases + (r.mixedCases ? '(추정 ' + r.mixedCases + ')' : '')), num(r.qty), num(r.hours), num(r.hoursPerUnit), num(r.special), num(won(r.priceBase)), num(won(r.pricePerHour)))));
      const work = (kind) => table(kind, ['분류', '건수', '수량', '공수(h)', '대당 공수', '특근 공수'],
        (d.work || []).filter((r) => r.kind === kind).map((r) => h('tr', null, h('td', null, r.category), num(r.cases), num(r.qty), num(r.hours), num(r.hoursPerUnit), num(r.special))));
      body.replaceChildren(...graded('신규제작'), ...work('개선(개조)'), ...work('보수'), ...graded('도색'),
        h('p', { class: 'sub' }, '공수 = 인원 x 작업 시간(점심·쉬는 시간 제외). 한 건에 여러 등급이 섞이면 단가 비율로 공수를 나누고 "추정"으로 셉니다. 단가는 설계비를 뺀 제작·도색 단가 기준입니다. 개선(개조)·보수는 계약에 없어 단가 없이 분류별 공수만 봅니다.'));
    }, (e) => { if (alive()) body.replaceChildren(UI.error(e.message, load)); });
    ySel.onchange = () => { year = ySel.value; load(); };
    chk.onchange = () => { single = chk.checked; load(); };
    load();
  });
})();
