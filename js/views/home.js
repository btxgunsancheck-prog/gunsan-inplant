/* 홈 화면. 데이터는 로그인 직후 받은 init 결과를 쓴다. */

/* 메뉴 아래 3D 창고 영상. 3D 장면(프로젝트 폴더 3D_창고_원본, 공개하지 않음)을 고화질로 녹화한 60초 반복 영상이다.
   먼저 정지 사진을 보여 주고, 화면 폭에 맞는 크기의 영상을 받는다. 움직임 줄이기 설정이면 사진만 보여 준다.
   2026-12-01: 시안대로 배너를 키우고(PC 3.2:1) 창고를 오른쪽 폭 25~97%, 아래 여백 약 2.8%에 맞췄다(3% 축소·2% 내림). 바탕은 하역장 캐노피 사진. 폭 600 미만 휴대폰은 창고 전체가 보이는 전용 영상(m, 800x480)을 쓴다. */
const Home3D = (() => {
  let host = null;
  const V = 'assets/video/';
  const VER = '?v=22'; /* 영상을 다시 만들면 올린다 */
  return {
    /* 소개 영상: 휴대폰(폭 834 미만)이나 데이터 절약 설정이면 작은 영상(약 9MB), 그 외는 원본(약 45MB)을 쓴다. */
    introSrc() {
      const c = navigator.connection || {};
      const phone = Math.min(window.innerWidth, screen.width || 9999) < 834 || c.saveData === true;
      return 'assets/video/' + (phone ? 'team-intro-m.mp4?v=20261123d' : 'team-intro.mp4?v=20261123d');
    },
    element() {
      if (host) return host;
      const phone = Math.min(window.innerWidth, screen.width || 9999) < 600;
      const small = Math.max(window.innerWidth, screen.width || 0) < 1000;
      const size = phone ? 'm' : small ? '960' : '1920';
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const video = h('video', { oncontextmenu: (e) => e.preventDefault(), class: 'scene-video' + (phone ? ' m' : ''), poster: V + (phone ? 'warehouse-m-poster.jpg' : 'warehouse-poster.jpg') + VER, muted: true, loop: true, playsinline: true, preload: reduced ? 'none' : 'auto', 'aria-hidden': 'true', tabindex: '-1' },
        h('source', { src: V + 'warehouse-' + size + '.webm' + VER, type: 'video/webm' }),
        h('source', { src: V + 'warehouse-' + size + '.mp4' + VER, type: 'video/mp4' }));
      video.muted = true;
      if (!reduced) video.autoplay = true;
      /* 화면 밖으로 나가면 멈추고 다시 보이면 이어서 재생한다(전력 절약) */
      new IntersectionObserver((e) => {
        if (reduced || !video.isConnected) return;
        if (e[0].isIntersecting) video.play().catch(() => {});
        else if (!video.paused) video.pause();
      }).observe(video);
      host = h('div', { class: 'scene3d' }, video);
      return host;
    }
  };
})();

/* 홈의 오늘·다음 생산일 라인별 대수(2026-12-05). 로그인 응답을 늦추지 않도록 홈을 그린 뒤 따로 받고, 5분 동안 다시 묻지 않는다. */
const HomePlan = (() => {
  let memo = null;
  const pad = (n) => String(n).padStart(2, '0');
  const label = (date) => Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '(' + '일월화수목금토'[new Date(date + 'T00:00:00').getDay()] + ')';
  async function read(today) {
    const ym = today.slice(0, 7);
    const first = await Api.call('planGet', { ym });
    const days = Object.assign({}, first.plan && first.plan.days);
    let next = Object.keys(days).sort().find((d) => d > today);
    const later = first.months.map((m) => m.ym).filter((m) => m > ym).sort()[0];
    if (!next && later) {
      const second = await Api.call('planGet', { ym: later });
      Object.assign(days, second.plan && second.plan.days);
      next = Object.keys(days).sort().find((d) => d > today);
    }
    if (!days[today] && !next) return [];
    return [{ name: '오늘', date: today, v: days[today] }].concat(next ? [{ name: '다음 생산일', date: next, v: days[next] }] : []);
  }
  function draw(box, rows) {
    box.classList.remove('loading');
    if (!rows.length) { box.hidden = true; return; }
    fill(box, UI.cardHead('calendar', '생산계획', '#/plan'),
      rows.map((r) => h('div', { class: 'hp-row' }, h('span', { class: 'hp-day' }, h('strong', null, r.name), ' ' + label(r.date)),
        r.v ? h('span', { class: 'hp-lines' }, Plan.LINES.map((l, i) => h('span', null, l.label, h('strong', null, String(r.v[i])))),
          h('span', null, '합계', h('strong', null, String(r.v.reduce((a, b) => a + b, 0)))))
          : h('span', { class: 'sub' }, '계획 없음'))));
    box.hidden = false;
  }
  return {
    tile(empNo) {
      const now = new Date();
      const today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
      /* 늦게 나타나 아래 칸을 밀어내지 않도록, 받는 동안 같은 높이의 빈 칸을 먼저 보여 준다(없으면 접는다). */
      const box = h('div', { class: 'tile span4 t-plan loading' });
      const key = empNo + today;
      if (memo && memo.key === key && Date.now() - memo.at < 300000) draw(box, memo.rows);
      else read(today).then((rows) => { memo = { key, at: Date.now(), rows }; draw(box, rows); }, () => { box.hidden = true; /* 못 받으면 홈은 그대로 두고 이 칸만 숨긴다 */ });
      return box;
    }
  };
})();

