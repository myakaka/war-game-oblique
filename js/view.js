/* =====================================================================
   사선 뷰: 칸 ↔ 화면 좌표 변환을 모은 곳 (DOM 없음. 게임 상태·규칙·안개와 무관)
   칸은 가로 cell, 세로 cellH(= round(cell × squash)) 직사각형. squash = 1 이면 평면 뷰와 같음.
   geo = { ox, oy (첫 칸의 왼쪽 위), cell, cellH, n }
   ===================================================================== */
const VIEW = {
  squash: 0.6,      // 세로 압축 비율 (?squash=0.4~1)
  unitHitUp: 0.5,   // 유닛 클릭 영역: 자기 칸 + 위로 칸 높이의 이 비율 (squash = 1 이면 쓰지 않음)
  touchSnap: 0.2,   // 터치: 칸 경계에서 이 비율(칸 높이) 안이면 가까운 유닛·공격 칸을 고름
};
(() => {
  if (typeof location === 'undefined') return;
  const m = /[?&]squash=([0-9.]+)/.exec(location.search);
  const v = m ? Number(m[1]) : NaN;
  if (v >= 0.4 && v <= 1) VIEW.squash = v;
})();

/* 사선 에셋 시험: 시나리오 → 지형 → 세워 그릴 그림. 화면 장식만, 끄기 ?props=0 */
const PROPS = {
  townGround: 'assets/terrain/ground_base.jpg',   // 마을 바닥 흙 질감
  // 분대를 낱장 3명으로 세워 그림 (지도 사진풍 테마만). 키 = 시나리오 → '진영:병종'. 값 = [파일, 키(40 = 칸 너비), 발 x, 발 y], 뒤 → 앞 순서
  squads: { hostomel: { 'def:infantry': [['infantry_a', 29, 21, 29], ['infantry_b', 23, 10, 37], ['infantry_c', 23.5, 30, 37]],
    'att:infantry': [['ru_infantry_a', 28, 21, 29], ['ru_infantry_b', 23, 10, 37], ['ru_infantry_c', 24, 30, 37]],
    'att:recon': [['ru_recon', 27, 20, 35]],
    'att:mortar': [['ru_mortar', 30, 20, 36]],
    'att:armor': [['ru_armor', 32, 20, 35]], 'att:artillery': [['ru_artillery', 30, 20, 35]],
    'def:signal': [['ua_signal', 29, 20, 35]], 'def:antitank': [['ua_antitank', 30, 20, 35]], 'def:artillery': [['ua_artillery', 30, 20, 35]],
    'att:antitank': [['ru_antitank', 30, 20, 35]], 'att:signal': [['ru_signal', 32, 20, 35]], 'def:armor': [['ua_armor', 32, 20, 35]] } },
  // 왼쪽을 향해 그린 분대: 지도 왼쪽 절반에서는 좌우로 뒤집어 가운데를 보게 함. 시나리오 → 진영
  faceCenter: { hostomel: ['att'] },
  // 유닛 그림만 줄여 건물과 크기를 맞춤 (링·배지·체력 막대는 그대로). soldier = 보병·정찰, other = 그 밖의 장비
  unitScale: { hostomel: { soldier: 0.62, other: 0.78, mortar: 0.7, signal: 0.62, antitank: 0.72, artillery: 0.9, armor: 0.9 } },   // 병종 이름 값이 있으면 그것이 우선
  big: 1.3,     // 건물 그림 너비에 곱함 (한 칸 걸러 큰 건물)
  small: 0.9,   // 사이 칸의 작은 집 (덤불과 함께)
  jitter: [0.12, 0.1],   // 칸마다 어긋나는 폭: [좌우, 위아래] (칸 너비 비율)
  startZoom: 1.8,   // 전투 시작 때 내 부대를 가운데 두고 확대 (1 = 전체 보기)
  on: !(typeof location !== 'undefined' && /[?&]props=0(&|$)/.test(location.search)),
  // [파일 이름, 칸 너비에 대한 그림 너비]. 칸 좌표로 골라 판마다 같은 모습
  // 큰 시설 (칸에 세워 그림): [파일, 행, 왼쪽 열, 너비(칸)]. 그 칸들에는 일반 건물을 그리지 않음
  landmarks: { hostomel: [['hangar_arch', 6, 8, 2.4], ['hangar_damaged', 10, 9, 2.3], ['control_tower', 9, 12, 0.65], ['barracks_long', 10, 12, 2.4],
    ['barracks_long', 12, 13, 2.4], ['fuel_tanks', 13, 13, 0.9], ['plane_wreck', 10, 7, 2],
      // 공항 소품: 낮고 가는 장식 (게임 효과 없음)
      ['windsock', 2, 8, 0.5], ['approach_light', 1, 6, 0.75], ['approach_light', 14, 6, 0.75], ['floodlight', 8, 7, 0.45], ['floodlight', 12, 9, 0.45],
      ['radar', 8, 12, 0.75], ['guard_booth', 11, 11, 0.9], ['pole', 14, 12, 0.3], ['pole', 11, 15, 0.3],
      ['fence_ew', 8, 13, 1], ['fence_ew', 8, 14, 1], ['fence_ns', 9, 15, 0.3], ['fence_ns', 10, 15, 0.3]] },
  // 사선 엄폐물: 종류 → 너비(칸). turn = 방향별 그림 (_ns: 동·서향, _ew: 남·북향). 이 목록이 있는 시나리오는 평면 엄폐물 그림을 그리지 않음
  covers: { hostomel: { sandbag: { turn: true, ns: 0.38, ew: 0.95 }, wall: { turn: true, ns: 0.36, ew: 0.98 }, wreck: { turn: true, ns: 0.34, ew: 0.8 },
    rock: { w: 0.78 }, crater: { w: 0.85 }, rubble: { w: 0.82 }, bush: { w: 0.8 } } },
  hostomel: { city: [['building_a', 0.95], ['building_b', 0.78], ['building_c', 1], ['building_d', 1], ['building_e', 0.95], ['building_f', 0.95]],
    forest: [['tree_a', 0.28], ['tree_b', 0.36], ['tree_c', 0.62], ['tree_d', 0.4], ['tree_e', 0.42], ['tree_f', 0.32]] },
  trees: [[0.04, 0.3], [0.52, 0.2], [0.28, 0]],   // 숲 한 칸의 나무 자리 [왼쪽, 바닥에서] (칸 너비 비율, 뒤 → 앞 순서)
};

