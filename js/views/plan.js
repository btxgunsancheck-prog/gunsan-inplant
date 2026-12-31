/* 생산계획: 월별 생산계획표를 달력으로 보여 준다. 업무게시판과 분리된 '생산계획' 게시판의 글이다. */
(() => {
  const MAX = 20 * 1048576;
  /* 올린 엑셀 원본을 자료실(생산계획 분류)에 보관한다. 글을 저장한 뒤 따로 보낸다. */
  const keep = async (postId, f) => {
    if (f.size > MAX) throw new Error('파일이 20MB를 넘습니다(지금 ' + UI.size(f.size) + ').');
    return Api.call('planFile', { postId, name: f.name, data: await UI.fileBase64(f) });
  };
  /* 원본 내려받기 버튼. 원본이 없으면 생산계획 등록 권한자에게 보관 버튼을 보여 준다.
     plan.source는 서버가 팀 직원에게만 붙인다(없으면 null). */
  const source = (plan, reload) => {
    if (plan.source === undefined) return null;
    if (plan.source) {
      const b = h('button', { class: 'btn ghost', type: 'button' }, UI.icon('download'), '원본 내려받기 (' + UI.size(plan.source.size) + ')');
      b.onclick = () => UI.libDownload(plan.source, b);
      return b;
    }
    if (!UI.has('PLAN_UPLOAD') || UI.has('VIEW_EXEC')) return null;
    const input = h('input', { type: 'file', accept: '.xlsx,.xlsm', hidden: true, 'aria-label': '보관할 원본 엑셀', 'data-nodrop': '1' });
    const btn = h('button', { class: 'btn ghost', type: 'button', onclick: () => input.click() }, '원본 파일 보관');
    input.onchange = async () => {
      const f = input.files[0];
      input.value = '';
      if (!f) return;
      if (plan.file && f.name !== plan.file && !confirm('이 계획을 올릴 때의 파일 이름과 다릅니다.\n올릴 때: ' + plan.file + '\n고른 파일: ' + f.name + '\n그래도 보관할까요?')) return;
      btn.disabled = true;
      btn.textContent = '보관하는 중';
      try { await keep(plan.postId, f); UI.toast('원본을 자료실에 보관했습니다.'); reload(); }
      catch (e) { UI.toast(e.message, true); btn.disabled = false; btn.textContent = '원본 파일 보관'; }
    };
    return h('span', null, btn, input);
  };
  /* 대시보드 반영 상태. 서버가 생산계획을 올리는 사람에게만 plan.dash를 붙인다(DashPlan.js).
     보관된 원본이 있어야 보낼 수 있다. 처리하는 중에는 다시 보내지 않는다. */
  const dash = (plan, reload) => {
    if (!plan.dash || !plan.source) return null;
    const { state, at, msg } = plan.dash;
    const when = String(at || '').slice(5, 16).replace('-', '/');
    const words = state === 'done' ? '대시보드 반영 완료 · ' + when
      : state === 'wait' ? '대시보드 반영 대기 · ' + (msg || '보통 10분 안에 반영됩니다.')
      : state === 'fail' ? '대시보드에 반영하지 못했습니다. ' + msg
      : '대시보드로 보낸 기록이 없습니다.';
    const btn = state === 'done' || state === 'wait' ? null : h('button', { class: 'btn ghost', type: 'button' }, state === 'fail' ? '대시보드로 다시 보내기' : '대시보드로 보내기');
    if (btn) btn.onclick = async () => {
      btn.disabled = true;
      btn.textContent = '보내는 중';
      try { await Api.call('planDash', { postId: plan.postId }); UI.toast('대시보드로 보냈습니다. 보통 10분 안에 반영됩니다.'); reload(); }
      catch (e) { UI.toast(e.message, true); reload(); }
    };
    return h('div', { class: 'plan-dash no-print' }, h('p', { class: 'sub' + (state === 'fail' ? ' bad' : '') }, words), btn);
  };
  window.PlanSource = { keep, button: source, dash };

  Router.add('/plan', (params, app, alive) => {
    const body = h('div', { class: 'wrap wide' }, UI.skeleton(6));
    let ym = '';
    const label = (v) => v.slice(0, 4) + '년 ' + Number(v.slice(5)) + '월';
    const canUpload = UI.has('PLAN_UPLOAD') && !UI.has('VIEW_EXEC');
    const uploadBtn = () => (canUpload ? h('a', { class: 'btn', href: '#/board/plan/new' }, '생산계획 올리기') : null);
    const draw = (d) => {
      if (!alive()) return;
      if (!d.months.length) { fill(body, h('div', { class: 'toolbar no-print' }, uploadBtn()), UI.empty('등록된 생산계획이 없습니다.', 'board')); return; }
      const sel = h('select', { 'aria-label': '월 선택' }, d.months.map((m) => h('option', { value: m.ym, selected: d.plan && m.ym === d.plan.ym }, label(m.ym))));
      sel.onchange = () => { ym = sel.value; body.replaceChildren(UI.skeleton(6)); load(); };
      const p = d.plan;
      if (!p) { fill(body, h('div', { class: 'toolbar month-pick no-print' }, sel, uploadBtn()), UI.empty('이 달의 생산계획이 없습니다.', 'board')); return; }
      const totals = Plan.LINES.map((l, i) => Object.values(p.days).reduce((s, v) => s + v[i], 0));
      const all = totals.reduce((a, b) => a + b, 0);
      fill(body,
        h('div', { class: 'toolbar month-pick no-print wrap-row' }, sel, uploadBtn(), h('a', { class: 'btn ghost', href: '#/board/plan/' + p.postId }, '게시글 보기'), source(p, load), h('button', { class: 'btn ghost pc-only', type: 'button', onclick: () => UI.print() }, '인쇄')),
        h('div', { class: 'plan-totals' }, [h('div', { class: 'plan-total all' }, h('span', { class: 'sub' }, '합계'), h('strong', null, all + '대'))]
          .concat(Plan.LINES.map((l, i) => h('div', { class: 'plan-total' }, h('span', { class: 'sub' }, l.label), h('strong', null, totals[i] + '대'))))),
        Plan.calendar(p),
        h('p', { class: 'sub' }, '원본 ' + p.file + (p.dist ? ' · 배포 ' + p.dist : '') + ' · 등록 ' + p.by + ' ' + String(p.at).slice(0, 16)), dash(p, load));
    };
    const load = () => Api.call('planGet', ym ? { ym } : {}).then(draw, (e) => { if (alive()) body.replaceChildren(UI.error(e.message, load)); });
    app.replaceChildren(UI.hero('생산계획', '월별 생산계획 달력입니다.'), h('section', { class: 'section print-page' }, body));
    load();
  });
})();
