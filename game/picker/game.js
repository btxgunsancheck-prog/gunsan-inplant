/* INPLANT PICKER - 사내물류 피킹 게임
 * 창고·선반·지게차·처음 화면 큰 그림과 상품·상태 아이콘(atlas)은 Blender로 미리 구운 WebP(assets/), 패널·글자·버튼은 코드로 그린다.
 * 홈페이지 로그인 정보(같은 사이트 저장소의 토큰)로 기록을 서버에 남기고, 타임어택 점수로 월간 순위를 매긴다(2026-12-06).
 * 외부 열람·기타부서(GUEST)와 열람 전용(VIEW_EXEC) 계정은 게임만 하고 기록은 남기지 않는다.
 * 3D 그림판(2026-12-07 STEP 3): 게임 규칙은 예전 평면 지도 좌표(논리 좌표)로만 계산하고,
 * 화면에는 view3d.js가 앞쪽 3/4 시점 그림(Blender로 미리 구운 PNG)으로 바꿔 그린다.
 */
'use strict';
(function () {
  // ===== 기본 값 =====
  const W = 540, H = 960;                       // 논리 화면 크기 (9:16)
  const Z = (window.devicePixelRatio || 1) >= 1.5 ? 2 : 1; // 고해상도 화면이면 2배로 그림
  // 글꼴: 홈페이지와 같은 Pretendard(index.html이 홈페이지와 똑같은 주소로 불러 브라우저 저장본을 함께 씀)
  const FONT = "'Pretendard Variable','Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif";
  const SCRIPT_SRC = (document.currentScript && document.currentScript.src) || 'game.js';
  // 색: 지시서 UI 색(네이비 #0B1F3A, 짙은 네이비 #07172B, 파랑 #2468D8, 밝은 파랑 #4D91FF, 노랑 #F5C542, 초록 #26A269, 바탕 #E8EDF3)
  const C = {
    bg: 0x0b1f3a, dark: 0x07172b, navy: 0x12305a, navy2: 0x1d3f73, blue: 0x2468d8, blueL: 0x4d91ff,
    sky: 0xe8edf3, white: 0xffffff, floor: 0xdde5ef, floorLine: 0xcbd6e4,
    rack: 0x1b3a66, box: 0xc9a46a, boxDark: 0xa58350, yellow: 0xf5c542,
    green: 0x26a269, red: 0xe0464e, orange: 0xf2994a, gray: 0x8a9bb3, ink: 0x14284a,
    tile: 0x0f2748, tileLine: 0x24456f, track: 0xdde5ef
  };
  const HEX = (n) => '#' + n.toString(16).padStart(6, '0');

  const TILE = 36, COLS = 15, ROWS = 16, MAP_Y = 250;  // MAP_Y: 논리 좌표의 지도 위쪽(화면 위치와는 따로)
  const V3 = window.View3D;
  const MAP3D = 328;          // 3D 지도에서 0행 바닥선의 화면 y
  const SHIP_TOP = 836;       // 창고 그림 아래 끝 = 출하 영역 시작
  const SPEED = 150;          // 작업자 걷는 속도 (화면 점/초). 한 칸 = 1m
  const TA_TIME = 90;         // 타임어택 시간(초)
  const PTS = { correct: 50, mispick: 40, missing: 80, timePerSec: 5, routeMax: 150 };
  /* 결과 등급(화면에만 보임, 점수·서버 기록과는 상관없음). 정확도 = 정확 피킹 / (정확 + 오피킹 + 누락)
   * 기본 모드: S 정확도 100%·동선 보너스 120점 이상·시간 보너스 있음 / A 정확도 90% 이상·누락 없음 / B 정확도 70% 이상 / 그 밖 C
   * 타임어택: S 출하 7건 이상·정확도 95% 이상 / A 5건·90% / B 3건·75% / 그 밖 C */
  const GRADE = {
    basic: { S: { acc: 1, route: 120 }, A: { acc: 0.9 }, B: { acc: 0.7 } },
    ta: { S: { orders: 7, acc: 0.95 }, A: { orders: 5, acc: 0.9 }, B: { orders: 3, acc: 0.75 } }
  };
  const GRADE_COLOR = { S: 0xf5c542, A: 0x4d91ff, B: 0x26a269, C: 0x8a9bb3 };
  function accuracyOf(s) { const n = s.correct + s.mispick + s.missing; return n ? s.correct / n : 0; }
  function gradeOf(mode, s) {
    const acc = accuracyOf(s);
    if (mode === 'ta') {
      const g = GRADE.ta;
      for (const k of ['S', 'A', 'B']) if (s.orders >= g[k].orders && acc >= g[k].acc) return k;
      return 'C';
    }
    const g = GRADE.basic;
    if (s.orders >= 1 && acc >= g.S.acc && s.routeBonus >= g.S.route && s.timeBonus > 0) return 'S';
    if (s.orders >= 1 && acc >= g.A.acc && s.missing === 0) return 'A';
    if (acc >= g.B.acc) return 'B';
    return 'C';
  }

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
  // style.css의 '세로로 돌려 주세요'가 보이는 조건과 같다
  const sideways = window.matchMedia('(orientation: landscape) and (max-height: 500px) and (pointer: coarse)');
  function vibrate(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* 무시 */ } }

  // ===== 효과음 =====
  // 소리 파일 없이 브라우저(Web Audio)로 직접 만든다. 켜고 끈 것은 휴대폰에 기억한다.
  const Sfx = (() => {
    const KEY = 'inplantPicker.sound.v1';
    // [주파수(Hz), 시작(초), 길이(초), 파형, 크기]
    const SOUNDS = {
      pick: [[880, 0, 0.09, 'triangle', 0.22], [1320, 0.08, 0.12, 'triangle', 0.22]],                       // 맞게 담음
      bad: [[190, 0, 0.14, 'square', 0.12], [140, 0.16, 0.24, 'square', 0.12]],                              // 오피킹
      ship: [[523, 0, 0.12, 'triangle', 0.22], [659, 0.1, 0.12, 'triangle', 0.22], [784, 0.2, 0.12, 'triangle', 0.22], [1047, 0.3, 0.3, 'triangle', 0.24]], // 출하 완료
      part: [[523, 0, 0.13, 'triangle', 0.2], [392, 0.13, 0.24, 'triangle', 0.2]],                            // 누락이 있는 출하
      tick: [[1000, 0, 0.06, 'square', 0.07]],                                                               // 남은 10초
      end: [[660, 0, 0.17, 'triangle', 0.24], [494, 0.18, 0.17, 'triangle', 0.24], [330, 0.36, 0.5, 'triangle', 0.24]] // 시간 종료
    };
    let ctx = null, on = true;
    try { on = localStorage.getItem(KEY) !== 'off'; } catch (e) { /* 저장 불가 환경 */ }
    const ready = () => {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!on || !AC) return null;
      if (!ctx) ctx = new AC();
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      return ctx;
    };
    // 휴대폰은 화면을 한 번 눌러야 소리가 열린다
    ['pointerdown', 'touchend', 'keydown'].forEach((ev) => window.addEventListener(ev, () => { try { ready(); } catch (e) { /* 무시 */ } }, true));
    return {
      get on() { return on; },
      get state() { return ctx ? ctx.state : 'none'; },
      toggle() {
        on = !on;
        try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* 무시 */ }
        if (on) this.play('pick');
        return on;
      },
      play(name) {
        try {
          const c = ready();
          if (!c) return;
          const t0 = c.currentTime + 0.01;
          SOUNDS[name].forEach(([f, at, len, type, vol]) => {
            const o = c.createOscillator(), g = c.createGain();
            o.type = type; o.frequency.value = f;
            g.gain.setValueAtTime(0.0001, t0 + at);
            g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.012);
            g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
            o.connect(g); g.connect(c.destination);
            o.start(t0 + at); o.stop(t0 + at + len + 0.02);
          });
        } catch (e) { /* 소리를 못 내는 환경에서도 게임은 계속 */ }
      }
    };
  })();
  const soundLabel = () => (Sfx.on ? '효과음 켬' : '효과음 끔');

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
      const top = -h / 2 + (pressed ? 4 : 0);
      g.fillStyle(c.disabled ? 0x7d8ba1 : c.fill, 1);
      g.fillRoundedRect(-w / 2, top, w, h, r);
      g.fillStyle(0xffffff, 0.14); g.fillRoundedRect(-w / 2 + 2, top + 2, w - 4, h * 0.42, { tl: r - 2, tr: r - 2, bl: 0, br: 0 });
      g.fillStyle(0x000000, 0.18); g.fillRoundedRect(-w / 2 + 2, top + h - 9, w - 4, 7, { tl: 0, tr: 0, bl: r - 2, br: r - 2 });
      g.lineStyle(1.2, 0xffffff, 0.32); g.strokeRoundedRect(-w / 2 + 1, top + 1, w - 2, h - 2, r - 1);
      if (opts.stroke) { g.lineStyle(2, opts.stroke, 1); g.strokeRoundedRect(-w / 2, -h / 2 + (pressed ? 4 : 0), w, h, r); }
      t.y = (pressed ? 4 : 0) + (opts.labelY || 0);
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

  // ===== 상품 아이콘 =====
  // 구운 2.5D 그림(atlas의 p_*)에 구분 점(파랑=1번 규격, 주황=2번 규격)을 얹어 'ico_상품' 그림을 만든다
  function makeProductIcon(scene, p) {
    const key = 'ico_' + p.id, S = 160;
    if (scene.textures.exists(key)) return;
    const f = scene.textures.getFrame('atlas', 'p_' + p.id);
    const tex = scene.textures.createCanvas(key, S, S);
    const ctx = tex.getContext();
    ctx.drawImage(f.source.image, f.cutX, f.cutY, f.cutWidth, f.cutHeight, 0, 0, S, S);
    ctx.beginPath(); ctx.arc(S * 0.86, S * 0.14, S * 0.09, 0, Math.PI * 2);
    ctx.fillStyle = HEX(variantColor(p.variant)); ctx.fill();
    ctx.lineWidth = S * 0.028; ctx.strokeStyle = '#ffffff'; ctx.stroke();
    tex.refresh();
  }
  const icon = (scene, x, y, name, size) => scene.add.image(x, y, 'atlas', 'i_' + name).setDisplaySize(size, size);
  /* 숫자 폭을 일정하게(tabular-nums 대신): 캔버스 글자에는 설정이 없어 한 글자씩 같은 간격으로 놓는다 */
  function digits(scene, x, y, size, color, unit) {
    const c = scene.add.container(x, y);
    const style = { fontStyle: '800' };
    const probe = txt(scene, 0, 0, '0', size, color, style);
    const dw = Math.ceil(probe.width * 2) / 2;
    probe.destroy();
    const chars = [];
    let u = null, cur = null, col = color;
    if (unit) { u = txt(scene, 0, size * 0.1, unit, Math.round(size * 0.62), UI.sub, { fontStyle: 'bold' }).setOrigin(0, 0.5); c.add(u); }
    c.set = (str) => {
      if (str === cur) return c;
      cur = str;
      const widths = [...str].map((ch) => (ch >= '0' && ch <= '9' ? dw : dw * 0.5));
      let cx = -(widths.reduce((a, b) => a + b, 0) + (u ? u.width + 2 : 0)) / 2;
      while (chars.length < str.length) { const t = txt(scene, 0, 0, '', size, col, style).setOrigin(0.5); chars.push(t); c.add(t); }
      chars.forEach((t, i) => {
        if (i >= str.length) { t.setVisible(false); return; }
        if (t.text !== str[i]) t.setText(str[i]);
        t.setVisible(true); t.x = cx + widths[i] / 2; cx += widths[i];
      });
      if (u) u.x = cx + 2;
      c.value = str;
      return c;
    };
    c.tint = (v) => { if (v !== col) { col = v; chars.forEach((t) => t.setColor(v)); } return c; };
    return c;
  }
  /* 선반 그림 모양을 따라가는 파란 테두리(선택 표시). 한 번 만들어 두고 다시 쓴다 */
  function outlineTexture(scene, name) {
    const key = 'ol_' + name;
    if (scene.textures.exists(key)) return key;
    const src = scene.textures.get('v3d_' + name).getSourceImage();
    const P = 8, w = src.width + P * 2, h = src.height + P * 2;
    const tex = scene.textures.createCanvas(key, w, h);
    const ctx = tex.getContext();
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      ctx.drawImage(src, P + Math.cos(a) * 5, P + Math.sin(a) * 5);
    }
    ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = '#4d91ff'; ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(src, P, P);
    ctx.globalCompositeOperation = 'source-over';
    tex.refresh();
    return key;
  }

  // ===== 시작 준비 장면 =====
  class Boot extends Phaser.Scene {
    constructor() { super('Boot'); }
    preload() {
      // 진행 막대와 실패 알림은 index.html의 #load에 보여 준다
      this.failed = false;
      this.load.on('progress', (v) => { const b = document.getElementById('loadBar'); if (b) b.style.width = Math.round(v * 100) + '%'; });
      this.load.on('loaderror', () => { this.failed = true; });
      V3.preload(this, 'assets/');
      UI_ICONS.forEach((n) => this.load.image('ui_' + n, 'assets/ui_' + n + '.webp'));
      this.load.atlas('atlas', 'assets/atlas.webp', 'assets/atlas.json');
    }
    create() {
      if (this.failed) {
        const t = document.getElementById('loadText'), b = document.getElementById('loadRetry');
        if (t) t.textContent = '그림을 불러오지 못했습니다. 통신 상태를 확인해 주세요';
        if (b) b.hidden = false;
        const bar = document.querySelector('#load .loadbar'); if (bar) bar.remove();
        return;
      }
      PRODUCTS.forEach((p) => makeProductIcon(this, p));
      // 글꼴을 다 받은 뒤 그린다(캔버스 글자는 글꼴이 늦게 오면 다른 글꼴로 남는다). 2.5초가 지나면 그냥 시작
      let started = false;
      const go = () => {
        if (started) return;
        started = true;
        const el = document.getElementById('load'); if (el) el.remove();
        this.scene.start('Menu');
      };
      waitFonts().then(go, go);
      this.time.delayedCall(2500, go);
    }
  }
  /* Pretendard는 글자 묶음별로 나눠 받는 방식이라, 게임에 쓰는 글자를 모아 미리 받아 둔다 */
  function waitFonts() {
    if (!document.fonts || !document.fonts.load || typeof fetch !== 'function') return Promise.resolve();
    return fetch(SCRIPT_SRC).then((r) => r.text()).then((src) => {
      const extra = ME ? (ME.name || '') + deptName(ME.dept) : '';
      const set = new Set((src + extra + '0123456789,:%m·▶◀−+/()!?.').split('').filter((ch) => ch.charCodeAt(0) > 31));
      const sample = [...set].join('');
      return Promise.all(['500', '800'].map((w) => document.fonts.load(w + ' 20px "Pretendard Variable"', sample)));
    });
  }

  // ===== 메뉴용 산업용 금속 패널(2026-12-08) =====
  // 빛은 모두 왼쪽 위에서: 위 모서리 밝게, 아래 모서리 어둡게, 그림자는 오른쪽 아래로 부드럽게.
  // 캔버스 2D로 한 번 그려 그림(텍스처)으로 저장해 두고 다시 쓴다(WebGL·캔버스 어느 쪽에서도 같은 모양).
  const UI_ICONS = ['clipboard', 'stopwatch', 'trophy', 'manual', 'home', 'arrowW', 'arrowG', 'badge'];
  const UI = { white: '#f5f8fc', sub: '#b8c7d9', gold: '#f5c542' };
  const PANEL = {
    blue: { top: '#3079ee', bot: '#1547a6', border: ['#8fbcff', '#5d9bff', '#2c63c4'], sheen: 0.2, lines: 0.03 },
    dark: { top: '#162d50', bot: '#081629', border: ['#ffe6a0', '#f5c542', '#8f6a1c'], sheen: 0.1, lines: 0.035 },
    rank: { top: '#1b3b6b', bot: '#0b1f3e', border: ['#ffe6a0', '#f5c542', '#8f6a1c'], sheen: 0.12, lines: 0.03 },
    guide: { top: '#0f2546', bot: '#08182f', border: ['#3f73c0', '#2c5799', '#1b3a6b'], sheen: 0.06, lines: 0.02, shadow: 0.5 },
    home: { top: '#28497e', bot: '#13294d', border: ['#86b2f5', '#4d91ff', '#2a4f8a'], sheen: 0.16, lines: 0.03 },
    pillB: { top: '#4a92ff', bot: '#1d5ad0', border: ['#d2e4ff', '#a9cbff', '#3d74d6'], sheen: 0.28, lines: 0, radius: 12 },
    pillT: { top: '#24436f', bot: '#0f2240', border: ['#ffe6a0', '#f5c542', '#8f6a1c'], sheen: 0.14, lines: 0, radius: 12 },
    // 게임 화면(HUD)
    hud: { top: '#17325a', bot: '#08172e', border: ['#79aef7', '#3567b4', '#1c3c6d'], sheen: 0.12, lines: 0.035, radius: 11, shadow: 0.45 },
    hudWarn: { top: '#4a2c14', bot: '#1f1208', border: ['#ffd3a1', '#f39a38', '#8d4f12'], sheen: 0.12, lines: 0.03, radius: 11, shadow: 0.45 },
    badge: { top: '#1f3f6e', bot: '#0b1d39', border: ['#a9cbff', '#4d91ff', '#2a4f8a'], sheen: 0.18, lines: 0.03, radius: 13, shadow: 0.4 },
    badgeG: { top: '#1f3f6e', bot: '#0b1d39', border: ['#ffe6a0', '#f5c542', '#8f6a1c'], sheen: 0.18, lines: 0.03, radius: 13, shadow: 0.4 },
    card: { top: '#ffffff', bot: '#d9e1ec', border: ['#9cc2ff', '#4d91ff', '#1f55ad'], sheen: 0.5, lines: 0, radius: 12, shadow: 0.45 },
    cardOn: { top: '#fffdf4', bot: '#ece3c6', border: ['#ffe6a0', '#f5c542', '#8f6a1c'], sheen: 0.5, lines: 0, radius: 12, shadow: 0.45 },
    cardDone: { top: '#f1fbf5', bot: '#cbe9d9', border: ['#8ee0b6', '#26a269', '#14693f'], sheen: 0.4, lines: 0, radius: 12, shadow: 0.45 },
    ship: { top: '#3d86f7', bot: '#1648a8', border: ['#d2e4ff', '#7fb0ff', '#2c63c4'], sheen: 0.24, lines: 0.03, radius: 18 },
    shipDone: { top: '#32bd7d', bot: '#14774a', border: ['#d9ffe9', '#7fe3b0', '#1d8a58'], sheen: 0.24, lines: 0.03, radius: 18 }
  };
  const PAD = 16;
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  // mode: 'n' 보통, 'p' 눌림, 'h' 밝게 덮을 판(마우스를 올렸을 때)
  function panelTexture(scene, styleName, w, h, mode) {
    const key = 'pn_' + styleName + '_' + w + 'x' + h + '_' + mode;
    if (scene.textures.exists(key)) return key;
    const st = PANEL[styleName], r = st.radius || 16;
    const cw = (w + PAD * 2) * Z, ch = (h + PAD * 2) * Z;
    const tex = scene.textures.createCanvas(key, cw, ch);
    const ctx = tex.getContext();
    ctx.scale(Z, Z);
    const x = PAD, y = PAD + (mode === 'p' ? 2 : 0);
    if (mode === 'h') {                  // 덮개: 패널 모양만 흰색
      rrect(ctx, x, y, w, h, r); ctx.fillStyle = '#ffffff'; ctx.fill();
      tex.refresh(); return key;
    }
    // 1) 바닥 그림자(오른쪽 아래). 그림자 값은 화면 픽셀 단위라 Z를 곱한다
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,' + (st.shadow || 0.55) + ')';
    ctx.shadowBlur = (mode === 'p' ? 5 : 12) * Z;
    ctx.shadowOffsetX = (mode === 'p' ? 1 : 3) * Z; ctx.shadowOffsetY = (mode === 'p' ? 2 : 6) * Z;
    rrect(ctx, x, y, w, h, r); ctx.fillStyle = st.bot; ctx.fill();
    ctx.restore();
    ctx.save(); rrect(ctx, x, y, w, h, r); ctx.clip();
    // 2) 바탕: 위 → 아래 그러데이션
    let g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, st.top); g.addColorStop(1, st.bot);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    // 3) 왼쪽 위 빛, 오른쪽 아래 그늘
    g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.20)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    // 4) 금속 결(가는 가로줄). 같은 모양이 나오게 고정 난수
    if (st.lines) {
      let seed = 7;
      for (let yy = y; yy < y + h; yy += 1.5) {
        seed = (seed * 9301 + 49297) % 233280;
        ctx.fillStyle = 'rgba(255,255,255,' + (st.lines * seed / 233280).toFixed(3) + ')';
        ctx.fillRect(x, yy, w, 0.6);
      }
    }
    // 5) 위쪽 반사광(띠)과 아래쪽 안쪽 그늘
    g = ctx.createLinearGradient(0, y, 0, y + h * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,' + st.sheen + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h * 0.5);
    g = ctx.createLinearGradient(0, y + h - 14, 0, y + h);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = g; ctx.fillRect(x, y + h - 14, w, 14);
    if (mode === 'p') { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x, y, w, h); }
    ctx.restore();
    // 6) 모서리 깎임(베벨): 안쪽 선, 위는 밝게 아래는 어둡게
    g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(255,255,255,0.40)'); g.addColorStop(0.35, 'rgba(255,255,255,0.06)'); g.addColorStop(1, 'rgba(0,0,0,0.40)');
    ctx.strokeStyle = g; ctx.lineWidth = 1.5;
    rrect(ctx, x + 1.75, y + 1.75, w - 3.5, h - 3.5, Math.max(2, r - 1.75)); ctx.stroke();
    // 7) 바깥 테두리: 왼쪽 위 밝음 → 가운데 → 오른쪽 아래 어두움(금 테두리는 반사광처럼 보임)
    g = ctx.createLinearGradient(x, y, x + w * 0.6, y + h * 1.4);
    g.addColorStop(0, st.border[0]); g.addColorStop(0.45, st.border[1]); g.addColorStop(1, st.border[2]);
    ctx.strokeStyle = g; ctx.lineWidth = 1.4;
    rrect(ctx, x + 0.7, y + 0.7, w - 1.4, h - 1.4, r); ctx.stroke();
    tex.refresh();
    return key;
  }
  // 그림만 있는 패널(누르지 않음)
  function metalPanel(scene, x, y, w, h, styleName) {
    return scene.add.image(x, y, panelTexture(scene, styleName, w, h, 'n')).setScale(1 / Z);
  }
  // 누르는 패널: 기본은 튀어나와 있고, 마우스를 올리면 조금 밝게, 누르면 실제로 눌리듯 2점 내려간다
  function panelButton(scene, x, y, w, h, styleName, onClick) {
    const c = scene.add.container(x, y);
    const kN = panelTexture(scene, styleName, w, h, 'n'), kP = panelTexture(scene, styleName, w, h, 'p');
    const kH = panelTexture(scene, styleName, w, h, 'h');
    const img = scene.add.image(0, 0, kN).setScale(1 / Z);
    const hi = scene.add.image(0, 0, kH).setScale(1 / Z).setAlpha(0);
    const content = scene.add.container(0, 0);
    const z = scene.add.zone(0, 0, w, h).setInteractive({ useHandCursor: true });
    c.add([img, hi, content, z]);
    c.content = content;
    const press = (on) => { img.setTexture(on ? kP : kN); content.y = on ? 2 : 0; hi.y = on ? 2 : 0; };
    z.on('pointerover', () => hi.setAlpha(0.07));
    z.on('pointerdown', () => { c.pressed = true; press(true); });
    z.on('pointerout', () => { c.pressed = false; press(false); hi.setAlpha(0); });
    z.on('pointerup', () => { const was = c.pressed; c.pressed = false; press(false); if (was && onClick) onClick(); });
    return c;
  }
  // 한 줄 안에 색이 다른 글자 여러 개(순위·점수 강조)
  function richLine(scene, parent, x, y, parts) {
    if (parent.richParts) parent.richParts.forEach((t) => t.destroy());
    let cx = x; parent.richParts = [];
    parts.forEach(([str, size, color, weight]) => {
      const t = txt(scene, cx, y, str, size, color, { fontStyle: weight || '500' }).setOrigin(0, 0.5);
      parent.add(t); parent.richParts.push(t); cx += t.width;
    });
  }

  // ===== 처음 화면 =====
  // 위: 3D 창고 큰 그림(Blender로 구운 hero) + 홈페이지 버튼·이름 + 로고 / 아래: 모드 카드 2개, 월간 순위, 게임 방법
  class Menu extends Phaser.Scene {
    constructor() { super('Menu'); }
    create() {
      setupCam(this);
      const best = loadBest();
      this.alive = true;
      this.events.once('shutdown', () => { this.alive = false; });

      // 큰 그림: 아주 천천히 다가가는 움직임
      const HERO_H = 360;
      const hero = this.add.image(W / 2, HERO_H / 2, 'v3d_hero').setDisplaySize(W, HERO_H);
      const s0 = hero.scaleX;
      this.tweens.add({ targets: hero, scaleX: s0 * 1.05, scaleY: s0 * 1.05, duration: 9000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      // 위·아래 어둡게(글자가 잘 보이게). 띠를 여러 장 겹쳐 그러데이션처럼
      const fade = this.add.graphics();
      for (let i = 0; i < 20; i++) { fade.fillStyle(C.dark, 0.7 * (1 - i / 20)); fade.fillRect(0, i * 5, W, 5); }
      for (let i = 0; i < 32; i++) { fade.fillStyle(C.bg, Math.pow(i / 31, 1.6)); fade.fillRect(0, 200 + i * 5, W, 5); }
      fade.fillStyle(C.bg, 1); fade.fillRect(0, HERO_H, W, H - HERO_H);

      // 위쪽: 홈페이지로 가기(금속 집 아이콘), 로그인한 사람
      const hb = panelButton(this, 72, 36, 124, 46, 'home', () => { location.href = HOME; });
      hb.content.add([this.add.image(-37, 0, 'ui_home').setDisplaySize(38, 38),
        txt(this, -16, 1, '홈페이지', 16, UI.white, { fontStyle: '700' }).setOrigin(0, 0.5)]);
      txt(this, W - 22, 36, ME ? ME.name + ' (' + deptName(ME.dept) + ')' : '로그인 필요', 17, ME ? UI.white : HEX(C.orange), { fontStyle: '700' })
        .setOrigin(1, 0.5).setShadow(0, 2, '#000000', 6, false, true);

      // 효과음 켜고 끄기(홈페이지 버튼 옆)
      const sb = panelButton(this, 202, 36, 118, 46, 'home', () => { Sfx.toggle(); sbText.setText(soundLabel()).setColor(Sfx.on ? UI.white : UI.sub); });
      const sbText = txt(this, 0, 1, soundLabel(), 16, Sfx.on ? UI.white : UI.sub, { fontStyle: '700' }).setOrigin(0.5);
      sb.content.add(sbText);

      // 로고(그대로)
      const sub = txt(this, W / 2, 262, '사내물류 피킹 게임', 16, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5);
      const subBg = this.add.graphics();
      subBg.fillStyle(C.dark, 0.82); subBg.fillRoundedRect(W / 2 - sub.width / 2 - 14, 249, sub.width + 28, 26, 13);
      subBg.lineStyle(1, C.blueL, 0.8); subBg.strokeRoundedRect(W / 2 - sub.width / 2 - 13.5, 249.5, sub.width + 27, 25, 13);
      sub.setDepth(1); subBg.setDepth(0.9);
      const l1 = txt(this, 0, 306, 'INPLANT ', 50, '#ffffff', { fontStyle: 'bold' }).setOrigin(0, 0.5).setShadow(0, 3, '#000000', 10, false, true);
      const l2 = txt(this, 0, 306, 'PICKER', 50, HEX(C.blueL), { fontStyle: 'bold' }).setOrigin(0, 0.5).setShadow(0, 3, '#000000', 10, false, true);
      l1.x = (W - l1.width - l2.width) / 2; l2.x = l1.x + l1.width;
      const bar = this.add.graphics(); bar.fillStyle(C.yellow, 1); bar.fillRoundedRect(W / 2 - 30, 340, 60, 5, 2.5);

      // 로그인하지 않았으면 게임 대신 로그인 안내
      if (!ME) {
        metalPanel(this, W / 2, 505, 500, 250, 'guide');
        txt(this, W / 2, 448, '홈페이지에 로그인한 직원만\n이용할 수 있습니다', 25, UI.white, { fontStyle: '800', align: 'center', lineSpacing: 10 }).setOrigin(0.5);
        txt(this, W / 2, 518, '로그인한 뒤 메뉴의 [피킹 게임]에서 다시 들어오세요', 16, UI.sub, { fontStyle: '500', align: 'center' }).setOrigin(0.5);
        const lb = panelButton(this, W / 2, 582, 440, 66, 'blue', () => { location.href = HOME; });
        lb.content.add(txt(this, 0, 0, '홈페이지에서 로그인', 23, '#ffffff', { fontStyle: '800' }).setOrigin(0.5));
        this.drawGuide(650);
        return;
      }

      // 게임 모드 카드 2개(나란히, 구조 같음): 기본 = 블루 메탈, 타임어택 = 다크 메탈 + 금 테두리
      const bestText = {};
      const card = (x, mode) => {
        const ta = mode === 'ta';
        const b = panelButton(this, x, 466, 244, 176, ta ? 'dark' : 'blue', () => this.scene.start('Play', { mode }));
        const k = b.content;
        // 꼬리표
        const chipT = txt(this, 0, -62, ta ? '월간 순위' : '연습', 15, ta ? HEX(C.ink) : UI.white, { fontStyle: '800' }).setOrigin(0, 0.5);
        const cw = chipT.width + 18, chip = this.add.graphics();
        if (ta) { chip.fillStyle(0xf5c542, 1); chip.fillRoundedRect(-106, -75, cw, 26, 13); chip.fillStyle(0xffffff, 0.35); chip.fillRoundedRect(-104, -74, cw - 4, 8, 4); }
        else { chip.fillStyle(0xffffff, 0.16); chip.fillRoundedRect(-106, -75, cw, 26, 13); chip.lineStyle(1, 0xffffff, 0.45); chip.strokeRoundedRect(-105.5, -74.5, cw - 1, 25, 13); }
        chipT.x = -106 + 9;
        k.add([chip, chipT,
          this.add.image(76, -44, ta ? 'ui_stopwatch' : 'ui_clipboard').setDisplaySize(74, 74),
          txt(this, -106, -18, ta ? '타임어택' : '기본 모드', 27, UI.white, { fontStyle: '800', letterSpacing: -0.5 }).setOrigin(0, 0.5)
            .setShadow(0, 1, 'rgba(0,0,0,0.35)', 2, false, true),
          txt(this, -106, 14, ta ? '90초 동안 최대한 많이 출하' : '주문 1건을 빠르고 정확하게', 15, ta ? UI.sub : '#d6e4ff', { fontStyle: '500' }).setOrigin(0, 0.5)]);
        // 새긴 듯한 구분선(어두운 줄 + 밝은 줄)
        const ln = this.add.graphics();
        ln.lineStyle(1, 0x000000, 0.3); ln.lineBetween(-106, 33, 106, 33);
        ln.lineStyle(1, 0xffffff, 0.14); ln.lineBetween(-106, 34, 106, 34);
        k.add(ln);
        k.add(txt(this, -106, 46, '최고 기록', 15, ta ? UI.sub : '#c9dcff', { fontStyle: '600' }).setOrigin(0, 0.5));
        bestText[mode] = txt(this, -106, 68, fmtNum(best[mode]) + '점', 19, UI.gold, { fontStyle: '700' }).setOrigin(0, 0.5);
        k.add(bestText[mode]);
        // 시작 버튼(조작 패널 버튼처럼 튀어나온 알약 모양). 카드 전체를 눌러도 시작
        const pill = metalPanel(this, 64, 58, 88, 36, ta ? 'pillT' : 'pillB');
        k.add([pill,
          txt(this, 46, 58, '시작', 17, ta ? UI.gold : '#ffffff', { fontStyle: '800' }).setOrigin(0.5).setShadow(0, 1, 'rgba(0,0,0,0.4)', 2, false, true),
          this.add.image(84, 58, ta ? 'ui_arrowG' : 'ui_arrowW').setDisplaySize(26, 26)]);
        return b;
      };
      card(142, 'basic');
      card(398, 'ta');

      // 월간 순위 · 시상대
      let rankBox = null;
      if (CAN_SEE_RANK) {
        const rb = panelButton(this, W / 2, 602, 500, 74, 'rank', () => { location.href = RANK_URL; });
        rb.content.add([this.add.image(-212, -1, 'ui_trophy').setDisplaySize(66, 66),
          txt(this, -176, -14, '월간 순위 · 시상대 보기', 20, UI.gold, { fontStyle: '800', letterSpacing: -0.3 }).setOrigin(0, 0.5),
          this.add.image(222, 0, 'ui_arrowG').setDisplaySize(28, 28)]);
        rankBox = this.add.container(0, 0); rb.content.add(rankBox);
        richLine(this, rankBox, -176, 16, [[RANKED ? '이번 달 내 순위를 불러오는 중' : '열람 전용 계정은 순위에 들어가지 않습니다', 15, UI.sub]]);
      } else {
        txt(this, W / 2, 602, '이 계정은 게임만 할 수 있고\n월간 순위에는 들어가지 않습니다', 17, UI.sub, { fontStyle: '500', align: 'center', lineSpacing: 6 }).setOrigin(0.5);
      }

      this.drawGuide(656);

      // 서버 기록: 이번 달 순위와 모드별 최고점
      if (CAN_SEE_RANK) {
        Api.call('gameRank', {}).then((d) => {
          const m = d.mine || {};
          // 서버 최고점을 휴대폰에도 저장한다. 새 휴대폰에서 낮은 점수가 '최고기록 갱신'으로 뜨지 않게(화면을 벗어났어도 저장)
          const saved = loadBest();
          saved.basic = Math.max(saved.basic || 0, m.bestBasic || 0);
          saved.ta = Math.max(saved.ta || 0, m.bestTa || 0);
          saveBest(saved);
          if (!this.alive) return;
          ['basic', 'ta'].forEach((k) => bestText[k].setText(fmtNum(saved[k]) + '점'));
          if (!RANKED) return;
          if (m.rank) {
            richLine(this, rankBox, -176, 16, [['이번 달 내 순위 ', 15, UI.sub], [m.rank + '위', 16, UI.gold, '800'],
              [' (' + d.total + '명 중) · ', 15, UI.sub], [fmtNum(m.score) + '점', 16, UI.white, '700']]);
          } else richLine(this, rankBox, -176, 16, [['이번 달 타임어택 기록이 아직 없습니다', 15, UI.sub]]);
        }, () => {
          if (this.alive && RANKED && rankBox) richLine(this, rankBox, -176, 16, [['순위를 불러오지 못했습니다', 15, UI.sub]]);
        });
      }
    }

    // 게임 방법: 읽기 쉬운 것이 먼저. 딥 네이비 패널 + 입체 번호 배지 + 밝은 회색 글
    drawGuide(y) {
      const h = H - 18 - y;
      metalPanel(this, W / 2, y + h / 2, 500, h, 'guide');
      this.add.image(48, y + 27, 'ui_manual').setDisplaySize(42, 42);
      txt(this, 70, y + 27, '게임 방법', 18, UI.gold, { fontStyle: '800' }).setOrigin(0, 0.5);
      const steps = [
        '주문서에서 상품과 위치(예: A-1)를 확인',
        '선반을 누르면 지게차가 그 앞으로 이동',
        '맞는 상품과 수량을 골라 [담기]',
        '다 담으면 [출하하기] · 잘못 담으면 감점'
      ];
      const step = (h - 54) / steps.length;
      steps.forEach((s0, i) => {
        const cy = y + 54 + step * (i + 0.5);
        this.add.image(52, cy, 'ui_badge').setDisplaySize(36, 36);
        txt(this, 51, cy, String(i + 1), 15, '#ffffff', { fontStyle: '800' }).setOrigin(0.5).setShadow(0, 1, 'rgba(0,0,0,0.45)', 2, false, true);
        txt(this, 78, cy, s0, 16, '#d3dde9', { fontStyle: '500' }).setOrigin(0, 0.5);
      });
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
      this.rackMarks = []; this.selected = null; this.selFx = null; this.pathKey = '';
      this.lastTick = 0;
      this.clock = performance.now();   // 게임 시간은 실제 시계로 잰다

      V3.init(this, MAP3D);
      this.webgl = this.game.renderer.type === Phaser.WEBGL;
      this.drawMap();
      this.marker = this.add.graphics().setDepth(1.5);
      // 논리 위치: 길찾기·거리·칸 판정은 이 값으로만 한다(예전 평면 지도와 같은 좌표)
      this.lp = { x: START.c * TILE + TILE / 2, y: MAP_Y + START.r * TILE + TILE / 2 };
      this.dir = 'up'; this.fkKey = '';
      this.fkSh = V3.sprite(this, 'fork_up_sh', 0, 0).setDepth(1).setAlpha(0.45);
      this.fk = V3.sprite(this, 'fork_up', 0, 0);
      // 선반 뒤로 가면 가려진 부분만 파란 윤곽으로 비친다(가린 물체 모양으로 잘라 냄, WebGL)
      this.ghost = V3.sprite(this, 'fork_up', 0, 0).setDepth(3.9).setTintFill(0x4d91ff).setAlpha(0.5).setVisible(false);
      this.ghostBy = null;
      this.placeWorker(0);

      this.buildFrame();
      this.pathG = this.add.graphics().setDepth(1.4);
      this.buildHud();
      this.buildShip();
      this.setupInput();
      this.newOrder();
      this.toast(this.mode === 'ta' ? '90초 시작! 주문을 최대한 많이 출하하세요' : '선반을 누르면 그 앞으로 걸어갑니다');
    }

    // --- 지도 그리기(3D 그림) ---
    drawMap() {
      const g = this.add.graphics().setDepth(0.5);
      // 화면 나눔: 상태줄 0~70, 주문서 70~299, 창고 그림 299~836(바닥 그림 크기 그대로), 출하 영역 836~960
      g.fillStyle(C.dark, 1); g.fillRect(0, 0, W, 70);
      g.fillStyle(C.bg, 1); g.fillRect(0, 70, W, 230);
      g.fillStyle(C.dark, 1); g.fillRect(0, SHIP_TOP, W, H - SHIP_TOP);
      g.fillStyle(C.blueL, 0.25); g.fillRect(0, 70, W, 1); g.fillRect(0, SHIP_TOP, W, 1);
      // 창고 바닥 한 장(바닥선, 통로, 출하장, 상차 도크까지 그려져 있음)
      V3.sprite(this, 'floor', 0, 0).setDepth(0);
      // 앞뒤를 가리는 물체: 선반 8개와 팔레트 대기 구역 2곳
      this.occluders = [];
      const addOcc = (img) => {
        const o = { img, mask: this.webgl ? img.createBitmapMask() : null };
        this.occluders.push(o);
        return o;
      };
      RACKS.forEach((rk) => {
        // 선반마다 실린 물건이 다른 그림(이름판 글자도 그림에 들어 있음)
        V3.sprite(this, 'rack_' + rk.id + '_sh', rk.c0, rk.row).setDepth(1).setAlpha(0.42);
        rk.img = V3.sprite(this, 'rack_' + rk.id, rk.c0, rk.row).setDepth(V3.depthAt(rk.row + 0.5));
        addOcc(rk.img);
      });
      [0, 13].forEach((c0) => {
        V3.sprite(this, 'pal_sh', c0, 13).setDepth(1).setAlpha(0.42);
        addOcc(V3.sprite(this, 'pal', c0, 13).setDepth(V3.depthAt(13.2)));
      });
      // 누름 판정은 앞쪽(화면 아래) 물체부터 본다
      this.rackHit = RACKS.slice().sort((p, q) => q.row - p.row);
    }

    // --- 창고 영역 위·아래의 금속 틀 ---
    buildFrame() {
      const g = this.add.graphics().setDepth(19);
      const bar = (y) => {
        g.fillStyle(0x0b1d39, 1); g.fillRect(0, y, W, 6);
        g.fillStyle(0x79aef7, 0.55); g.fillRect(0, y, W, 1);
        g.fillStyle(0x000000, 0.45); g.fillRect(0, y + 5, W, 1);
        for (let x = 12; x < W; x += 64) { g.fillStyle(0x4d6c99, 1); g.fillCircle(x, y + 3, 1.6); }
      };
      bar(295); bar(SHIP_TOP - 3);
      g.fillStyle(0x000000, 0.16); g.fillRect(0, 301, W, 5);
    }

    // --- 위쪽 상태줄 ---
    buildHud() {
      // 산업용 계기판: 메뉴 + 계기 4개(시간, 점수, 이동거리, 오피킹). 아이콘·이름은 위, 숫자는 아래
      const d = 21;
      const menuBtn = panelButton(this, 39, 35, 62, 54, 'home', () => this.askQuit());
      menuBtn.content.add([icon(this, 0, -10, 'menu', 24), txt(this, 0, 13, '메뉴', 16, UI.white, { fontStyle: 'bold' }).setOrigin(0.5)]);
      // 누르는 곳은 보이는 것보다 넓게(손가락 크기)
      menuBtn.list[menuBtn.list.length - 1].input.hitArea.setTo(-6, -8, 74, 70);
      menuBtn.setDepth(d);
      const x0 = 78, tw = (W - 6 - x0) / 4, w = Math.floor(tw - 6);
      const tiles = [
        ['time', this.mode === 'ta' ? '남은 시간' : '작업 시간', 'stopwatch', UI.white],
        ['score', '점수', 'star', UI.gold],
        ['move', '이동거리', 'route', UI.white],
        ['mis', '오피킹', 'warn', UI.sub]
      ];
      this.hud = {}; this.hudTile = {};
      tiles.forEach(([k, label, ic, col], i) => {
        const cx = Math.round(x0 + i * tw + 3 + w / 2);
        const bg = metalPanel(this, cx, 35, w, 54, 'hud').setDepth(20);
        const t = txt(this, 0, 22, label, 15, UI.sub, { fontStyle: 'bold' }).setOrigin(0, 0.5).setDepth(d);
        const iw = 20 + 4 + t.width;
        t.x = cx - iw / 2 + 24;
        const im = k === 'time'
          ? this.add.image(cx - iw / 2 + 10, 21, 'ui_stopwatch').setDisplaySize(23, 23)
          : icon(this, cx - iw / 2 + 10, 21, ic, 22);
        im.setDepth(d);
        this.hudTile[k] = { bg, w, style: 'hud', icon: im };
        this.hud[k] = digits(this, cx, 45, 24, col, k === 'move' ? 'm' : '').set(k === 'time' ? '0:00' : '0').setDepth(d);
      });
      this.hudScore = { x: this.hud.score.x - 40 };   // 점수 떠오르는 글자 위치
      this.shownScore = 0; this.shownMis = 0;
      // 타임어택: 남은 시간 막대(상태줄 아래 끝)
      if (this.mode === 'ta') { this.taBar = this.add.graphics().setDepth(d); this.taBarW = -1; }
    }
    hudStyle(k, style) {
      const t = this.hudTile[k];
      if (t.style === style) return;
      t.style = style;
      t.bg.setTexture(panelTexture(this, style, t.w, 54, 'n'));
    }

    updateHud() {
      const ta = this.mode === 'ta';
      const t = ta ? Math.max(0, TA_TIME - this.elapsed) : this.elapsed;
      this.hud.time.set(ta ? fmtTime(Math.ceil(t)) : fmtTime(t));
      // 시간 색: 타임어택은 30초부터 주황·15초부터 빨강, 기본 모드는 목표의 80%부터 금색·넘으면 주황
      let col = UI.white, warn = false;
      if (ta) {
        if (t < 15) { col = '#ff6b72'; warn = true; } else if (t < 30) col = '#f39a38';
      } else if (this.order) {
        const used = this.orderElapsed();
        if (used > this.order.target) { col = '#f39a38'; warn = true; }
        else if (used > this.order.target * 0.8) col = UI.gold;
      }
      this.hud.time.tint(col); this.hudStyle('time', warn ? 'hudWarn' : 'hud');
      const sc = Math.round(this.score);
      this.hud.score.set(fmtNum(sc));
      if (sc !== this.shownScore) {
        if (sc > this.shownScore) this.pop(this.hud.score, 1.22);
        this.shownScore = sc;
      }
      this.hud.move.set(String(Math.round(this.distPx / TILE)));
      const mis = this.stats.mispick;
      this.hud.mis.set(String(mis)).tint(mis ? '#f39a38' : UI.sub);
      if (mis !== this.shownMis) {
        this.shownMis = mis;
        this.hudStyle('mis', 'hudWarn');
        this.pop(this.hud.mis, 1.3);
        const im = this.hudTile.mis.icon;
        this.tweens.add({ targets: im, angle: { from: -16, to: 16 }, duration: 70, yoyo: true, repeat: 2, onComplete: () => im.setAngle(0) });
        this.time.delayedCall(900, () => this.hudStyle('mis', 'hud'));
      }
      if (this.taBar) {
        const bw = Math.round((W - 16) * t / TA_TIME);
        if (bw !== this.taBarW) {
          this.taBarW = bw;
          this.taBar.clear();
          this.taBar.fillStyle(C.tile, 1); this.taBar.fillRoundedRect(8, 65, W - 16, 4, 2);
          if (bw > 0) { this.taBar.fillStyle(t < 15 ? C.red : C.yellow, 1); this.taBar.fillRoundedRect(8, 65, bw, 4, 2); }
        }
      }
    }
    pop(target, k) {
      this.tweens.killTweensOf(target);
      target.setScale(1);
      this.tweens.add({ targets: target, scale: k, duration: 110, yoyo: true, ease: 'Quad.easeOut' });
    }

    // --- 조작: 누르기와 끌기 ---
    setupInput() {
      // 누르는 영역: 창고 그림 전체(위쪽 벽부터 출하장 앞 턱까지)
      const zTop = 300, zBot = MAP3D + ROWS * V3.rowH + 20;
      const mapZone = this.add.zone(W / 2, (zTop + zBot) / 2, W, zBot - zTop).setInteractive();
      mapZone.on('pointerdown', (p) => {
        if (this.modal || this.over) return;
        this.drag = { x: p.worldX, y: p.worldY, moved: false, last: -1 };
      });
      this.input.on('pointermove', (p) => {
        const d = this.drag;
        if (!d || this.modal || this.over || !p.isDown) return;
        if (!d.moved && Math.hypot(p.worldX - d.x, p.worldY - d.y) < 14) return;
        d.moved = true;
        const t = this.groundTile(p.worldX, p.worldY);
        if (!t || t.i === d.last) return;
        d.last = t.i;
        if (WALK[t.i]) { this.pendingRack = null; this.shipPending = false; this.selectRack(null); this.goTo([t.i]); }
      });
      this.input.on('pointerup', (p) => {
        const d = this.drag; this.drag = null;
        if (!d || this.modal || this.over) return;
        const t = this.screenTile(p.worldX, p.worldY);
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
          else if (WALK[t.i]) { this.pendingRack = null; this.shipPending = false; this.selectRack(null); this.goTo([t.i]); }
        });
      }
    }

    tileAt(x, y) {
      const c = Math.floor(x / TILE), r = Math.floor((y - MAP_Y) / TILE);
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return null;
      return { c, r, i: idx(c, r) };
    }
    curTile() { return this.tileAt(this.lp.x, this.lp.y); }

    /* 화면 → 바닥 칸(그림 높이는 보지 않음). 끌어서 걷기에 쓴다. */
    groundTile(x, y) {
      const g = V3.toGrid(x, y);
      const c = Math.floor(g.c), r = Math.floor(g.r);
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return null;
      return { c, r, i: idx(c, r) };
    }
    /* 화면 → 누른 칸. 선반 그림(위로 솟은 부분 포함)의 보이는 곳을 누르면 그 선반 칸으로 본다. */
    screenTile(x, y) {
      for (const rk of this.rackHit) {
        if (!this.hitImage(rk.img, x, y)) continue;
        const c = Math.max(rk.c0, Math.min(rk.c1, Math.floor(x / TILE)));
        return { c, r: rk.row, i: idx(c, rk.row) };
      }
      return this.groundTile(x, y);
    }
    hitImage(img, x, y) {
      if (!img.getBounds().contains(x, y)) return false;
      const lx = Math.floor((x - img.x) / img.scaleX + img.displayOriginX);
      const ly = Math.floor((y - img.y) / img.scaleY + img.displayOriginY);
      const a = this.textures.getPixelAlpha(lx, ly, img.texture.key);
      return a === null || a > 40;
    }

    tapTile(t) {
      this.shipPending = false;
      const ri = RACK_AT[t.i];
      this.selectRack(ri >= 0 ? RACKS[ri] : null);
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
      this.pathKey = null;
      let from, pre = [];
      if (this.path.length) { from = this.path[0]; pre = [from]; }
      else {
        const cur = this.curTile(); from = cur.i;
        const cx = cur.c * TILE + TILE / 2, cy = MAP_Y + cur.r * TILE + TILE / 2;
        if (Math.hypot(this.lp.x - cx, this.lp.y - cy) > 0.5) pre = [from];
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
      const p = V3.project(c + 0.5, r + 0.5);           // 바닥에 누운 원(납작한 타원)
      const ew = 30, eh = 30 * V3.rowH / TILE;
      this.marker.clear();
      this.marker.lineStyle(3, C.blue, 0.9); this.marker.strokeEllipse(p.x, p.y, ew, eh);
      this.marker.fillStyle(C.blue, 0.25); this.marker.fillEllipse(p.x, p.y, ew, eh);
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
      // 머리줄: 주문서 아이콘 + 번호, (타임어택) 출하 건수, 목표시간 배지, 얇은 구분선
      c.add(this.add.image(28, 89, 'ui_clipboard').setDisplaySize(34, 34));
      const t1 = txt(this, 48, 89, '주문서', 19, UI.white, { fontStyle: 'bold' }).setOrigin(0, 0.5);
      c.add([t1, txt(this, 48 + t1.width + 7, 89, '#' + o.no, 22, UI.gold, { fontStyle: '800' }).setOrigin(0, 0.5)]);
      const badge = (xr, w, style, im, label, value, color) => {
        const cx = xr - w / 2;
        const a = txt(this, 0, 89, label, 15, UI.sub, { fontStyle: 'bold' }).setOrigin(0, 0.5);
        const b = txt(this, 0, 89, value, 17, color, { fontStyle: '800' }).setOrigin(0, 0.5);
        let x = cx - (22 + a.width + 5 + b.width) / 2;
        im.setPosition(x + 9, 89); x += 22;
        a.x = x; b.x = x + a.width + 5;
        c.add([metalPanel(this, cx, 89, w, 28, style), im, a, b]);
        return xr - w - 8;
      };
      const xr = badge(W - 14, 112, 'badge', this.add.image(0, 0, 'ui_stopwatch').setDisplaySize(22, 22), '목표', fmtTime(o.target), UI.white);
      if (this.mode === 'ta') badge(xr, 112, 'badgeG', icon(this, 0, 0, 'box', 22), '출하', this.stats.orders + '건', UI.gold);
      const line = this.add.graphics();
      line.fillStyle(0x000000, 0.4); line.fillRect(14, 106, W - 28, 1);
      line.fillStyle(0x4d91ff, 0.45); line.fillRect(14, 107, W - 28, 1);
      c.add(line);
      // 상품 카드: 2개 이하면 가로로 길게 한 줄씩, 3~4개면 2칸씩
      const wide = o.lines.length <= 2;
      o.lines.forEach((l, i) => {
        const col = wide ? 0 : i % 2, row = wide ? i : (i / 2) | 0;
        const w = wide ? W - 28 : 250, h = 76;
        const x0 = 14 + col * 262, y0 = 112 + row * 84;
        const card = this.add.container(x0 + w / 2, y0 + h / 2);
        const lx = -w / 2, ty = -h / 2;                 // 카드 안 좌표의 왼쪽 위
        const bg = metalPanel(this, 0, 0, w, h, 'card');
        const well = this.add.graphics();               // 상품 그림 자리(살짝 들어간 칸)
        well.fillStyle(0x0b1f3a, 0.09); well.fillRoundedRect(lx + 7, ty + 7, 60, 62, 9);
        well.fillStyle(0xffffff, 0.7); well.fillRoundedRect(lx + 8, ty + 67, 58, 1.5, 0.7);
        const pic = this.add.image(lx + 37, ty + 38, 'ico_' + l.p.id).setDisplaySize(70, 70);
        const name = txt(this, lx + 75, ty + 20, l.p.name + ' ' + l.p.code, 17, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0, 0.5);
        const max = w - 75 - 34;
        if (name.width > max) name.setScale(max / name.width, 1);
        // 위치 코드: 밝은 파랑 칸 + 굵은 네이비 글자
        const code = txt(this, lx + 98, ty + 47, l.p.loc, 17, HEX(C.bg), { fontStyle: '800' }).setOrigin(0, 0.5);
        const chip = this.add.graphics(), cw = code.width + 33;
        chip.fillStyle(0x4d91ff, 0.55); chip.fillRoundedRect(lx + 74, ty + 36, cw, 24, 7);
        chip.fillStyle(0xdbe9ff, 1); chip.fillRoundedRect(lx + 74, ty + 35, cw, 23, 7);
        chip.fillStyle(0xffffff, 0.8); chip.fillRoundedRect(lx + 77, ty + 36.5, cw - 6, 2, 1);
        const pin = icon(this, lx + 86, ty + 46.5, 'pin', 18);
        const num = txt(this, w / 2 - 12, ty + 47, '', 21, HEX(C.ink), { fontStyle: '800' }).setOrigin(1, 0.5);
        const check = icon(this, w / 2 - 18, ty + 18, 'check', 27).setVisible(false);
        const bar = this.add.graphics();
        const flash = this.add.graphics();
        flash.fillStyle(0xf39a38, 0.34); flash.fillRoundedRect(lx, ty, w, h, 12);
        flash.lineStyle(3, 0xf39a38, 1); flash.strokeRoundedRect(lx + 1, ty + 1, w - 2, h - 2, 11);
        const warn = icon(this, w / 2 - 18, ty + 18, 'warn', 28);
        flash.setAlpha(0); warn.setAlpha(0);
        card.add([bg, well, pic, name, chip, pin, code, num, bar, check, flash, warn]);
        c.add(card);
        l.ui = { card, bg, num, check, bar, flash, warn, x0, y0, w, h, style: 'card', done: false };
      });
      // 주문 전체 진행 막대(창고 그림 바로 위)
      this.orderBar = this.add.graphics();
      c.add(this.orderBar);
    }

    refreshOrder() {
      let picked = 0, total = 0;
      this.order.lines.forEach((l) => {
        picked += l.picked; total += l.qty;
        const u = l.ui, done = l.picked >= l.qty;
        // 카드 테두리: 아직 안 담음 파랑, 담는 중 노랑, 다 담음 초록
        const style = done ? 'cardDone' : (l.picked > 0 ? 'cardOn' : 'card');
        if (u.style !== style) { u.style = style; u.bg.setTexture(panelTexture(this, style, u.w, u.h, 'n')); }
        u.num.setText(l.picked + ' / ' + l.qty + '개');
        u.num.setColor(done ? '#14804f' : HEX(C.ink));
        const bx = -u.w / 2 + 75, bw = u.w - 87, by = u.h / 2 - 11;
        const f = Math.min(1, l.picked / l.qty);
        u.bar.clear();
        u.bar.fillStyle(0x0b1f3a, 0.16); u.bar.fillRoundedRect(bx, by, bw, 5, 2.5);
        if (f > 0) { u.bar.fillStyle(done ? C.green : 0xe8a91c, 1); u.bar.fillRoundedRect(bx, by, Math.max(5, bw * f), 5, 2.5); }
        u.check.setVisible(done);
        if (done && !u.done) {
          const s0 = u.check.scaleX;
          u.check.setScale(s0 * 0.2); this.tweens.add({ targets: u.check, scaleX: s0, scaleY: s0, duration: 260, ease: 'Back.easeOut' });
        }
        u.done = done;
      });
      const all = picked >= total;
      // 주문 전체 진행 막대
      const ob = this.orderBar, ow = W - 28;
      ob.clear();
      ob.fillStyle(0x050f1f, 1); ob.fillRoundedRect(14, 282, ow, 8, 4);
      if (picked > 0) {
        const fw = Math.max(8, ow * picked / total);
        ob.fillStyle(all ? C.green : C.blueL, 1); ob.fillRoundedRect(14, 282, fw, 8, 4);
        ob.fillStyle(0xffffff, 0.35); ob.fillRoundedRect(16, 283, fw - 4, 2, 1);
      }
      this.setShip(picked, total);
      this.refreshRackMarks();
      if (all && !this.allDoneShown) { this.allDoneShown = true; this.toast('다 담았습니다. [출하하기]를 누르세요'); }
      if (!all) this.allDoneShown = false;
    }

    flashLine(l) {
      const u = l.ui;
      this.pop(u.card, 1.04);
      const f = this.add.graphics().setDepth(22);
      f.fillStyle(0xffffff, 0.8); f.fillRoundedRect(u.x0, u.y0, u.w, u.h, 12);
      this.tweens.add({ targets: f, alpha: 0, duration: 450, onComplete: () => f.destroy() });
    }
    // 오피킹: 주문에 있는 상품이면 그 카드, 아니면 같은 선반의 카드(없으면 상태판만)를 주황으로 알린다
    warnLines(p) {
      let list = this.order.lines.filter((l) => l.p === p);
      if (!list.length) list = this.order.lines.filter((l) => l.p.rack === p.rack);
      list.forEach((l) => {
        const u = l.ui;
        this.tweens.killTweensOf([u.flash, u.warn]);
        u.flash.setAlpha(1); u.warn.setAlpha(1); u.check.setAlpha(0);
        this.tweens.add({ targets: [u.flash, u.warn], alpha: 0, delay: 650, duration: 350, onComplete: () => u.check.setAlpha(1) });
      });
    }

    // --- 창고 위 표시: 주문 상품이 있는 선반, 담기 끝난 선반, 지금 고른 선반, 이동 길 ---
    refreshRackMarks() {
      this.rackMarks.forEach((m) => m.destroy());
      this.rackMarks = [];
      RACKS.forEach((rk) => {
        const lines = this.order.lines.filter((l) => l.p.rack === rk);
        if (!lines.length) return;
        const left = lines.filter((l) => l.picked < l.qty);
        const done = !left.length;
        // 바닥의 은은한 띠
        const floor = this.add.graphics().setDepth(1.2);
        const p0 = V3.project(rk.c0, rk.row), p1 = V3.project(rk.c1 + 1, rk.row + 1);
        floor.fillStyle(done ? 0x26a269 : 0x2468d8, 0.2); floor.fillRoundedRect(p0.x - 7, p0.y - 3, p1.x - p0.x + 14, p1.y - p0.y + 9, 8);
        floor.lineStyle(2, done ? 0x26a269 : 0x4d91ff, 0.85); floor.strokeRoundedRect(p0.x - 7, p0.y - 3, p1.x - p0.x + 14, p1.y - p0.y + 9, 8);
        this.rackMarks.push(floor);
        // 선반 위 이름표: 담을 위치 코드, 끝나면 완료
        const label = done ? '완료' : left.map((l) => l.p.loc).sort().join(' · ');
        const t = txt(this, 0, 0, label, 15, done ? '#ffffff' : HEX(C.bg), { fontStyle: '800' }).setOrigin(0, 0.5);
        const w = t.width + 30;
        const g = this.add.graphics();
        g.fillStyle(0x000000, 0.3); g.fillRoundedRect(-w / 2 + 2, -9, w, 24, 11);
        g.fillStyle(done ? 0x26a269 : 0xf5f8fc, 1); g.fillRoundedRect(-w / 2, -12, w, 24, 11);
        g.lineStyle(1.5, done ? 0x9cf0c4 : 0x2468d8, 1); g.strokeRoundedRect(-w / 2, -12, w, 24, 11);
        t.x = -w / 2 + 22;
        const x = (rk.c0 + rk.c1 + 1) / 2 * TILE + 52, y = rk.img.getBounds().top + 4;
        const tag = this.add.container(x, y, [g, t, icon(this, -w / 2 + 11, -0.5, done ? 'check' : 'pin', 18)]).setDepth(15);
        this.rackMarks.push(tag);
      });
    }
    selectRack(rk) {
      if (this.selected === rk) return;
      this.selected = rk;
      if (this.selFx) { this.tweens.killTweensOf(this.selFx.list[0]); this.selFx.destroy(); this.selFx = null; }
      if (!rk) return;
      const name = 'rack_' + rk.id, m = V3.man.sprites[name], P = 8;
      const ol = this.add.image(rk.img.x, rk.img.y, outlineTexture(this, name))
        .setOrigin((m.ax + P) / (m.w + P * 2), (m.ay + P) / (m.h + P * 2)).setScale(rk.img.scaleX);
      const hi = this.add.image(rk.img.x, rk.img.y, 'v3d_' + name).setOrigin(rk.img.originX, rk.img.originY).setScale(rk.img.scaleX)
        .setTintFill(0x4d91ff).setAlpha(0.2);
      this.selFx = this.add.container(0, 0, [hi, ol]).setDepth(rk.img.depth + 0.01);
      this.tweens.add({ targets: hi, alpha: 0.08, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    // 이동 길: 지금 위치에서 목표 칸까지 작은 점(길 찾기 결과를 그대로 보여 주기만 한다)
    drawPath() {
      const key = this.path.length ? this.path.length + ':' + this.path[this.path.length - 1] : '';
      if (key === this.pathKey) return;
      this.pathKey = key;
      const g = this.pathG;
      g.clear();
      for (let i = 0; i < this.path.length - 1; i++) {
        const n = this.path[i], p = V3.project(n % COLS + 0.5, ((n / COLS) | 0) + 0.5);
        g.fillStyle(0xffffff, 0.9); g.fillEllipse(p.x, p.y, 10, 8);
        g.fillStyle(C.blue, 1); g.fillEllipse(p.x, p.y, 6, 5);
      }
    }

    // --- 아래쪽 출하 버튼 ---
    buildShip() {
      const w = 504, h = 94, y = (SHIP_TOP + H) / 2;
      const c = panelButton(this, W / 2, y, w, h, 'ship', () => this.onShip()).setDepth(20);
      const img = c.list[0], z = c.list[c.list.length - 1];
      // 완료(초록)로 바뀔 수 있게 눌림·보통 그림을 상태에 맞춰 직접 고른다
      let style = 'ship';
      const paint = (pressed) => img.setTexture(panelTexture(this, style, w, h, pressed ? 'p' : 'n'));
      z.on('pointerdown', () => paint(true));
      z.on('pointerup', () => paint(false));
      z.on('pointerout', () => paint(false));
      const box = icon(this, 0, -14, 'box', 44);
      const label = txt(this, 0, -14, '출하하기', 27, UI.white, { fontStyle: '800' }).setOrigin(0, 0.5);
      const count = txt(this, 0, -14, '', 27, UI.white, { fontStyle: '800' }).setOrigin(0, 0.5);
      const bar = this.add.graphics();
      const hint = txt(this, 0, 34, '', 16, '#e6f0ff', { fontStyle: 'bold' }).setOrigin(0.5);
      c.content.add([box, label, count, bar, hint]);
      this.shipBtn = c;
      this.ship = { box, label, count, bar, hint, wasAll: false, setStyle: (v) => { if (v !== style) { style = v; paint(false); } } };
    }
    setShip(picked, total) {
      const s = this.ship, all = picked >= total;
      s.setStyle(all ? 'shipDone' : 'ship');
      s.count.setText(picked + ' / ' + total + '개').setColor(all ? '#ffffff' : (picked ? UI.gold : UI.white));
      let x = -(56 + s.label.width + 18 + s.count.width) / 2;
      s.box.x = x + 22; x += 56; s.label.x = x; s.count.x = x + s.label.width + 18;
      // 진행 막대: 어두운 홈 + 파랑, 거의 다 담으면 밝은 하늘색, 다 담으면 연두
      const g = s.bar, bw = 440, f = total ? picked / total : 0;
      g.clear();
      g.fillStyle(0x04101f, 0.85); g.fillRoundedRect(-bw / 2, 12, bw, 10, 5);
      if (picked > 0) {
        const fw = Math.max(10, bw * f);
        g.fillStyle(all ? 0xa6ffcd : (f >= 0.7 ? 0x8fd0ff : 0x4d91ff), 1); g.fillRoundedRect(-bw / 2, 12, fw, 10, 5);
        g.fillStyle(0xffffff, 0.4); g.fillRoundedRect(-bw / 2 + 3, 13.5, fw - 6, 2.5, 1);
      }
      s.hint.setText(all ? '출하할 수 있습니다' : '남은 수량 ' + (total - picked) + '개');
      if (all && !s.wasAll) this.pop(this.shipBtn, 1.03);
      s.wasAll = all;
    }
    shipEffect() {
      const c = this.add.container(W / 2, 560).setDepth(120);
      const box = icon(this, 0, -22, 'box', 96), check = icon(this, 38, 6, 'check', 46);
      const t = txt(this, 0, 52, '출하 완료', 30, '#ffffff', { fontStyle: '800', stroke: '#0b1f3a', strokeThickness: 6 }).setOrigin(0.5);
      c.add([box, check, t]);
      c.setScale(0.5).setAlpha(0);
      this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
      this.tweens.add({ targets: c, y: 520, alpha: 0, delay: 750, duration: 320, onComplete: () => c.destroy() });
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
      if (this.modal) { this.modal.destroy(); this.modal = null; this.selectRack(null); }
    }

    confirmBox(msg, okLabel, cancelLabel, onOk, onCancel, withSound) {
      if (this.modal) return;
      const m = this.openModalBase(0);
      const h = withSound ? 356 : 270;
      const g = this.add.graphics();
      g.fillStyle(0xffffff, 1); g.fillRoundedRect(40, 360, 460, h, 20);
      m.add(g);
      m.add(this.add.zone(W / 2, 360 + h / 2, 460, h).setInteractive());
      if (withSound) {
        const b = makeButton(this, W / 2, 665, 420, 66, soundLabel(), { fill: 0x5b6b85, size: 21 }, () => { Sfx.toggle(); b.setLabel(soundLabel()); });
        m.add(b);
      }
      m.add(txt(this, W / 2, 445, msg, 20, HEX(C.ink), { align: 'center', lineSpacing: 8, wordWrap: { width: 410, useAdvancedWrap: true } }).setOrigin(0.5));
      m.add(makeButton(this, 160, 570, 200, 76, cancelLabel, { fill: C.navy2, size: 22 }, () => { this.closeModal(); if (onCancel) onCancel(); }));
      m.add(makeButton(this, 380, 570, 200, 76, okLabel, { fill: C.blue, size: 22 }, () => { this.closeModal(); onOk(); }));
    }

    askQuit() {
      if (this.over || this.modal) return;
      // 타임어택은 순위에 들어가므로 창을 열어도 시간이 흐른다. 기본 모드(연습)만 멈춘다
      const ta = this.mode === 'ta';
      this.paused = !ta;
      this.confirmBox((ta ? '타임어택 시간은 계속 흐릅니다.\n게임을 그만둘까요?' : '게임을 그만두고\n처음 화면으로 갈까요?') + '\n(이번 점수는 저장되지 않습니다)', '그만두기', '계속하기',
        () => { this.over = true; this.scene.start('Menu'); },
        () => { this.paused = false; }, true);
    }

    // --- 선반 창: 상품과 수량 고르기 ---
    openPick(rk) {
      if (this.modal || this.over) return;
      this.selectRack(rk);
      // 주문서는 보이게 두고 창고 그림 위에만 창을 띄운다
      const m = this.openModalBase(300);
      const py = 304, ph = 556;
      const g = this.add.graphics();
      g.fillStyle(0x000000, 0.25); g.fillRoundedRect(24, py + 6, 496, ph, 20);
      g.fillStyle(0xffffff, 1); g.fillRoundedRect(20, py, 500, ph, 20);
      g.fillStyle(C.bg, 1); g.fillRoundedRect(20, py, 500, 76, { tl: 20, tr: 20, bl: 0, br: 0 });
      g.fillStyle(C.yellow, 1); g.fillRoundedRect(38, py + 18, 40, 40, 8);
      m.add(g);
      m.add(this.add.zone(W / 2, py + ph / 2, 500, ph).setInteractive());
      m.add(txt(this, 58, py + 38, rk.id, 26, HEX(C.bg), { fontStyle: 'bold' }).setOrigin(0.5));
      m.add(txt(this, 90, py + 38, '선반', 24, '#ffffff', { fontStyle: 'bold' }).setOrigin(0, 0.5));
      m.add(makeButton(this, 448, py + 37, 120, 64, '닫기', { fill: C.navy2, size: 22, radius: 12 }, () => this.closeModal()));
      m.add(txt(this, W / 2, py + 97, this.mode === 'ta' ? '주문서의 위치와 규격을 확인해 [담기]' : '상품을 고르고 수량을 정한 뒤 [담기]', 17, '#5b6b85').setOrigin(0.5));

      const st = { sel: -1, qty: 1 };
      const marks = [];
      const cards = rk.products.map((p, i) => {
        const cx = 147 + i * 246, cy = py + 214, w = 226, h = 192;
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
          txt(this, cx - w / 2 + 12, cy - h / 2 + 16, p.loc, 17, HEX(C.gray), { fontStyle: 'bold' }).setOrigin(0, 0.5),
          this.add.image(cx, cy - 27, 'ico_' + p.id).setDisplaySize(100, 100),
          txt(this, cx, cy + 40, p.name, 20, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0.5),
          txt(this, cx, cy + 72, p.code, 24, HEX(variantColor(p.variant)), { fontStyle: 'bold' }).setOrigin(0.5),
          z]);
        // 주문에 있는 상품이면 남은 개수를 알려 준다. 타임어택은 정답이 되므로 알리지 않고, 다 담은 표시만 한다
        const tg = this.add.graphics();
        const tt = txt(this, cx + w / 2 - 18, cy - h / 2 + 16, '', 16, '#ffffff', { fontStyle: '800' }).setOrigin(1, 0.5);
        const mark = () => {
          const line = this.order.lines.find((l) => l.p === p);
          tg.clear();
          if (!line) return;
          const left = line.qty - line.picked;
          if (left && this.mode === 'ta') { tt.setText(''); return; }
          tt.setText(left ? '주문 ' + left + '개' : '담기 완료');
          tg.fillStyle(left ? C.blue : C.green, 1); tg.fillRoundedRect(cx + w / 2 - 26 - tt.width, cy - h / 2 + 4, tt.width + 16, 24, 12);
        };
        mark(); marks.push(mark);
        m.add([tg, tt]);
        return { draw };
      });

      const qy = py + 360;
      m.add(txt(this, 44, qy, '수량', 22, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0, 0.5));
      const qtyText = txt(this, 300, qy, '1', 48, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0.5);
      const setQty = (q) => { st.qty = Phaser.Math.Clamp(q, 1, 9); qtyText.setText(String(st.qty)); };
      m.add(makeButton(this, 196, qy, 84, 74, '−', { fill: C.navy2, size: 38 }, () => setQty(st.qty - 1)));
      m.add(qtyText);
      m.add(makeButton(this, 404, qy, 84, 74, '+', { fill: C.navy2, size: 38 }, () => setQty(st.qty + 1)));

      const fb = txt(this, W / 2, py + 528, '', 17, HEX(C.ink), { fontStyle: 'bold', align: 'center', wordWrap: { width: 460, useAdvancedWrap: true } }).setOrigin(0.5);
      const pickBtn = makeButton(this, W / 2, py + 460, 440, 76, '담기', { size: 30, radius: 16 }, () => {
        if (st.sel < 0) { fb.setColor(HEX(C.red)).setText('먼저 상품을 고르세요'); return; }
        const res = this.doPick(rk.products[st.sel], st.qty);
        marks.forEach((f) => f());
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
      if (bad) this.warnLines(p);
      Sfx.play(bad ? 'bad' : 'pick');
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
      this.selectRack(null);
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
      this.shipEffect(); this.selectRack(null);
      Sfx.play(complete ? 'ship' : 'part');
      this.stats.missing += miss; this.stats.timeBonus += timeBonus; this.stats.routeBonus += routeBonus; this.stats.orders++;
      this.score += timeBonus + routeBonus - penalty;
      const parts = [];
      if (complete) parts.push('시간 +' + timeBonus, '동선 +' + routeBonus);
      else parts.push('누락 ' + miss + '개 −' + penalty);
      if (this.mode === 'basic') {
        this.over = true;
        this.marker.clear(); this.pathG.clear(); this.updateHud();
        this.toast('출하 완료!  ' + parts.join(' · '));
        this.time.delayedCall(1100, () => this.gotoResult());
      } else {
        this.toast('주문 #' + o.no + ' 출하 완료  ' + parts.join(' · '));
        this.newOrder();
      }
    }

    timeUp() {
      this.over = true;
      Sfx.play('end');
      this.closeModal();
      this.path = []; this.marker.clear(); this.pathG.clear();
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
      const c = this.add.container(W / 2, MAP3D + 8).setDepth(90);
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

    // --- 지게차 그리기: 논리 위치 → 화면 ---
    placeWorker(bob) {
      const c = this.lp.x / TILE, r = (this.lp.y - MAP_Y) / TILE;
      const key = 'fork_' + this.dir;
      if (this.fkKey !== key) {
        this.fkKey = key;
        this.fk.setTexture('v3d_' + key); this.ghost.setTexture('v3d_' + key); this.fkSh.setTexture('v3d_' + key + '_sh');
      }
      V3.place(this.fk, key, c, r); V3.place(this.fkSh, key + '_sh', c, r);
      this.fk.y -= bob;
      this.fk.setDepth(V3.depthAt(r));
      // 지게차보다 앞에 있고 그림이 겹치는 물체가 있으면, 가려진 부분만 윤곽으로 보여 준다
      let by = null;
      if (this.webgl) {
        const fb = this.fk.getBounds();
        for (const o of this.occluders) {
          if (o.img.depth > this.fk.depth && Phaser.Geom.Intersects.RectangleToRectangle(fb, o.img.getBounds())) { by = o; break; }
        }
      }
      if (by) {
        V3.place(this.ghost, key, c, r); this.ghost.y = this.fk.y;
        if (this.ghostBy !== by) { this.ghost.setMask(by.mask); this.ghostBy = by; }
      }
      this.ghost.setVisible(!!by);
    }

    // --- 매 장면마다 ---
    update() {
      // 화면이 느리거나 다른 앱에 다녀와도 게임 시간은 실제 시계만큼 흐른다(멈춘 동안은 빼고)
      const now = performance.now(), real = Math.max(0, now - this.clock) / 1000;
      this.clock = now;
      if (this.over || this.paused) return;
      if (this.mode === 'basic' && sideways.matches) return;  // 눕혀서 화면이 가려진 동안(연습 모드만 멈춤)
      const dt = Math.min(real, 0.25);  // 한 번에 걷는 거리는 제한(순간이동 방지)
      this.elapsed += real;
      if (this.mode === 'ta' && this.elapsed >= TA_TIME) { this.elapsed = TA_TIME; this.updateHud(); this.timeUp(); return; }
      if (this.mode === 'ta') {
        const left = Math.ceil(TA_TIME - this.elapsed);
        if (left <= 10 && left !== this.lastTick) { this.lastTick = left; Sfx.play('tick'); }
      }

      let move = SPEED * dt;
      const moving = this.path.length > 0;
      while (move > 0 && this.path.length) {
        const n = this.path[0];
        const tx = (n % COLS) * TILE + TILE / 2, ty = MAP_Y + ((n / COLS) | 0) * TILE + TILE / 2;
        const dx = tx - this.lp.x, dy = ty - this.lp.y, d = Math.hypot(dx, dy);
        if (d > 0.01) this.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        if (d <= move) {
          this.lp.x = tx; this.lp.y = ty; this.distPx += d; move -= d; this.path.shift();
          if (!this.path.length) { this.arrive(); break; }
        } else {
          this.lp.x += dx / d * move; this.lp.y += dy / d * move; this.distPx += move; move = 0;
        }
      }
      if (moving) this.walkT += dt;
      this.placeWorker(moving ? Math.abs(Math.sin(this.walkT * 11)) * 1.2 : 0);
      this.drawPath();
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
      const grade = gradeOf(d.mode, s), acc = accuracyOf(s);
      txt(this, W / 2, 40, '작업 결과', 18, HEX(C.blueL), { fontStyle: 'bold' }).setOrigin(0.5);
      txt(this, W / 2, 74, MODE_NAME[d.mode], 28, '#ffffff', { fontStyle: 'bold' }).setOrigin(0.5);

      // 등급 + 총점 카드
      g.fillStyle(C.dark, 1); g.fillRoundedRect(24, 104, 492, 190, 20);
      g.lineStyle(1, C.tileLine, 1); g.strokeRoundedRect(24.5, 104.5, 491, 189, 20);
      const gc = GRADE_COLOR[grade];
      const badge = this.add.container(122, 199);
      const bg = this.add.graphics();
      bg.fillStyle(gc, 0.18); bg.fillCircle(0, 0, 70);
      bg.lineStyle(6, gc, 1); bg.strokeCircle(0, 0, 62);
      badge.add([bg,
        txt(this, 0, -6, grade, 74, HEX(gc), { fontStyle: 'bold' }).setOrigin(0.5),
        txt(this, 0, 42, '등급', 15, HEX(gc), { fontStyle: 'bold' }).setOrigin(0.5)]);
      badge.setScale(0).setAlpha(0);
      this.tweens.add({ targets: badge, scale: 1, alpha: 1, duration: 420, delay: 700, ease: 'Back.easeOut' });
      txt(this, 214, 140, '최종 점수', 16, HEX(C.gray), { fontStyle: 'bold' }).setOrigin(0, 0.5);
      const scoreT = txt(this, 212, 192, '0', 64, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(0, 0.5);
      const counter = { v: 0 };
      this.tweens.add({ targets: counter, v: d.score, duration: 900, ease: 'Cubic.easeOut', onUpdate: () => scoreT.setText(fmtNum(counter.v)) });
      if (d.isNew) {
        const nb = this.add.container(310, 254);
        const nbg = this.add.graphics(); nbg.fillStyle(C.yellow, 1); nbg.fillRoundedRect(-96, -17, 192, 34, 17);
        nb.add([nbg, txt(this, 0, 0, '최고기록 갱신!', 17, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0.5)]);
        this.tweens.add({ targets: nb, scale: { from: 0.94, to: 1.05 }, duration: 600, yoyo: true, repeat: -1 });
      } else {
        txt(this, 214, 254, '내 최고기록 ' + fmtNum(d.best) + '점', 17, HEX(C.sky), { fontStyle: 'bold' }).setOrigin(0, 0.5);
      }

      // 숫자 칸 6개
      const tiles = [
        ['총 작업시간', fmtTime(s.elapsed), '#ffffff'],
        ['이동거리', s.distM + 'm', '#ffffff'],
        ['오피킹', s.mispick + '회', s.mispick ? HEX(C.red) : '#ffffff'],
        ['피킹 정확도', Math.round(acc * 100) + '%', acc >= 0.95 ? HEX(C.green) : '#ffffff'],
        ['완료 주문', s.orders + '건', '#ffffff'],
        ['최고기록', d.isNew ? '갱신' : '유지', d.isNew ? HEX(C.yellow) : '#ffffff']
      ];
      tiles.forEach(([label, val, col], i) => {
        const x = 24 + (i % 3) * 166, y = 308 + ((i / 3) | 0) * 92, w = 160, h = 84;
        g.fillStyle(C.tile, 1); g.fillRoundedRect(x, y, w, h, 14);
        g.lineStyle(1, C.tileLine, 1); g.strokeRoundedRect(x + 0.5, y + 0.5, w - 1, h - 1, 14);
        txt(this, x + 14, y + 22, label, 16, '#8ea3c0', { fontStyle: 'bold' }).setOrigin(0, 0.5);
        txt(this, x + 14, y + 56, val, 28, col, { fontStyle: 'bold' }).setOrigin(0, 0.5);
      });

      // 점수 내역
      const sign = (n, s0) => (n ? s0 + fmtNum(n) : '0');
      const rows = [
        ['정확 피킹', s.correct + '개', sign(s.correct * PTS.correct, '+'), C.green],
        ['오피킹', s.mispick + '개', sign(s.mispick * PTS.mispick, '−'), C.red],
        ['주문 누락', s.missing + '개', sign(s.missing * PTS.missing, '−'), C.red],
        ['시간 보너스', '', sign(s.timeBonus, '+'), C.blue],
        ['동선 보너스', '', sign(s.routeBonus, '+'), C.blue]
      ];
      g.fillStyle(0xf4f7fc, 1); g.fillRoundedRect(24, 498, 492, 194, 18);
      rows.forEach((r, i) => {
        const y = 519 + i * 38;
        if (i) { g.lineStyle(1, 0xd3dce8, 1); g.lineBetween(44, y - 19, 496, y - 19); }
        txt(this, 46, y, r[0], 19, HEX(C.ink), { fontStyle: 'bold' }).setOrigin(0, 0.5);
        txt(this, 300, y, r[1], 17, HEX(C.gray)).setOrigin(1, 0.5);
        txt(this, 494, y, r[2], 21, HEX(r[3]), { fontStyle: 'bold' }).setOrigin(1, 0.5);
      });
      txt(this, W / 2, 708, '점수 기준: 정확 +' + PTS.correct + ' · 오피킹 −' + PTS.mispick + ' · 누락 −' + PTS.missing + ' (개당)', 15, HEX(C.gray)).setOrigin(0.5);
      txt(this, W / 2, 730, d.mode === 'ta' ? '등급: 출하 주문 수와 피킹 정확도로 매깁니다' : '등급: 피킹 정확도, 동선, 작업시간으로 매깁니다', 15, '#8ea3c0').setOrigin(0.5);

      // 기록 저장 상태
      g.fillStyle(0x163a6b, 1); g.fillRoundedRect(24, 750, 492, 52, 14);
      const status = txt(this, W / 2, 776, '', 16, '#ffffff', { fontStyle: 'bold', align: 'center', wordWrap: { width: 450, useAdvancedWrap: true } }).setOrigin(0.5);
      this.alive = true;
      this.events.once('shutdown', () => { this.alive = false; });
      const save = () => {
        status.setColor('#ffffff').setText('기록을 저장하는 중입니다');
        status.disableInteractive();
        Api.call('gameSave', {
          mode: d.mode, orders: s.orders, correct: s.correct, mispick: s.mispick, missing: s.missing,
          timeBonus: Math.round(s.timeBonus), routeBonus: Math.round(s.routeBonus), distM: Math.round(s.distM),
          elapsed: d.mode === 'ta' ? TA_TIME : Math.min(3600, Math.max(3, Math.round(s.elapsed)))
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

      makeButton(this, 145, 862, 242, 80, '다시 하기', { size: 26, radius: 18 }, () => this.scene.start('Play', { mode: d.mode }));
      makeButton(this, 395, 862, 242, 80, '처음 화면', { fill: C.navy2, size: 26, radius: 18, stroke: C.blueL }, () => this.scene.start('Menu'));
      if (CAN_SEE_RANK) {
        const link = txt(this, W / 2, 932, '월간 순위 · 시상대 보기 ▶', 19, HEX(C.yellow), { fontStyle: 'bold' }).setOrigin(0.5);
        const z = this.add.zone(W / 2, 932, 320, 44).setInteractive({ useHandCursor: true });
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
    audio: { noAudio: true },   // 효과음은 Sfx가 직접 낸다
    render: { antialias: true },
    banner: false,
    scene: [Boot, Menu, Play, Result]
  });
  // 눕혔다 세우면 그림 크기가 눕힌 때 크기로 남는 일이 있어, 화면 크기가 바뀌면 잠시 뒤 다시 맞춘다
  let fitT = 0;
  const refit = () => { clearTimeout(fitT); fitT = setTimeout(() => { game.scale.getParentBounds(); game.scale.refresh(); }, 300); };
  window.addEventListener('resize', refit);
  window.addEventListener('orientationchange', refit);
  // 시험용: 브라우저 콘솔에서 상태를 볼 수 있게 둔다
  window.__picker = { game, RACKS, PRODUCTS, findPath, optimalRoute, Sfx };
})();
