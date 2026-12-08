/* INPLANT PICKER 3D 그림 모듈 (2026-12-07 STEP 2 시안)
 * 게임 규칙(격자, 길찾기, 점수)은 건드리지 않고, 격자 좌표를 화면 좌표로 바꿔 그림만 그린다.
 * 그림은 Blender로 미리 구운 PNG다(tools/picker3d). 카메라는 돌리지 않고 앞으로 55도 기울인 고정 시점.
 *   화면 x = 열 * 36
 *   화면 y = MAP_TOP + 행 * 36 * sin(55도) - 높이(m) * 36 * cos(55도)
 */
(function () {
  const TILE = 36;
  // 그림 이름(파일은 .webp). 선반은 A~H 각자 그림, 그림자는 따로.
  const FILES = ['floor', 'pal', 'pal_sh', 'hero'];   // hero: 처음 화면 큰 그림
  'ABCDEFGH'.split('').forEach((L) => { FILES.push('rack_' + L, 'rack_' + L + '_sh'); });
  ['right', 'up', 'left', 'down'].forEach((d) => { FILES.push('fork_' + d, 'fork_' + d + '_sh'); });

  const V = {
    TILE,
    mapTop: 0, rowH: 0, zH: 0, k: 0.5, man: null,
    preload(scene, base) {
      scene.load.json('v3d_man', base + 'sprites.json');
      FILES.forEach((f) => scene.load.image('v3d_' + f, base + f + '.webp'));
    },
    init(scene, mapTop) {
      V.man = scene.cache.json.get('v3d_man');
      const t = V.man.tilt * Math.PI / 180;
      V.rowH = TILE * Math.sin(t);
      V.zH = TILE * Math.cos(t);
      V.k = TILE / V.man.ppm;
      V.mapTop = mapTop;
    },
    /* 격자(열 c, 행 r, 높이 z m) → 화면 */
    project(c, r, z) { return { x: c * TILE, y: V.mapTop + r * V.rowH - (z || 0) * V.zH }; },
    /* 화면 → 바닥 격자(높이 0) */
    toGrid(x, y) { return { c: x / TILE, r: (y - V.mapTop) / V.rowH }; },
    /* 앞뒤 순서: 바닥에서 앞쪽(행이 클수록)이 위에 그려진다. 2~3.7 사이(화면 글자·창은 20 이상) */
    depthAt(r) { return 2 + r * 0.1; },
    /* 구운 그림 하나를 격자 기준점에 놓는다 */
    sprite(scene, name, c, r) {
      const s = V.man.sprites[name];
      const p = V.project(c, r, 0);
      return scene.add.image(p.x, p.y, 'v3d_' + name).setOrigin(s.ax / s.w, s.ay / s.h).setScale(V.k);
    },
    place(img, name, c, r) {
      const s = V.man.sprites[name];
      const p = V.project(c, r, 0);
      img.setTexture('v3d_' + name).setOrigin(s.ax / s.w, s.ay / s.h).setPosition(p.x, p.y);
      return img;
    }
  };
  window.View3D = V;
})();
