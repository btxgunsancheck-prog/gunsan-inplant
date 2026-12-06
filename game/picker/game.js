/* INPLANT PICKER - 사내물류 피킹 게임
 * 그림은 모두 코드로 그린 도형이다. 외부 그림 파일은 쓰지 않는다.
 * 홈페이지 로그인 정보(같은 사이트 저장소의 토큰)로 기록을 서버에 남기고, 타임어택 점수로 월간 순위를 매긴다(2026-12-06).
 * 외부 열람·기타부서(GUEST)와 열람 전용(VIEW_EXEC) 계정은 게임만 하고 기록은 남기지 않는다.
 */
'use strict';
(function () {
  // ===== 기본 값 =====
  const W = 540, H = 960;                       // 논리 화면 크기 (9:16)
  const Z = (window.devicePixelRatio || 1) >= 1.5 ? 2 : 1; // 고해상도 화면이면 2배로 그림
  const FONT = "'Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
  const C = {
    bg: 0x0b1f3a, navy: 0x12305a, navy2: 0x1d3f73, blue: 0x2f6fdf, blueL: 0x6fa3ff,
    sky: 0xe8f0fb, white: 0xffffff, floor: 0xdde5ef, floorLine: 0xcbd6e4,
    rack: 0x1b3a66, box: 0xc9a46a, boxDark: 0xa58350, yellow: 0xf2c94c,
    green: 0x1f9d63, red: 0xe0464e, orange: 0xf2994a, gray: 0x8a9bb3, ink: 0x14284a
  };
  const HEX = (n) => '#' + n.toString(16).padStart(6, '0');

  const TILE = 36, COLS = 15, ROWS = 16, MAP_Y = 250;
  const SPEED = 150;          // 작업자 걷는 속도 (화면 점/초). 한 칸 = 1m
  const TA_TIME = 90;         // 타임어택 시간(초)
  const PTS = { correct: 50, mispick: 40, missing: 80, timePerSec: 5, routeMax: 150 };

  // ===== 홈페이지 로그인 =====
  const HOME = '../../';
  const RANK_URL = HOME + '#/game';
  const hasStore = typeof Store !== 'undefined' && typeof Api !== 'undefined';
  /* api.js가 로그인 만료 때 부른다. 게임 화면에는 홈페이지 앱이 없으므로 저장소를 비우고 홈으로 보낸다. */
  if (!window.App) window.App = { expired() { try { Store.clearAll(); } catch (e) { /* 무시 */ } location.href = HOME; } };
  const ME = (() => {
    if (!hasStore) return null;
    try { const i = Store.get('init'); return Store.get('token') && i && i.user ? i.user : null; } catch (e) { return null; }
  })();
  const perms = (ME && ME.perms) || [];
  const RANKED = !!ME && perms.indexOf('GUEST') < 0 && perms.indexOf('VIEW_EXEC') < 0; // 기록·순위에 들어가는 계정
  const CAN_SEE_RANK = !!ME && perms.indexOf('GUEST') < 0;                            // 순위 화면을 볼 수 있는 계정
  const deptName = (d) => ({ '팀': '사내물류팀', '사업부': '군산사업부' })[d] || d || '';
  const BEST_KEY = 'inplantPicker.best.v1' + (ME ? '.' + ME.empNo : '');
  const DOCK = { c0: 3, c1: 11, r0: 13, r1: 15 };
  const START = { c: 7, r: 14 };
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const MODE_NAME = { basic: '기본 모드', ta: '타임어택 90초' };

  // ===== 창고 격자 =====
  const idx = (c, r) => c + r * COLS;
  const WALK = new Uint8Array(COLS * ROWS).fill(1);
  const RACK_AT = new Int8Array(COLS * ROWS).fill(-1);
  const RACKS = [];
  const LETTERS = 'ABCDEFGH';
  const DEFS = [
    ['bolt', '육각볼트', 'M8', 'M12'],
    ['nut', '너트', 'M8', 'M12'],
    ['washer', '와셔', '10mm', '16mm'],
    ['bearing', '베어링', '6201', '6305'],
    ['gear', '기어', '20T', '36T'],
    ['spring', '스프링', 'S형', 'L형'],
    ['filter', '오일필터', 'A타입', 'B타입'],
    ['hose', '유압호스', '1m', '2m']
  ];
  (function buildGrid() {
    let k = 0;
    for (const span of [[1, 5], [9, 13]]) {
      for (const row of [2, 5, 8, 11]) {
        const rk = { i: k, id: LETTERS[k], row, c0: span[0], c1: span[1], products: [], access: [] };
        for (let c = span[0]; c <= span[1]; c++) { WALK[idx(c, row)] = 0; RACK_AT[idx(c, row)] = k; }
        RACKS.push(rk); k++;
      }
    }
    for (let r = 13; r <= 15; r++) for (const c of [0, 1, 13, 14]) WALK[idx(c, r)] = 0; // 팔레트 적치 구역
    RACKS.forEach((rk) => {
      const set = new Set();
      for (let c = rk.c0; c <= rk.c1; c++) {
        for (const [dc, dr] of DIRS) {
          const nc = c + dc, nr = rk.row + dr;
          if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
          if (WALK[idx(nc, nr)]) set.add(idx(nc, nr));
        }
      }
      rk.access = [...set];
    });
  })();
  const DOCK_IDX = [];
  for (let r = DOCK.r0; r <= DOCK.r1; r++) for (let c = DOCK.c0; c <= DOCK.c1; c++) if (WALK[idx(c, r)]) DOCK_IDX.push(idx(c, r));

  const PRODUCTS = [];
  RACKS.forEach((rk, i) => {
    const d = DEFS[i];
    [1, 2].forEach((v) => {
      const p = { id: d[0] + v, shape: d[0], name: d[1], code: d[1 + v], variant: v, rack: rk, loc: rk.id + '-' + v };
      PRODUCTS.push(p); rk.products.push(p);
    });
  });
  const variantColor = (v) => (v === 1 ? C.blue : C.orange);

  // ===== 길찾기 =====
  function bfs(sources) {
    const dist = new Int16Array(COLS * ROWS).fill(-1);
    const prev = new Int16Array(COLS * ROWS).fill(-1);
    const q = [];
    for (const s of sources) if (dist[s] < 0) { dist[s] = 0; q.push(s); }
    for (let h = 0; h < q.length; h++) {
      const cur = q[h], c = cur % COLS, r = (cur / COLS) | 0;
      for (const [dc, dr] of DIRS) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
        const ni = idx(nc, nr);
        if (!WALK[ni] || dist[ni] >= 0) continue;
        dist[ni] = dist[cur] + 1; prev[ni] = cur; q.push(ni);
      }
    }
    return { dist, prev };
  }
  function minOver(list, dist) {
    let m = Infinity;
    for (const i of list) if (dist[i] >= 0 && dist[i] < m) m = dist[i];
    return m;
  }
  function findPath(from, targets) {
    const { dist, prev } = bfs([from]);
    let best = -1, bd = Infinity;
    for (const t of targets) if (dist[t] >= 0 && dist[t] < bd) { bd = dist[t]; best = t; }
    if (best < 0) return null;
    const path = [];
    for (let cur = best; cur !== from; cur = prev[cur]) path.unshift(cur);
    return path;
  }
  // 출발점 → 필요한 선반들 → 출하장까지 가장 짧은 거리(칸 수)
  function optimalRoute(startIdx, racks) {
    if (!racks.length) return 0;
    const ds = bfs([startIdx]).dist;
    const multi = racks.map((rk) => bfs(rk.access).dist);
    const n = racks.length;
    let best = Infinity;
    const used = [], order = [];
    (function perm() {
      if (order.length === n) {
        let d = minOver(racks[order[0]].access, ds);
        for (let i = 1; i < n; i++) d += minOver(racks[order[i]].access, multi[order[i - 1]]);
        d += minOver(DOCK_IDX, multi[order[n - 1]]);
        if (d < best) best = d;
        return;
      }
      for (let i = 0; i < n; i++) if (!used[i]) { used[i] = true; order.push(i); perm(); order.pop(); used[i] = false; }
    })();
    return best;
  }

  // ===== 최고점수 저장 =====
  function loadBest() {
    try { return Object.assign({ basic: 0, ta: 0 }, JSON.parse(localStorage.getItem(BEST_KEY) || '{}')); }
    catch (e) { return { basic: 0, ta: 0 }; }
  }
  function saveBest(b) { try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch (e) { /* 저장 불가 환경 */ } }

  // ===== 공용 도우미 =====
  const fmtNum = (n) => Math.round(n).toLocaleString('ko-KR');
  function fmtTime(s) {
    s = Math.max(0, Math.floor(s));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function setupCam(scene) {
    const cam = scene.cameras.main;
    cam.setZoom(Z);
    cam.centerOn(W / 2, H / 2);
    cam.setBackgroundColor(HEX(C.bg));
  }
  function txt(scene, x, y, str, size, color, extra) {
    return scene.add.text(x, y, str, Object.assign({
      fontFamily: FONT, fontSize: size + 'px', color: color || '#ffffff', resolution: Z
    }, extra || {}));
  }
  function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* 무시 */ } }

  // 큰 터치 버튼: 컨테이너 안에 배경, 글자, 누르는 영역을 둔다
  function makeButton(scene, x, y, w, h, label, opts, onClick) {
    opts = opts || {};
    const c = scene.add.container(x, y);
    const g = scene.add.graphics();
    const r = opts.radius != null ? opts.radius : 14;
    c.fill = opts.fill != null ? opts.fill : C.blue;
    c.disabled = false;
    const t = txt(scene, 0, 0, label, opts.size || 24, opts.color || '#ffffff', { fontStyle: 'bold', align: 'center' }).setOrigin(0.5);
    if (opts.lineSpacing) t.setLineSpacing(opts.lineSpacing);
    const draw = (pressed) => {
      g.clear();
      g.fillStyle(0x000000, 0.22);
      g.fillRoundedRect(-w / 2, -h / 2 + 5, w, h, r);
      g.fillStyle(c.disabled ? 0x7d8ba1 : c.fill, 1);
      g.fillRoundedRect(-w / 2, -h / 2 + (pressed ? 4 : 0), w, h, r);
      if (opts.stroke) { g.lineStyle(2, opts.stroke, 1); g.strokeRoundedRect(-w / 2, -h / 2 + (pressed ? 4 : 0), w, h, r); }
      t.y = pressed ? 4 : 0;
      t.setAlpha(c.disabled ? 0.75 : 1);
    };
    const z = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
    c.add([g, t, z]);
    z.on('pointerdown', () => { if (c.disabled) return; c.pressed = true; draw(true); });
    z.on('pointerout', () => { c.pressed = false; draw(false); });
    z.on('pointerup', () => {
      const was = c.pressed; c.pressed = false; draw(false);
      if (was && !c.disabled && onClick) onClick();
    });
    c.setDisabled = (d) => { c.disabled = d; draw(false); return c; };
    c.setFill = (f) => { c.fill = f; draw(false); return c; };
    c.setLabel = (s) => { t.setText(s); return c; };
    c.labelText = t;
    draw(false);
    return c;
  }

  // ===== 그림 만들기 (상품 아이콘, 작업자) =====
  function drawIcon(g, shape, v, S) {
    const s = S / 100, k = v === 1 ? 0.8 : 1.0;
    const P = (x, y) => ({ x: (50 + (x - 50) * k) * s, y: (50 + (y - 50) * k) * s });
    const R = (r) => r * k * s;
    const steel = 0xaab9cd, steelD = 0x4f607b, steelL = 0xdce5f1, hole = 0xeef3fa;
    const tag = variantColor(v);
    const rectPP = (x1, y1, x2, y2, fill) => {
      const a = P(x1, y1), b = P(x2, y2);
      g.fillStyle(fill, 1); g.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
      g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    };
    const circ = (x, y, r, fill, stroke) => {
      const a = P(x, y);
      if (fill != null) { g.fillStyle(fill, 1); g.fillCircle(a.x, a.y, R(r)); }
      if (stroke) g.strokeCircle(a.x, a.y, R(r));
    };
    g.lineStyle(Math.max(2, R(2.6)), steelD, 1);
    switch (shape) {
      case 'bolt': {
        rectPP(14, 28, 36, 72, steel);
        const l1 = P(14, 42), l2 = P(36, 42), l3 = P(14, 58), l4 = P(36, 58);
        g.lineBetween(l1.x, l1.y, l2.x, l2.y); g.lineBetween(l3.x, l3.y, l4.x, l4.y);
        rectPP(36, 40, 88, 60, steelL);
        for (let x = 42; x < 86; x += 6) { const a = P(x, 40), b = P(x + 3, 60); g.lineBetween(a.x, a.y, b.x, b.y); }
        break;
      }
      case 'nut': {
        const pts = [];
        for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; pts.push(P(50 + Math.cos(a) * 38, 50 + Math.sin(a) * 38)); }
        g.fillStyle(steel, 1); g.fillPoints(pts, true); g.strokePoints(pts, true);
        g.lineStyle(Math.max(2, R(2)), steelL, 1); circ(50, 50, 27, null, true);
        g.lineStyle(Math.max(2, R(2.6)), steelD, 1); circ(50, 50, 14, hole, true);
        break;
      }
      case 'washer': {
        circ(50, 50, 36, steel, true);
        g.lineStyle(Math.max(2, R(2)), steelL, 1); circ(50, 50, 28, null, true);
        g.lineStyle(Math.max(2, R(2.6)), steelD, 1); circ(50, 50, 17, hole, true);
        break;
      }
      case 'bearing': {
        circ(50, 50, 40, steel, true);
        circ(50, 50, 31, 0x34445e, false);
        for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; circ(50 + Math.cos(a) * 24, 50 + Math.sin(a) * 24, 5.5, steelL, false); }
        circ(50, 50, 17, steel, true);
        circ(50, 50, 10, hole, true);
        break;
      }
      case 'gear': {
        const n = v === 1 ? 9 : 14, ro = 40, ri = 32, pts = [];
        for (let i = 0; i < n; i++) {
          const a0 = i / n * Math.PI * 2, st = Math.PI * 2 / n;
          [[ri, 0], [ro, 0.18], [ro, 0.48], [ri, 0.66]].forEach(([rr, f]) => pts.push(P(50 + Math.cos(a0 + st * f) * rr, 50 + Math.sin(a0 + st * f) * rr)));
        }
        g.fillStyle(steel, 1); g.fillPoints(pts, true); g.strokePoints(pts, true);
        g.lineStyle(Math.max(2, R(2)), steelL, 1); circ(50, 50, 22, null, true);
        g.lineStyle(Math.max(2, R(2.6)), steelD, 1); circ(50, 50, 10, hole, true);
        break;
      }
      case 'spring': {
        const n = v === 1 ? 7 : 11, pts = [];
        for (let i = 0; i <= n; i++) pts.push(P(16 + i * (68 / n), i % 2 ? 26 : 74));
        g.lineStyle(R(7), steelD, 1); g.strokePoints(pts, false);
        g.lineStyle(R(3.5), steelL, 1); g.strokePoints(pts, false);
        g.lineStyle(R(7), steelD, 1);
        const a = P(8, 74), b = P(16, 74), c2 = P(84, n % 2 ? 26 : 74), d = P(92, n % 2 ? 26 : 74);
        g.lineBetween(a.x, a.y, b.x, b.y); g.lineBetween(c2.x, c2.y, d.x, d.y);
        break;
      }
      case 'filter': {
        const a = P(28, 22), b = P(72, 86);
        g.fillStyle(tag, 1); g.fillRoundedRect(a.x, a.y, b.x - a.x, b.y - a.y, R(7)); g.strokeRoundedRect(a.x, a.y, b.x - a.x, b.y - a.y, R(7));
        rectPP(32, 12, 68, 24, steel);
        rectPP(28, 46, 72, 60, 0xffffff);
        g.lineStyle(Math.max(2, R(2)), 0xffffff, 0.5);
        for (let x = 36; x <= 64; x += 7) { const p1 = P(x, 64), p2 = P(x, 82); g.lineBetween(p1.x, p1.y, p2.x, p2.y); }
        break;
      }
      case 'hose': {
        const cc = P(50, 52), r = R(27), a0 = Math.PI * 0.3, a1 = Math.PI * 1.95;
        g.lineStyle(R(13), 0x2b3645, 1); g.beginPath(); g.arc(cc.x, cc.y, r, a0, a1, false); g.strokePath();
        g.lineStyle(R(3.5), tag, 1); g.beginPath(); g.arc(cc.x, cc.y, r, a0, a1, false); g.strokePath();
        g.lineStyle(Math.max(2, R(2.6)), steelD, 1);
        [a0, a1].forEach((a) => {
          const x = cc.x + Math.cos(a) * r, y = cc.y + Math.sin(a) * r, q = R(9);
          g.fillStyle(0xd4a72c, 1); g.fillRect(x - q, y - q, q * 2, q * 2); g.strokeRect(x - q, y - q, q * 2, q * 2);
        });
        break;
      }
    }
    // 구분 표시(파랑=1번, 주황=2번)
    g.fillStyle(tag, 1); g.fillCircle(S * 0.85, S * 0.15, S * 0.1);
    g.lineStyle(S * 0.025, 0xffffff, 1); g.strokeCircle(S * 0.85, S * 0.15, S * 0.1);
  }

  function drawWorker(g) {
    // 위에서 내려다본 작업자. 오른쪽(+x)을 바라본다. 80x80
    g.fillStyle(0x000000, 0.2); g.fillEllipse(40, 44, 52, 58);
    g.fillStyle(0x1f5fcf, 1); g.fillRoundedRect(54, 18, 22, 44, 5);       // 피킹 바구니
    g.fillStyle(0x8fb8ff, 1); g.fillRoundedRect(58, 22, 14, 36, 3);
    g.fillStyle(0x1d3f73, 1); g.fillRoundedRect(38, 18, 20, 9, 4); g.fillRoundedRect(38, 53, 20, 9, 4); // 팔
    g.fillStyle(0xf2994a, 1); g.fillEllipse(36, 40, 30, 52);              // 안전 조끼
    g.fillStyle(0xf7f1d6, 1); g.fillRect(27, 16, 5, 48);                  // 반사띠
    g.fillStyle(0xffffff, 1); g.fillCircle(39, 40, 12);                   // 안전모
    g.lineStyle(2, 0x9fb0c8, 1); g.strokeCircle(39, 40, 12);
    g.fillStyle(0x2f6fdf, 1); g.fillRect(28, 38, 22, 4);
    g.fillStyle(0xdfe7f2, 1); g.fillEllipse(51, 40, 7, 18);              // 모자 챙
  }

  // ===== 시작 준비 장면 =====
  class Boot extends Phaser.Scene {
    constructor() { super('Boot'); }
    create() {
      const S = 224;
      PRODUCTS.forEach((p) => {
        const g = this.make.graphics({ x: 0, y: 0, add: false });
        drawIcon(g, p.shape, p.variant, S);
        g.generateTexture('ico_' + p.id, S, S);
        g.destroy();
      });
      const w = this.make.graphics({ x: 0, y: 0, add: false });
      drawWorker(w); w.generateTexture('worker', 80, 80); w.destroy();
      this.scene.start('Menu');
    }
  }

  // ===== 처음 화면 =====
  class Menu extends Phaser.Scene {
    constructor() { super('Menu'); }
    create() {
      setupCam(this);
      const best = loadBest();
      const g = this.add.graphics();
      // 바탕 줄무늬
      g.fillStyle(C.navy, 0.5);
      for (let y = 0; y < H; y += 48) g.fillRect(0, y, W, 2);

      this.alive = true;
      this.events.once('shutdown', () => { this.alive = false; });
      // 위쪽: 홈페이지로 가기, 로그인한 사람
      makeButton(this, 70, 36, 116, 46, '◀ 홈페이지', { fill: C.navy2, size: 16, radius: 12 }, () => { location.href = HOME; });
      txt(this, W - 24, 36, ME ? ME.name + ' (' + deptName(ME.dept) + ')' : '로그인 필요', 17, ME ? '#ffffff' : HEX(C.orange), { fontStyle: 'bold' }).setOrigin(1, 0.5);

      txt(this, W / 2, 92, '사내물류 피킹 게임', 20, HEX(C.blueL), { fontStyle: 'bold' }).setOrigin(0.5);
      txt(this, W / 2, 146, 'INPLANT', 56, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5);
      txt(this, W / 2, 202, 'PICKER', 56, HEX(C.blueL), { fontStyle: 'bold' }).setOrigin(0.5);

      // 작은 창고 그림
      const iy = 250;
      g.fillStyle(C.floor, 1); g.fillRoundedRect(30, iy, 480, 120, 16);
      [iy + 14, iy + 78].forEach((ry) => {
        g.fillStyle(C.rack, 1); g.fillRoundedRect(50, ry, 440, 28, 4);
        for (let x = 56; x < 484; x += 36) { g.fillStyle(C.box, 1); g.fillRect(x, ry + 4, 30, 20); g.fillStyle(C.boxDark, 1); g.fillRect(x + 13, ry + 4, 4, 20); }
      });
      g.lineStyle(3, C.yellow, 1);
      for (let x = 50; x < 490; x += 30) g.lineBetween(x, iy + 60, x + 14, iy + 60);
      const wk = this.add.image(80, iy + 60, 'worker').setDisplaySize(46, 46);
      this.tweens.add({
        targets: wk, x: 460, duration: 2600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
        onYoyo: () => { wk.rotation = Math.PI; }, onRepeat: () => { wk.rotation = 0; }
      });

      // 로그인하지 않았으면 게임 대신 로그인 안내
      if (!ME) {
        g.fillStyle(C.navy, 1); g.fillRoundedRect(30, 410, 480, 300, 18);
        txt(this, W / 2, 490, '홈페이지에 로그인한 직원만\n이용할 수 있습니다', 26, '#ffffff', { fontStyle: 'bold', align: 'center', lineSpacing: 10 }).setOrigin(0.5);
        txt(this, W / 2, 566, '로그인한 뒤 메뉴의 [피킹 게임]에서 다시 들어오세요', 17, '#dbe7ff', { align: 'center' }).setOrigin(0.5);
        makeButton(this, W / 2, 640, 420, 84, '홈페이지에서 로그인', { size: 26, radius: 16 }, () => { location.href = HOME; });
        return;
      }

      const bestText = {};
      const card = (y, mode, title, desc) => {
        const b = makeButton(this, W / 2, y, 480, 120, '', { fill: mode === 'basic' ? C.blue : C.navy2, radius: 18, stroke: mode === 'basic' ? null : C.blueL }, () => this.scene.start('Play', { mode }));
        b.add(txt(this, -214, -22, title, 30, '#ffffff', { fontStyle: 'bold' }).setOrigin(0, 0.5));
        b.add(txt(this, -214, 20, desc, 18, '#dbe7ff').setOrigin(0, 0.5));
        bestText[mode] = txt(this, 214, -22, '최고 ' + fmtNum(best[mode]) + '점', 18, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(1, 0.5);
        b.add(bestText[mode]);
        b.add(txt(this, 214, 20, '시작 ▶', 20, '#ffffff', { fontStyle: 'bold' }).setOrigin(1, 0.5));
        return b;
      };
      card(446, 'basic', '기본 모드', '주문 1건, 연습용');
      card(580, 'ta', '타임어택', '90초 · 월간 순위에 들어감');

      // 월간 순위 보기와 내 순위
      let rankSub = null;
      if (CAN_SEE_RANK) {
        const rb = makeButton(this, W / 2, 692, 480, 80, '', { fill: 0x163a6b, radius: 16, stroke: C.yellow }, () => { location.href = RANK_URL; });
        rb.add(txt(this, -214, -14, '월간 순위 · 시상대 보기', 22, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(0, 0.5));
        rankSub = txt(this, -214, 18, RANKED ? '이번 달 내 순위를 불러오는 중' : '열람 전용 계정은 순위에 들어가지 않습니다', 16, '#dbe7ff').setOrigin(0, 0.5);
        rb.add(rankSub);
        rb.add(txt(this, 214, 0, '▶', 22, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(1, 0.5));
      } else {
        txt(this, W / 2, 692, '이 계정은 게임만 할 수 있고\n월간 순위에는 들어가지 않습니다', 18, '#dbe7ff', { align: 'center', lineSpacing: 6 }).setOrigin(0.5);
      }

      // 하는 법
      g.fillStyle(C.navy, 1); g.fillRoundedRect(30, 752, 480, 178, 16);
      txt(this, 54, 770, '하는 법', 19, HEX(C.yellow), { fontStyle: 'bold' });
      txt(this, 54, 800, [
        '1. 위쪽 주문서에서 상품과 위치(예: A-1)를 확인',
        '2. 선반을 누르거나 손가락으로 끌어서 이동',
        '3. 선반 창에서 맞는 상품과 수량을 골라 담기',
        '4. 다 담으면 아래 [출하하기]'
      ].join('\n'), 17, '#dbe7ff', { lineSpacing: 8 });

      // 서버 기록: 이번 달 순위와 모드별 최고점
      if (CAN_SEE_RANK) {
        Api.call('gameRank', {}).then((d) => {
          if (!this.alive) return;
          const m = d.mine || {};
          ['basic', 'ta'].forEach((k) => {
            const v = Math.max(best[k] || 0, k === 'ta' ? m.bestTa || 0 : m.bestBasic || 0);
            bestText[k].setText('최고 ' + fmtNum(v) + '점');
          });
          if (RANKED && rankSub) rankSub.setText(m.rank ? '이번 달 내 순위 ' + m.rank + '위 (' + d.total + '명 중) · ' + fmtNum(m.score) + '점' : '이번 달 타임어택 기록이 아직 없습니다');
        }, () => {
          if (this.alive && RANKED && rankSub) rankSub.setText('순위를 불러오지 못했습니다');
        });
      }
    }
  }

  // ===== 게임 장면 =====
  class Play extends Phaser.Scene {
    constructor() { super('Play'); }
    init(data) { this.mode = (data && data.mode) || 'basic'; }

    create() {
      setupCam(this);
      this.over = false; this.modal = null; this.paused = false;
      this.elapsed = 0; this.score = 0; this.distPx = 0; this.walkT = 0;
      this.stats = { correct: 0, mispick: 0, missing: 0, timeBonus: 0, routeBonus: 0, orders: 0 };
      this.path = []; this.pendingRack = null; this.shipPending = false; this.drag = null;
      this.orderNo = 0; this.orderUI = null; this.toastObj = null; this.allDoneShown = false;

      this.drawMap();
      this.marker = this.add.graphics().setDepth(3);
      this.worker = this.add.image(START.c * TILE + TILE / 2, MAP_Y + START.r * TILE + TILE / 2, 'worker')
        .setDisplaySize(46, 46).setDepth(5);
      this.worker.rotation = -Math.PI / 2;
      this.baseScale = this.worker.scaleX;

      this.buildHud();
      this.shipBtn = makeButton(this, W / 2, 893, 500, 100, '출하하기', { size: 28, lineSpacing: 4, radius: 18 }, () => this.onShip());
      this.shipBtn.setDepth(20);
      this.setupInput();
      this.newOrder();
      this.toast(this.mode === 'ta' ? '90초 시작! 주문을 최대한 많이 출하하세요' : '선반을 누르면 그 앞으로 걸어갑니다');
    }

    // --- 지도 그리기 ---
    drawMap() {
      const g = this.add.graphics().setDepth(1);
      // 위쪽 상태줄과 주문서 바탕
      g.fillStyle(C.navy, 1); g.fillRect(0, 0, W, 70);
      g.fillStyle(0x0f2a50, 1); g.fillRect(0, 70, W, 180);
      // 바닥
      g.fillStyle(C.floor, 1); g.fillRect(0, MAP_Y, W, ROWS * TILE);
      g.lineStyle(1, C.floorLine, 1);
      for (let c = 1; c < COLS; c++) g.lineBetween(c * TILE, MAP_Y, c * TILE, MAP_Y + ROWS * TILE);
      for (let r = 1; r < ROWS; r++) g.lineBetween(0, MAP_Y + r * TILE, W, MAP_Y + r * TILE);
      // 가운데 통로 안전선
      g.lineStyle(3, C.yellow, 1);
      for (let y = MAP_Y + 6; y < MAP_Y + 12.5 * TILE; y += 24) g.lineBetween(W / 2, y, W / 2, y + 12);
      // 출하장
      const dx = DOCK.c0 * TILE, dy = MAP_Y + DOCK.r0 * TILE, dw = (DOCK.c1 - DOCK.c0 + 1) * TILE, dh = (DOCK.r1 - DOCK.r0 + 1) * TILE;
      g.fillStyle(0xfff1c2, 1); g.fillRect(dx, dy, dw, dh);
      for (let x = dx, i = 0; x < dx + dw; x += 18, i++) { g.fillStyle(i % 2 ? C.ink : C.yellow, 1); g.fillRect(x, dy, 18, 7); }
      g.fillStyle(C.ink, 1);
      for (let i = 0; i < 3; i++) g.fillRect(dx + 30 + i * 112, MAP_Y + ROWS * TILE - 6, 80, 6); // 상차 도크 문
      txt(this, dx + dw / 2, dy + dh / 2 + 6, '출하장', 26, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0.5).setAlpha(0.35).setDepth(2);
      // 팔레트 적치
      [0, 13].forEach((c0) => {
        const px = c0 * TILE, py = MAP_Y + 13 * TILE;
        g.fillStyle(0xb98a52, 1); g.fillRect(px + 3, py + 3, TILE * 2 - 6, TILE * 3 - 6);
        g.fillStyle(0x94683a, 1);
        for (let y = py + 10; y < py + TILE * 3 - 6; y += 16) g.fillRect(px + 3, y, TILE * 2 - 6, 3);
        for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
          const bx = px + 6 + c * 31, by = py + 7 + r * 33;
          g.fillStyle(C.box, 1); g.fillRect(bx, by, 28, 29);
          g.fillStyle(C.boxDark, 1); g.fillRect(bx + 12, by, 4, 29);
        }
        g.fillStyle(0xffffff, 0.18); g.fillRect(px + 3, py + 3, TILE * 2 - 6, TILE * 3 - 6);
      });
      // 선반
      RACKS.forEach((rk) => {
        const x = rk.c0 * TILE, y = MAP_Y + rk.row * TILE, w = (rk.c1 - rk.c0 + 1) * TILE;
        g.fillStyle(0x000000, 0.15); g.fillRect(x + 3, y + 4, w, TILE);
        g.fillStyle(C.rack, 1); g.fillRect(x, y + 1, w, TILE - 2);
        g.fillStyle(C.blue, 1); g.fillRect(x, y + 1, w, 3); g.fillRect(x, y + TILE - 4, w, 3);
        [0, 1, 3, 4].forEach((k) => {
          const bx = x + k * TILE + 4, by = y + 6;
          g.fillStyle(C.box, 1); g.fillRect(bx, by, TILE - 8, TILE - 12);
          g.fillStyle(C.boxDark, 1); g.fillRect(bx + (TILE - 8) / 2 - 2, by, 4, TILE - 12);
          g.fillStyle(variantColor(k < 2 ? 1 : 2), 1); g.fillRect(bx + 2, by + 2, 7, 5);
        });
        txt(this, x + 2.5 * TILE, y + TILE / 2, rk.id, 22, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(0.5).setDepth(2);
      });
    }

    // --- 위쪽 상태줄 ---
    buildHud() {
      const d = 21;
      const menuBtn = makeButton(this, 44, 35, 72, 48, '메뉴', { fill: C.navy2, size: 18, radius: 12 }, () => this.askQuit());
      menuBtn.setDepth(d);
      txt(this, 98, 18, this.mode === 'ta' ? '남은 시간' : '작업 시간', 14, HEX(C.gray)).setOrigin(0, 0.5).setDepth(d);
      this.hudTime = txt(this, 98, 46, '0:00', 28, '#ffffff', { fontStyle: 'bold' }).setOrigin(0, 0.5).setDepth(d);
      txt(this, 250, 18, '점수', 14, HEX(C.gray)).setOrigin(0, 0.5).setDepth(d);
      this.hudScore = txt(this, 250, 46, '0', 28, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(0, 0.5).setDepth(d);
      txt(this, 392, 18, '이동 · 오피킹', 14, HEX(C.gray)).setOrigin(0, 0.5).setDepth(d);
      this.hudMove = txt(this, 392, 46, '0m · 0', 22, '#ffffff', { fontStyle: 'bold' }).setOrigin(0, 0.5).setDepth(d);
    }

    updateHud() {
      const ta = this.mode === 'ta';
      const t = ta ? Math.max(0, TA_TIME - this.elapsed) : this.elapsed;
      const tStr = ta ? fmtTime(Math.ceil(t)) : fmtTime(t);
      if (this.hudTime.text !== tStr) this.hudTime.setText(tStr);
      let col = '#ffffff';
      if (ta && t < 15) col = HEX(C.red);
      if (!ta && this.order && this.orderElapsed() > this.order.target) col = HEX(C.orange);
      if (this.hudTime.style.color !== col) this.hudTime.setColor(col);
      const sStr = fmtNum(this.score);
      if (this.hudScore.text !== sStr) this.hudScore.setText(sStr);
      const mStr = Math.round(this.distPx / TILE) + 'm · ' + this.stats.mispick;
      if (this.hudMove.text !== mStr) this.hudMove.setText(mStr);
    }

    // --- 조작: 누르기와 끌기 ---
    setupInput() {
      const mapZone = this.add.zone(W / 2, MAP_Y + ROWS * TILE / 2, W, ROWS * TILE).setInteractive();
      mapZone.on('pointerdown', (p) => {
        if (this.modal || this.over) return;
        this.drag = { x: p.worldX, y: p.worldY, moved: false, last: -1 };
      });
      this.input.on('pointermove', (p) => {
        const d = this.drag;
        if (!d || this.modal || this.over || !p.isDown) return;
        if (!d.moved && Math.hypot(p.worldX - d.x, p.worldY - d.y) < 14) return;
        d.moved = true;
        const t = this.tileAt(p.worldX, p.worldY);
        if (!t || t.i === d.last) return;
        d.last = t.i;
        if (WALK[t.i]) { this.pendingRack = null; this.shipPending = false; this.goTo([t.i]); }
      });
      this.input.on('pointerup', (p) => {
        const d = this.drag; this.drag = null;
        if (!d || this.modal || this.over) return;
        const t = this.tileAt(p.worldX, p.worldY);
        if (!t) return;
        if (!d.moved || RACK_AT[t.i] >= 0) this.tapTile(t);
      });
      if (this.input.keyboard) {
        const keys = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
        this.input.keyboard.on('keydown', (e) => {
          const k = keys[e.key];
          if (!k || this.modal || this.over || this.path.length) return;
          const cur = this.curTile();
          const nc = cur.c + k[0], nr = cur.r + k[1];
          if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) return;
          const t = { c: nc, r: nr, i: idx(nc, nr) };
          if (RACK_AT[t.i] >= 0) this.tapTile(t);
          else if (WALK[t.i]) { this.pendingRack = null; this.shipPending = false; this.goTo([t.i]); }
        });
      }
    }

    tileAt(x, y) {
      const c = Math.floor(x / TILE), r = Math.floor((y - MAP_Y) / TILE);
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return null;
      return { c, r, i: idx(c, r) };
    }
    curTile() { return this.tileAt(this.worker.x, this.worker.y); }

    tapTile(t) {
      this.shipPending = false;
      const ri = RACK_AT[t.i];
      if (ri >= 0) {
        const rk = RACKS[ri];
        if (this.isAdjacent(rk)) { this.pendingRack = null; this.openPick(rk); return; }
        const near = [];
        for (const [dc, dr] of DIRS) {
          const nc = t.c + dc, nr = t.r + dr;
          if (nc >= 0 && nr >= 0 && nc < COLS && nr < ROWS && WALK[idx(nc, nr)]) near.push(idx(nc, nr));
        }
        this.pendingRack = rk;
        if (!this.goTo(near.length ? near : rk.access)) this.goTo(rk.access);
        return;
      }
      if (!WALK[t.i]) return;
      this.pendingRack = null;
      this.goTo([t.i]);
    }

    isAdjacent(rk) {
      if (this.path.length) return false;
      const cur = this.curTile();
      return rk.access.indexOf(cur.i) >= 0;
    }
    atDock() {
      const t = this.curTile();
      return t.c >= DOCK.c0 && t.c <= DOCK.c1 && t.r >= DOCK.r0 && t.r <= DOCK.r1;
    }

    goTo(targets) {
      let from, pre = [];
      if (this.path.length) { from = this.path[0]; pre = [from]; }
      else {
        const cur = this.curTile(); from = cur.i;
        const cx = cur.c * TILE + TILE / 2, cy = MAP_Y + cur.r * TILE + TILE / 2;
        if (Math.hypot(this.worker.x - cx, this.worker.y - cy) > 0.5) pre = [from];
      }
      const p = findPath(from, targets);
      if (!p) return false;
      this.path = pre.concat(p);
      if (this.path.length) this.showMarker(this.path[this.path.length - 1]);
      else this.arrive();
      return true;
    }

    showMarker(i) {
      const c = i % COLS, r = (i / COLS) | 0;
      const x = c * TILE + TILE / 2, y = MAP_Y + r * TILE + TILE / 2;
      this.marker.clear();
      this.marker.lineStyle(3, C.blue, 0.9); this.marker.strokeCircle(x, y, 13);
      this.marker.fillStyle(C.blue, 0.25); this.marker.fillCircle(x, y, 13);
      this.marker.setAlpha(1);
    }

    arrive() {
      this.marker.clear();
      if (this.pendingRack) {
        const rk = this.pendingRack; this.pendingRack = null;
        if (this.isAdjacent(rk)) this.openPick(rk);
      } else if (this.shipPending) {
        this.shipPending = false;
        if (this.atDock()) this.doShip();
      }
    }

    // --- 주문서 ---
    orderElapsed() { return this.elapsed - this.order.startTime; }

    newOrder() {
      this.orderNo++;
      const n = this.mode === 'basic' ? 4 : Phaser.Math.Between(2, 3);
      const maxQ = this.mode === 'basic' ? 4 : 3;
      const picks = Phaser.Utils.Array.Shuffle(PRODUCTS.slice()).slice(0, n).sort((a, b) => (a.loc < b.loc ? -1 : 1));
      const lines = picks.map((p) => ({ p, qty: Phaser.Math.Between(1, maxQ), picked: 0 }));
      const racks = [...new Set(lines.map((l) => l.p.rack))];
      const optM = optimalRoute(this.curTile().i, racks);
      const target = Math.ceil((optM * TILE / SPEED + 6 * n + 8) / 5) * 5;
      this.order = { no: this.orderNo, lines, optM, target, startTime: this.elapsed, startDist: this.distPx };
      this.buildOrderPanel();
      this.refreshOrder();
    }

    buildOrderPanel() {
      if (this.orderUI) this.orderUI.destroy();
      const c = this.add.container(0, 0).setDepth(20);
      this.orderUI = c;
      const o = this.order;
      c.add(txt(this, 22, 92, '주문서 #' + o.no, 20, '#ffffff', { fontStyle: 'bold' }).setOrigin(0, 0.5));
      c.add(txt(this, W - 22, 92, '목표시간 ' + fmtTime(o.target), 16, HEX(C.blueL), { fontStyle: 'bold' }).setOrigin(1, 0.5));
      o.lines.forEach((l, i) => {
        const col = i % 2, row = (i / 2) | 0;
        const x0 = 16 + col * 258, y0 = 110 + row * 70, w = 250, h = 64;
        const bg = this.add.graphics();
        const icon = this.add.image(x0 + 34, y0 + h / 2, 'ico_' + l.p.id).setDisplaySize(52, 52);
        const name = txt(this, x0 + 66, y0 + 18, l.p.name + ' ' + l.p.code, 17, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0, 0.5);
        const loc = txt(this, x0 + 66, y0 + 45, '위치 ' + l.p.loc, 15, HEX(C.blue), { fontStyle: 'bold' }).setOrigin(0, 0.5);
        const qty = txt(this, x0 + w - 12, y0 + 45, '', 20, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(1, 0.5);
        c.add([bg, icon, name, loc, qty]);
        l.ui = { bg, qty, x0, y0, w, h };
      });
    }

    refreshOrder() {
      let picked = 0, total = 0;
      this.order.lines.forEach((l) => {
        picked += l.picked; total += l.qty;
        const u = l.ui, done = l.picked >= l.qty;
        u.bg.clear();
        u.bg.fillStyle(done ? 0xd9f3e6 : 0xf4f7fc, 1);
        u.bg.fillRoundedRect(u.x0, u.y0, u.w, u.h, 12);
        if (done) { u.bg.lineStyle(3, C.green, 1); u.bg.strokeRoundedRect(u.x0, u.y0, u.w, u.h, 12); }
        u.qty.setText(done ? '완료 ' + l.qty + '개' : l.picked + ' / ' + l.qty + '개');
        u.qty.setColor(done ? HEX(C.green) : HEX(C.ink));
      });
      const all = picked >= total;
      this.shipBtn.setLabel(all ? '출하하기  (다 담음)' : '출하하기  ' + picked + ' / ' + total + '개');
      this.shipBtn.setFill(all ? C.green : C.blue);
      if (all && !this.allDoneShown) { this.allDoneShown = true; this.toast('다 담았습니다. [출하하기]를 누르세요'); }
      if (!all) this.allDoneShown = false;
    }

    flashLine(l) {
      const u = l.ui;
      const f = this.add.graphics().setDepth(22);
      f.fillStyle(0xffffff, 0.8); f.fillRoundedRect(u.x0, u.y0, u.w, u.h, 12);
      this.tweens.add({ targets: f, alpha: 0, duration: 450, onComplete: () => f.destroy() });
    }

    // --- 창(모달) 공통 ---
    openModalBase(dimTop) {
      const m = this.add.container(0, 0).setDepth(100);
      const blocker = this.add.zone(W / 2, H / 2, W, H).setInteractive();
      const dim = this.add.rectangle(W / 2, (dimTop + H) / 2, W, H - dimTop, 0x061326, 0.6);
      m.add([blocker, dim]);
      m.blocker = blocker;
      this.modal = m;
      this.drag = null;
      return m;
    }
    closeModal() {
      if (this.modal) { this.modal.destroy(); this.modal = null; }
    }

    confirmBox(msg, okLabel, cancelLabel, onOk, onCancel) {
      if (this.modal) return;
      const m = this.openModalBase(0);
      const g = this.add.graphics();
      g.fillStyle(0xffffff, 1); g.fillRoundedRect(40, 360, 460, 270, 20);
      m.add(g);
      m.add(this.add.zone(W / 2, 495, 460, 270).setInteractive());
      m.add(txt(this, W / 2, 445, msg, 20, HEX(C.ink), { align: 'center', lineSpacing: 8, wordWrap: { width: 410, useAdvancedWrap: true } }).setOrigin(0.5));
      m.add(makeButton(this, 160, 570, 200, 76, cancelLabel, { fill: C.navy2, size: 22 }, () => { this.closeModal(); if (onCancel) onCancel(); }));
      m.add(makeButton(this, 380, 570, 200, 76, okLabel, { fill: C.blue, size: 22 }, () => { this.closeModal(); onOk(); }));
    }

    askQuit() {
      if (this.over || this.modal) return;
      this.paused = true;
      this.confirmBox('게임을 그만두고\n처음 화면으로 갈까요?\n(이번 점수는 저장되지 않습니다)', '그만두기', '계속하기',
        () => { this.over = true; this.scene.start('Menu'); },
        () => { this.paused = false; });
    }

    // --- 선반 창: 상품과 수량 고르기 ---
    openPick(rk) {
      if (this.modal || this.over) return;
      const m = this.openModalBase(MAP_Y - 2);
      const py = 262, ph = 556;
      const g = this.add.graphics();
      g.fillStyle(0x000000, 0.25); g.fillRoundedRect(24, py + 6, 496, ph, 20);
      g.fillStyle(0xffffff, 1); g.fillRoundedRect(20, py, 500, ph, 20);
      g.fillStyle(C.navy, 1); g.fillRoundedRect(20, py, 500, 64, { tl: 20, tr: 20, bl: 0, br: 0 });
      m.add(g);
      m.add(this.add.zone(W / 2, py + ph / 2, 500, ph).setInteractive());
      m.add(txt(this, 44, py + 32, rk.id + ' 선반', 26, '#ffffff', { fontStyle: 'bold' }).setOrigin(0, 0.5));
      m.add(makeButton(this, 458, py + 32, 92, 46, '닫기', { fill: C.navy2, size: 18, radius: 12 }, () => this.closeModal()));
      m.add(txt(this, W / 2, py + 92, '상품을 고르고 수량을 정한 뒤 [담기]', 17, HEX(C.gray)).setOrigin(0.5));

      const st = { sel: -1, qty: 1 };
      const cards = rk.products.map((p, i) => {
        const cx = 147 + i * 246, cy = py + 222, w = 226, h = 200;
        const cg = this.add.graphics();
        const draw = (on) => {
          cg.clear();
          cg.fillStyle(on ? 0xe3eeff : 0xf3f6fb, 1); cg.fillRoundedRect(cx - w / 2, cy - h / 2, w, h, 16);
          cg.lineStyle(on ? 5 : 2, on ? C.blue : 0xd3dce8, 1); cg.strokeRoundedRect(cx - w / 2, cy - h / 2, w, h, 16);
        };
        draw(false);
        const z = this.add.zone(cx, cy, w, h).setInteractive({ useHandCursor: true });
        z.on('pointerup', () => select(i));
        m.add([cg,
          txt(this, cx - w / 2 + 12, cy - h / 2 + 16, p.loc, 15, HEX(C.gray), { fontStyle: 'bold' }).setOrigin(0, 0.5),
          this.add.image(cx, cy - 34, 'ico_' + p.id).setDisplaySize(104, 104),
          txt(this, cx, cy + 40, p.name, 20, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0.5),
          txt(this, cx, cy + 72, p.code, 24, HEX(variantColor(p.variant)), { fontStyle: 'bold' }).setOrigin(0.5),
          z]);
        return { draw };
      });

      const qy = py + 382;
      m.add(txt(this, 44, qy, '수량', 22, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0, 0.5));
      const qtyText = txt(this, 300, qy, '1', 48, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0.5);
      const setQty = (q) => { st.qty = Phaser.Math.Clamp(q, 1, 9); qtyText.setText(String(st.qty)); };
      m.add(makeButton(this, 196, qy, 84, 74, '−', { fill: C.navy2, size: 38 }, () => setQty(st.qty - 1)));
      m.add(qtyText);
      m.add(makeButton(this, 404, qy, 84, 74, '+', { fill: C.navy2, size: 38 }, () => setQty(st.qty + 1)));

      const fb = txt(this, W / 2, py + 524, '', 17, HEX(C.ink), { fontStyle: 'bold', align: 'center', wordWrap: { width: 460, useAdvancedWrap: true } }).setOrigin(0.5);
      const pickBtn = makeButton(this, W / 2, py + 458, 440, 76, '담기', { size: 30, radius: 16 }, () => {
        if (st.sel < 0) { fb.setColor(HEX(C.red)).setText('먼저 상품을 고르세요'); return; }
        const res = this.doPick(rk.products[st.sel], st.qty);
        fb.setColor(HEX(res.bad ? C.red : C.green)).setText(res.msg);
        if (res.bad) { this.cameras.main.shake(160, 0.004); vibrate(90); }
        setQty(1);
        if (!res.bad && this.rackRemaining(rk) === 0) {
          this.time.delayedCall(550, () => { if (this.modal === m) this.closeModal(); });
        }
      });
      pickBtn.setDisabled(true);
      m.add([pickBtn, fb]);

      function select(i) {
        st.sel = i;
        cards.forEach((c, j) => c.draw(j === i));
        pickBtn.setDisabled(false);
      }
      // 바깥(어두운 곳)을 누르면 닫기
      let down = false;
      m.blocker.on('pointerdown', () => { down = true; });
      m.blocker.on('pointerup', () => { if (down) this.closeModal(); });
    }

    rackRemaining(rk) {
      let n = 0;
      this.order.lines.forEach((l) => { if (l.p.rack === rk) n += l.qty - l.picked; });
      return n;
    }

    doPick(p, q) {
      const line = this.order.lines.find((l) => l.p === p);
      const need = line ? line.qty - line.picked : 0;
      const good = Math.min(q, need), bad = q - good;
      if (line && good) { line.picked += good; this.flashLine(line); }
      this.stats.correct += good; this.stats.mispick += bad;
      const delta = good * PTS.correct - bad * PTS.mispick;
      this.score += delta;
      this.refreshOrder();
      const nm = p.name + ' ' + p.code;
      let msg;
      if (!line) msg = nm + '은(는) 주문에 없는 상품입니다\n오피킹 ' + bad + '개 (−' + bad * PTS.mispick + '점)';
      else if (bad && good) msg = good + '개 담음, ' + bad + '개는 주문보다 많음\n오피킹 ' + bad + '개 (−' + bad * PTS.mispick + '점)';
      else if (bad) msg = nm + '은(는) 이미 다 담았습니다\n오피킹 ' + bad + '개 (−' + bad * PTS.mispick + '점)';
      else msg = nm + ' ' + good + '개 담음 (+' + good * PTS.correct + '점)';
      this.floatText(this.hudScore.x + 40, 70, (delta >= 0 ? '+' : '−') + Math.abs(delta), HEX(delta >= 0 ? C.green : C.red));
      return { good, bad, msg };
    }

    // --- 출하 ---
    missingCount() { return this.order.lines.reduce((s, l) => s + (l.qty - l.picked), 0); }

    onShip() {
      if (this.modal || this.over) return;
      const miss = this.missingCount();
      if (miss > 0) {
        this.confirmBox('아직 ' + miss + '개를 담지 않았습니다.\n그대로 출하하면 누락 1개당\n' + PTS.missing + '점이 깎입니다.', '그대로 출하', '계속 피킹', () => this.startShip());
      } else this.startShip();
    }

    startShip() {
      if (this.over) return;
      this.pendingRack = null;
      if (!this.path.length && this.atDock()) { this.doShip(); return; }
      this.shipPending = true;
      this.goTo(DOCK_IDX);
      this.toast('출하장으로 이동합니다');
    }

    doShip() {
      if (this.over) return;
      const o = this.order;
      const miss = this.missingCount();
      const complete = miss === 0;
      const used = this.orderElapsed();
      const distM = (this.distPx - o.startDist) / TILE;
      let timeBonus = 0, routeBonus = 0;
      if (complete) {
        timeBonus = Math.max(0, Math.floor(o.target - used)) * PTS.timePerSec;
        const ratio = o.optM > 0 ? distM / o.optM : 1;
        if (ratio <= 1.15) routeBonus = PTS.routeMax;
        else if (ratio < 2) routeBonus = Math.round(PTS.routeMax * (2 - ratio) / 0.85);
      }
      const penalty = miss * PTS.missing;
      this.stats.missing += miss; this.stats.timeBonus += timeBonus; this.stats.routeBonus += routeBonus; this.stats.orders++;
      this.score += timeBonus + routeBonus - penalty;
      const parts = [];
      if (complete) parts.push('시간 +' + timeBonus, '동선 +' + routeBonus);
      else parts.push('누락 ' + miss + '개 −' + penalty);
      if (this.mode === 'basic') {
        this.over = true;
        this.marker.clear();
        this.toast('출하 완료!  ' + parts.join(' · '));
        this.time.delayedCall(1100, () => this.gotoResult());
      } else {
        this.toast('주문 #' + o.no + ' 출하 완료  ' + parts.join(' · '));
        this.newOrder();
      }
    }

    timeUp() {
      this.over = true;
      this.closeModal();
      this.path = []; this.marker.clear();
      const c = this.add.container(W / 2, H / 2).setDepth(200);
      const g = this.add.graphics();
      g.fillStyle(C.navy, 0.95); g.fillRoundedRect(-200, -70, 400, 140, 22);
      g.lineStyle(3, C.yellow, 1); g.strokeRoundedRect(-200, -70, 400, 140, 22);
      c.add([g, txt(this, 0, 0, '시간 종료!', 44, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(0.5)]);
      c.setScale(0.6);
      this.tweens.add({ targets: c, scale: 1, duration: 300, ease: 'Back.easeOut' });
      this.time.delayedCall(1500, () => this.gotoResult());
    }

    gotoResult() {
      const final = Math.max(0, Math.round(this.score));
      const best = loadBest();
      const prev = best[this.mode] || 0;
      const isNew = final > prev;
      if (isNew) { best[this.mode] = final; saveBest(best); }
      this.scene.start('Result', {
        mode: this.mode, score: final, best: Math.max(prev, final), isNew,
        stats: Object.assign({}, this.stats, { distM: Math.round(this.distPx / TILE), elapsed: Math.min(this.elapsed, this.mode === 'ta' ? TA_TIME : Infinity) })
      });
    }

    // --- 알림 글자 ---
    floatText(x, y, str, color) {
      const t = txt(this, x, y, str, 22, color, { fontStyle: 'bold', stroke: '#0b1f3a', strokeThickness: 4 }).setOrigin(0.5).setDepth(150);
      this.tweens.add({ targets: t, y: y - 40, alpha: 0, duration: 1000, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
    }
    toast(str) {
      if (this.toastObj) { this.toastObj.destroy(); this.toastObj = null; }
      const c = this.add.container(W / 2, MAP_Y + 34).setDepth(90);
      const t = txt(this, 0, 0, str, 18, '#ffffff', { fontStyle: 'bold', align: 'center', wordWrap: { width: 460, useAdvancedWrap: true } }).setOrigin(0.5);
      const w = Math.min(500, t.displayWidth + 36), h = t.displayHeight + 20;
      const g = this.add.graphics();
      g.fillStyle(C.ink, 0.92); g.fillRoundedRect(-w / 2, -h / 2, w, h, 14);
      c.add([g, t]);
      this.toastObj = c;
      this.time.delayedCall(2000, () => {
        if (this.toastObj !== c) return;
        this.toastObj = null;
        this.tweens.add({ targets: c, alpha: 0, duration: 300, onComplete: () => c.destroy() });
      });
    }

    // --- 매 장면마다 ---
    update(time, delta) {
      if (this.over || this.paused) return;
      const dt = Math.min(delta, 50) / 1000;
      this.elapsed += dt;
      if (this.mode === 'ta' && this.elapsed >= TA_TIME) { this.elapsed = TA_TIME; this.updateHud(); this.timeUp(); return; }

      let move = SPEED * dt;
      const moving = this.path.length > 0;
      while (move > 0 && this.path.length) {
        const n = this.path[0];
        const tx = (n % COLS) * TILE + TILE / 2, ty = MAP_Y + ((n / COLS) | 0) * TILE + TILE / 2;
        const dx = tx - this.worker.x, dy = ty - this.worker.y, d = Math.hypot(dx, dy);
        if (d > 0.01) this.worker.rotation = Math.atan2(dy, dx);
        if (d <= move) {
          this.worker.setPosition(tx, ty); this.distPx += d; move -= d; this.path.shift();
          if (!this.path.length) { this.arrive(); break; }
        } else {
          this.worker.x += dx / d * move; this.worker.y += dy / d * move; this.distPx += move; move = 0;
        }
      }
      if (moving) { this.walkT += dt; this.worker.setScale(this.baseScale * (1 + 0.05 * Math.abs(Math.sin(this.walkT * 11)))); }
      else this.worker.setScale(this.baseScale);
      this.updateHud();
    }
  }

  // ===== 결과 화면 =====
  class Result extends Phaser.Scene {
    constructor() { super('Result'); }
    init(d) { this.d = d; }
    create() {
      setupCam(this);
      const d = this.d, s = d.stats;
      const g = this.add.graphics();
      txt(this, W / 2, 64, '작업 결과', 22, HEX(C.blueL), { fontStyle: 'bold' }).setOrigin(0.5);
      txt(this, W / 2, 104, MODE_NAME[d.mode], 30, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5);

      g.fillStyle(C.navy, 1); g.fillRoundedRect(30, 140, 480, 190, 20);
      txt(this, W / 2, 172, '총점', 18, HEX(C.gray)).setOrigin(0.5);
      const scoreT = txt(this, W / 2, 232, '0', 76, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(0.5);
      const counter = { v: 0 };
      this.tweens.add({ targets: counter, v: d.score, duration: 900, ease: 'Cubic.easeOut', onUpdate: () => scoreT.setText(fmtNum(counter.v)) });
      if (d.isNew) {
        const badge = this.add.container(W / 2, 298);
        const bg = this.add.graphics(); bg.fillStyle(C.yellow, 1); bg.fillRoundedRect(-125, -18, 250, 36, 18);
        badge.add([bg, txt(this, 0, 0, '내 최고점수 갱신!', 19, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0.5)]);
        this.tweens.add({ targets: badge, scale: { from: 0.9, to: 1.06 }, duration: 600, yoyo: true, repeat: -1 });
      } else {
        txt(this, W / 2, 298, '내 최고점수 ' + fmtNum(d.best) + '점', 19, HEX(C.sky)).setOrigin(0.5);
      }

      const sign = (n, s0) => (n ? s0 + fmtNum(n) : '0');
      const rows = [
        ['정확 피킹', s.correct + '개', sign(s.correct * PTS.correct, '+'), C.green],
        ['오피킹', s.mispick + '개', sign(s.mispick * PTS.mispick, '−'), C.red],
        ['주문 누락', s.missing + '개', sign(s.missing * PTS.missing, '−'), C.red],
        ['시간 보너스', '', sign(s.timeBonus, '+'), C.blueL],
        ['동선 보너스', '', sign(s.routeBonus, '+'), C.blueL]
      ];
      g.fillStyle(0xf4f7fc, 1); g.fillRoundedRect(30, 352, 480, 300, 20);
      rows.forEach((r, i) => {
        const y = 386 + i * 56;
        if (i) { g.lineStyle(1, 0xd3dce8, 1); g.lineBetween(50, y - 28, 490, y - 28); }
        txt(this, 54, y, r[0], 21, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0, 0.5);
        txt(this, 300, y, r[1], 19, HEX(C.gray)).setOrigin(1, 0.5);
        txt(this, 486, y, r[2], 23, HEX(r[3] === C.blueL ? C.blue : r[3]), { fontStyle: 'bold' }).setOrigin(1, 0.5);
      });

      const info = ['작업시간 ' + fmtTime(s.elapsed), '이동거리 ' + s.distM + 'm'];
      if (d.mode === 'ta') info.push('출하 주문 ' + s.orders + '건');
      txt(this, W / 2, 682, info.join('   ·   '), 19, HEX(C.sky)).setOrigin(0.5);
      txt(this, W / 2, 712, '점수 기준: 정확 +' + PTS.correct + ' · 오피킹 −' + PTS.mispick + ' · 누락 −' + PTS.missing + ' (개당)', 15, HEX(C.gray)).setOrigin(0.5);

      // 기록 저장 상태
      g.fillStyle(0x163a6b, 1); g.fillRoundedRect(30, 740, 480, 62, 14);
      const status = txt(this, W / 2, 771, '', 18, '#ffffff', { fontStyle: 'bold', align: 'center', wordWrap: { width: 450, useAdvancedWrap: true } }).setOrigin(0.5);
      this.alive = true;
      this.events.once('shutdown', () => { this.alive = false; });
      const save = () => {
        status.setColor('#ffffff').setText('기록을 저장하는 중입니다');
        status.disableInteractive();
        Api.call('gameSave', {
          mode: d.mode, orders: s.orders, correct: s.correct, mispick: s.mispick, missing: s.missing,
          timeBonus: Math.round(s.timeBonus), routeBonus: Math.round(s.routeBonus), distM: Math.round(s.distM),
          elapsed: d.mode === 'ta' ? TA_TIME : Math.max(3, Math.round(s.elapsed))
        }).then((r) => {
          if (!this.alive) return;
          const m = r.mine || {};
          status.setColor(HEX(C.yellow)).setText(d.mode === 'ta'
            ? (m.rank ? '이번 달 내 순위 ' + m.rank + '위 (' + r.total + '명 중) · 이번 달 최고 ' + fmtNum(m.score) + '점' : '기록을 저장했습니다')
            : '내 기록에 저장했습니다 (순위는 타임어택만)');
        }, (e) => {
          if (!this.alive) return;
          status.setColor(HEX(C.orange)).setText('기록을 저장하지 못했습니다. 여기를 눌러 다시 저장');
          status.setInteractive({ useHandCursor: true }).once('pointerup', save);
          if (e && e.message) console.warn(e.message);
        });
      };
      if (RANKED) save();
      else status.setColor('#dbe7ff').setText(ME ? '이 계정은 게임만 할 수 있고 기록은 남지 않습니다' : '로그인하지 않아 기록이 남지 않습니다');

      makeButton(this, 148, 856, 236, 84, '다시 하기', { size: 26, radius: 18 }, () => this.scene.start('Play', { mode: d.mode }));
      makeButton(this, 392, 856, 236, 84, '처음 화면', { fill: C.navy2, size: 26, radius: 18, stroke: C.blueL }, () => this.scene.start('Menu'));
      if (CAN_SEE_RANK) {
        const link = txt(this, W / 2, 932, '월간 순위 · 시상대 보기 ▶', 19, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(0.5);
        const z = this.add.zone(W / 2, 932, 320, 48).setInteractive({ useHandCursor: true });
        z.on('pointerup', () => { location.href = RANK_URL; });
        link.setDepth(1);
      }
    }
  }

  // ===== 게임 시작 =====
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    width: W * Z,
    height: H * Z,
    backgroundColor: HEX(C.bg),
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    input: { activePointers: 2 },
    render: { antialias: true },
    banner: false,
    scene: [Boot, Menu, Play, Result]
  });
  // 시험용: 브라우저 콘솔에서 상태를 볼 수 있게 둔다
  window.__picker = { game, RACKS, PRODUCTS, findPath, optimalRoute };
})();
