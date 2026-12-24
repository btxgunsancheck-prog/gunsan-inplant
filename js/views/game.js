/* 피킹 게임(INPLANT PICKER) 들어가기와 월간 순위(2026-12-06).
   게임은 game/picker/ 따로 된 화면이다(같은 사이트라 로그인 정보를 같이 쓴다). 순위는 타임어택 점수로 매달 매기고 1~3위는 시상대로 보여 준다.
   외부 열람·기타부서(GUEST)는 게임만 하고 순위는 못 본다(서버도 막음). 열람 전용(VIEW_EXEC)은 순위를 보지만 오르지 않는다. */
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, ...kids) => {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
    kids.forEach((k) => { if (k === null || k === undefined) return; if (typeof k === 'string') el.textContent = k; else el.append(k); });
    return el;
  };
  const label = (ym) => ym.slice(0, 4) + '년 ' + Number(ym.slice(5)) + '월';
  const num = (n) => Number(n || 0).toLocaleString('ko-KR');
  const who = (x) => x.name + ' (' + UI.deptName(x.dept) + ')';

  /* 올림픽 시상대: 가운데 1위, 왼쪽 2위, 오른쪽 3위. 같은 점수면 같은 순위 숫자가 나온다. */
  function podium(top) {
    const MEDAL = ['#f2c94c', '#c3ccd9', '#d79a62'];
    const slots = [{ i: 1, x: 30, top: 196 }, { i: 0, x: 215, top: 150 }, { i: 2, x: 400, top: 232 }];
    const w = 170, base = 330;
    const svg = sv('svg', { viewBox: '0 0 600 350', class: 'podium', role: 'img', 'aria-label': '이번 달 1~3위 시상대' });
    svg.append(sv('defs', null,
      sv('linearGradient', { id: 'podBlock', x1: '0', y1: '0', x2: '0', y2: '1' }, sv('stop', { offset: '0', 'stop-color': '#2b5aa8' }), sv('stop', { offset: '1', 'stop-color': '#12305a' })),
      sv('radialGradient', { id: 'podGlow', cx: '0.5', cy: '0.5', r: '0.5' }, sv('stop', { offset: '0', 'stop-color': '#f2c94c', 'stop-opacity': '0.45' }), sv('stop', { offset: '1', 'stop-color': '#f2c94c', 'stop-opacity': '0' }))));
    svg.append(sv('ellipse', { cx: 300, cy: 80, rx: 150, ry: 80, fill: 'url(#podGlow)' }));
    svg.append(sv('rect', { x: 10, y: base, width: 580, height: 10, rx: 5, fill: '#0b1f3a', opacity: '0.15' }));
    slots.forEach((s) => {
      const p = top[s.i];
      const cx = s.x + w / 2;
      const h = base - s.top;
      const color = MEDAL[s.i];
      svg.append(sv('rect', { x: s.x, y: s.top, width: w, height: h, rx: 8, fill: 'url(#podBlock)' }));
      svg.append(sv('rect', { x: s.x, y: s.top, width: w, height: 8, rx: 4, fill: color }));
      svg.append(sv('text', { x: cx, y: s.top + 62, 'text-anchor': 'middle', class: 'pod-rank' }, p ? String(p.rank) : String(s.i + 1)));
      if (h > 120) svg.append(sv('text', { x: cx, y: s.top + 96, 'text-anchor': 'middle', class: 'pod-sub' }, p ? p.orders + '건 출하' : ''));
      const my = s.top - 112;
      /* 메달과 이름 */
      svg.append(sv('circle', { cx, cy: my + 32, r: 30, fill: p ? color : '#e3e8f0', stroke: '#ffffff', 'stroke-width': 4 }));
      svg.append(sv('text', { x: cx, y: my + 42, 'text-anchor': 'middle', class: 'pod-letter' }, p ? String(p.name || '').charAt(0) : '?'));
      svg.append(sv('text', { x: cx, y: my + 84, 'text-anchor': 'middle', class: 'pod-name' + (p && p.me ? ' me' : '') }, p ? p.name : '비어 있음'));
      svg.append(sv('text', { x: cx, y: my + 104, 'text-anchor': 'middle', class: 'pod-dept' }, p ? UI.deptName(p.dept) + ' · ' + num(p.score) + '점' : '도전해 보세요'));
    });
    return svg;
  }

  Router.add('/game', (params, app, alive) => {
    const guest = UI.has('GUEST');
    const start = h('a', { class: 'btn game-start-btn', href: 'game/picker/?v=' + encodeURIComponent(document.documentElement.dataset.ver || '') }, '게임 시작');
    const intro = h('div', { class: 'card game-intro' },
      h('div', null,
        h('h2', null, 'INPLANT PICKER'),
        h('p', { class: 'sub' }, '주문서를 보고 선반에서 맞는 상품과 수량을 골라 출하하는 피킹 게임입니다. 휴대폰 세로 화면에 맞춰져 있습니다.'),
        h('p', { class: 'sub' }, guest ? '이 계정은 게임만 할 수 있고 월간 순위에는 들어가지 않습니다.' : '타임어택(90초) 점수로 매달 순위를 매깁니다. 기본 모드는 연습용입니다.')),
      start);
    const body = h('div', null, guest ? null : UI.skeleton(6));
    app.replaceChildren(UI.hero('피킹 게임', guest ? '물류 피킹 게임입니다.' : '물류 피킹 게임과 월간 순위'), h('section', { class: 'section' }, h('div', { class: 'wrap' }, intro, body)));
    if (guest) return;

    let ym = '';
    const draw = (d) => {
      if (!alive()) return;
      const sel = h('select', { 'aria-label': '월 선택' }, d.months.map((m) => h('option', { value: m, selected: m === d.ym }, label(m))));
      sel.onchange = () => { ym = sel.value; body.replaceChildren(UI.skeleton(6)); load(); };
      const m = d.mine;
      const mine = !d.ranked ? h('p', { class: 'sub' }, '열람 전용 계정은 순위에 들어가지 않습니다.')
        : h('div', { class: 'game-mine' },
          h('div', null, h('span', { class: 'sub' }, label(d.ym) + ' 내 순위'), h('strong', null, m.rank ? m.rank + '위' : '-'), h('span', { class: 'sub' }, m.rank ? d.total + '명 중' : '기록 없음')),
          h('div', null, h('span', { class: 'sub' }, '이달 최고'), h('strong', null, m.rank ? num(m.score) + '점' : '-'), h('span', { class: 'sub' }, '이달 ' + m.plays + '판')),
          h('div', null, h('span', { class: 'sub' }, '타임어택 역대 최고'), h('strong', null, num(m.bestTa) + '점'), h('span', { class: 'sub' }, '기본 모드 최고 ' + num(m.bestBasic) + '점')));
      const rest = d.top.slice(3);
      const table = rest.length ? h('table', { class: 'game-rank' },
        h('thead', null, h('tr', null, h('th', null, '순위'), h('th', null, '이름'), h('th', null, '점수'), h('th', { class: 'pc-only' }, '출하'))),
        h('tbody', null, rest.map((x) => h('tr', { class: x.me ? 'me' : null },
          h('td', null, x.rank + '위'), h('td', null, who(x)), h('td', null, num(x.score) + '점'), h('td', { class: 'pc-only' }, x.orders + '건'))))) : null;
      fill(body,
        h('div', { class: 'toolbar month-pick' }, sel, h('span', { class: 'sub game-count' }, '참가 ' + d.total + '명')),
        h('div', { class: 'card game-podium' }, h('h3', null, label(d.ym) + ' 타임어택 순위'), d.total ? podium(d.top) : UI.empty('이 달은 아직 기록이 없습니다. 첫 기록의 주인공이 되어 보세요.', 'data', true)),
        mine,
        table,
        h('p', { class: 'sub game-note' }, '순위는 타임어택 90초 점수로 매깁니다. 한 사람은 그달 가장 높은 점수 1개로 오르고, 같은 점수면 먼저 낸 사람이 위입니다. 외부 열람·기타부서·열람 전용 계정은 순위에 들어가지 않습니다. 20위까지 보여 줍니다.'));
    };
    const load = () => Api.call('gameRank', ym ? { ym } : {}).then(draw, (e) => { if (alive()) body.replaceChildren(UI.error(e.message, load)); });
    load();
  });
})();