/* 달성 비율 막대 한 줄 */
function rateBar(label, href, k) {
  const total = k.G + k.Y + k.R;
  const pct = UI.pct(k.G, total);
  return h('a', { class: 'rate-row', href },
    h('span', { class: 'rate-name' }, label),
    h('span', { class: 'rate-bar' }, h('span', { style: 'width:' + (pct || 0) + '%' })),
    h('strong', { class: 'rate-val' }, UI.num(pct, '%')));
}

Router.add('/', (params, app) => {
  const home = App.home;
  const u = App.user;
  const list = (items, base, empty) => (items && items.length
    ? h('ul', { class: 'tile-list' }, items.map((n) => h('li', null,
      h('a', { href: base + n.id }, n.read === false && h('span', { class: 'chip new mini' }, '새 글'), n.pinned && h('span', { class: 'chip bad mini' }, '중요'), n.title), h('span', { class: 'sub' }, UI.dateOnly(n.created).slice(5)))))
    : UI.empty(empty, 'board', true));
  const tasks = [];
  /* 남은 일만 보여 준다: 완료·0건은 만들지 않는다(2026-12-15). */
  const task = (href, label, value, hot) => (hot ? h('a', { class: 'task', href }, h('span', null, label), h('strong', { class: 'hot' }, value)) : null);
  (home.sotSign || []).forEach((s) => tasks.push(task('#/sot/month/' + s.ym, 'SOT ' + Number(s.ym.slice(5)) + '월 집계 ' + (s.report ? '저장(안전보건관리 현황보고용)' : '결재'), '대기', true)));
  if (home.qrSign) tasks.push(task('#/qr', 'QR장비점검 ' + Number(home.qrSign.ym.slice(5)) + '월 ' + (home.qrSign.report ? '집계 저장(안전보건관리 현황보고용)' : '월결재'), home.qrSign.report ? '대기' : home.qrSign.units.join(', '), true));
  /* 면허 유효기간이 지난 인원: 팀장·공장·과장은 전체, 직장은 자기 직만, 당사자는 자기 것(서버가 골라 준다). 당사자 줄은 볼 화면이 없어 누를 수 없다. */
  const licAll = (home.license && home.license.watch) || [], licRow = (label, list) => { if (list.length) tasks.push(task('#/kpi/monthly?tab=P2', label, list[0].name + (list.length > 1 ? ' 외 ' + (list.length - 1) + '명' : ''), true)); };
  ((home.license && home.license.mine) || []).forEach((m) => tasks.push(h('div', { class: 'task' }, h('span', null, '내 ' + m.kind + (m.need === 'edu' ? ' 안전교육' : m.need ? ' 면허' : ' 면허 만료')), h('strong', { class: 'hot' }, m.need === 'edu' ? '필요' : m.need ? '미발급' : m.expires.replace(/-/g, '.')))));
  licRow('면허 만료', licAll.filter((m) => !m.need));
  licRow('안전교육 필요', licAll.filter((m) => m.need === 'edu'));
  licRow('면허 미발급', licAll.filter((m) => m.need === 'none'));
  if (home.sot) tasks.push(task('#/sot', '오늘 SOT 안전점검', home.sot.done ? '완료' : '미점검', !home.sot.done));
  if (home.kpiMissing && UI.has('ADMIN')) tasks.push(task('#/admin/data', home.kpiMissing + '년 KPI 파일 만들기', '필요', true));
  if (u.perms.some((p) => p.startsWith('KPI_CHECK:'))) tasks.push(task('#/kpi/pending', 'KPI 확인 대기', (home.pending || 0) + '건', home.pending > 0));
  if (UI.has('UPLOAD_ABNORMAL')) tasks.push(task('#/kpi/upload', '오늘 이상발생 업로드', home.abnormalToday ? '완료' : '미업로드', !home.abnormalToday));
  if (UI.has('UPLOAD_INVENTORY')) tasks.push(task('#/kpi/upload', '이번 달 순환재고 업로드', home.inventoryThisMonth ? '완료' : '미업로드', !home.inventoryThisMonth));
  const ct = home.closeTask;
  if (UI.has('KPI_TEAM') && ct) {
    const name = (ct.ym.slice(0, 4) === String(new Date().getFullYear()) ? '' : ct.ym.slice(0, 4) + '년 ') + Number(ct.ym.slice(5)) + '월 마감';
    tasks.push(task('#/kpi/team', name, ct.done ? '완료' : '미완료' + (ct.more ? ' (외 ' + ct.more + '개월)' : ''), !ct.done));
  }
  (home.awardTodo || []).forEach((t) => tasks.push(task(t.href, t.label, t.value, true)));

  const kpi = home.kpiHome || {};
  const depts = Object.keys(kpi).filter((d) => d !== '팀');
  const sum = depts.reduce((a, d) => ({ G: a.G + kpi[d].G, Y: a.Y + kpi[d].Y, R: a.R + kpi[d].R }), { G: 0, Y: 0, R: 0 });
  const teamPct = UI.pct(sum.G, sum.G + sum.Y + sum.R);
  const kpiLink = UI.has('KPI_VIEW_ALL') ? '#/kpi/team' : (/^물류[1-4]직$/.test(u.dept) ? '#/kpi/' + u.dept.charAt(2) : '#/kpi/team');

  const quick = [];
  const q = (href, icon, label) => h('a', { class: 'quick', href }, h('span', { class: 'quick-ico' }, UI.icon(icon)), h('span', null, label));
  if (!UI.has('VIEW_EXEC')) quick.push(q('#/kpi/write', 'edit', '실적 작성'));
  if (!UI.has('VIEW_EXEC')) quick.push(q('#/suggest', 'chat', '건의 등록'));
  quick.push(q('#/plan', 'calendar', '생산계획'), q('#/qr', 'qr', 'QR장비점검'), q(kpiLink, 'chart', 'KPI 현황'), q('#/award', 'trophy', '우수사원'));

  const top = h('section', { class: 'home-banner' },
    Home3D.element(),
    h('div', { class: 'hb-text' }, h('h1', null, '군산 사내물류팀'), h('p', null, '오늘의 현장을 ', h('em', { class: 'hand' }, '함께'), ' 기록합니다.')),
    h('p', { class: 'hb-slogan', lang: 'en' }, 'Together', h('br'), 'for a Better Tomorrow'));
  if (home.guest) {
    /* 외부 열람: 우수개선현황과 피킹 게임만. 기타부서는 팀 전체 KPI, 공지, 생산계획, 자료실을 더 본다. */
    const gk = kpi['팀'] || { G: 0, Y: 0, R: 0 };
    const gt = gk.G + gk.Y + gk.R;
    app.replaceChildren(top, h('section', { class: 'home-grid guest-grid' + (home.other ? '' : ' guest-3') },
      home.other ? h('div', { class: 'tile t-kpi' }, UI.cardHead('chart', home.kpiMonth ? '마감월(' + Number(home.kpiMonth.slice(5, 7)) + '월) KPI' : '마감월 KPI', '#/kpi/team'),
        gt ? h('p', { class: 'big-rate' }, h('strong', null, UI.num(UI.pct(gk.G, gt), '%')), h('span', { class: 'sub' }, '팀 전체 달성 비율'))
          : UI.empty(home.kpiMonth ? '표시할 KPI가 없습니다.' : '마감이 끝난 달이 없습니다.', 'data', true)) : null,
      home.other ? h('div', { class: 'tile t-notice' }, UI.cardHead('megaphone', '최신 공지', '#/board/notice'), list(home.notices, '#/board/notice/', '등록된 공지가 없습니다.')) : null,
      h('div', { class: 'tile' }, UI.cardHead('trophy', '우수개선현황', '#/kpi/best'),
        h('p', { class: 'sub' }, '개선 활동 중 우수 사례로 선정된 건을 확인할 수 있습니다.')),
      home.other ? null : h('div', { class: 'tile' }, UI.cardHead('play', '피킹 게임', '#/game'),
        h('p', { class: 'sub' }, '주문서에 맞는 상품을 골라 출하하는 물류 피킹 게임입니다.')),
      home.other ? h('div', { class: 'tile' }, UI.cardHead('calendar', '생산계획', '#/plan'), h('p', { class: 'sub' }, '월별 생산계획 달력을 볼 수 있습니다.')) : null,
      home.other ? h('div', { class: 'tile' }, UI.cardHead('folder', '자료실', '#/library'), h('p', { class: 'sub' }, '회사 규정·지침과 양식을 내려받을 수 있습니다.')) : null,
      h('div', { class: 'tile team-tile team-video' }, UI.cardHead('play', '우리 팀 소개 영상'),
        h('button', { class: 'tv-thumb', type: 'button', 'aria-label': '우리 팀 소개 영상 재생', onclick: () => UI.videoModal(Home3D.introSrc(), 'assets/video/team-intro-poster.jpg?v=20261122', '우리 팀 소개 영상') },
          h('img', { src: 'assets/video/team-intro-poster.jpg?v=20261122', alt: '', loading: 'lazy', decoding: 'async' }),
          h('span', { class: 'tv-play' }, UI.icon('play'))))));
    return;
  }
  /* 알림을 아직 켜지 않은 직원에게 켜라고 안내한다(이미 켠 기기는 조용히 다시 등록). */
  const ps = Push.status();
  if (ps === 'granted') Push.sync();
  const pushBanner = Push.isMobile() && (ps === 'default' || ps === 'install')
    ? h('a', { class: 'push-banner', href: '#/account/push' },
      h('strong', null, '휴대폰 알림을 켜 주세요'),
      h('span', null, ps === 'install' ? '홈 화면에 추가하면 공지와 우수사원 할 일을 알림으로 받을 수 있습니다.' : '새 공지와 우수사원 할 일을 놓치지 않도록 알림을 켜 주세요.'))
    : null;
  app.replaceChildren(...[
    top,
    pushBanner,
    h('section', { class: 'home-grid' },
      HomePlan.tile(u.empNo),
      h('div', { class: 'tile t-kpi' }, UI.cardHead('chart', home.kpiMonth ? '마감월(' + Number(home.kpiMonth.slice(5, 7)) + '월) KPI' : '마감월 KPI', kpiLink),
        depts.length ? [
          h('p', { class: 'big-rate' }, h('strong', null, UI.num(teamPct, '%')), h('span', { class: 'sub' }, depts.length > 1 ? '팀 전체 달성 비율' : depts[0] + ' 달성 비율')),
          depts.length > 1 ? h('div', { class: 'rate-list' }, depts.map((d) => rateBar(d, '#/kpi/' + d.charAt(2), kpi[d]))) : null
        ] : UI.empty(home.kpiMonth ? '표시할 KPI가 없습니다.' : '마감이 끝난 달이 없습니다.', 'data', true)),
      h('div', { class: 'tile t-notice' }, UI.cardHead('megaphone', '최신 공지', '#/board/notice'), list(home.notices, '#/board/notice/', '등록된 공지가 없습니다.')),
      h('div', { class: 'tile t-todo' }, UI.cardHead('todo', '내 할 일'), tasks.some(Boolean) ? h('div', { class: 'task-list' }, tasks.filter(Boolean)) : UI.empty('지금 처리할 일이 없습니다.', 'done', true)),
      h('div', { class: 'tile t-work' }, UI.cardHead('board', '업무 게시판', '#/board/work'), list(home.works, '#/board/work/', '등록된 글이 없습니다.')),
      h('div', { class: 'tile span3 t-quick' }, UI.cardHead('list', '주요 업무 바로가기'), h('div', { class: 'quick-grid' }, quick)),
      h('div', { class: 'tile team-tile team-video' }, UI.cardHead('play', '우리 팀 소개 영상'),
        h('button', { class: 'tv-thumb', type: 'button', 'aria-label': '우리 팀 소개 영상 재생', onclick: () => UI.videoModal(Home3D.introSrc(), 'assets/video/team-intro-poster.jpg?v=20261122', '우리 팀 소개 영상') },
          h('img', { src: 'assets/video/team-intro-poster.jpg?v=20261122', alt: '', loading: 'lazy', decoding: 'async' }),
          h('span', { class: 'tv-play' }, UI.icon('play')))))].filter(Boolean));
  LeavePopup.show();
});
