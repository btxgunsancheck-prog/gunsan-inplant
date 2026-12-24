/* SOT 현장 안전점검(2026-12-20): 점검표, 당번·휴무, 진도관리, 월 집계.
   당번·대체 계산과 저장 검사는 서버(gas/Sot.js)가 한다. 여기 항목 순서는 서버의 SOT_GROUPS와 같아야 한다. */
(() => {
  const GROUPS = [
    ['정리정돈', ['작업장 바닥의 정리, 정돈, 청소상태는 양호한가?', '공구, 설비 및 선반의 정리, 정돈은 잘 되어 있는가?', '불용, 폐품의 처리상태는 규정대로 시행하는가?', '제품 및 부품의 적재 및 보관방법은 적정한가?', '위험구역에는 위험표시 및 접근방지 대책이 마련되어 있는가?']],
    ['보호구 착용·보관', ['안전작업절차에 착용하는 보호구가 규정되어 있으며 착용하는가?', '보호구의 지급/불출대장을 작성하고 있는가? (월 1회 점검 항목)']],
    ['기계장치·표지', ['경고, 금지, 안내표지는 작업자들이 잘 볼 수 있게 게시되어 있는가?', '안전작업절차가 제정되어 있는가? 작업자가 쉽게 볼 수 있게 부착되었나?', '호이스트의 훅 해지장치 및 와이어로프/슬링의 상태는 이상이 없는가?']],
    ['화재예방·소방', ['지정된 장소 외에서는 흡연이 금지되고 지켜지는가?', '인화성물질은 지정된 화학물질저장소에 보관하고 있는가?', '난로 등 전열기는 화재위험이 없으며 소화도구가 준비되어 있는가?', '소방시설(소화기, 소화전 등)은 사용 가능한 상태인가?']],
    ['유해물질 관리', ['유해/위험물질은 규정대로 보관되며 MSDS 표지판이 부착되어 있는가?', '최신의 MSDS 자료가 사용되며, 그에 대한 교육은 진행하는가?']],
    ['전기설비·조명', ['전기배선(손상된 코드선, 피복이 벗겨진 전선) 상태는 양호한가?', '작업장의 조명, 채광 상태는 양호한가?', '전기설비에는 보호망, 절연덮개, 시건장치, 위험표지 등이 있는가?']],
    ['하역용 운반장비', ['장비의 청소와 정비 상태는 좋은가?', '장비는 사내 운행 제한 속도를 준수하는가?', '지게차 안전벨트는 착용하고 있는가?', '작업 전 체크리스트가 작성되고 있는가?']],
    ['작업자 행동양식', ['작업자는 해당 작업의 안전 작업절차에 대해 알고 있는가?', '작업자가 안전작업 절차를 준수하여 작업하고 있는가?', '현장감독자(반장/직장/공장)가 안전작업이 이행되는지 확인하는가?']]
  ];
  const ITEMS = [];
  GROUPS.forEach(([g, list], gi) => list.forEach((text, i) => ITEMS.push({ id: (gi + 1) + '-' + (i + 1), group: g, gi, text })));
  const MARK = { O: '○', X: 'X', NA: 'N/A' };
  const PEOPLE = ['물류1직', '물류2직', '물류3직', '물류4직', '공장', '팀장'];
  /* 순번 설정에만 있는 월 집계 결재·보고 담당 */
  const SIGNERS = ['부서장', '보고담당'];
  const slotName = (s) => (/^물류[1-4]직$/.test(s) ? s.replace('물류', '') + '장' : s);
  const WEEK = '일월화수목금토';
  const dayLabel = (d) => Number(d.slice(5, 7)) + '/' + Number(d.slice(8)) + '(' + WEEK[new Date(d + 'T00:00:00Z').getUTCDay()] + ')';
  const groupName = (item) => (item ? (ITEMS.find((x) => x.id === item) || {}).group || '' : '');

  const tabs = (on) => h('div', { class: 'seg lib-tabs no-print' }, [['', '점검'], ['/ledger', '진도관리'], ['/month', '월 집계']].map(([p, label]) =>
    h('a', { class: 'seg-btn' + (on === p ? ' on' : ''), href: '#/sot' + p }, label)));
  /* 점검 탭은 PC 한 화면에 점검표가 들어오도록 큰 배너 대신 한 줄 제목을 쓴다. */
  const page = (app, on, sub, ...body) => app.replaceChildren(...[on ? UI.hero('SOT 안전점검', sub) : null,
    h('section', { class: 'section' + (on ? '' : ' sot-page') }, h('div', { class: 'wrap wide' }, on ? tabs(on) : h('div', { class: 'sot-top' }, h('h1', null, 'SOT 안전점검'), h('span', { class: 'sub' }, sub), tabs(on)), ...body))].filter(Boolean));
  const denied = (app) => { if (!UI.has('GUEST')) return false; app.replaceChildren(UI.placeholder('외부 열람 계정은 볼 수 없습니다')); return true; };

  /* 지적사항 한 건: 코멘트와 사진은 필수. 바로 고쳤으면 개선 내용과 개선 후 사진을 함께 넣는다. */
  function issueBox(item, today, onRemove) {
    const pre = PhotoPreload(() => Api.call('photoDraft', { code: 'S2', date: today }).then((r) => r.ticket));
    const issuePre = pre.kind('issue');
    const counterPre = pre.kind('counter');
    const before = PhotoPicker(3, '개선 전 사진(필수)', issuePre);
    const after = PhotoPicker(3, '개선 후 사진', counterPre);
    const process = h('input', { maxlength: 200, placeholder: '작업장 / 장비', 'aria-label': '작업장 또는 장비' });
    const issue = h('textarea', { rows: 2, maxlength: 2000, placeholder: '지적 내용(필수)', 'aria-label': '지적 내용' });
    const done = h('input', { type: 'checkbox' });
    const counter = h('textarea', { rows: 2, maxlength: 2000, placeholder: '개선한 내용', 'aria-label': '개선 내용' });
    const doneBox = h('div', { class: 'sot-done', hidden: true }, counter, after.el);
    done.onchange = () => { doneBox.hidden = !done.checked; };
    const el = h('div', { class: 'sot-issue' },
      h('div', { class: 'sot-issue-head' }, h('strong', null, item ? item + ' 지적사항' : '추가 위험요소'), onRemove && h('button', { type: 'button', class: 'btn ghost', onclick: onRemove }, '빼기')),
      process, issue, before.el, h('label', { class: 'check' }, done, ' 점검하면서 바로 조치했습니다'), doneBox);
    return {
      el,
      /* 저장할 값. 빠진 것이 있으면 안내 문구를 던진다. */
      async value() {
        const label = item ? item + '번 항목' : '추가 위험요소';
        if (!issue.value.trim()) throw new Error(label + '의 지적 내용을 입력해 주세요.');
        if (!before.files.length) throw new Error(label + '의 개선 전 사진을 등록해 주세요.');
        if (done.checked && !counter.value.trim()) throw new Error(label + '의 개선한 내용을 입력해 주세요.');
        const a = await issuePre.collect(before.files);
        const b = done.checked ? await counterPre.collect(after.files) : { done: [], failed: [] };
        before.draw(); after.draw();
        if (a.failed.length || b.failed.length) throw new Error(label + '의 사진이 올라가지 않았습니다. 다시 저장해 주세요.');
        return { item, process: process.value, issue: issue.value, done: done.checked, counter: done.checked ? counter.value : '', ticket: await pre.ticket(), files: a.done.concat(b.done) };
      }
    };
  }

  function checklist(today, onSaved) {
    const results = {};
    const boxes = {};
    const extras = [];
    const extraHost = h('div');
    const count = h('p', { class: 'sub' });
    const paintCount = () => { const n = Object.keys(results).length; const x = Object.values(results).filter((v) => v === 'X').length; count.textContent = '평가 ' + n + ' / ' + ITEMS.length + (x ? ' · X ' + x + '건' : ''); };
    const row = (it) => {
      const host = h('div');
      const btns = Object.keys(MARK).map((v) => h('button', { type: 'button', class: 'sot-mark m-' + v, 'aria-pressed': 'false', 'aria-label': it.id + ' ' + MARK[v] }, MARK[v]));
      btns.forEach((b, i) => {
        const v = Object.keys(MARK)[i];
        b.onclick = () => {
          results[it.id] = v;
          btns.forEach((x, k) => { x.classList.toggle('on', k === i); x.setAttribute('aria-pressed', String(k === i)); });
          if (v === 'X' && !boxes[it.id]) { boxes[it.id] = issueBox(it.id, today); host.append(boxes[it.id].el); }
          if (boxes[it.id]) boxes[it.id].el.hidden = v !== 'X';
          paintCount();
        };
      });
      return h('div', { class: 'sot-item' }, h('div', { class: 'sot-line' }, h('span', { class: 'sot-no' }, it.id), h('span', { class: 'sot-text' }, it.text), h('span', { class: 'sot-marks' }, btns)), host);
    };
    const column = (from, to) => h('div', null, GROUPS.slice(from, to).map(([g], k) => h('div', { class: 'sot-group' }, h('h3', null, (from + k + 1) + '. ' + g), ITEMS.filter((x) => x.gi === from + k).map(row))));
    const addBtn = h('button', { type: 'button', class: 'btn ghost' }, '위험요소 추가');
    addBtn.onclick = () => {
      if (extras.length >= 4) { UI.toast('추가 위험요소는 4건까지 넣을 수 있습니다.', true); return; }
      const entry = issueBox('', today, () => { extras.splice(extras.indexOf(entry), 1); entry.el.remove(); });
      extras.push(entry);
      extraHost.append(entry.el);
    };
    const worker = h('input', { maxlength: 100, placeholder: '면담한 작업자(팀, 이름)', 'aria-label': '면담자' });
    const talk = h('textarea', { rows: 2, maxlength: 2000, placeholder: '면담 내용', 'aria-label': '면담 내용' });
    const submit = h('button', { type: 'button', class: 'btn wide' }, '점검 저장');
    submit.onclick = async () => {
      const miss = ITEMS.find((x) => !results[x.id]);
      if (miss) { UI.toast(miss.id + '번 항목을 평가해 주세요.', true); return; }
      submit.disabled = true;
      submit.textContent = '저장 중';
      try {
        const issues = [];
        for (const box of ITEMS.filter((x) => results[x.id] === 'X').map((x) => boxes[x.id]).concat(extras)) issues.push(await box.value());
        const r = await Api.call('sotSave', { date: today, results, issues, worker: worker.value, talk: talk.value });
        UI.toast(r.risks ? '저장했습니다. 위험요소 ' + r.risks + '건이 진도관리에 올라갔습니다.' : '저장했습니다.');
        App.refreshInit();
        onSaved();
      } catch (e) { UI.toast(e.message, true); submit.disabled = false; submit.textContent = '점검 저장'; }
    };
    paintCount();
    return h('div', { class: 'sot-form' },
      h('div', { class: 'sot-cols' }, column(0, 3), column(3, 6), column(6, 8)),
      h('h3', { class: 'block-h' }, '위험요소 적출'), h('p', { class: 'sub' }, '점검 항목에 없는 위험요소가 있으면 추가해 주세요.'), extraHost, addBtn,
      h('h3', { class: 'block-h' }, '작업자 면담'), worker, talk,
      h('div', { class: 'submit-bar' }, count, submit));
  }

  function resultView(rec) {
    const line = (it) => h('div', { class: 'sot-item' }, h('div', { class: 'sot-line' }, h('span', { class: 'sot-no' }, it.id), h('span', { class: 'sot-text' }, it.text),
      h('span', { class: 'sot-result r-' + rec.results[it.id] }, MARK[rec.results[it.id]])));
    const column = (from, to) => h('div', null, GROUPS.slice(from, to).map(([g], k) => h('div', { class: 'sot-group' },
      h('h3', null, (from + k + 1) + '. ' + g), ITEMS.filter((x) => x.gi === from + k).map(line))));
    return h('div', { class: 'sot-form' },
      h('p', { class: 'sub' }, rec.date + ' · ' + rec.name + ' (' + rec.src + ') 점검 완료 · ' + rec.at),
      h('div', { class: 'sot-cols' }, column(0, 3), column(3, 6), column(6, 8)),
      (rec.worker || rec.talk) && h('p', { class: 'pre' }, '작업자 면담: ' + [rec.worker, rec.talk].filter(Boolean).join(' · ')),
      rec.risks.length ? h('p', null, h('a', { class: 'btn ghost', href: '#/sot/ledger' }, '위험요소 ' + rec.risks.length + '건 보기')) : null);
  }

  Router.add('/sot', (params, app, alive) => {
    if (denied(app)) return;
    let ym = '';
    const load = async () => {
      app.replaceChildren(UI.skeleton(8));
      let d;
      try { d = await Api.call('sotState', ym ? { ym } : {}); } catch (e) { if (alive()) app.replaceChildren(UI.error(e.message, load)); return; }
      if (!alive()) return;
      const setOff = async (date, target, on) => {
        try { await Api.call('sotOffSet', { date, target, on }); UI.toast(on ? '휴무를 등록했습니다.' : '휴무를 취소했습니다.'); App.refreshInit(); load(); } catch (e) { UI.toast(e.message, true); }
      };
      const todayRow = d.days.find((x) => x.date === d.today);
      const duty = d.duty
        ? h('div', { class: 'sot-duty' + (d.duty.mine ? ' mine' : '') }, h('strong', null, '오늘 당번: ' + (d.duty.name || '담당자 없음')), h('span', { class: 'sub' }, slotName(d.duty.slot) + ' 순번' + (d.duty.substituted ? ' · 대체' : '') + (d.duty.allOff ? ' · 대체자가 모두 휴무라 팀장에게 알림' : '')))
        : h('div', { class: 'sot-duty' }, h('strong', null, d.today < d.start ? d.start + '부터 점검을 시작합니다' : '오늘은 점검하는 날이 아닙니다'), h('span', { class: 'sub' }, '휴일과 주말(특근 포함)은 점검하지 않습니다.'));
      const freeNote = d.free && d.duty && !d.record && !d.duty.mine ? h('p', { class: 'sub' }, '팀장·부서장·사장은 순번과 관계없이 오늘 점검을 직접 할 수 있습니다.') : null;
      const offButtons = d.record ? [] : d.mySlots.map((s) => {
        const on = todayRow && todayRow.off.includes(s);
        return h('button', { type: 'button', class: 'btn ghost', onclick: () => { if (confirm(on ? '오늘 휴무를 취소할까요?' : '오늘 휴무로 등록할까요? 대체 점검자에게 알림이 갑니다.')) setOff(d.today, s, !on); } }, on ? '오늘 휴무 취소' : '오늘 휴무');
      });

      /* 당번표 */
      const month = h('input', { type: 'month', value: d.ym, 'aria-label': '당번표 월', onchange: (e) => { ym = e.target.value; load(); } });
      const roster = h('table', { class: 'data sot-roster' },
        h('thead', null, h('tr', null, h('th', null, '날짜'), h('th', null, '순번'), h('th', null, '점검자'), h('th', null, '결과'), h('th', null, '휴무'))),
        h('tbody', null, d.days.filter((x) => x.slot || x.done || x.off.length).map((x) => h('tr', { class: x.date === d.today ? 'today' : '' },
          h('td', null, dayLabel(x.date)), h('td', null, slotName(x.slot)), h('td', null, x.name, x.substituted && !x.done ? h('span', { class: 'chip mini' }, '대체') : null),
          h('td', null, x.done ? 'X ' + Object.values(x.results).filter((v) => v === 'X').length + '건' : x.date < d.today ? '미점검' : ''),
          h('td', null, x.off.map((s) => h('span', { class: 'chip mini' }, slotName(s), (d.canAdmin || d.mySlots.includes(s)) && !x.done && x.date >= d.today
            ? h('button', { type: 'button', class: 'sot-x', 'aria-label': s + ' 휴무 취소', onclick: () => setOff(x.date, s, false) }, '×') : null))))))
      );
      const offDate = h('input', { type: 'date', min: d.today, value: d.today, 'aria-label': '휴무 날짜' });
      const targets = d.canAdmin ? PEOPLE.concat(['전체']) : d.mySlots;
      const offTarget = h('select', { 'aria-label': '휴무 대상' }, targets.map((s) => h('option', { value: s }, s === '전체' ? '전체(점검 없는 날)' : slotName(s) + (d.people[s] ? ' ' + d.people[s].name : ''))));
      const offForm = targets.length ? h('div', { class: 'toolbar wrap-row' }, offDate, offTarget, h('button', { type: 'button', class: 'btn ghost', onclick: () => setOff(offDate.value, offTarget.value, true) }, '휴무 등록')) : null;

      let config = null;
      if (d.canAdmin) {
        const start = h('input', { type: 'date', value: d.start, 'aria-label': '점검 시작일' });
        const inputs = {};
        const rows = PEOPLE.concat(SIGNERS).map((s) => { inputs[s] = h('input', { value: d.people[s] ? d.people[s].empNo : '', placeholder: '사번', 'aria-label': slotName(s) + ' 사번' }); return UI.field(slotName(s) + (d.people[s] ? ' · ' + d.people[s].name : ' · 없음'), inputs[s]); });
        config = h('details', { class: 'optional' }, h('summary', null, '점검 순번 설정'), UI.field('시작일(이 날이 1직장 순번)', start), h('div', { class: 'sot-config' }, rows),
          h('button', { type: 'button', class: 'btn', onclick: async () => {
            const people = {};
            PEOPLE.concat(SIGNERS).forEach((s) => { people[s] = inputs[s].value.trim(); });
            try { await Api.call('sotConfigSave', { start: start.value, people }); UI.toast('저장했습니다.'); load(); } catch (e) { UI.toast(e.message, true); }
          } }, '저장'));
      }

      page(app, '', d.today + ' 현장 안전 순찰',
        h('div', { class: 'sot-head' }, duty, h('div', { class: 'row-btns' }, offButtons)),
        freeNote,
        d.record ? resultView(d.record) : d.canSubmit && d.duty ? checklist(d.today, load) : null,
        h('h2', { class: 'block-h' }, '당번표'), h('div', { class: 'toolbar' }, month), h('div', { class: 'table-scroll' }, roster), offForm, config);
    };
    load();
  });

  /* ---------- 진도관리 ---------- */
  Router.add('/sot/ledger', (params, app, alive) => {
    if (denied(app)) return;
    let year = '';
    let filter = '';
    const load = async () => {
      app.replaceChildren(UI.skeleton(8));
      let d;
      try { d = await Api.call('sotLedger', year ? { year } : {}); } catch (e) { if (alive()) app.replaceChildren(UI.error(e.message, load)); return; }
      if (!alive()) return;
      const months = Array.from({ length: 12 }, (_, i) => d.year + '-' + String(i + 1).padStart(2, '0'));
      const count = (list, key) => (key === '발굴' ? list.length : list.filter((x) => (key === '잔여' ? x.progress === '진행중' : x.progress === key)).length);
      const summary = h('div', { class: 'table-scroll' }, h('table', { class: 'data sot-sum' },
        h('thead', null, h('tr', null, h('th', null, '구분'), months.map((m, i) => h('th', null, (i + 1) + '월')), h('th', null, '합계'))),
        h('tbody', null, [['개선발굴', '발굴'], ['개선완료', '완료'], ['개선잔여', '잔여'], ['개선보류', '보류']].map(([label, key]) => h('tr', null, h('th', null, label),
          months.map((m) => h('td', null, String(count(d.items.filter((x) => x.date.slice(0, 7) === m), key)))), h('td', null, h('strong', null, String(count(d.items, key)))))))));
      /* 진도관리 차트(2026-12-21): 총건수 표 · 누적 진행률 원 · 월별 막대. 월별 막대는 UI.chartLook 공통 모양. */
      const monthly = months.map((m) => d.items.filter((x) => x.date.slice(0, 7) === m));
      const total = d.items.length, done = count(d.items, '완료'), left = count(d.items, '잔여'), hold = count(d.items, '보류');
      const pct = (n) => (total ? Math.round((n / total) * 100) : 0) + '%';
      const pieCanvas = h('canvas', { 'aria-label': '개선 누적 진행률' });
      const barCanvas = h('canvas', { 'aria-label': '월별 개선 현황' });
      const charts = h('section', { class: 'sot-charts' },
        h('div', { class: 'sot-chart-sum' }, h('h3', null, '개선 현황'), h('table', { class: 'data' }, h('tbody', null,
          [['총건수', total], ['완료', done], ['잔여', left], ['보류', hold]].map(([l, n]) => h('tr', null, h('th', null, l), h('td', null, String(n))))))),
        h('div', { class: 'sot-chart-pie' }, h('h3', null, '개선 누적진행율'), h('div', { class: 'sot-chart-box' }, pieCanvas)),
        h('div', { class: 'sot-chart-bar' }, h('h3', null, '월별 개선 현황'), h('div', { class: 'sot-chart-box' }, barCanvas)));
      const drawCharts = () => {
        const colors = { 발굴: '#f2c200', 완료: '#2f5fc4', 잔여: '#ed7d31', 보류: '#d92b2b' };
        if (window.__sotPie) window.__sotPie.destroy();
        if (window.__sotBar) window.__sotBar.destroy();
        window.__sotPie = new window.Chart(pieCanvas, { type: 'doughnut', data: { labels: [['완료', done], ['잔여', left], ['보류', hold]].map(([l, n]) => l + ' ' + n + '건 (' + pct(n) + ')'),
          datasets: [{ data: [done, left, hold], backgroundColor: [colors.완료, colors.잔여, colors.보류], borderColor: '#fff', borderWidth: 2 }] },
        options: { maintainAspectRatio: false, cutout: '45%', plugins: { legend: { position: 'bottom' } } } });
        window.__sotBar = new window.Chart(barCanvas, UI.chartLook({ type: 'bar', data: { labels: months.map((m, i) => (i + 1) + '월'), datasets: [['개선발굴', '발굴'], ['개선완료', '완료'], ['개선잔여', '잔여'], ['개선보류', '보류']].map(([label, key]) => ({
          label, data: monthly.map((list) => count(list, key)), backgroundColor: colors[key], borderRadius: 4, maxBarThickness: 18 })) },
        options: { maintainAspectRatio: false, scales: { x: { ticks: { maxRotation: 0, autoSkip: false, font: { size: 11 } } } }, plugins: { legend: { position: 'top', align: 'end' } } } }));
      };
      const loadLib = () => (window.Chart ? Promise.resolve() : new Promise((ok, no) => {
        const s = document.createElement('script');
        UI.setLib(s, 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js'); s.onload = ok; s.onerror = no; document.head.append(s);
      }));
      const list = h('div', { class: 'sot-list' });
      const draw = () => {
        const items = d.items.filter((x) => !filter || x.progress === filter);
        list.replaceChildren(...(items.length ? items.map(card) : [UI.empty('해당하는 위험요소가 없습니다.', 'data')]));
      };
      const card = (x) => {
        const el = h('article', { class: 'item sot-risk' },
          h('p', { class: 'sub' }, x.date + ' · ' + x.src + ' · ' + x.finder + (x.sotItem ? ' · ' + x.sotItem + ' ' + groupName(x.sotItem) : '') + ' ',
            h('span', { class: 'chip ' + (x.progress === '완료' ? 'good' : x.progress === '보류' ? '' : 'warn') }, x.progress === '진행중' ? '잔여' : x.progress)),
          x.process && h('p', null, h('strong', null, x.process)),
          h('div', { class: 'sot-ba' },
            h('div', null, h('h4', null, '개선 전'), h('p', { class: 'pre' }, x.issue), UI.attachments(x.issuePhotos)),
            h('div', null, h('h4', null, '개선 후'), h('p', { class: 'pre' }, x.counter || '아직 없습니다.'), UI.attachments(x.counterPhotos),
              h('p', { class: 'sub' }, [x.owner && '담당 ' + x.owner, x.doneDate && '완료일 ' + x.doneDate, x.cost && '비용 ' + x.cost].filter(Boolean).join(' · ')))));
        if (x.canEdit) el.append(h('button', { type: 'button', class: 'btn ghost no-print', onclick: (e) => { e.target.replaceWith(editForm(x)); } }, '개선 입력'));
        return el;
      };
      const editForm = (x) => {
        let ticket = null;
        const pre = PhotoPreload(() => Api.call('sotRiskTicket', { id: x.id }).then((r) => { ticket = r.ticket; return ticket; }));
        const counterPre = pre.kind('counter');
        const picker = PhotoPicker(Math.max(0, 3 - x.counterPhotos.length), '개선 후 사진', counterPre);
        const progress = UI.select('progress', ['진행중', '완료', '보류'], x.progress);
        const counter = h('textarea', { rows: 2, maxlength: 2000, value: x.counter });
        const owner = h('input', { maxlength: 200, value: x.owner });
        const doneDate = h('input', { type: 'date', value: x.doneDate });
        const cost = h('input', { maxlength: 200, value: x.cost });
        const save = h('button', { type: 'button', class: 'btn' }, '저장');
        save.onclick = async () => {
          save.disabled = true;
          try {
            const up = picker.files.length ? await counterPre.collect(picker.files) : { done: [], failed: [] };
            picker.draw();
            if (up.failed.length) throw new Error('사진이 올라가지 않았습니다. 다시 저장해 주세요.');
            await Api.call('sotRiskUpdate', Object.assign({ id: x.id, progress: progress.value, counter: counter.value, owner: owner.value, doneDate: doneDate.value, cost: cost.value },
              up.done.length ? { ticket: await pre.ticket(), files: up.done } : {}));
            UI.toast('저장했습니다.');
            load();
          } catch (e) { UI.toast(e.message, true); save.disabled = false; }
        };
        return h('div', { class: 'sot-edit no-print' }, UI.field('상태', progress), UI.field('개선 내용', counter), picker.el,
          h('div', { class: 'sot-config' }, UI.field('담당(선택)', owner), UI.field('완료일', doneDate), UI.field('비용(선택)', cost)), save);
      };
      const yearSel = h('select', { 'aria-label': '연도', onchange: (e) => { year = e.target.value; load(); } }, (d.years && d.years.length ? d.years : [d.year]).map((y) => h('option', { value: y, selected: String(y) === d.year }, y + '년')));
      const statusSel = h('select', { 'aria-label': '상태', onchange: (e) => { filter = e.target.value; draw(); } }, [['', '전체 상태'], ['진행중', '잔여'], ['완료', '완료'], ['보류', '보류']].map(([v, l]) => h('option', { value: v, selected: v === filter }, l)));
      page(app, '/ledger', '직원과 관리자가 발굴한 위험요소의 개선 현황', h('div', { class: 'toolbar no-print' }, yearSel, statusSel, h('button', { type: 'button', class: 'btn ghost', onclick: () => UI.print() }, '인쇄')), summary, charts, list);
      draw();
      loadLib().then(() => { if (alive()) drawCharts(); }).catch(() => UI.toast('차트를 불러오지 못했습니다.', true));
    };
    load();
  });

  /* ---------- 월 집계(결재용) ---------- */
  const monthView = (params, app, alive) => {
    if (denied(app)) return;
    let ym = /^\d{4}-\d{2}$/.test(params.ym || '') ? params.ym : '';
    const load = async () => {
      app.replaceChildren(UI.skeleton(8));
      let d, ledger;
      try {
        d = await Api.call('sotState', ym ? { ym } : {});
        ledger = await Api.call('sotLedger', { year: d.ym.slice(0, 4) });
      } catch (e) { if (alive()) app.replaceChildren(UI.error(e.message, load)); return; }
      if (!alive()) return;
      /* 그 달의 위험요소(직원+관리자). 진도관리와 같은 기준으로 센다. */
      const risks = ledger.items.filter((x) => x.date.slice(0, 7) === d.ym);
      const by = (p) => risks.filter((x) => x.progress === p).length;
      const counts = [['개선발굴', risks.length], ['개선완료', by('완료')], ['개선잔여', by('진행중')], ['개선보류', by('보류')]];
      /* 인쇄가 A4 한 장을 넘지 않도록 한 줄로 둔다. */
      const riskTable = h('div', { class: 'sot-month-risk table-scroll' }, h('table', { class: 'sot-sign' }, h('tr', null,
        h('th', null, '위험요소 현황 (직원+관리자)'), counts.map(([label, n]) => [h('th', null, label), h('td', null, n + '건')]))));
      const days = d.days.filter((x) => x.work || x.done);
      const total = (v) => days.map((x) => (x.done ? String(Object.values(x.results).filter((r) => r === v).length) : ''));
      const table = h('table', { class: 'data sot-grid' },
        h('thead', null,
          h('tr', null, h('th', null, '항목'), h('th', { class: 'sot-q' }, '점검내용'), days.map((x) => h('th', null, String(Number(x.date.slice(8)))))),
          h('tr', null, h('th', null, ''), h('th', { class: 'sot-q' }, '점검자'), days.map((x) => h('th', { class: 'sot-who' }, x.done ? x.name : '')))),
        h('tbody', null, ITEMS.map((it) => h('tr', null, h('td', null, it.id), h('td', { class: 'sot-q' }, it.text), days.map((x) => h('td', { class: x.done && x.results[it.id] === 'X' ? 'sot-bad' : '' }, x.done ? MARK[x.results[it.id]] : '')))),
          [['O', '○ 합계'], ['X', 'X 합계'], ['NA', 'N/A 합계']].map(([v, label]) => h('tr', { class: 'sot-total' }, h('td', null, ''), h('td', { class: 'sot-q' }, label), total(v).map((n) => h('td', null, n))))));
      const month = h('input', { type: 'month', value: d.ym, 'aria-label': '집계 월', onchange: (e) => { ym = e.target.value; load(); } });
      /* 결재: 공장 → 팀장 → 부서장. 자기 차례에만 버튼이 보인다. */
      const sign = d.sign;
      const act = async (kind) => {
        try {
          await Api.call('sotSign', { ym: d.ym, act: kind });
          if (kind !== 'report') UI.toast(kind === 'cancel' ? '결재를 취소했습니다.' : '결재했습니다.');
          App.refreshInit();
          if (kind !== 'report') load();
        } catch (e) { UI.toast(e.message, true); }
      };
      const print = async () => { await UI.print(); if (sign.canReport) act('report'); };
      const signBar = h('div', { class: 'sot-signbar no-print' },
        h('span', null, sign.steps.map((s) => s.step + ' ' + (s.name || '미지정') + (s.at ? ' (결재 ' + s.at.slice(5, 10) + ')' : '')).join(' → ')),
        sign.canSign ? h('button', { type: 'button', class: 'btn', onclick: () => { if (confirm(d.ym + ' 월 집계를 결재할까요?')) act('sign'); } }, '결재') : null,
        sign.canCancel ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { if (confirm('마지막 결재를 취소할까요?')) act('cancel'); } }, '결재 취소') : null,
        !sign.open && !sign.done ? h('span', { class: 'sub' }, '결재는 그 달이 끝난 뒤에 할 수 있습니다.') : null,
        sign.done ? h('span', { class: 'sub' }, '결재 완료') : null);
      page(app, '/month', '날짜별 점검 결과', h('div', { class: 'toolbar no-print' }, month, h('button', { type: 'button', class: 'btn ghost', onclick: print }, '인쇄')), signBar,
        h('div', { class: 'sot-print-head' }, h('h2', null, d.ym.slice(0, 4) + '년 ' + Number(d.ym.slice(5)) + '월 현장 안전순찰 일지 (SOT)'),
          h('table', { class: 'sot-sign' }, h('tr', null, h('th', null, '공장'), h('th', null, '팀장'), h('th', null, '부서장')), h('tr', null, sign.steps.map((s) => h('td', null, s.at ? [h('strong', null, s.name), h('br'), s.at.slice(0, 10)] : null))))),
        h('div', { class: 'table-scroll' }, table), riskTable);
    };
    load();
  };
  Router.add('/sot/month', monthView);
  Router.add('/sot/month/:ym', monthView);
})();
