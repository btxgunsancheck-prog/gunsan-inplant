/* 상단 메뉴(PC 롤오버 패널, 모바일 전체 화면 메뉴)와 직원 사진. */
/* 관리자 메뉴(위 메뉴의 관리, 관리 화면 왼쪽 메뉴가 함께 쓴다): 주소, 아이콘, 이름 */
const ADMIN_MENU = [
  ['#/admin', 'home', '관리자 대시보드'], ['#/manhour', 'people', '공수 현황'], ['#/admin/users', 'people', '사용자 관리'],
  ['#/admin/kpi', 'chart', 'KPI 팀 현황'], ['#/admin/suggest', 'chat', '건의사항 관리'], ['#/admin/award', 'trophy', '우수사원 관리'],
  ['#/admin/license?tab=P2', 'lock', '장비면허 명부'], ['#/admin/targets', 'list', '목표·평가기준'], ['#/admin/usage', 'clock', '접속 현황'], ['#/admin/data', 'gear', '데이터 관리']
];
/* 관리 메뉴와 관리자 왼쪽 메뉴를 볼 수 있는 사람: 관리 권한자와 관리자 직급(공수 현황을 보는 사람) */
const canDashboard = () => UI.hasAny(['ADMIN', 'VIEW_EXEC', 'KPI_TEAM']);
const canAdminMenu = () => canDashboard() || !!(App.home && App.home.mhView);
const Nav = (() => {
  const OPEN_DELAY = 200;
  const CLOSE_DELAY = 300;
  let openTimer = null;
  let closeTimer = null;
  let current = null;
  let items = [];

  const link = (label, href) => ({ label, href });
  /* 게임 주소에 사이트 버전을 붙인다: 주소가 같으면 휴대폰이 받아 둔 예전 게임 화면을 최대 10분 다시 쓴다(2026-12-08) */
  const GAME_URL = 'game/picker/?v=' + encodeURIComponent(document.documentElement.dataset.ver || '');

  function menus() {
    const u = App.user;
    /* 외부 열람·기타부서는 게임만 하고 순위는 보지 않는다(2026-12-06) */
    const GAME_GUEST = { key: 'game', label: '피킹 게임', first: [link('게임 하기', GAME_URL)], groups: [] };
    /* 기타부서(외부 부서 직원): 공지(기타부서 공개 글), 생산계획, 팀 전체 KPI, 우수개선현황, 자료실(회사 규정·지침, 양식) */
    if (UI.has('OTHER')) {
      const nl = (App.home.notices || []).map((n) => link(n.title, '#/board/notice/' + n.id));
      return [
        { key: 'news', label: '소식', first: [link('공지사항', '#/board/notice'), link('생산계획', '#/plan')], groups: [{ title: '최신 공지', links: nl }] },
        { key: 'kpi', label: 'KPI', first: [link('팀 전체 현황', '#/kpi/team')], groups: [] },
        { key: 'best', label: '우수개선현황', first: [link('우수개선현황', '#/kpi/best')], groups: [] },
        { key: 'library', label: '자료실', first: [link('전체 자료', '#/library'), link('회사 규정·지침', '#/library?cat=' + encodeURIComponent('회사 규정·지침')), link('양식', '#/library?cat=' + encodeURIComponent('양식'))], groups: [] },
        GAME_GUEST
      ];
    }
    /* 외부 열람 계정: 팀 전체 KPI와 우수개선현황만 보인다. */
    if (UI.has('GUEST')) {
      return [
        { key: 'kpi', label: 'KPI', first: [link('팀 전체 현황', '#/kpi/team')], groups: [] },
        { key: 'best', label: '우수개선현황', first: [link('우수개선현황', '#/kpi/best')], groups: [] },
        GAME_GUEST
      ];
    }
    const notices = (App.home.notices || []).map((n) => link(n.title, '#/board/notice/' + n.id));
    const viewAll = UI.has('KPI_VIEW_ALL');
    const kpiFirst = [];
    if (viewAll) kpiFirst.push(link('팀 전체 현황', '#/kpi/team'));
    ['1', '2', '3', '4'].forEach((n) => {
      if (viewAll || u.dept === '물류' + n + '직') kpiFirst.push(link('물류' + n + '직', '#/kpi/' + n));
    });
    const quick = [];
    if (!UI.has('VIEW_EXEC')) quick.push(link('실적 작성', '#/kpi/write'));
    if (u.perms.some((p) => p.startsWith('KPI_CHECK:'))) quick.push(link('확인 대기', '#/kpi/pending'));
    if (!UI.has('VIEW_EXEC') && (UI.has('KPI_MANAGER') || u.perms.some((p) => p.startsWith('KPI_CHECK:')))) quick.push(link('월 입력(직장)', '#/kpi/monthly'));
    if (viewAll) quick.push(link('미팅용 보기', '#/kpi/meeting'));
    if (App.home.sotView) quick.push(link('위험요소 진도관리', '#/sot/ledger'));
    /* 관리자 직급은 실적 업로드(관제)에서 개선사항만 등록한다 */
    if (UI.isUploader() || UI.canWriteBest()) quick.push(link('실적 업로드(관제)', '#/kpi/upload'));
    if (UI.hasAny(['UPLOAD_ABNORMAL', 'UPLOAD_INVENTORY', 'ADMIN', 'VIEW_EXEC'])) quick.push(link('업로드 이력', '#/kpi/upload'));
    const join = [link('건의하기', '#/suggest')];
    if (!UI.has('VIEW_EXEC')) join.push(link('내 건의', '#/suggest/mine'));
    if (!UI.has('VIEW_EXEC') && (UI.hasAny(['SUGGEST_VIEW', 'SUGGEST_READ']) || u.perms.some((p) => p.startsWith('KPI_CHECK:')))) join.push(link('전체 건의', '#/suggest/all'));
    join.push(link('우수사원 평가', '#/award'));
    /* 관리(2026-11-25 사용자 결정): 위 메뉴의 관리에는 관리자 대시보드만 둔다. 나머지 관리 화면은 대시보드 왼쪽 메뉴에서 오간다. */
    /* 대시보드 권한이 없는 관리자 직급은 볼 수 있는 공수 현황으로 바로 보낸다. */
    const admin = !canAdminMenu() ? [] : canDashboard() ? [link('관리자 대시보드', '#/admin')] : [link('공수 현황', '#/manhour')];
    /* 게시판 바로가기: 업무 게시판 글쓰기는 관리자 직급만, 생산계획 올리기는 전용 권한자만 */
    const boardQuick = [];
    if (!UI.has('VIEW_EXEC') && UI.isManager()) boardQuick.push(link('글쓰기', '#/board/work/new'));
    if (!UI.has('VIEW_EXEC') && UI.has('PLAN_UPLOAD')) boardQuick.push(link('생산계획 올리기', '#/board/plan/new'));
    const fieldQuick = (!UI.has('VIEW_EXEC') && UI.hasAny(['PALLET_WRITE', 'ADMIN']) ? [link('팔레트 실적 등록', '#/pallet/new')] : [])
      .concat(!UI.has('VIEW_EXEC') && UI.has('PALLET_CLOSE') ? [link('팔레트 계약 정산', '#/pallet/settle')] : []);
    /* 2026-11-23 메뉴 정리: 8개 → 소식, 현장 업무, KPI, 참여, 자료실, 관리(권한자만). 화면 주소는 그대로다. */
    const list = [
      { key: 'news', label: '소식', first: [link('공지사항', '#/board/notice'), link('업무 게시판', '#/board/work'), link('생산계획', '#/plan')],
        groups: [{ title: '바로가기', links: boardQuick }, { title: '최신 공지', links: notices }] },
      { key: 'field', label: '현장 업무', first: [link('QR장비점검', '#/qr'), ...(App.home.sotView ? [link('SOT 안전점검', '#/sot')] : []), link('팔레트 실적', '#/pallet'), link('작업표준서', '#/library?cat=' + encodeURIComponent('작업표준서'))],
        groups: [{ title: '바로가기', links: fieldQuick }] },
      { key: 'kpi', label: 'KPI', first: kpiFirst, groups: [{ title: '바로가기', links: quick }, { title: '이번 달 내 직', links: myKpi() }] },
      { key: 'join', label: '참여', first: join, groups: [] },
      { key: 'library', label: '자료실', first: [link('전체 자료', '#/library'), link('작업표준서', '#/library?cat=' + encodeURIComponent('작업표준서')), link('회사 규정·지침', '#/library?cat=' + encodeURIComponent('회사 규정·지침')), link('안전', '#/library?cat=' + encodeURIComponent('안전')), link('교육', '#/library?cat=' + encodeURIComponent('교육')), link('양식', '#/library?cat=' + encodeURIComponent('양식'))], groups: [] }
    ];
    /* 피킹 게임(2026-12-06): 게임 화면은 game/picker/(같은 사이트), 월간 순위는 #/game */
    list.push({ key: 'game', label: '피킹 게임', first: [link('게임 하기', GAME_URL), link('월간 순위', '#/game')], groups: [] });
    if (admin.length) list.push({ key: 'admin', label: '관리', first: admin, groups: [] });
    return list;
  }

  function myKpi() {
    const d = (App.home.kpiHome || {})[App.user.dept];
    if (!d) return [];
    const to = /^물류[1-4]직$/.test(App.user.dept) ? '#/kpi/' + App.user.dept.charAt(2) : '#/kpi/team';
    return [link('달성 ' + d.G + ' · 근접 ' + d.Y + ' · 미달 ' + d.R, to)];
  }

  const panel = () => document.getElementById('nav-panel');
  const inner = () => document.getElementById('nav-panel-inner');
  const scrim = () => document.getElementById('nav-scrim');

  function fillPanel(item) {
    fill(inner(),
      h('div', { class: 'panel-col' }, item.first.map((l) => h('a', { class: 'panel-big', href: l.href }, l.label))),
      item.groups.filter((g) => g.links.length).map((g) => h('div', { class: 'panel-col' },
        h('p', { class: 'panel-title' }, g.title),
        g.links.map((l) => h('a', { class: 'panel-link', href: l.href }, l.label))))
    );
  }

  function show(key) {
    clearTimeout(closeTimer);
    const item = items.find((m) => m.key === key);
    if (!item) return;
    current = key;
    fillPanel(item);
    panel().style.height = inner().offsetHeight + 'px';
    panel().classList.add('open');
    scrim().classList.add('open');
    document.querySelectorAll('.nav-item').forEach((b) => {
      const on = b.dataset.key === key;
      b.setAttribute('aria-expanded', String(on));
    });
  }

  function hide() {
    clearTimeout(openTimer);
    clearTimeout(closeTimer);
    current = null;
    panel().style.height = '0px';
    panel().classList.remove('open');
    scrim().classList.remove('open');
    document.querySelectorAll('.nav-item').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }

  const scheduleClose = () => { clearTimeout(openTimer); clearTimeout(closeTimer); closeTimer = setTimeout(hide, CLOSE_DELAY); };

  function drawAvatar() {
    const u = App.user;
    const btn = document.getElementById('avatar-btn');
    btn.replaceChildren(u.photo
      ? h('img', { src: 'data:image/jpeg;base64,' + u.photo, alt: '' })
      : h('span', { class: 'avatar-letter' }, String(u.name || '').charAt(0)));
    const menu = document.getElementById('avatar-menu');
    const fileIn = h('input', { type: 'file', accept: 'image/*', hidden: true, 'data-nodrop': '1', onchange: async () => {
      const f = fileIn.files[0];
      if (!f) return;
      try {
        const res = await Api.call('photoSelf', { photo: await ImageTool.square(f) });
        App.user.photo = res.photo;
        drawAvatar();
        setAvatar(true);
        UI.toast('사진을 변경했습니다.');
      } catch (err) { UI.toast(err.message || '사진을 올리지 못했습니다.', true); }
    } });
    const big = u.photo
      ? h('img', { class: 'card-photo', src: 'data:image/jpeg;base64,' + u.photo, alt: '' })
      : h('span', { class: 'card-photo card-letter' }, String(u.name || '').charAt(0));
    menu.replaceChildren(
      big,
      h('strong', { class: 'card-name' }, u.name),
      h('span', { class: 'card-sub' }, UI.deptName(u.dept) + ' / ' + u.rank),
      h('div', { class: 'card-actions' },
        UI.has('GUEST') ? null : h('button', { type: 'button', onclick: () => fileIn.click() }, h('span', { class: 'card-ico' }, '✎'), '사진 변경'),
        UI.has('GUEST') || UI.has('VIEW_EXEC') || UI.has('OTHER') ? null : h('a', { href: '#/account/push', onclick: () => setAvatar(false) }, h('span', { class: 'card-ico' }, '\u2709'), '휴대폰 알림'),
        h('a', { href: '#/account/font', onclick: () => setAvatar(false) }, h('span', { class: 'card-ico' }, 'A'), '글자 크기'),
        u.empNo === 'GUEST' ? null : h('a', { href: '#/account/password', onclick: () => setAvatar(false) }, h('span', { class: 'card-ico' }, '⚿'), '비밀번호'),
        h('button', { type: 'button', onclick: () => App.logout() }, h('span', { class: 'card-ico' }, '⇥'), u.empNo === 'GUEST' ? '나가기' : '로그아웃')),
      fileIn);
  }

  function setAvatar(open) {
    document.getElementById('avatar-menu').hidden = !open;
    document.getElementById('avatar-btn').setAttribute('aria-expanded', String(open));
  }

  function drawMobile() {
    const root = document.getElementById('mobile-menu');
    delete root.dataset.sub;
    const list = h('div', { class: 'm-list' }, items.map((m, i) => h('button', {
      class: 'm-big', type: 'button', style: 'animation-delay:' + i * 40 + 'ms', onclick: () => drawSub(m)
    }, m.label)));
    root.replaceChildren(list);
  }

  function drawSub(m) {
    const root = document.getElementById('mobile-menu');
    root.dataset.sub = m.key;
    const sub = h('div', { class: 'm-list m-sub' },
      h('button', { class: 'm-back', type: 'button', onclick: drawMobile, 'aria-label': '뒤로' }, '뒤로'),
      m.first.map((l) => h('a', { class: 'm-big', href: l.href }, l.label)),
      m.groups.filter((g) => g.links.length).map((g) => [h('p', { class: 'panel-title' }, g.title),
        g.links.map((l) => h('a', { class: 'm-link', href: l.href }, l.label))]));
    root.replaceChildren(sub);
  }

  function setMobile(open) {
    const root = document.getElementById('mobile-menu');
    root.hidden = !open;
    document.getElementById('menu-btn').setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('no-scroll', open);
    if (open) drawMobile();
  }

  function draw() {
    items = menus();
    const links = document.getElementById('nav-links');
    links.replaceChildren(...items.map((m) => h('button', {
      class: 'nav-item', type: 'button', dataset: { key: m.key }, 'aria-expanded': 'false',
      onmouseenter: () => {
        clearTimeout(closeTimer); clearTimeout(openTimer);
        if (current) show(m.key); else openTimer = setTimeout(() => show(m.key), OPEN_DELAY);
      },
      onmouseleave: scheduleClose,
      onclick: () => { if (current === m.key) hide(); else show(m.key); }
    }, m.label)));
    drawAvatar();
    drawTabbar();
  }

  function kpiHref() {
    const u = App.user;
    return UI.has('KPI_VIEW_ALL') || !/^물류[1-4]직$/.test(u.dept) ? '#/kpi/team' : '#/kpi/' + u.dept.charAt(2);
  }
  /* 하단 '소식': 전체 화면 메뉴의 소식 칸을 바로 연다. 다시 누르면 닫는다. */
  function toggleNews() {
    const root = document.getElementById('mobile-menu');
    if (!root.hidden && root.dataset.sub === 'news') { setMobile(false); return; }
    setMobile(true);
    drawSub(items.find((m) => m.key === 'news'));
  }
  function drawTabbar() {
    const bar = document.getElementById('tabbar');
    const exec = UI.has('VIEW_EXEC');
    const tab = (key, href, icon, label) => h('a', { class: 'tab-item', href, dataset: { tab: key } }, UI.icon(icon), h('span', null, label));
    const button = (key, icon, label, aria, onclick) => h('button', { class: 'tab-item', type: 'button', dataset: { tab: key }, 'aria-label': aria, onclick }, UI.icon(icon), h('span', null, label));
    bar.classList.remove('six');
    if (UI.has('OTHER')) {
      bar.replaceChildren(tab('home', '#/', 'home', '홈'), tab('notice', '#/board/notice', 'megaphone', '공지'), tab('kpi', '#/kpi/team', 'chart', 'KPI'), tab('library', '#/library', 'folder', '자료실'));
      bar.hidden = false;
      markTab();
      return;
    }
    if (UI.has('GUEST')) {
      bar.replaceChildren(tab('home', '#/', 'home', '홈'), tab('kpi', '#/kpi/team', 'chart', 'KPI'), tab('best', '#/kpi/best', 'trophy', '우수개선'));
      bar.hidden = false;
      markTab();
      return;
    }
    /* 2026-12-23: 홈, 소식, 팔레트, 실적작성, QR점검, 전체. 열람 전용 계정은 작성할 수 없어 홈, 소식, QR점검, KPI, 전체. */
    bar.replaceChildren(...[
      tab('home', '#/', 'home', '홈'),
      button('news', 'megaphone', '소식', '소식 메뉴', toggleNews),
      exec ? null : tab('pallet', UI.hasAny(['PALLET_WRITE', 'ADMIN']) ? '#/pallet/new' : '#/pallet', 'box', '팔레트'),
      exec ? null : tab('write', '#/kpi/write', 'edit', '실적작성'),
      tab('qr', '#/qr', 'qr', 'QR점검'),
      exec ? tab('kpi', kpiHref(), 'chart', 'KPI') : null,
      button('all', 'list', '전체', '전체 메뉴', () => {
        const root = document.getElementById('mobile-menu');
        if (!root.hidden && root.dataset.sub === 'news') drawMobile(); else setMobile(root.hidden);
      })
    ].filter(Boolean));
    bar.classList.toggle('six', !exec);
    bar.hidden = false;
    markTab();
  }
  function markTab() {
    const bar = document.getElementById('tabbar');
    if (!bar || bar.hidden) return;
    const p = Router.path().split('?')[0];
    const key = p === '/' ? 'home' : p.startsWith('/kpi/best') ? 'best' : p.startsWith('/kpi/write') ? 'write' : p.startsWith('/pallet') ? 'pallet' : p.startsWith('/board/notice') && bar.querySelector('[data-tab="notice"]') ? 'notice' : p.startsWith('/board') || p.startsWith('/plan') ? 'news' : p === '/qr' ? 'qr' : p.startsWith('/kpi') ? 'kpi' : '';
    bar.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === key));
  }

  function bind() {
    const nav = document.getElementById('nav');
    panel().addEventListener('mouseenter', () => clearTimeout(closeTimer));
    panel().addEventListener('mouseleave', scheduleClose);
    scrim().addEventListener('click', hide);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { hide(); setAvatar(false); } });
    document.addEventListener('click', (e) => {
      if (!nav.contains(e.target)) hide();
      if (!e.target.closest('.avatar-wrap')) setAvatar(false);
    });
    document.getElementById('avatar-btn').addEventListener('click', () => setAvatar(document.getElementById('avatar-menu').hidden));
    document.getElementById('menu-btn').addEventListener('click', () => setMobile(document.getElementById('mobile-menu').hidden));
  }

  return { draw, bind, closeAll() { hide(); setAvatar(false); setMobile(false); markTab(); } };
})();
