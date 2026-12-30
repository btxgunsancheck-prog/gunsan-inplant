/* KPI 현황: 직별 화면, 지표 상세, 팀 전체 현황, 미팅용 보기. 차트 수치는 집계 결과만 쓴다. */
const KpiData = (() => {
  const CHART_URL = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js';
  const DEPTS = ['물류1직', '물류2직', '물류3직', '물류4직'];
  const TEAM = '팀';
  const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const SUM = new Set(['S1', 'S1_사고', 'S1_아차', 'S2', 'Q2', 'Q3_신규', 'Q3_개선', 'Q3_보수', 'Q3_도색', 'D1', 'D2', 'C1_팔레트', 'C1_Lay-out', 'C1_운영']);
  const PCT = new Set(['P1', 'P3', 'C2_품목', 'C2_금액']);
  const JUDGE = { G: ['달성', 'good'], Y: ['근접', 'warn'], R: ['미달', 'bad'] };
  const COLORS = ['#0B2282', '#E0651E', '#0F9D8A', '#9A5BC4'];
  const DEPT_COLORS = { 물류1직: '#2F5BD0', 물류2직: '#E0651E', 물류3직: '#0F9D8A', 물류4직: '#9A5BC4' };
  const GRAY = '#3a3a3c';

  const TABS = { S: 'Safety', P: 'People', Q: 'Quality', D: 'Delivery', C: 'Cost' };
  const METRICS = [
    { tab: 'S', code: 'S1', name: '사고발생(아차사고 포함)', keys: [['S1', '']] },
    { tab: 'S', code: 'S2', name: '위험요소 적출', keys: [['S2', '']] },
    { tab: 'P', code: 'P1', name: '다기능 습숙도', keys: [['P1', '']] },
    { tab: 'P', code: 'P2', name: '장비면허 취득현황', keys: [['P2_지게차', '지게차'], ['P2_건설기계', '건설기계']] },
    { tab: 'P', code: 'P3', name: '교육이행 실적', keys: [['P3', '']] },
    { tab: 'Q', code: 'Q1', name: '표준서 제/개정', keys: [['Q1', '']] },
    { tab: 'Q', code: 'Q2', name: '납입이상 적출', keys: [['Q2', '']] },
    /* 팔레트(2026-11-17): 팔레트 실적 메뉴에서 등록하고 팀 전체 현황에만 나온다. */
    { tab: 'Q', code: 'Q3', name: '팔레트 개선/보수', teamOnly: true, keys: [['Q3_신규', '신규제작'], ['Q3_개선', '개선(개조)'], ['Q3_보수', '보수'], ['Q3_도색', '도색']] },
    { tab: 'D', code: 'D1', name: '이상발생', keys: [['D1', '']] },
    { tab: 'D', code: 'D2', name: '비가동', keys: [['D2', '']] },
    { tab: 'C', code: 'C1', name: '개선사항', teamOnly: true, keys: [['C1_팔레트', '팔레트'], ['C1_Lay-out', 'Lay-out'], ['C1_운영', '운영']] },
    { tab: 'C', code: 'C2', name: '순환재고 일치율', teamOnly: true, keys: [['C2_품목', '품목기준'], ['C2_금액', '금액기준'], ['C3_재고보정', '재고보정'], ['C3_클레임', '클레임']] }
  ];
  const v = (key, label, extra) => Object.assign({ t: 'line', src: 'value', key, label }, extra);
  const rate = (key, label, tkey, extra) => Object.assign({ t: 'bar', src: 'rate', key, tkey, label }, extra);
  const tg = (key, label, tkey, extra) => Object.assign({ t: 'line', src: 'target', key, tkey, label, dash: true, gray: true }, extra);
  const y1 = { y1: true };
  const CHARTS = {
    S1: { title: '[ 사고발생 현황 ]', annual: ['S1_사고', 'S1_아차'], series: [v('S1_사고', '사고발생', { t: 'bar' }), v('S1_아차', '아차사고', { t: 'bar' }), tg('S1_사고', '목표 사고발생'), tg('S1_아차', '목표 아차사고')], team: { key: 'S1', t: 'line' } },
    S2: { title: '[ 위험요소 적출현황 ]', annual: ['S2'], series: [rate('S2', '달성률'), tg('S2', '목표', null, y1), v('S2', '실적', y1)], team: { key: 'S2', t: 'bar', target: 'S2', stack: true } },
    P1: { title: '[ 다기능습숙 현황 ]', annual: ['P1'], series: [rate('P1_A', '달성률 공정당', 'P1_TA'), rate('P1_B', '달성률 인당', 'P1_TB'), tg('P1_TA', '목표 공정당', null, y1), tg('P1_TB', '목표 인당', null, y1), v('P1_A', '실적 공정당', y1), v('P1_B', '실적 인당', y1)], team: { key: 'P1', t: 'bar', pct: true, stack: true } },
    P2: { title: '[ 장비면허 취득 현황 ]', annual: ['P2_지게차', 'P2_건설기계'], series: [rate('P2_지게차', '달성률 지게차'), rate('P2_건설기계', '달성률 건설기계'), tg('P2_지게차', '목표 지게차', null, y1), tg('P2_건설기계', '목표 건설기계', null, y1), v('P2_지게차', '실적 지게차', y1), v('P2_건설기계', '실적 건설기계', y1)] },
    P3: { title: '[ 직무교육현황 ]', annual: ['P3'], series: [rate('P3', '달성률'), tg('P3', '목표', null, y1)], team: { key: 'P3', t: 'bar', pct: true, stack: true } },
    Q1: { title: '[ 표준서 제 / 개정 현황 ]', annual: ['Q1'], series: [rate('Q1', '달성률'), tg('Q1', '목표', null, y1), v('Q1', '제정', y1), v('Q1_개정', '개정', y1)], team: { key: 'Q1', t: 'bar', stack: true } },
    Q2: { title: '[ 납입이상적출 현황 ]', annual: ['Q2'], series: [v('Q2', '실적')] },
    Q3: { title: '[ 파레트 개선 / 보수 현황 ]', annual: ['Q3_신규', 'Q3_개선', 'Q3_보수', 'Q3_도색'], series: [v('Q3_신규', '신규제작', { t: 'bar' }), v('Q3_개선', '개선(개조)', { t: 'bar' }), v('Q3_보수', '보수', { t: 'bar' }), v('Q3_도색', '도색', { t: 'bar' })] },
    D1: { title: '[ 이상발생 / 비가동 현황 ]', annual: ['D1', 'D2'], series: [rate('D1', '달성률 이상발생'), tg('D1', '목표 이상발생', null, y1), tg('D2', '목표 비가동', null, y1), v('D1', '실적 이상발생', y1), v('D2', '실적 비가동', y1)], team: { key: 'D1', t: 'bar', sumLine: 'D1', stack: true, topSum: '건' } },
    C1: { title: '[ 개선 현황 ]', annual: ['C1_팔레트', 'C1_Lay-out', 'C1_운영'], annualTitle: '[ 개선 비용절감액 ] (단위: 백만원)', series: [v('C1n_팔레트', '팔레트(건)'), v('C1n_Lay-out', 'Lay-out(건)'), v('C1n_운영', '운영(건)')] },
    C2: { title: '[ 순환재고 일치율 ]', annual: ['C2_품목', 'C2_금액'], series: [v('C2_품목', '일치율 품목', { t: 'bar' }), v('C2_금액', '일치율 금액', { t: 'bar' }), tg('C2_품목', '목표 품목'), tg('C2_금액', '목표 금액'), v('C3_재고보정', '재고보정(백만원)', y1), v('C3_클레임', '클레임(백만원)', y1)] }
  };
  CHARTS.D2 = CHARTS.D1;

  let charts = [];
  const destroyCharts = () => { charts.forEach((c) => c.destroy()); charts = []; };
  let chartLib = null;
  const loadChart = () => chartLib || (chartLib = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    UI.setLib(s, CHART_URL); s.onload = resolve; s.onerror = (e) => { chartLib = null; reject(e); };
    document.head.append(s);
  }));

  function index(d) {
    const m = {};
    d.rows.forEach(([ym, dept, key, val, j]) => {
      const id = dept + '|' + key;
      (m[id] = m[id] || {})[Number(ym.slice(5))] = { v: Number(val), j };
    });
    return m;
  }
  function tools(d) {
    const m = index(d);
    const val = (dept, key, mon) => { const c = m[dept + '|' + key]; return c && c[mon] ? c[mon].v : null; };
    const judge = (dept, key, mon) => { const c = m[dept + '|' + key]; return c && c[mon] ? c[mon].j : ''; };
    const t = (dept, key) => d.targets[dept + '|' + key] || null;
    const target = (dept, key, mon) => {
      const x = t(dept, key);
      if (x) return Number(x.target);
      return val(dept, key, mon);
    };
    const year = String(d.year || d.today.slice(0, 4));
    /* 지난해를 볼 때는 12개월 모두가 지난 달이다. */
    const curMon = year < d.today.slice(0, 4) ? 12 : Number(d.today.slice(5, 7));
    const closed = new Set((d.closed || []).map((x) => Number(String(x).slice(5, 7))));
    const yearVal = (dept, key) => {
      const list = MONTHS.map((x) => val(dept, key, x)).filter((x) => x !== null);
      if (!list.length) return null;
      if (SUM.has(key)) return list.reduce((a, b) => a + b, 0);
      if (PCT.has(key)) return list.reduce((a, b) => a + b, 0) / list.length;
      return list[list.length - 1];
    };
    const annualTarget = (dept, key) => {
      const x = t(dept, key);
      if (!x) return null;
      return SUM.has(key) ? Number(x.target) * 12 : Number(x.target);
    };
    return { m, val, judge, t, target, year, curMon, closed, yearVal, annualTarget };
  }
  const round = (n, p) => { const f = 10 ** p; return Math.round(n * f) / f; };
  function show(key, n) {
    if (n === null || n === undefined || n === '' || isNaN(n)) return '-';
    if (PCT.has(key)) return round(n * 100, 2) + '%';
    return String(round(n, 2));
  }
  const chip = (j) => (JUDGE[j] ? h('span', { class: 'chip ' + JUDGE[j][1] }, JUDGE[j][0]) : h('span', { class: 'chip' }, '-'));

  /* 조회 연도. 지난해 파일이 있으면 골라 볼 수 있다(1월에 작년 12월을 마감할 때도 쓴다). 직별·팀·지표 화면이 함께 쓴다. */
  let pickedYear = '';
  const thisYear = () => String(new Date().getFullYear());
  const yearList = () => (App.home.kpiYears || []).filter((y) => y <= thisYear());
  function viewYear() {
    const list = UI.has('GUEST') ? [] : yearList();
    if (list.includes(pickedYear)) return pickedYear;
    return thisYear();
  }
  function yearBar() {
    const list = yearList();
    if (UI.has('GUEST') || !list.some((y) => y < thisYear())) return null;
    const all = list.includes(thisYear()) ? list : list.concat([thisYear()]);
    const sel = h('select', { 'aria-label': '조회 연도' }, all.slice().reverse().map((y) => h('option', { value: y, selected: y === viewYear() }, y + '년')));
    sel.onchange = () => { pickedYear = sel.value; pickedMon = null; Router.render(); };
    return h('div', { class: 'toolbar month-pick no-print' }, h('span', { class: 'sub' }, '조회 연도'), sel);
  }

  function load(alive, draw, box) {
    const year = viewYear();
    loadThenRefresh('kpi_sum_' + year, () => Api.call('kpiSummary', { year }), (d) => { if (alive()) draw(d); }, (e) => { if (alive()) fill(box, yearBar(), UI.error(e.message, () => load(alive, draw, box))); });
  }

  const baseOpts = (hasY1) => ({
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } },
    scales: Object.assign({
      x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0, font: { size: 10 } } },
      y: { beginAtZero: true, grid: { color: '#ececf0' }, ticks: { font: { size: 10 } } }
    }, hasY1 ? { y1: { beginAtZero: true, position: 'right', grid: { display: false }, ticks: { font: { size: 10 } } } } : {})
  });

  function dataset(s, data, i) {
    const color = s.color || (s.gray ? GRAY : COLORS[i % COLORS.length]);
    return {
      type: s.t, label: s.label, data, yAxisID: s.y1 ? 'y1' : 'y', borderColor: color, backgroundColor: s.t === 'bar' ? color : 'transparent',
      borderWidth: 2, pointRadius: s.t === 'line' ? 2 : 0, borderDash: s.dash ? [5, 4] : [], borderRadius: s.t === 'bar' ? 3 : 0, spanGaps: true, order: s.t === 'line' ? 1 : 2
,
      valueSuffix: s.pct ? '%' : undefined,   /* % 값은 레이블에 '95%'처럼(2026-11-26 사용자 결정) */
      valueDecimals: /^C2_/.test(s.key || '') ? 1 : 0   /* 순환재고 일치율은 99.6%처럼 소수 한 자리 */
    };
  }

  function chartBox(title) {
    const canvas = h('canvas');
    return { el: h('figure', { class: 'chart-box' }, h('figcaption', null, title), h('div', { class: 'chart-area' }, canvas)), canvas };
  }

  function monthlySeries(T, dept, def) {
    let colorIndex = 0;
    return def.series.map((s) => {
      const data = MONTHS.map((mon) => {
        const ratio = (n) => (PCT.has(s.key) && n !== null && n !== undefined ? round(n * 100, 1) : n);   /* 비율로 저장된 지표는 % 값으로 */
        if (s.src === 'value') return ratio(T.val(dept, s.key, mon));
        const tk = s.tkey || s.key;
        const tv = T.target(dept, tk, mon);
        if (s.src === 'target') return ratio(tv);
        const a = T.val(dept, s.key, mon);
        return a === null ? null : (tv ? round(a / tv * 100, 1) : 0);
      });
      return dataset(Object.assign({}, s, { pct: s.src === 'rate' || PCT.has(s.key) }), data, s.gray ? 0 : colorIndex++);
    });
  }

  function drawCharts(host, T, dept, code) {
    const def = CHARTS[code];
    if (!def) return;
    const labels = MONTHS.map((x) => x + '월');
    const out = [];
    const annual = chartBox(def.annualTitle || def.title + ' 연간 비교');
    const annualSets = def.annual.map((key, i) => {
      const x = T.t(dept, key);
      const named = METRICS.reduce((o, m) => o || m.keys.find((k) => k[0] === key && k[1]), null);
      const vals = [x ? Number(x.prior) : null, T.annualTarget(dept, key), T.yearVal(dept, key)];
      /* 비율(0.95)로 저장된 지표는 그래프에 95%로 적는다(2026-11-26 사용자 결정). */
      return dataset({ t: 'bar', label: named ? named[1] : key.split('_')[1] || '실적' }, PCT.has(key) ? vals.map((v) => (v === null || v === undefined || isNaN(v) ? null : round(v * 100, 1))) : vals, i);
    });
    const annualOpts = baseOpts(false);
    if (def.annual.every((k) => PCT.has(k))) { annualOpts.scales.y.ticks.callback = (v) => v + '%'; annualOpts.plugins.valueLabels = { decimals: def.annual.some((k) => /^C2_/.test(k)) ? 1 : 0 }; }
    out.push({ c: annual, cfg: { type: 'bar', data: { labels: ['전년 실적', '올해 목표', '올해 누계'], datasets: annualSets }, options: annualOpts } });

    const guest = UI.has('GUEST');
    if (dept === TEAM && def.team && !guest) {
      const box = chartBox(def.title + ' 직별');
      const sets = DEPTS.map((d) => dataset({ t: def.team.t, label: d, color: DEPT_COLORS[d], pct: def.team.pct }, MONTHS.map((mon) => {
        const a = T.val(d, def.team.key, mon);
        return def.team.pct && a !== null ? round(a * 100, 1) : a;
      })));
      if (def.team.target) sets.push(dataset({ t: 'line', label: '목표', dash: true, gray: true }, MONTHS.map((mon) => T.target(TEAM, def.team.target, mon))));
      if (def.team.sumLine && !def.team.topSum) sets.push(dataset({ t: 'line', label: '합계', gray: true }, MONTHS.map((mon) => T.val(TEAM, def.team.sumLine, mon))));
      const teamOpts = baseOpts(false);
      if (def.team.pct) teamOpts.plugins.valueLabels = { decimals: 0 };   /* 직별 % 그래프는 정수로(2026-11-26 사용자 결정) */
      /* 다기능습숙·직무교육·표준서·위험요소 직별: 누적 세로 막대(2026-11-26 사용자 결정). % 그래프는 맨 위에 월 평균(%)을 적는다. */
      if (def.team.stack) { teamOpts.scales.x.stacked = true; teamOpts.scales.y.stacked = true; sets.forEach((s, i) => { if (s.type === 'line') s.stack = 'line' + i; }); }   /* 목표·합계 선은 쌓지 않는다 */
      if (def.team.topSum) { teamOpts.plugins.valueLabels = Object.assign(teamOpts.plugins.valueLabels || {}, { topAvg: { mode: 'sum', unit: def.team.topSum } }); teamOpts.layout = { padding: { top: 26 } }; }   /* 합계 선 대신 막대 위 총건 */
      if (def.team.stack && def.team.pct) { teamOpts.plugins.valueLabels.topAvg = { suffix: '%', decimals: 0 }; teamOpts.layout = { padding: { top: 26 } }; }
      out.push({ c: box, cfg: { type: 'bar', data: { labels, datasets: sets }, options: teamOpts } });
    } else {
      const box = chartBox(def.title);
      const sets = monthlySeries(T, dept, def);
      out.push({ c: box, cfg: { type: 'bar', data: { labels, datasets: sets }, options: baseOpts(def.series.some((s) => s.y1)) } });
    }
    const add = guest ? null : cumulative(T, dept, code);
    if (add) out.push(add);
    const vend = code === 'Q2' && !guest ? vendorChart(T, dept) : null;
    if (vend) out.push(vend);
    /* 그래프 폭 비율(2026-11-26 사용자 결정): 항목이 적은 그래프(연간 비교 3개 등)는 좁게, 월별(12개)처럼 많은 그래프는 넓게.
       한 줄 6칸에 좁은 것 2칸·넓은 것 4칸을 채우고, 남는 칸은 그 줄 그래프에 나눠 준다. 휴대폰은 한 줄에 하나. */
    const weight = (o) => (!o.cfg || o.cfg.options.indexAxis === 'y' || (o.cfg.data.labels || []).length <= 5 ? 2 : 4);
    let row = [];
    const flush = () => {
      const left = 6 - row.reduce((s, r) => s + r.w, 0);
      row.forEach((r, i) => { r.o.c.el.style.setProperty('--span', r.w + Math.floor(left / row.length) + (i === row.length - 1 ? left % row.length : 0)); });
      row = [];
    };
    out.forEach((o) => { const w = weight(o); if (row.reduce((s, r) => s + r.w, 0) + w > 6) flush(); row.push({ o, w }); });
    flush();
    host.classList.add('chart-ratio');
    host.replaceChildren(...out.map((o) => o.c.el));
    loadChart().then(() => { out.forEach((o) => { if (o.cfg) charts.push(new window.Chart(o.c.canvas, UI.chartLook(o.cfg))); }); }).catch(() => UI.toast('차트를 불러오지 못했습니다.', true));
  }

  function cumulative(T, dept, code) {
    const prefix = { S2: 'S2|p|', Q2: 'Q2|p|', Q3: 'Q3|p|', C1: 'C1|p|', D1: 'D|p|', D2: 'D|p|', P1: 'P1p|' }[code];
    if (!prefix) return null;
    const isTeam = dept === TEAM;
    if (code === 'Q3' && isTeam) return palletCumulative(T);
    const totals = {};
    const kinds = new Set();
    (isTeam ? DEPTS : [dept]).forEach((d) => {
      const want = d + '|' + prefix;
      Object.keys(T.m).filter((id) => id.startsWith(want)).forEach((id) => {
        const parts = id.slice(want.length).split('|');
        const name = isTeam ? d : parts[0], kind = parts[1] || '누적';
        if (code === 'P1' && isTeam) return;
        kinds.add(kind);
        const cells = Object.entries(T.m[id]);
        const value = code === 'P1' ? cells.sort((a, b) => a[0] - b[0]).pop()[1].v : cells.reduce((s, [, c]) => s + c.v, 0);
        const row = (totals[name] = totals[name] || {});
        row[kind] = (row[kind] || 0) + value;
      });
    });
    if (code === 'P1' && isTeam) return null;
    if (!Object.keys(totals).length) return null;
    /* 팀(직별): 실적이 없는 직도 빠짐없이 보여 준다(2026-11-26 사용자 결정). */
    const names = isTeam ? DEPTS.slice() : Object.keys(totals).sort((a, b) => sumOf(totals[b]) - sumOf(totals[a])).slice(0, 15);
    names.forEach((n) => { totals[n] = totals[n] || {}; });
    const base = { S2: T.year + ' 누적 위험요소 적출 현황', Q2: T.year + ' 누적 납입이상 적출 현황', Q3: T.year + ' 누적 팔레트 개선 / 보수 현황', C1: T.year + ' 누적 개선 효과금액 (백만원)', D1: '누적 이상발생 현황', D2: '누적 이상발생 현황', P1: '인원별 습숙도 진행현황' }[code];
    const box = chartBox(base + (isTeam ? ' (직별)' : ' (작업자별)'));
    const sets = [...kinds].map((k, i) => dataset({ t: 'bar', label: k }, names.map((n) => totals[n][k] || 0), i));
    const opts = baseOpts(false);
    /* 직별 누적이 한 종류뿐이면 막대 색을 직별 그래프와 같은 직 색으로 칠하고, 범례는 직 이름이 가로 축에 있으니 숨긴다. */
    if (isTeam && sets.length === 1) {
      const cs = names.map((n) => DEPT_COLORS[n] || COLORS[0]);
      Object.assign(sets[0], { backgroundColor: cs, borderColor: cs });
      opts.plugins = Object.assign({}, opts.plugins, { legend: { display: false } });
    }
    if (['Q2', 'Q3', 'C1', 'D1', 'D2'].includes(code)) { opts.scales.x.stacked = true; opts.scales.y.stacked = true; }
    opts.scales.x.ticks.font.size = 9;
    return { c: box, cfg: { type: 'bar', data: { labels: names, datasets: sets }, options: opts } };
  }
  /* 업체별 납입이상 건수(올해 누적). 건수가 가장 많은 업체를 Worst 업체로 빨간색 표시한다. 업체명을 적은 건만 센다. */
  function vendorChart(T, dept) {
    const totals = {};
    (dept === TEAM ? DEPTS : [dept]).forEach((d) => {
      const want = d + '|Q2|v|';
      Object.keys(T.m).filter((id) => id.startsWith(want)).forEach((id) => {
        const name = id.slice(want.length);
        totals[name] = (totals[name] || 0) + Object.values(T.m[id]).reduce((s, c) => s + c.v, 0);
      });
    });
    const list = Object.entries(totals).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 10);
    if (!list.length) return { c: { el: h('figure', { class: 'chart-box' }, h('figcaption', null, '업체별 납입이상 (Worst 업체)'), h('p', { class: 'sub' }, '업체명이 입력된 납입이상 건이 아직 없습니다.')), canvas: null }, cfg: null };
    const worst = list[0];
    const box = chartBox('업체별 납입이상 누적 (Worst 업체: ' + worst[0] + ', ' + worst[1] + '건)');
    const opts = baseOpts(false);
    opts.indexAxis = 'y';
    opts.plugins = Object.assign({}, opts.plugins, { legend: { display: false } });
    const cfg = { type: 'bar', data: { labels: list.map((x) => x[0]), datasets: [{
      label: '납입이상 건수', data: list.map((x) => x[1]), borderRadius: 3,
      backgroundColor: list.map((x, i) => (i === 0 ? '#D93025' : '#7F95E8')), borderColor: list.map((x, i) => (i === 0 ? '#D93025' : '#7F95E8')), borderWidth: 1
    }] }, options: opts };
    return { c: box, cfg };
  }
  const sumOf = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  /* 팔레트 누적: 분류(투입대차 등)별로 신규제작·개선(개조)·보수 건수를 쌓아 보여 준다. */
  function palletCumulative(T) {
    const want = TEAM + '|Q3|c|';
    const totals = {};
    const kinds = ['신규제작', '개선(개조)', '보수'];
    Object.keys(T.m).filter((id) => id.startsWith(want)).forEach((id) => {
      const [cat, kind] = id.slice(want.length).split('|');
      const row = (totals[cat] = totals[cat] || {});
      row[kind] = (row[kind] || 0) + Object.values(T.m[id]).reduce((s, c) => s + c.v, 0);
    });
    const names = Object.keys(totals).sort((a, b) => sumOf(totals[b]) - sumOf(totals[a])).slice(0, 15);
    if (!names.length) return null;
    const box = chartBox(T.year + ' 누적 팔레트 실적 (분류별)');
    const opts = baseOpts(false);
    opts.scales.x.stacked = true; opts.scales.y.stacked = true;
    return { c: box, cfg: { type: 'bar', data: { labels: names, datasets: kinds.map((k, i) => dataset({ t: 'bar', label: k }, names.map((n) => totals[n][k] || 0), i)) }, options: opts } };
  }

  function descTable(T, dept, metric) {
    const head = h('tr', null, h('th', null, '구분'), h('th', null, '항목'), h('th', { class: 'num' }, '전년'), h('th', { class: 'num' }, '올해목표'), MONTHS.map((x) => h('th', { class: 'num' }, x + '월')));
    const rows = [];
    metric.keys.forEach(([key, label]) => {
      const x = T.t(dept, key);
      const unitPct = PCT.has(key);
      rows.push(h('tr', null, h('th', { rowspan: 3 }, label || metric.name), h('td', null, '목표'), h('td', { class: 'num' }, '-'),
        h('td', { class: 'num' }, show(key, T.annualTarget(dept, key))), MONTHS.map(() => h('td', { class: 'num' }, x ? show(key, Number(x.target)) : '-'))));
      rows.push(h('tr', null, h('td', null, '실적'), h('td', { class: 'num' }, x ? show(key, Number(x.prior)) : '-'),
        h('td', { class: 'num' }, show(key, T.yearVal(dept, key))), MONTHS.map((mon) => {
          const j = T.judge(dept, key, mon);
          return h('td', { class: 'num ' + (JUDGE[j] ? JUDGE[j][1] : '') }, show(key, T.val(dept, key, mon)));
        })));
      rows.push(h('tr', null, h('td', null, '달성률'), h('td', { class: 'num' }, '-'), h('td', { class: 'num' }, '-'), MONTHS.map((mon) => {
        const a = T.val(dept, key, mon);
        const tv = x ? Number(x.target) : 0;
        return h('td', { class: 'num' }, a !== null && tv ? round((unitPct ? a / tv : a / tv) * 100, 1) + '%' : '-');
      })));
    });
    return h('div', { class: 'table-wrap pc-only' }, h('table', { class: 'data' }, h('thead', null, head), h('tbody', null, rows)));
  }

  /* 휴대폰: 12개월 가로 표 대신 연간 요약 + 월별 세로 표(이번 달까지) */
  function descMobile(T, dept, metric) {
    const months = MONTHS.filter((x) => x <= T.curMon);
    return h('div', { class: 'm-only' }, metric.keys.map(([key, label]) => {
      const x = T.t(dept, key);
      const tv = x ? Number(x.target) : 0;
      return h('div', { class: 'desc-m' },
        label ? h('h3', { class: 'desc-m-h' }, label) : null,
        h('div', { class: 'desc-sum' },
          [['전년 실적', x ? show(key, Number(x.prior)) : '-'], ['올해 목표', show(key, T.annualTarget(dept, key))], ['올해 실적', show(key, T.yearVal(dept, key))]]
            .map(([a, b]) => h('div', null, h('span', { class: 'sub' }, a), h('strong', null, b)))),
        h('table', { class: 'data month-table' },
          h('thead', null, h('tr', null, h('th', null, '월'), h('th', { class: 'num' }, '목표'), h('th', { class: 'num' }, '실적'), h('th', { class: 'num' }, '달성률'))),
          h('tbody', null, months.slice().reverse().map((mon) => {
            const a = T.val(dept, key, mon);
            const j = T.judge(dept, key, mon);
            return h('tr', null, h('th', null, mon + '월'), h('td', { class: 'num' }, x ? show(key, tv) : '-'),
              h('td', { class: 'num ' + (JUDGE[j] ? JUDGE[j][1] : '') }, show(key, a)),
              h('td', { class: 'num' }, a !== null && tv ? round(a / tv * 100, 1) + '%' : '-'));
          }))));
    }));
  }

  /* ---------- 직별 화면 ---------- */
  const deptOf = (n) => (n === 'team' ? TEAM : '물류' + n + '직');

  function metricCard(T, dept, n, m) {
    const mon = T.curMon;
    return h('a', { class: 'metric', href: '#/kpi/' + n + '/' + m.code },
      h('p', { class: 'metric-name' }, m.code + ' ' + m.name),
      m.keys.map(([key, label]) => {
        const x = T.t(dept, key);
        return h('div', { class: 'metric-row' }, label && h('span', { class: 'sub' }, label),
          h('strong', null, show(key, T.val(dept, key, mon))),
          h('span', { class: 'sub' }, '목표 ' + (x ? show(key, Number(x.target)) : '-')), chip(T.judge(dept, key, mon)));
      }));
  }

  /* 달성 비율 집계: 지정 월에 판정이 있는 지표 중 달성·근접·미달 비율 */
  function judgeCount(T, dept, mon, tab) {
    const c = { G: 0, Y: 0, R: 0 };
    METRICS.filter((m) => !m.teamOnly && (!tab || m.tab === tab)).forEach((m) => m.keys.forEach(([key]) => {
      const j = T.judge(dept, key, mon);
      if (c[j] !== undefined) c[j]++;
    }));
    return c;
  }
  function summaryCards(c) {
    const total = c.G + c.Y + c.R;
    const card = (k, icon, label) => h('div', { class: 'sum-card ' + JUDGE[k][1] }, h('span', { class: 'sum-ico' }, UI.icon(icon)),
      h('div', null, h('p', null, label), h('strong', null, UI.num(total ? UI.pct(c[k], total) : null, '%')), h('span', { class: 'sub' }, c[k] + '개 지표')));
    return h('div', { class: 'sum-cards' }, card('G', 'trophy', '달성'), card('Y', 'warn', '근접'), card('R', 'clock', '미달'));
  }
  /* 직별·팀 전체 현황은 마감이 끝난 달만 보여 준다. 선택한 월은 두 화면이 함께 쓴다. */
  let pickedMon = null;
  const closedList = (T) => MONTHS.filter((x) => x <= T.curMon && T.closed.has(x));
  const pickMon = (list) => (list.includes(pickedMon) ? pickedMon : list[list.length - 1]);
  function monthBar(list, mon, onPick) {
    if (!list.length) return h('p', { class: 'sub center no-print' }, '마감이 끝난 달이 없습니다. 월 마감이 되면 그 달부터 현황이 표시됩니다.');
    const sel = h('select', { 'aria-label': '조회 월' }, list.slice().reverse().map((x) => h('option', { value: String(x), selected: x === mon }, x + '월')));
    sel.onchange = () => { pickedMon = Number(sel.value); onPick(pickedMon); };
    return h('div', { class: 'toolbar month-pick no-print' }, h('span', { class: 'sub' }, '조회 월 (마감 완료)'), sel);
  }
  function trendChart(host, T, dept) {
    const months = MONTHS.filter((x) => x <= T.curMon && T.closed.has(x));
    const data = months.map((mon) => { const c = judgeCount(T, dept, mon); const t = c.G + c.Y + c.R; return t ? Math.round(c.G / t * 100) : null; });
    const canvas = h('canvas');
    host.replaceChildren(h('div', { class: 'chart-area' }, canvas));
    loadChart().then(() => {
      charts.push(new window.Chart(canvas, UI.chartLook({ type: 'line', data: { labels: months.map((x) => x + '월'), datasets: [{ label: '달성 비율(%)', data, borderColor: '#0b2282', backgroundColor: 'rgba(11,34,130,0.08)', fill: true, tension: 0.3, pointRadius: 4, spanGaps: true }] },
        options: Object.assign(baseOpts(false), { scales: { x: { grid: { display: false } }, y: { min: 0, max: 100, ticks: { callback: (v) => v + '%' }, grid: { color: '#ececf0' } } } }) })));
    }).catch(() => {});
  }
  function tabBars(T, dept) {
    return h('div', { class: 'bar-list' }, ['S', 'P', 'Q', 'D'].map((k) => {
      const c = judgeCount(T, dept, T.curMon, k);
      const pct = UI.pct(c.G, c.G + c.Y + c.R);
      return h('div', { class: 'rate-row' }, h('span', { class: 'rate-name' }, TABS[k]), h('span', { class: 'rate-bar' }, h('span', { style: 'width:' + (pct || 0) + '%' })), h('strong', { class: 'rate-val' }, UI.num(pct, '%')));
    }));
  }

  Router.add('/kpi/:team', (params, app, alive) => {
    if (!/^[1-4]$/.test(params.team)) { app.replaceChildren(UI.placeholder('페이지를 찾을 수 없습니다')); return; }
    const dept = deptOf(params.team);
    const body = h('div', { class: 'wrap wide' }, UI.skeleton(6));
    let tab = 'S';
    const tabs = h('div', { class: 'tabs center-tabs' });
    const grid = h('div', { class: 'metric-grid' });
    const riskLink = h('p', { class: 'no-print' }, h('a', { class: 'btn ghost', href: '#/sot/ledger' }, '위험요소 진도관리'));
    const draw = (d) => {
      if (!d.depts.includes(dept)) { body.replaceChildren(h('p', { class: 'sub center' }, '이 직의 KPI를 볼 권한이 없습니다.')); return; }
      destroyCharts();
      const T = tools(d);
      const list = closedList(T);
      let mon = pickMon(list);
      const paint = () => {
        tabs.replaceChildren(...Object.keys(TABS).map((k) => h('button', { class: 'tab' + (k === tab ? ' on' : ''), type: 'button', onclick: () => { tab = k; paint(); } }, TABS[k])));
        const items = METRICS.filter((m) => m.tab === tab && !m.teamOnly);
        riskLink.hidden = tab !== 'S' || !App.home.sotView;
        grid.replaceChildren(...(items.length ? items.map((m) => metricCard(T, dept, params.team, m)) : [h('p', { class: 'sub center' }, 'Cost 지표는 팀 전체 현황에서 확인합니다.')]));
      };
      const deptTabs = d.depts.filter((x) => /^물류[1-4]직$/.test(x));
      const dyn = h('div');
      /* 선택한 월에 맞춰 카드, 그래프, 지표별 실적을 다시 그린다. */
      const paintAll = () => {
        destroyCharts();
        if (!list.length) { dyn.replaceChildren(); return; }
        T.curMon = mon;
        paint();
        const trend = h('div');
        dyn.replaceChildren(
          summaryCards(judgeCount(T, dept, mon)),
          h('div', { class: 'panel-grid' },
            h('div', { class: 'panel' }, UI.cardHead('chart', '월별 달성 비율 추이'), trend),
            h('div', { class: 'panel' }, UI.cardHead('list', mon + '월 항목별 달성 비율'), tabBars(T, dept))),
          h('h2', { class: 'block-h' }, '지표별 실적 (' + mon + '월)'), tabs, grid, riskLink);
        trendChart(trend, T, dept);
      };
      fill(body,
        deptTabs.length > 1 ? h('div', { class: 'seg' }, (UI.has('KPI_VIEW_ALL') ? [h('a', { class: 'seg-btn', href: '#/kpi/team' }, '팀 전체')] : []).concat(deptTabs.map((x) => h('a', { class: 'seg-btn' + (x === dept ? ' on' : ''), href: '#/kpi/' + x.charAt(2) }, x)))) : null,
        yearBar(),
        monthBar(list, mon, (m) => { mon = m; paintAll(); }),
        dyn);
      paintAll();
    };
    app.replaceChildren(UI.hero(dept + ' KPI', '판정이 나온 지표 중 달성 비율'), h('section', { class: 'section' }, body));
    load(alive, draw, body);
  });

  /* ---------- 지표 상세 ---------- */
  const STATUS = ['등록', '확인', '제외'];
  const LISTED = ['S1', 'S2', 'Q2', 'C1'];

  function activityList(host, dept, code, alive) {
    const month = h('select', { 'aria-label': '월 선택' }, h('option', { value: '' }, '전체 월'), MONTHS.map((x) => h('option', { value: String(x).padStart(2, '0') }, x + '월')));
    const status = h('select', { 'aria-label': '상태 선택' }, h('option', { value: '' }, '전체 상태'), STATUS.map((x) => h('option', { value: x }, x)));
    const list = h('div', null, UI.skeleton(3));
    const year = viewYear();
    const load2 = () => {
      Api.call('kpiList', { year, dept, code, month: month.value ? year + '-' + month.value : '', status: status.value }).then((d) => {
        if (!alive()) return;
        list.replaceChildren(...(d.items.length ? d.items.map(row) : [UI.empty('내역이 없습니다.', 'data')]));
      }, (e) => { if (alive()) list.replaceChildren(UI.error(e.message, load2)); });
    };
    const row = (it) => h('article', { class: 'item' },
      h('p', { class: 'sub' }, it.date + ' · ' + it.dept + ' · ' + it.author + ' · ', h('span', { class: 'tag' }, it.status)),
      h('p', { class: 'pre' }, it.detail.issue),
      it.detail.counter && h('p', { class: 'pre sub' }, '대책: ' + it.detail.counter),
      it.reason && h('p', { class: 'sub' }, '제외 사유: ' + it.reason),
      it.privatePhoto ? (it.issueCount + it.counterCount ? h('p', { class: 'sub' }, '사진 있음') : null)
        : (it.issuePhotos.length + it.counterPhotos.length ? UI.attachments(it.issuePhotos.concat(it.counterPhotos)) : null));
    month.onchange = load2; status.onchange = load2;
    host.replaceChildren(h('h2', { class: 'block-h' }, '건별 목록'), h('div', { class: 'toolbar no-print' }, month, status), list);
    load2();
  }

  function standardTable(host, dept, alive) {
    Api.call('standardList', { dept }).then((d) => {
      if (!alive()) return;
      host.replaceChildren(h('h2', { class: 'block-h' }, '표준서 목록'), h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
        h('thead', null, h('tr', null, ['번호', '공정', '제목', '구분', '일자'].map((x) => h('th', null, x)))),
        h('tbody', null, d.rows.map((r) => h('tr', null, [0, 2, 3, 4, 5].map((i) => h('td', null, r.v[i]))))))));
    }, () => {});
  }

  /* 이상발생 내역: 원본 엑셀(MES 이상신고 대책정리) 열 그대로 그 달의 건을 보여 준다. 사진은 업로드 때 엑셀에서 뽑아 둔 것이다. */
  function abnormalPanel(alive) {
    const head = ['No', '날짜', '이상신고No.', '발생구분', '담당직', '작업자', '품번/수량', '발생공정', '이상유형', 'ISSUE (문제)', 'COUNTERMEASURE (대책)', 'Picture (사진)', '비고'];
    const sel = h('select', { 'aria-label': '월 선택' });
    const box = h('div', null, UI.skeleton(2));
    let year = '', seq = 0;
    const load2 = () => {
      const mine = ++seq;
      box.replaceChildren(UI.skeleton(2));
      Api.call('abnormalList', { ym: year + '-' + sel.value }).then((d) => {
        if (!alive() || mine !== seq) return;
        if (!d.items.length) { box.replaceChildren(UI.empty('이 달에 올라온 이상발생 내역이 없습니다.', 'data')); return; }
        box.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'data abn-xl' },
          h('thead', null, h('tr', null, head.map((x) => h('th', null, x)))),
          h('tbody', null, d.items.map((it, i) => h('tr', null,
            h('td', { class: 'num' }, i + 1), h('td', null, it.date), h('td', null, it.no), h('td', null, it.kind), h('td', null, it.dept), h('td', null, it.worker),
            [it.part, it.process, it.type, it.issue, it.counter].map((v2, k) => h('td', { class: k >= 3 ? 'pre abn-long' : 'pre' }, v2 || '')),
            h('td', { class: 'abn-pic' }, it.photos.length ? h('div', { class: 'abn-thumbs' }, it.photos.map((f) => UI.thumb(f))) : ''),
            h('td', { class: 'pre' }, it.note || '')))))),
          h('p', { class: 'sub' }, '총 ' + d.items.length + '건'));
      }, (e) => { if (alive() && mine === seq) box.replaceChildren(UI.error(e.message, load2)); });
    };
    sel.onchange = load2;
    const el = h('div', { class: 'panel abn-panel' }, UI.cardHead('list', '이상발생 내역'), h('div', { class: 'toolbar no-print' }, sel), box);
    return {
      el,
      show(y, curMon) {
        if (year === y && sel.options.length) return;
        year = y;
        sel.replaceChildren(...MONTHS.filter((x) => x <= curMon).map((x) => h('option', { value: String(x).padStart(2, '0'), selected: x === curMon }, x + '월')));
        load2();
      }
    };
  }

  Router.add('/kpi/:team/:code', (params, app, alive) => {
    const dept = deptOf(params.team);
    const metric = METRICS.find((m) => m.code === params.code);
    if (!metric || (params.team !== 'team' && !/^[1-4]$/.test(params.team))) { app.replaceChildren(UI.placeholder('페이지를 찾을 수 없습니다')); return; }
    const body = h('div', { class: 'wrap' }, UI.skeleton(8));
    destroyCharts();
    const charts2 = h('div', { class: 'chart-grid' });
    const extra = h('div');
    const abn = metric.code === 'D1' && !UI.has('GUEST') ? abnormalPanel(alive) : null;
    let listed = false;
    const draw = (d) => {
      if (!d.depts.includes(dept)) { body.replaceChildren(h('p', { class: 'sub center' }, '이 KPI를 볼 권한이 없습니다.')); return; }
      destroyCharts();
      const T = tools(d);
      const x = T.t(dept, metric.keys[0][0]);
      fill(body,
        h('a', { class: 'back no-print', href: params.team === 'team' ? '#/kpi/team' : '#/kpi/' + params.team }, dept === TEAM ? '팀 전체 현황' : dept),
        h('h1', { class: 'post-h' }, metric.code + ' ' + metric.name),
        h('p', { class: 'sub' }, dept + (x && x.desc ? ' · ' + x.desc : '')),
        yearBar(),
        h('div', { class: 'row-btns no-print' }, h('button', { class: 'btn ghost pc-only', type: 'button', onclick: () => UI.print() }, '인쇄'),
          metric.code === 'C1' ? h('a', { class: 'btn ghost', href: '#/kpi/best' }, '우수개선현황') : null,
          metric.code === 'Q3' && !UI.has('GUEST') ? h('a', { class: 'btn ghost', href: '#/pallet' }, '팔레트 실적 목록') : null),
        charts2, abn && abn.el, descTable(T, dept, metric), descMobile(T, dept, metric), extra);
      if (abn) abn.show(T.year, T.curMon);
      drawCharts(charts2, T, dept, metric.code);
      if (!listed) {
        listed = true;
        if (UI.has('GUEST')) { /* 외부 열람: 건별 목록과 표준서 목록은 주지 않는다 */ }
        else if (LISTED.includes(metric.code)) activityList(extra, dept, metric.code, alive);
        else if (metric.code === 'Q1' && dept !== TEAM && T.year === thisYear()) standardTable(extra, dept, alive);
      }
    };
    app.replaceChildren(h('section', { class: 'section print-page' }, body));
    load(alive, draw, body);
  });

  /* ---------- 팀 전체 현황 ---------- */
  const TEAM_ROWS = [];
  METRICS.forEach((m) => {
    if (m.teamOnly || m.code === 'P2' || m.code === 'Q3') m.keys.forEach(([key, label]) => TEAM_ROWS.push({ m, key, label, dept: TEAM }));
    else DEPTS.concat([TEAM]).forEach((d) => TEAM_ROWS.push({ m, key: m.keys[0][0], label: d, dept: d }));
  });

  Router.add('/kpi/team', (params, app, alive) => {
    const guest = UI.has('GUEST');
    if (!UI.has('KPI_VIEW_ALL') && !guest) { app.replaceChildren(UI.placeholder('권한이 없습니다')); return; }
    const body = h('div', { class: 'wrap wide' }, UI.skeleton(10));
    const draw = (d) => {
      destroyCharts();
      const T = tools(d);
      const closedSet = new Set(d.closed);
      const year = d.year;
      const ymOf = (x) => year + '-' + String(x).padStart(2, '0');
      const closeBox = h('div', { class: 'toolbar no-print' });
      const cur = T.curMon;
      /* 기본 선택: 홈의 마감 할 일과 같이, 처음 마감한 달 뒤에서 마감 안 한 가장 이른 달. 없으면 아직 마감하지 않은 지난달, 지난달을 마감했으면 이번 달.
         지난해를 볼 때는 마감 안 한 가장 늦은 달. */
      const open = MONTHS.filter((x) => x <= cur && !closedSet.has(ymOf(x)));
      const past = year < d.today.slice(0, 4);
      const firstClosed = MONTHS.find((x) => closedSet.has(ymOf(x)));
      const gap = firstClosed && MONTHS.find((x) => x > firstClosed && x < cur && !closedSet.has(ymOf(x)));
      const pick = past ? (open[open.length - 1] || cur) : gap || (cur > 1 && !closedSet.has(ymOf(cur - 1)) ? cur - 1 : cur);
      const sel = h('select', { 'aria-label': '마감 월' }, MONTHS.filter((x) => x <= cur).map((x) => h('option', { value: ymOf(x), selected: x === pick }, x + '월' + (closedSet.has(ymOf(x)) ? ' (마감)' : ''))));
      const ask = async (name, ym) => {
        if (name === 'kpiReopen') return confirm(ym + ' 월 마감을 해제할까요? 해제하면 다시 수정할 수 있고 실적이 다시 계산됩니다.');
        const info = await Api.call('kpiCloseInfo', { ym });
        const lines = [ym + ' 월을 마감할까요? 마감하면 그 달은 입력·확인·수정을 할 수 없고, 해제는 관리자만 할 수 있습니다.'];
        if (!past && ym === d.today.slice(0, 7)) lines.push('주의: 아직 끝나지 않은 이번 달입니다.');
        if (info.pending) lines.push('주의: 확인하지 않은 건이 ' + info.pending + '건 있습니다(' + Object.keys(info.byDept).map((x) => x + ' ' + info.byDept[x]).join(', ') + '). 마감하면 집계에서 빠집니다.');
        return confirm(lines.join('\n\n'));
      };
      const act = async (name) => {
        const ym = sel.value;
        try {
          if (!(await ask(name, ym))) return;
          await Api.call(name, { ym }); UI.toast('처리했습니다.'); Router.render();
        } catch (e) { UI.toast(e.message, true); }
      };
      if (UI.has('KPI_TEAM') || UI.has('ADMIN')) {
        closeBox.append(h('span', { class: 'sub' }, '마감할 월'), sel);
        if (!past && cur === 1 && yearBar()) closeBox.append(h('span', { class: 'sub' }, '작년 12월은 위의 조회 연도에서 지난해를 고르세요.'));
        if (UI.has('KPI_TEAM')) closeBox.append(h('button', { class: 'btn', type: 'button', onclick: () => act('kpiClose') }, '월 확인(마감)'));
        if (UI.has('ADMIN')) closeBox.append(h('button', { class: 'btn ghost', type: 'button', onclick: () => act('kpiReopen') }, '마감 해제'));
      }
      let prev = '';
      /* 외부 열람은 팀 전체 행만 보인다. */
      const teamRows = guest ? TEAM_ROWS.filter((r) => r.dept === TEAM) : TEAM_ROWS;
      const rows = teamRows.map((r) => {
        const first = r.m.code !== prev;
        prev = r.m.code;
        return h('tr', { class: first ? 'group-top' : '', onclick: () => { location.hash = '#/kpi/team/' + r.m.code; } },
          h('th', null, first ? r.m.code + ' ' + r.m.name : ''), h('td', null, r.label),
          MONTHS.map((mon) => {
            const j = T.judge(r.dept, r.key, mon);
            return h('td', { class: 'num ' + (JUDGE[j] ? JUDGE[j][1] : '') }, show(r.key, T.val(r.dept, r.key, mon)));
          }));
      });
      const deptCardsOf = (sm) => h('div', { class: 'sum-cards four no-print' }, d.depts.filter((x) => /^물류[1-4]직$/.test(x)).map((x) => {
        const c = judgeCount(T, x, sm);
        const pct = UI.pct(c.G, c.G + c.Y + c.R);
        return h('a', { class: 'sum-card good', href: '#/kpi/' + x.charAt(2) }, h('span', { class: 'sum-ico' }, UI.icon('chart')),
          h('div', null, h('p', null, x + ' ' + sm + '월'), h('strong', null, UI.num(pct, '%')), h('span', { class: 'sub' }, '달성 ' + c.G + ' · 근접 ' + c.Y + ' · 미달 ' + c.R)));
      }));
      /* 휴대폰: 월을 골라 지표별 카드로 본다 */
      let mon = cur;
      const chips = h('div', { class: 'month-chips', role: 'tablist', 'aria-label': '월 선택' });
      const mlist = h('div', { class: 'team-m' });
      const groups = [];
      teamRows.forEach((r) => {
        const g = groups[groups.length - 1];
        if (g && g.m === r.m) g.rows.push(r); else groups.push({ m: r.m, rows: [r] });
      });
      const paintM = () => {
        chips.replaceChildren(...MONTHS.filter((x) => x <= cur).map((x) => h('button', {
          type: 'button', class: 'chip-btn' + (x === mon ? ' on' : ''), role: 'tab', 'aria-selected': String(x === mon),
          onclick: () => { mon = x; paintM(); }
        }, x + '월', closedSet.has(ymOf(x)) ? h('span', { class: 'closed' }, '마감') : '')));
        mlist.replaceChildren(...groups.map((g) => h('a', { class: 'team-card', href: '#/kpi/team/' + g.m.code },
          h('p', { class: 'team-card-h' }, g.m.code + ' ' + g.m.name, UI.icon('arrow')),
          g.rows.map((r) => {
            const j = T.judge(r.dept, r.key, mon);
            return h('div', { class: 'team-row' }, h('span', null, r.label === TEAM ? '팀 전체' : r.label),
              h('strong', { class: 'jv ' + (JUDGE[j] ? JUDGE[j][1] : '') }, show(r.key, T.val(r.dept, r.key, mon))));
          }))));
      };
      paintM();
      requestAnimationFrame(() => { chips.scrollLeft = chips.scrollWidth; });
      /* 직별 화면과 같은 구성: 직 선택, 달성·근접·미달 카드, 월별 추이와 항목별 비율을 맨 위에 둔다. */
      const deptTabs = d.depts.filter((x) => /^물류[1-4]직$/.test(x));
      /* 카드와 그래프는 마감이 끝난 달만, 선택한 월 기준으로 보여 준다(아래 표는 마감 작업용이라 전체 월을 보여 준다). */
      const list = closedList(T);
      let selMon = pickMon(list);
      const dyn = h('div');
      const paintTop = () => {
        destroyCharts();
        if (!list.length) { dyn.replaceChildren(); return; }
        T.curMon = selMon;
        const trend = h('div');
        dyn.replaceChildren(
          summaryCards(judgeCount(T, TEAM, selMon)),
          h('div', { class: 'panel-grid' },
            h('div', { class: 'panel' }, UI.cardHead('chart', '월별 달성 비율 추이'), trend),
            h('div', { class: 'panel' }, UI.cardHead('list', selMon + '월 항목별 달성 비율'), tabBars(T, TEAM))),
          ...(guest ? [] : [deptCardsOf(selMon)]));
        trendChart(trend, T, TEAM);
        T.curMon = cur;
      };
      fill(body,
        guest ? null : h('div', { class: 'seg' }, [h('a', { class: 'seg-btn on', href: '#/kpi/team' }, '팀 전체')].concat(deptTabs.map((x) => h('a', { class: 'seg-btn', href: '#/kpi/' + x.charAt(2) }, x)))),
        yearBar(),
        monthBar(list, selMon, (m) => { selMon = m; paintTop(); }),
        dyn,
        h('div', { class: 'row-btns no-print' }, guest ? null : h('a', { class: 'btn ghost', href: '#/kpi/meeting' }, '미팅용 보기'), h('button', { class: 'btn ghost pc-only', type: 'button', onclick: () => UI.print() }, '인쇄')),
        closeBox.childNodes.length ? closeBox : null,
        h('h2', { class: 'block-h pc-only' }, '지표별 월 실적'),
        h('div', { class: 'table-wrap pc-only' }, h('table', { class: 'data click' },
          h('thead', null, h('tr', null, h('th', null, '지표'), h('th', null, '구분'), MONTHS.map((x) => h('th', { class: 'num' }, x + '월', closedSet.has(ymOf(x)) ? h('span', { class: 'closed' }, '마감') : '')))),
          h('tbody', null, rows))),
        h('h2', { class: 'block-h m-only' }, '지표별 월 실적'),
        h('div', { class: 'm-only' }, chips, mlist));
      paintTop();
    };
    app.replaceChildren(UI.hero('팀 전체 현황', viewYear() + '년 ScoreCard'), h('section', { class: 'section' }, body));
    load(alive, draw, body);
  });

  /* ---------- 미팅용 보기 ---------- */
  /* 목록의 한 건을 누르면 뜨는 상세 팝업. 목록을 받을 때 함께 온 값으로 그리므로 서버를 다시 부르지 않는다. */
  const MEET_FIELDS = [['process', '공정(작업장)'], ['category', '분류'], ['kind', '구분'], ['item', '항목'], ['partNo', '품번'], ['vendor', '업체명'], ['product', '품목'],
    ['finder', '발굴자'], ['proposer', '제안자'], ['period', '활동기간'], ['owner', '담당자'], ['targetDate', '개선목표일'], ['doneDate', '완료일'], ['progress', '현황'],
    ['judge', '직장 판정'], ['effect', '기대효과'], ['qual', '정성적 효과'], ['quant', '정량적 효과'], ['amount', '효과금액(백만원)'], ['note', '비고']];
  function meetingDetail(it) {
    const d = it.detail;
    const name = (METRICS.find((m) => m.code === it.code) || {}).name;
    const facts = [['일자', it.date], ['직', it.dept], ['작성자', it.author], ['상태', it.status]]
      .concat(MEET_FIELDS.map(([k, label]) => [label, d[k]])).filter((x) => x[1]);
    /* 사진은 크게 보여 주고(누르면 더 크게), 사진이 아닌 파일은 내려받기 단추로 보여 준다. */
    const part = (title, text, tokens, hidden) => h('section', { class: 'meet-part' }, h('h3', null, title),
      h('p', { class: 'pre' }, text || '-'),
      tokens.some((x) => !UI.isFileToken(x)) ? h('div', { class: 'meet-pics' }, tokens.filter((x) => !UI.isFileToken(x)).map((x) => Photos.img(x, 1000, { onclick: () => UI.photoBox(x) }))) : null,
      tokens.some(UI.isFileToken) ? h('div', { class: 'file-list' }, tokens.filter(UI.isFileToken).map((x) => UI.fileChip(x))) : null,
      it.privatePhoto && hidden ? h('p', { class: 'sub' }, '사진 ' + hidden + '장은 비공개로 보관해 여기에 표시하지 않습니다.') : null);
    const title = it.code + (name ? ' ' + name : '');
    const x = h('button', { class: 'vmodal-x', type: 'button', 'aria-label': '닫기', onclick: () => close() }, '×');
    const box = h('div', { class: 'lic-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title + ' 상세', onclick: (e) => { if (e.target === box) close(); } },
      h('div', { class: 'lic-modal-box meet-box' },
        h('div', { class: 'lic-modal-head' }, h('h2', null, title), x),
        h('dl', { class: 'meet-facts' }, facts.map(([k, val]) => h('div', null, h('dt', null, k), h('dd', null, val)))),
        h('div', { class: 'meet-cols' }, part('문제', d.issue, it.issuePhotos, it.issueCount), part('대책', d.counter, it.counterPhotos, it.counterCount)),
        it.comment ? h('p', { class: 'pre sub' }, '코멘트: ' + it.comment) : null,
        it.reason ? h('p', { class: 'sub' }, '제외 사유: ' + it.reason) : null));
    const from = document.activeElement;
    const onKey = (e) => { if (e.key !== 'Escape') return; const big = document.querySelector('.lightbox'); if (big) big.remove(); else close(); };
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close); document.body.classList.remove('no-scroll'); if (from && from.isConnected) from.focus(); };
    document.addEventListener('keydown', onKey);
    window.addEventListener('hashchange', close);
    document.body.classList.add('no-scroll');
    document.body.append(box);
    x.focus();
  }
  const meetOpen = (it) => ({ class: 'meet-row', tabindex: '0', title: '눌러서 상세 보기', onclick: () => meetingDetail(it),
    onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); meetingDetail(it); } } });

  Router.add('/kpi/meeting', (params, app, alive) => {
    if (!UI.has('KPI_VIEW_ALL')) { app.replaceChildren(UI.placeholder('권한이 없습니다')); return; }
    const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const today = new Date();
    const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    const range = h('select', { 'aria-label': '기간' }, ['이번 주', '이번 달', '직접 지정'].map((x) => h('option', { value: x, selected: x === '이번 달' }, x)));
    const from = h('input', { type: 'date', value: iso(new Date(today.getFullYear(), today.getMonth(), 1)), 'aria-label': '시작일' });
    const to = h('input', { type: 'date', value: iso(today), 'aria-label': '종료일' });
    const code = h('select', { 'aria-label': '지표' }, h('option', { value: '' }, '전체 지표'), LISTED.map((c) => h('option', { value: c }, c)));
    const dept = h('select', { 'aria-label': '직' }, h('option', { value: '' }, '전체 직'), DEPTS.map((d) => h('option', { value: d }, d)));
    const box = h('div', null, UI.skeleton(4));
    const load2 = () => {
      if (range.value === '이번 주') { from.value = iso(monday); to.value = iso(today); }
      if (range.value === '이번 달') { from.value = iso(new Date(today.getFullYear(), today.getMonth(), 1)); to.value = iso(today); }
      Api.call('kpiList', { year: from.value.slice(0, 4), from: from.value, to: to.value, code: code.value, dept: dept.value }).then((d) => {
        if (!alive()) return;
        if (!d.items.length) { box.replaceChildren(UI.empty('내역이 없습니다.', 'data')); return; }
        box.replaceChildren(h('div', { class: 'table-wrap pc-only' }, h('table', { class: 'data' },
          h('thead', null, h('tr', null, ['일자', '직', '지표', '작성자', '문제', '대책', '담당', '현황', '상태'].map((x) => h('th', null, x)))),
          h('tbody', null, d.items.map((it) => h('tr', meetOpen(it), [it.date, it.dept, it.code, it.author, it.detail.issue, it.detail.counter, it.detail.owner, it.detail.progress, it.status].map((v2) => h('td', { class: 'pre' }, v2 || ''))))))),
          h('div', { class: 'm-only' }, d.items.map((it) => h('article', Object.assign(meetOpen(it), { class: 'item meet-row' }),
            h('p', { class: 'sub' }, it.date + ' · ' + it.dept + ' · ' + it.code + ' · ' + it.author + ' ', h('span', { class: 'tag' }, it.status)),
            h('p', { class: 'pre' }, it.detail.issue),
            it.detail.counter && h('p', { class: 'pre sub' }, '대책: ' + it.detail.counter),
            (it.detail.owner || it.detail.progress) && h('p', { class: 'sub' }, [it.detail.owner && '담당 ' + it.detail.owner, it.detail.progress].filter(Boolean).join(' · '))))));
      }, (e) => { if (alive()) box.replaceChildren(UI.error(e.message, load2)); });
    };
    [range, from, to, code, dept].forEach((c) => { c.onchange = load2; });
    app.replaceChildren(UI.hero('미팅용 보기'), h('section', { class: 'section print-page' }, h('div', { class: 'wrap wide' },
      h('a', { class: 'back no-print', href: '#/kpi/team' }, '팀 전체 현황'),
      h('div', { class: 'toolbar no-print wrap-row' }, range, from, to, code, dept, h('button', { class: 'btn ghost pc-only', type: 'button', onclick: () => UI.print() }, '인쇄')), box)));
    load2();
  });

  return { DEPTS, MONTHS };
})();
