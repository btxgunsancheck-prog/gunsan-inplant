/* 예상 연차수당 팝업(2026-12-30). 2027-01-08까지 홈에 들어오면 본인 것만 보여 준다. 값은 서버에서 받아 화면에만 두고 저장하지 않는다. */
const LeavePopup = (() => {
  const FROM = '2026-12-30', TO = '2027-01-08';
  let busy = false;
  const hideKey = () => 'leaveHide_' + App.user.empNo;

  function draw(v) {
    const today = App.home.today;
    const days = (n) => n.toLocaleString('ko-KR') + '일';
    const date = (s) => { const m = String(s).match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? m[1] + '년 ' + Number(m[2]) + '월 ' + Number(m[3]) + '일 기준이며, ' : ''; };
    const x = h('button', { class: 'vmodal-x', type: 'button', 'aria-label': '닫기', onclick: () => close() }, '×');
    const ok = h('button', { class: 'btn', type: 'button', onclick: () => close() }, '확인');
    const box = h('div', { class: 'lic-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '2026년 예상 연차수당' },
      h('div', { class: 'lic-modal-box leave-box' },
        h('div', { class: 'lic-modal-head' }, h('h2', null, '2026년 예상 연차수당'), x),
        h('p', { class: 'sub' }, (App.user.name || '') + ' 님'),
        h('dl', { class: 'leave-facts' },
          h('div', null, h('dt', null, '잔여 연차'), h('dd', null, days(v.remain))),
          h('div', { class: 'pay' }, h('dt', null, '예상 연차수당'), h('dd', null, v.pay.toLocaleString('ko-KR') + '원'))),
        h('p', { class: 'leave-note' }, '이 금액은 ', h('strong', null, '예상 금액'), '입니다. ' + date(v.asOf) + '이후 연차 사용과 급여 정산에 따라 실제 지급액은 달라질 수 있습니다.'),
        ok,
        h('button', { class: 'leave-later', type: 'button', onclick: () => { Store.draftSet(hideKey(), today); close(); } }, '오늘은 다시 보지 않기')));
    const from = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const close = () => {
      box.remove();
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('hashchange', close);
      document.body.classList.remove('no-scroll');
      if (from && from.isConnected) from.focus();
    };
    document.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', close);
    document.body.classList.add('no-scroll');
    document.body.append(box);
    ok.focus();
  }

  /* 홈을 그릴 때마다 부른다. 이미 떠 있거나 받는 중이면 아무것도 하지 않는다. */
  function show() {
    const u = App.user, today = App.home.today;
    if (!u || App.home.guest || u.mustChange || !(today >= FROM && today <= TO)) return;
    if (busy || document.querySelector('.leave-box') || Store.draftGet(hideKey()) === today) return;
    busy = true;
    Api.call('leaveMine', {}).then((d) => {
      const home = location.hash === '' || location.hash === '#/';
      if (d && d.leave && home && App.user && App.user.empNo === u.empNo && !document.querySelector('.leave-box')) draw(d.leave);
    }, () => { /* 안내 팝업이라 실패는 조용히 넘어간다. 다음에 홈에 들어오면 다시 받는다. */ }).finally(() => { busy = false; });
  }
  return { show };
})();