/* 우글레다르 (파괴된 탄광 마을). 병사·장비는 호스토멜과 같은 그림을 진영 id(ua·ru)로 연결. 지형·규칙과 무관한 장식 */
PROPS.squads.vuhledar = Object.fromEntries(Object.entries(PROPS.squads.hostomel).map(([k, v]) => [k.replace('def:', 'ua:').replace('att:', 'ru:'), v]));
Object.assign(PROPS.squads.vuhledar, { 'ua:recon': [['ua_recon', 27, 20, 35]], 'ua:mortar': [['ua_mortar', 30, 20, 36]] });
PROPS.unitScale.vuhledar = PROPS.unitScale.hostomel;
PROPS.vuhledar = { city: [['building_e', 0.95], ['building_f', 0.95]], forest: PROPS.hostomel.forest };
PROPS.landmarks.vuhledar = [['apartment_ruin_a', 13, 8, 2.1], ['apartment_ruin_b', 13, 5, 1.45], ['headframe', 1, 1, 1.4]];
PROPS.openCells = { vuhledar: [[12, 6], [12, 7], [13, 6], [13, 7]] };   // 건물을 세우지 않는 마을 칸 (거점의 유닛이 가려지지 않게): 낮은 덤불만
PROPS.covers.vuhledar = { ...PROPS.covers.hostomel, ditch: { turn: true, ns: 0.35, ew: 0.95 } };
PROPS.bushRows = { vuhledar: [[5, 11], [5, 12], [5, 13], [5, 14]] };   // 평지의 방풍림 장식 자리: 숲으로 보이지 않게 낮은 덤불만
PROPS.noStrip = { vuhledar: ['assets/vuhledar/windbreak.webp'] };       // 세운 나무가 대신하는 평면 띠 그림

