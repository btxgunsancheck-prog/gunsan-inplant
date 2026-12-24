/* KPI 건별 작성과 직장 일일 확인. 나머지 KPI 화면은 2단계에서 만든다. */
(() => {
  /* 이름표(확인 대기 등 모든 화면에서 쓴다). 팔레트(Q3)는 별도 QR 화면으로 옮길 예정이라 작성 탭에서 뺐다. */
  const CODES = [
    ['S1', '사고발생'], ['D1', '이상발생'], ['S2', '위험요소 적출'], ['Q2', '납입이상 적출'], ['CP', '개선 제안'], ['C1', '개선사항(관리자용)'], ['Q3', '팔레트 개선/보수']
  ];
  const nameOf = (code) => (CODES.find((c) => c[0] === code) || [code, code])[1];
  /* 실적 작성 탭(2026-11-17): 사고발생은 관리자 직급만, 개선사항은 실적 업로드(관제)로, 팔레트는 팔레트 실적 메뉴로 옮겼다. 서버도 같은 기준으로 막는다. */
  const canS1 = () => UI.isManager() || UI.has('KPI_MANAGER');
  /* 이상발생(D1)은 이상발생 업로드 권한자(관제)·관리자가 휴대폰 사진과 함께 1건씩 직접 입력한다(2026-12-15). */
  const canD1 = () => UI.hasAny(['UPLOAD_ABNORMAL', 'ADMIN']);
  const writeCodes = () => CODES.filter(([c]) => c !== 'Q3' && c !== 'C1' && (c !== 'S1' || canS1()) && (c !== 'D1' || canD1()));
  const DEPTS = ['물류1직', '물류2직', '물류3직', '물류4직'];
  const opt = (code, key) => ((App.home.options || {})[code] || {})[key] || [];
  const CP_CATS = ['업무개선', '장비/설비', '안전', '기타'];
  const LABELS = {
    process: '공정(작업장)', counter: '대책', owner: '담당자', targetDate: '개선목표일', doneDate: '완료일', progress: '현황', note: '비고', cost: '비용',
    kind: '구분', finder: '발굴자', effect: '기대효과', judge: '직장 판정', item: '항목', category: '구분', partNo: '품번', vendor: '업체명', product: '품목', proposer: '제안자', period: '활동기간', amount: '효과금액(백만원)', qual: '정성적 효과', quant: '정량적 효과'
  };

  /* 관리자 입력: 직 선택에 사내물류팀(팀 단위)을 더한다. 저장 값은 '팀'. */
  function deptSelect(current) {
    return h('select', { name: 'dept' }, h('option', { value: '' }, '선택'),
      DEPTS.map((d) => h('option', { value: d, selected: d === current }, d)),
      h('option', { value: '팀', selected: current === '팀' }, '사내물류팀'));
  }

  function extras(code, v) {
    const text = (name, label, def) => UI.field(label, h('input', { name, value: v[name] !== undefined ? v[name] : (def || '') }));
    const sel = (name, label, values) => UI.field(label, UI.select(name, values, v[name], '선택'));
    switch (code) {
      case 'S1': return [sel('kind', '발생구분', opt('S1', '발생구분'))];
      case 'S2': return [text('finder', '발굴자', App.user.name)];
      case 'Q2': return [sel('item', '항목', opt('Q2', '항목')), text('partNo', '품번'), text('vendor', '업체명')];
      case 'Q3': return [sel('kind', '개선/보수', opt('Q3', '구분')), text('product', '품목'), sel('category', '분류', opt('Q3', '분류')), text('proposer', '제안자')];
      case 'CP': {
        /* 분류는 고르는 버튼, 값은 숨은 입력칸에 둔다(임시 저장·전송이 다른 칸과 같게). */
        const hidden = h('input', { type: 'hidden', name: 'category', value: CP_CATS.includes(v.category) ? v.category : '' });
        const box = h('div', { class: 'chips-pick', role: 'radiogroup', 'aria-label': '분류' });
        const paint = () => box.replaceChildren(...CP_CATS.map((c) => h('button', { type: 'button', class: 'pick' + (c === hidden.value ? ' on' : ''), role: 'radio', 'aria-checked': String(c === hidden.value),
          onclick: () => { hidden.value = c; paint(); hidden.dispatchEvent(new Event('change', { bubbles: true })); } }, c)));
        paint();
        return [h('div', { class: 'field' }, h('span', { class: 'field-label' }, '분류'), box, hidden)];
      }
      default: return [sel('category', '분류', opt('C1', '분류')), text('period', '활동기간'),
        UI.field('효과금액(백만원)', h('input', { name: 'amount', inputmode: 'decimal', value: v.amount || '' }))];
    }
  }

  Router.add('/kpi/write', (params, app) => {
    if (UI.has('VIEW_EXEC')) { app.replaceChildren(UI.placeholder('열람 전용 계정은 작성할 수 없습니다')); return; }
    const saved = Store.draftGet('kpi') || {};
    let code = saved.code || writeCodes()[0][0];
    if (!writeCodes().some(([c]) => c === code)) code = writeCodes()[0][0];
    let values = saved.values || {};
    let issuePicker, counterPicker, pre, issuePre, counterPre;
    const body = h('div');
    const tabs = h('div', { class: 'tabs', role: 'tablist' });
    const form = h('form', { class: 'narrow write-form' });
    const collect = () => {
      const out = {};
      new FormData(form).forEach((v, k) => { out[k] = v; });
      return out;
    };
    const save = () => Store.draftSet('kpi', { code, values: collect() });
    const isManager = UI.has('KPI_MANAGER');

    function draw() {
      tabs.replaceChildren(...writeCodes().map(([c, n]) => h('button', {
        type: 'button', class: 'tab' + (c === code ? ' on' : ''), role: 'tab', 'aria-selected': String(c === code),
        onclick: () => { values = collect(); code = c; draw(); save(); }
      }, n)));
      /* 사진은 고르는 즉시 미리 올린다. 지표를 바꾸면 새로 고른다(사고발생은 비공개 폴더). */
      const drawCode = code;
      pre = PhotoPreload(() => Api.call('photoDraft', { code: drawCode, date: form.elements.date ? form.elements.date.value : '' }).then((r) => r.ticket));
      issuePre = pre.kind('issue');
      counterPre = pre.kind('counter');
      issuePicker = PhotoPicker(3, '문제 사진', issuePre, { file: drawCode !== 'S1' });
      counterPicker = PhotoPicker(3, '대책 사진', counterPre, { file: drawCode !== 'S1' });
      const val = (n) => values[n] || '';
      const today = App.home.today;
      if (code === 'D1') {
        form.onsubmit = (e) => e.preventDefault();
        fill(form, window.AbnormalManual(today, () => { App.refreshInit(); draw(); }));
        return;
      }
      const submit = h('button', { class: 'btn wide', type: 'submit' }, '저장');
      const progress = h('div');
      const head = [
        UI.field('일자', h('input', { name: 'date', type: 'date', required: true, max: today, value: val('date') || today })),
        isManager
          ? UI.field('소속 직', deptSelect(val('dept') || (DEPTS.includes(App.user.dept) ? App.user.dept : '')))
          : UI.field('소속 직', h('input', { value: App.user.dept, disabled: true })),
        UI.field('작성자', h('input', { value: App.user.name, disabled: true }))
      ];
      fill(form,
        ...head,
        extras(code, values),
        UI.field('공정(작업장)', h('input', { name: 'process', value: val('process') })),
        UI.field(code === 'CP' ? '제안 내용(낭비 제거, 업무 효율)' : '문제(ISSUE)', h('textarea', { name: 'issue', rows: 4, required: true, value: val('issue') })),
        code === 'CP' && UI.field('기대효과', h('input', { name: 'effect', value: val('effect') })),
        code === 'S1' && h('p', { class: 'hint' }, '사고발생 사진은 비공개로 저장됩니다.'),
        issuePicker.el,
        UI.field('대책(COUNTERMEASURE)', h('textarea', { name: 'counter', rows: 3, value: val('counter') })),
        counterPicker.el,
        h('details', { class: 'optional', open: window.innerWidth >= 834 || ['owner', 'targetDate', 'doneDate', 'progress', 'note'].some((n) => val(n)) },
          h('summary', null, '담당자·일정·현황 (선택)'),
          UI.field('담당자', h('input', { name: 'owner', value: val('owner') })),
          UI.field('개선목표일', h('input', { name: 'targetDate', type: 'date', value: val('targetDate') })),
          UI.field('완료일', h('input', { name: 'doneDate', type: 'date', value: val('doneDate') })),
          UI.field('현황', UI.select('progress', ['진행중', '완료'], val('progress'), '선택')),
          UI.field('비고', h('input', { name: 'note', value: val('note') }))),
        h('div', { class: 'submit-bar' }, submit), progress);
      form.onsubmit = async (e) => {
        e.preventDefault();
        if (code === 'CP' && !form.elements.category.value) { UI.toast('분류를 골라 주세요.', true); return; }
        submit.disabled = true;
        let photos = null;
        let left = [];
        if (issuePicker.files.length || counterPicker.files.length) {
          submit.textContent = '사진 올리는 중';
          const a = await issuePre.collect(issuePicker.files);
          const b = await counterPre.collect(counterPicker.files);
          issuePicker.draw(); counterPicker.draw();
          const done = a.done.concat(b.done);
          left = a.failed.map((file) => ({ file, kind: 'issue' })).concat(b.failed.map((file) => ({ file, kind: 'counter' })));
          if (done.length) photos = { ticket: await pre.ticket(), files: done };
        }
        submit.textContent = '저장 중';
        let ticket;
        try {
          ticket = (await Api.call('kpiSave', Object.assign(collect(), { code }, photos ? { photos } : {}))).ticket;
        } catch (err) { UI.toast(err.message, true); submit.disabled = false; submit.textContent = '저장'; return; }
        Store.draftClear('kpi');
        const box = ProgressBox(progress);
        const finish = () => { UI.toast('저장했습니다.'); values = {}; App.refreshInit(); draw(); };
        /* 미리 올리기에 실패한 사진만 저장 뒤에 다시 올린다. */
        if (left.length) sendPhotos(left, ticket, box, finish); else finish();
      };
    }
    form.addEventListener('input', save);
    form.addEventListener('change', save);
    body.append(tabs, form);
    draw();
    app.replaceChildren(UI.hero('실적 작성', '문제와 사진만 입력해도 저장됩니다.'), h('section', { class: 'section' }, h('div', { class: 'wrap' }, body)));
  });

  /* 개선사항(C1) 등록 양식: 실적 업로드(관제) 화면의 '개선사항' 탭에서 쓴다(2026-11-17 실적 작성에서 옮김).
     우수개선현황 카드와 같은 구성: 팀, 직장(공정), 활동기간, 담당자 / 문제점, 개선내용 / 기대효과 / 개선 전·후 사진.
     직별 항목이 아니라 사내물류팀(팀 단위)으로 저장되고 바로 팀 전체 현황에 반영된다. */
  window.KpiBestForm = function () {
    let values = Store.draftGet('best') || {};
    const form = h('form', { class: 'narrow write-form' });
    const collect = () => { const out = {}; new FormData(form).forEach((v, k) => { out[k] = v; }); return out; };
    function draw() {
      const pre = PhotoPreload(() => Api.call('photoDraft', { code: 'C1', date: form.elements.date ? form.elements.date.value : '' }).then((r) => r.ticket));
      const issuePre = pre.kind('issue');
      const counterPre = pre.kind('counter');
      const issuePicker = PhotoPicker(3, '개선 전 사진', issuePre, { ratio: 4 / 3 });
      const counterPicker = PhotoPicker(3, '개선 후 사진', counterPre, { ratio: 4 / 3 });
      const val = (n) => values[n] || '';
      const submit = h('button', { class: 'btn wide', type: 'submit' }, '등록');
      const progress = h('div');
      const from = h('input', { type: 'date', name: 'periodFrom', value: val('periodFrom'), 'aria-label': '활동 시작일' });
      const to = h('input', { type: 'date', name: 'periodTo', value: val('periodTo'), 'aria-label': '활동 종료일' });
      const period = h('input', { type: 'hidden', name: 'period', value: val('period') });
      const sync = () => {
        const f = from.value.replace(/-/g, '.');
        const t = to.value.replace(/-/g, '.');
        period.value = f ? (t && t !== f ? f + '~' + t : f) : '';
      };
      [from, to].forEach((x) => { x.addEventListener('input', sync); x.addEventListener('change', sync); });
      fill(form,
        UI.field('일자', h('input', { name: 'date', type: 'date', required: true, max: App.home.today, value: val('date') || App.home.today })),
        UI.field('작성자', h('input', { value: App.user.name, disabled: true })),
        h('div', { class: 'best-link' }, h('a', { class: 'btn ghost', href: '#/kpi/best' }, '우수개선현황 보기')),
        h('div', { class: 'best-grid' },
          UI.field('팀', h('input', { value: '사내물류팀', disabled: true })),
          UI.field('직장(공정)', h('input', { name: 'process', value: val('process') })),
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, '활동기간'), h('div', { class: 'period-row' }, from, h('span', null, '~'), to), period),
          UI.field('담당자', h('input', { name: 'owner', value: val('owner'), placeholder: '예: 홍길동, 김철수' }))),
        UI.field('문제점', h('textarea', { name: 'issue', rows: 4, required: true, value: val('issue') })),
        UI.field('개선내용', h('textarea', { name: 'counter', rows: 4, required: true, value: val('counter') })),
        h('h3', { class: 'block-h best-h' }, '기대효과'),
        UI.field('정성적 효과', h('textarea', { name: 'qual', rows: 2, value: val('qual') })),
        h('div', { class: 'best-grid' },
          UI.field('정량적 효과', h('input', { name: 'quant', value: val('quant'), placeholder: '예: 업체 제작 의뢰 비용 절감 (약 100만원)' })),
          UI.field('효과금액(백만원)', h('input', { name: 'amount', inputmode: 'decimal', value: val('amount') })),
          UI.field('분류', UI.select('category', opt('C1', '분류'), val('category'), '선택'))),
        issuePicker.el, counterPicker.el,
        h('div', { class: 'submit-bar' }, submit), progress);
      form.onsubmit = async (e) => {
        e.preventDefault();
        const f = form.elements.periodFrom.value;
        const t = form.elements.periodTo.value;
        if (t && !f) { UI.toast('활동 시작일을 입력해 주세요.', true); return; }
        if (f && t && t < f) { UI.toast('활동 종료일이 시작일보다 빠릅니다.', true); return; }
        if (!form.elements.counter.value.trim()) { UI.toast('개선내용을 입력해 주세요.', true); return; }
        submit.disabled = true;
        let photos = null;
        let left = [];
        if (issuePicker.files.length || counterPicker.files.length) {
          submit.textContent = '사진 올리는 중';
          const a = await issuePre.collect(issuePicker.files);
          const b = await counterPre.collect(counterPicker.files);
          issuePicker.draw(); counterPicker.draw();
          const done = a.done.concat(b.done);
          left = a.failed.map((file) => ({ file, kind: 'issue' })).concat(b.failed.map((file) => ({ file, kind: 'counter' })));
          if (done.length) photos = { ticket: await pre.ticket(), files: done };
        }
        submit.textContent = '저장 중';
        let ticket;
        try {
          ticket = (await Api.call('kpiSave', Object.assign(collect(), { code: 'C1' }, photos ? { photos } : {}))).ticket;
        } catch (err) { UI.toast(err.message, true); submit.disabled = false; submit.textContent = '등록'; return; }
        Store.draftClear('best');
        const finish = () => { UI.toast('등록했습니다. 팀 전체 현황에 반영됩니다.'); values = {}; draw(); };
        if (left.length) sendPhotos(left, ticket, ProgressBox(progress), finish); else finish();
      };
    }
    const save = () => Store.draftSet('best', collect());
    form.addEventListener('input', save);
    form.addEventListener('change', save);
    draw();
    return form;
  };

  /* 우수개선현황: 엑셀 시트와 같은 카드 모양(번호, 팀, 직장(공정), 활동기간, 담당자, 문제점, 개선내용, 기대효과, 개선 전·후 사진).
     개선사항으로 등록된 건 중 검토자(과장, 팀장)가 '우수개선으로 등록'한 건만 현황에 올라간다. */
  Router.add('/kpi/best', (params, app, alive) => {
    const thisYear = new Date().getFullYear();
    let year = thisYear;
    let tab = '';
    let all = [];
    let reviewer = false;
    const list = h('div', null, UI.skeleton(4));
    const tabsEl = h('div', { class: 'seg small no-print' });
    const ySel = UI.select('year', [String(thisYear), String(thisYear - 1)], String(year));
    const isBest = (it) => it.detail.best === 'Y';
    const bullet = (text) => (text ? h('p', { class: 'pre' }, text) : h('p', { class: 'sub' }, '-'));

    /* 화면에는 대표 사진 1장만 보이고(나머지는 인쇄에만 나온다), 누르면 전체 사진을 넘겨 보며 확대한다. */
    const gallery = (ids, start) => {
      let i = start;
      const img = h('img', { alt: '확대 사진' });
      const count = h('span', { class: 'gal-count' });
      const show = () => { Photos.show(img, ids[i]); if (ids.length > 1) Photos.get(ids[(i + 1) % ids.length], 1600).catch(() => {}); count.textContent = (i + 1) + ' / ' + ids.length; };
      const go = (d) => (e) => { e.stopPropagation(); i = (i + d + ids.length) % ids.length; show(); };
      const onKey = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft' && ids.length > 1) go(-1)(e); else if (e.key === 'ArrowRight' && ids.length > 1) go(1)(e); };
      const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
      const box = h('div', { class: 'lightbox gallery', role: 'dialog', 'aria-label': '사진 크게 보기', onclick: close }, img,
        ids.length > 1 ? [h('button', { class: 'gal-nav prev', type: 'button', 'aria-label': '이전 사진', onclick: go(-1) }, '‹'),
          h('button', { class: 'gal-nav next', type: 'button', 'aria-label': '다음 사진', onclick: go(1) }, '›'), count] : null);
      document.addEventListener('keydown', onKey);
      document.body.append(box);
      show();
    };
    /* 휴대폰은 작은 사진이면 충분하다. PC는 인쇄까지 생각해 1000px. */
    const picSize = window.matchMedia('(min-width: 834px)').matches ? 1000 : 480;
    const bestImg = (ids, index) => Photos.img(ids[index], picSize, { class: index ? 'extra' : '', onclick: () => gallery(ids, index) });
    const panel = (title, ids) => h('section', { class: 'best-panel' }, h('h4', null, title),
      ids.length ? h('div', { class: 'best-photos n' + Math.min(ids.length, 3) },
        ids.map((id, k) => bestImg(ids, k)), ids.length > 1 ? h('span', { class: 'best-more no-print' }, '사진 ' + ids.length + '장') : null)
        : h('p', { class: 'best-nophoto' }, '사진 없음'));

    const reload = () => { list.replaceChildren(UI.skeleton(4)); load(); };

    function editCard(it) {
      const d = it.detail;
      const f = (name, label, tag, rows) => UI.field(label, h(tag || 'input', Object.assign({ name, value: d[name] || '' }, rows ? { rows } : {})));
      const before = PhotoPicker(Math.max(0, 3 - it.issueCount), '개선 전 사진 추가', null, { ratio: 4 / 3 });
      const after = PhotoPicker(Math.max(0, 3 - it.counterCount), '개선 후 사진 추가', null, { ratio: 4 / 3 });
      const form = h('form', { class: 'best-edit' });
      const btn = h('button', { class: 'btn', type: 'submit' }, '저장');
      const box = h('div');
      fill(form,
        h('div', { class: 'best-grid' }, f('process', '직장(공정)'), f('period', '활동기간'), f('owner', '담당자'),
          UI.field('분류', UI.select('category', opt('C1', '분류'), d.category, '선택'))),
        f('issue', '문제점', 'textarea', 4), f('counter', '개선내용', 'textarea', 4),
        f('qual', '정성적 기대효과', 'textarea', 2),
        h('div', { class: 'best-grid' }, f('quant', '정량적 기대효과'), UI.field('효과금액(백만원)', h('input', { name: 'amount', inputmode: 'decimal', value: d.amount || '' }))),
        before.el, after.el,
        h('div', { class: 'row-btns' }, btn, h('button', { class: 'btn ghost', type: 'button', onclick: () => draw() }, '취소')), box);
      form.onsubmit = async (e) => {
        e.preventDefault();
        btn.disabled = true;
        const patch = {};
        new FormData(form).forEach((v, k) => { patch[k] = v; });
        try { await Api.call('bestSet', { id: it.id, patch }); } catch (err) { UI.toast(err.message, true); btn.disabled = false; return; }
        const finish = () => { UI.toast('저장했습니다.'); reload(); };
        const jobs = before.files.map((file) => ({ file, kind: 'issue' })).concat(after.files.map((file) => ({ file, kind: 'counter' })));
        if (!jobs.length) { finish(); return; }
        try {
          const { ticket } = await Api.call('photoTicket', { id: it.id });
          sendPhotos(jobs, ticket, ProgressBox(box), finish);
        } catch (err) { UI.toast(err.message, true); btn.disabled = false; }
      };
      return h('article', { class: 'best-card editing' }, h('header', { class: 'best-no' }, h('strong', null, '개선사항 수정')), form);
    }

    function viewCard(it, no) {
      const d = it.detail;
      const act = (best) => async () => {
        try { await Api.call('bestSet', { id: it.id, best }); UI.toast(best ? '우수개선으로 등록했습니다.' : '우수개선 등록을 취소했습니다.'); reload(); }
        catch (e) { UI.toast(e.message, true); }
      };
      return h('article', { class: 'best-card' },
        h('header', { class: 'best-no' },
          h('span', { class: 'best-tags' }, isBest(it) ? h('span', { class: 'chip good' }, '우수개선') : h('span', { class: 'chip' }, '검토 대기'),
            it.status === '확인' || UI.has('GUEST') ? null : h('span', { class: 'chip warn' }, '직장 확인 전')),
          h('strong', null, isBest(it) ? year + '-사내-' + String(d.seq || no).padStart(2, '0') : it.date)),
        h('dl', { class: 'best-meta' },
          [['팀', it.dept === '팀' || UI.has('GUEST') ? '사내물류팀' : '사내물류팀 (' + it.dept + ')'], ['직장(공정)', d.process || '-'], ['활동기간', d.period || it.date], ['담당자', d.owner || it.author]]
            .map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
        h('div', { class: 'best-cols' },
          h('div', null, h('h4', null, '문제점'), bullet(d.issue)),
          h('div', null, h('h4', null, '개선내용'), bullet(d.counter))),
        h('div', { class: 'best-cols' },
          h('div', { class: 'best-qual' }, h('h4', null, '정성적 기대효과'), bullet(d.qual)),
          h('div', { class: 'best-quant' }, h('h4', null, '정량적 기대효과'), bullet(d.quant), d.amount ? h('p', { class: 'sub' }, '효과금액 ' + d.amount + ' 백만원') : null)),
        h('div', { class: 'best-pics' }, panel('개 선 전', it.issuePhotos), panel('개 선 후', it.counterPhotos)),
        reviewer ? h('div', { class: 'row-btns no-print best-act' },
          h('button', { class: 'btn ghost', type: 'button', onclick: () => draw(it.id) }, '수정'),
          isBest(it) ? h('button', { class: 'btn ghost', type: 'button', onclick: act(false) }, '우수개선 취소')
            : h('button', { class: 'btn', type: 'button', onclick: act(true) }, '우수개선으로 등록')) : null);
    }

    let editing = '';
    function draw(editId) {
      if (editId !== undefined) editing = editId === true ? '' : editId;
      else editing = '';
      const regs = all.filter(isBest);
      const cands = all.filter((x) => !isBest(x));
      if (reviewer) {
        tabsEl.replaceChildren(...[['review', '검토 대기 ' + cands.length], ['reg', '우수개선 등록 ' + regs.length]].map(([k, n]) => h('button', {
          type: 'button', class: 'seg-btn' + (k === tab ? ' on' : ''), onclick: () => { tab = k; draw(); }
        }, n)));
      } else tabsEl.replaceChildren();
      const shown = reviewer && tab === 'review' ? cands : regs;
      const no = (it) => regs.indexOf(it) + 1;
      list.replaceChildren(...(shown.length
        ? shown.map((it) => (editing === it.id ? editCard(it) : viewCard(it, no(it))))
        : [UI.empty(reviewer && tab === 'review' ? '검토할 개선사항이 없습니다.' : '등록된 우수개선이 없습니다.', 'data')]));
    }

    /* 처음 열 때는 지난번에 받은 목록을 먼저 보여 주고 새로 받는다. 고친 뒤(reload)에는 새로 받은 것만 그린다. */
    let opened = false;
    const load = () => {
      const y = year, first = !opened;
      opened = true;
      const fetcher = () => Api.call('bestList', { year: String(y), thumbs: picSize });
      const failed = (e) => { if (alive()) list.replaceChildren(UI.error(e.message, load)); };
      const show = (d) => { if (y === year && !editing) drawAll(d); };
      if (first) loadThenRefresh('best_' + y, fetcher, show, failed);
      else fetcher().then((d) => { Store.set('c_best_' + y, { t: Date.now(), v: d }); editing = ''; show(d); }, failed);
    };
    const drawAll = (d) => {
      if (!alive()) return;
      reviewer = d.reviewer;
      all = d.items;
      if (!tab) tab = reviewer && all.some((x) => !isBest(x)) ? 'review' : 'reg';
      draw();
    };
    ySel.onchange = () => { year = Number(ySel.value); tab = ''; reload(); };
    app.replaceChildren(UI.hero('우수개선현황', '개선사항으로 등록한 사례 중 우수개선으로 선정된 건입니다.'),
      h('section', { class: 'section print-page' }, h('div', { class: 'wrap wide' },
        h('div', { class: 'toolbar no-print' }, ySel,
          UI.canWriteBest() ? h('a', { class: 'btn', href: '#/kpi/upload?tab=best' }, '개선사항 등록') : null,
          h('button', { class: 'btn ghost pc-only', type: 'button', onclick: () => UI.print() }, '인쇄')),
        tabsEl, list)));
    load();
  });

  async function privatePhoto(item, kind, index) {
    try {
      const res = await Api.call('kpiPhoto', { id: item.id, kind, index });
      UI.lightbox('data:image/jpeg;base64,' + res.data);
    } catch (e) { UI.toast(e.message, true); }
  }

  function photosOf(item, kind, ids, count) {
    if (!count) return null;
    if (!item.privatePhoto) return UI.attachments(ids);
    return h('div', { class: 'row-btns' }, h('span', { class: 'sub' }, '사진 있음'),
      Array.from({ length: count }, (_, i) => h('button', { class: 'btn ghost', type: 'button', onclick: () => privatePhoto(item, kind, i) }, '확대 ' + (i + 1))));
  }

  Router.add('/kpi/pending', (params, app, alive) => {
    if (!App.user.perms.some((p) => p.startsWith('KPI_CHECK:'))) { app.replaceChildren(UI.placeholder('확인 권한이 없습니다')); return; }
    const list = h('div', { class: 'wrap' }, UI.skeleton(6));
    const selected = new Set();
    const forms = {};
    const bar = h('div', { class: 'bulk-bar', hidden: true });

    const patchOf = (id) => {
      const out = {};
      new FormData(forms[id]).forEach((v, k) => { out[k] = v; });
      return out;
    };
    const confirmItems = async (ids, photos) => {
      const patches = {};
      ids.forEach((id) => { patches[id] = patchOf(id); });
      try {
        await Api.call('kpiConfirm', Object.assign({ ids, patches }, photos ? { photos } : {}));
        UI.toast(ids.length + '건을 확인했습니다.');
        App.refreshInit();
        load();
      } catch (e) { UI.toast(e.message, true); }
    };
    const drawBar = () => {
      bar.hidden = selected.size === 0;
      bar.replaceChildren(h('span', null, selected.size + '건 선택'),
        h('button', { class: 'btn', type: 'button', onclick: () => confirmItems([...selected]) }, '한 번에 확인'));
    };

    function card(item) {
      const d = item.detail;
      const facts = Object.keys(LABELS).filter((k) => d[k] && !['counter', 'owner', 'targetDate', 'doneDate', 'progress'].includes(k));
      const check = h('input', { type: 'checkbox', 'aria-label': '선택', onchange: () => {
        if (check.checked) selected.add(item.id); else selected.delete(item.id);
        drawBar();
      } });
      /* 대책·판정·코멘트는 늘 보이고, 담당자·일정·현황은 접어 둔다(PC에서는 펼침, 값이 있으면 펼침). */
      const wide = window.innerWidth >= 834;
      const form = h('form', { class: 'card-form' },
        UI.field('대책', h('textarea', { name: 'counter', rows: 2, value: d.counter || '' })),
        item.code === 'CP' && UI.field('직장 판정', UI.select('judge', ['합리적', '불합리적'], d.judge, '선택')),
        UI.field('코멘트', h('input', { name: 'comment' })),
        h('details', { class: 'optional card-more', open: wide || !!(d.owner || d.targetDate || d.doneDate || d.progress) },
          h('summary', null, '담당자·일정·현황'),
          h('div', { class: 'card-form' },
            UI.field('담당자', h('input', { name: 'owner', value: d.owner || '' })),
            UI.field('개선목표일', h('input', { name: 'targetDate', type: 'date', value: d.targetDate || '' })),
            UI.field('완료일', h('input', { name: 'doneDate', type: 'date', value: d.doneDate || '' })),
            UI.field('현황', UI.select('progress', ['진행중', '완료'], d.progress, '선택')))));
      forms[item.id] = form;
      /* 대책 사진은 고르는 즉시 미리 올리고, 확인할 때 함께 붙인다. */
      const pre = PhotoPreload(() => item.ticket || Api.call('photoTicket', { id: item.id }).then((r) => r.ticket));
      const counterPre = pre.kind('counter');
      const counter = PhotoPicker(Math.max(0, 3 - item.counterCount), '대책 사진 추가', counterPre, { file: item.code !== 'S1' });
      const reason = h('input', { placeholder: '집계 제외 사유(필수)', 'aria-label': '집계 제외 사유' });
      const confirmBtn = h('button', { class: 'btn', type: 'button' }, '확인');
      const confirmOne = async () => {
        confirmBtn.disabled = true;
        try {
          if (!counter.files.length) { await confirmItems([item.id]); return; }
          if (counter.files.some((f) => counterPre.state(f) !== 'done')) UI.toast('사진 올리는 중입니다.');
          const { done, failed } = await counterPre.collect(counter.files);
          counter.draw();
          if (failed.length) { UI.toast('사진 ' + failed.length + '장을 올리지 못했습니다. 사진을 빼거나 다시 눌러 주세요.', true); return; }
          await confirmItems([item.id], { [item.id]: { ticket: await pre.ticket(), files: done } });
        } finally { confirmBtn.disabled = false; }
      };
      confirmBtn.onclick = confirmOne;
      return h('article', { class: 'card' },
        h('header', { class: 'card-head' }, check,
          h('span', { class: 'tag' }, item.code + ' ' + nameOf(item.code)),
          h('span', { class: 'sub' }, item.dept + ' · ' + item.date + ' · ' + item.author)),
        h('p', { class: 'pre card-issue' }, d.issue),
        facts.length ? h('dl', { class: 'facts' }, facts.map((k) => [h('dt', null, k === 'category' && item.code === 'CP' ? '분류' : LABELS[k]), h('dd', null, d[k])])) : null,
        photosOf(item, 'issue', item.issuePhotos, item.issueCount),
        photosOf(item, 'counter', item.counterPhotos, item.counterCount),
        form, counter.el,
        h('div', { class: 'row-btns confirm-actions' },
          confirmBtn,
          h('details', { class: 'exclude' }, h('summary', null, '집계 제외'),
            h('div', { class: 'row-btns' }, reason,
              h('button', { class: 'btn ghost', type: 'button', onclick: async () => {
                if (!reason.value.trim()) { UI.toast('집계 제외 사유를 입력해 주세요.', true); return; }
                try { await Api.call('kpiExclude', { id: item.id, reason: reason.value }); UI.toast('집계에서 제외했습니다.'); App.refreshInit(); load(); }
                catch (e) { UI.toast(e.message, true); }
              } }, '제외하기')))));
    }

    function load() {
      Api.call('kpiPending').then((data) => {
        if (!alive()) return;
        selected.clear();
        drawBar();
        list.replaceChildren(...(data.items.length ? data.items.map(card) : [UI.empty('확인할 건이 없습니다.', 'done')]));
      }, (e) => { if (alive()) list.replaceChildren(UI.error(e.message, load)); });
    }
    app.replaceChildren(UI.hero('확인 대기', '확인한 건만 월 실적에 반영됩니다.'), h('section', { class: 'section' }, list), bar);
    load();
  });

})();