/* 대칭 전장. 마을·숲·덤불은 점대칭 칸 (r,c) ↔ (15-r,15-c) 에 같은 종류·크기, 위치는 좌우를 뒤집어 놓음 (그림 자체는 돌리지 않음) */
PROPS.squads.symmetric = PROPS.squads.vuhledar;
PROPS.unitScale.symmetric = PROPS.unitScale.hostomel;
PROPS.faceCenter.symmetric = ['ru'];
PROPS.symmetric = { forest: PROPS.hostomel.forest };
PROPS.mirror = { symmetric: true };
// 마을 6칸. 아래쪽(9행)과 그 짝은 거점의 유닛을 덜 가리게 9행만 작게
PROPS.landmarks.symmetric = [['building_e', 6, 7, 0.95], ['building_f', 6, 8, 0.95], ['building_e', 7, 6, 0.95], ['building_e', 8, 9, 0.95],
  ['building_f', 9, 7, 0.7], ['building_e', 9, 8, 0.7]];
PROPS.openCells.symmetric = [[7, 7], [7, 8], [8, 7], [8, 8], [8, 2], [7, 13]];   // 거점 칸은 비움
PROPS.covers.symmetric = PROPS.covers.vuhledar;

/* 소형 전장 (참호전). 병사·엄폐물만 사선 그림, 참호는 평면 그림 유지 */
PROPS.squads.skirmish = PROPS.squads.vuhledar;
PROPS.unitScale.skirmish = PROPS.unitScale.hostomel;
PROPS.faceCenter.skirmish = ['ru'];
PROPS.skirmish = {};
PROPS.covers.skirmish = PROPS.covers.vuhledar;
PROPS.wire = { skirmish: ['wire_ew', 0.98] };   // 사선 철조망: [파일, 너비(칸)]. 있으면 평면 철조망 그림을 그리지 않음

/* 튜토리얼·연습 판. 진영 id 는 ally·enemy: 아군은 ua, 적은 ru 그림. 마을(=거점)은 뒤쪽 두 칸만 건물, 앞쪽은 비움 */
for (const id of ['tutorial', 'tutorialPractice']) {
  PROPS.squads[id] = Object.fromEntries(Object.entries(PROPS.squads.vuhledar).map(([k, v]) => [k.replace('ua:', 'ally:').replace('ru:', 'enemy:'), v]));
  PROPS.unitScale[id] = PROPS.unitScale.hostomel;
  PROPS.faceCenter[id] = ['enemy'];
  PROPS[id] = { forest: PROPS.hostomel.forest };
}
PROPS.mirror.tutorialPractice = true;
PROPS.landmarks.tutorial = [['building_e', 1, 4, 0.95], ['building_f', 1, 5, 0.95]];
PROPS.landmarks.tutorialPractice = [['building_e', 3, 3, 0.95], ['building_f', 3, 4, 0.95]];
PROPS.openCells.tutorial = [[2, 4], [2, 5]];
PROPS.openCells.tutorialPractice = [[4, 3], [4, 4]];

/* 건물 칸의 보병·정찰은 창문에 총구만(폐허는 상반신) (진영·병종은 받침 원과 배지로 구분). ar = 그림 높이/너비, spots = [가로 위치, 창 가운데 높이, 'broken'(이미 깨져 어두운 창)] (그림 비율, 위에서부터). gun = 총구 그림(window_muzzle.png, window_gun.png 에서 총구만 자른 것): size 너비(건물 너비 비율), anchor 창에 맞출 점 */
PROPS.windows = {
  gun: { size: 0.07, ar: 288 / 420, anchor: [0.5, 0.5], rot: -35 },   // rot: 그림(왼쪽 아래 겨눔)을 더 아래로 숙임 (음수 = 반시계, 좌우 뒤집은 쪽은 거울로 같이 숙음)
  soldier: { size: 0.22, show: 0.66 },   // ruin: true 건물(지붕 없는 폐허)은 총구 대신 앞벽 뒤의 병사 상반신. size 폭(건물 너비 비율), show 보이는 윗부분. spots = 앞벽 윗선
  building_a: { ar: 734 / 900, spots: [[0.17, 0.57], [0.36, 0.57], [0.83, 0.57]] },
  building_b: { ar: 733 / 900, spots: [[0.245, 0.75], [0.755, 0.75]] },
  building_c: { ar: 748 / 900, spots: [[0.12, 0.61], [0.33, 0.61], [0.68, 0.61]] },
  building_d: { ar: 577 / 900, spots: [[0.18, 0.75], [0.83, 0.75]] },
  building_e: { ar: 706 / 900, spots: [[0.177, 0.555], [0.369, 0.555], [0.851, 0.555, 'broken']] },
  building_f: { ar: 633 / 900, spots: [[0.22, 0.61], [0.47, 0.63], [0.73, 0.59]], ruin: true },
  // 여러 칸에 걸친 큰 건물(PROPS.landmarks): all = 멀쩡한 창 전부 [가로, 세로(그림 높이 비율)]. 유닛이 선 칸이 덮는 부분의 창에서 고름. gs = 총구 크기 배율(창이 작음)
  apartment_ruin_a: { ar: 619 / 900, gs: 0.6, all: [[67, 244], [154, 244], [241, 244], [328, 244], [414, 244], [501, 244], [582, 244], [826, 244],
    [67, 316], [154, 316], [241, 316], [328, 316], [414, 316], [501, 316], [580, 316], [826, 316],
    [67, 388], [154, 388], [241, 388], [328, 388], [414, 388], [501, 388], [826, 388],
    [67, 460], [154, 460], [241, 460], [328, 460], [414, 460], [501, 460], [582, 460], [738, 460], [826, 460],
    [67, 533], [154, 533], [241, 533], [328, 533], [414, 533], [508, 533], [562, 533], [656, 533], [738, 533], [826, 533]].map(([x, y]) => [x / 900, y / 619]) },
  apartment_ruin_b: { ar: 394 / 900, gs: 0.6, all: [[48, 217], [118, 217], [187, 217], [257, 217], [326, 217], [396, 217], [466, 217],
    [48, 272], [118, 272], [187, 272], [257, 272], [326, 272], [396, 272], [466, 272],
    [48, 328], [118, 328], [187, 328], [257, 328], [326, 328], [466, 328], [536, 328], [606, 328]].map(([x, y]) => [x / 900, y / 394]) },
};

/* 한 방향만 막는 엄폐물(정면형): 유닛을 막는 쪽의 반대편에 바짝 붙임. 사방 엄폐(구덩이·덤불·도랑·잔해)는 가운데 그대로.
   hug = 정면 방향(0 북·90 동·180 남·270 서) → [가로, 세로] 이동 (칸 크기 배). 남향은 엄폐물을 유닛 앞(위 층)에 그림 */
PROPS.facing = ['sandbag', 'rock', 'wall', 'wreck'];
PROPS.hug = { 0: [0, -0.08], 90: [0.17, 0], 180: [0, -0.01], 270: [-0.17, 0] };

const cellHeight = (cell, squash = VIEW.squash) => Math.round(cell * squash);
/** 실제 압축 비율 (칸 높이를 정수 px 로 맞춘 뒤의 값) */
const viewRatio = (cell) => (cell > 0 ? cellHeight(cell) / cell : VIEW.squash);
/** 칸의 바닥 중심 */
function cellToScreen(c, r, geo) {
  return { x: geo.ox + (c + 0.5) * geo.cell, y: geo.oy + (r + 0.5) * geo.cellH };
}
/** 바닥 기준 칸 (지도 밖이면 null) */
function screenToCell(x, y, geo) {
  const c = Math.floor((x - geo.ox) / geo.cell), r = Math.floor((y - geo.oy) / geo.cellH);
  return r >= 0 && c >= 0 && r < geo.n && c < geo.n ? { r, c } : null;
}
/**
 * 누른 점이 가리키는 칸. hasUnit(r, c): 화면에 그려진 유닛이 있는가.
 * 아래 행(화면 앞쪽) 유닛의 위쪽 확장 영역이 뒤 칸보다 우선. 지도 바로 위(첫 행 유닛의 머리)도 포함
 */
function pickCell(x, y, geo, hasUnit, up = VIEW.unitHitUp) {
  const c = Math.floor((x - geo.ox) / geo.cell);
  if (c < 0 || c >= geo.n) return null;
  const v = (y - geo.oy) / geo.cellH, below = Math.floor(v) + 1;
  if (geo.cellH < geo.cell && below >= 0 && below < geo.n && v > below - up && hasUnit(below, c)) return { r: below, c };
  return screenToCell(x, y, geo);
}
/** 유닛 가슴 높이: 바닥 중심에서 위로 몇 '행' (squash = 1 이면 0) */
const chestLift = (ratio) => 0.5 / ratio - 0.5;

if (typeof module !== 'undefined' && module.exports) Object.assign(module.exports, { VIEW, cellHeight, viewRatio, cellToScreen, screenToCell, pickCell, chestLift });
