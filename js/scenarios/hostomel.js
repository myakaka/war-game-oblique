'use strict';
/* =====================================================================
   시나리오: 호스토멜 공항 전투 (2022)
   실제 전투에서 구도만 가져온 추상화 시나리오 (부대명·인물·피해 수치 없음).
   ===================================================================== */
// 엄폐물 칸의 종류·방향 (규칙과 그림이 같이 읽음). 칸마다 두는 이유를 적음. 정면형은 착륙 방향(서 270 · 동 90)이나 북쪽(0)을 향함
const HOSTOMEL_COVER_CELLS = {
  '2,7': { skin: 'sandbag', rotation: 0 },   // 북쪽 숲길로 내려오는 전차·보병을 막는 자리 (북단 거점 옆)
  '3,5': { skin: 'sandbag', rotation: 270 },   // 북단 거점의 서쪽 착륙 대비
  '4,10': { skin: 'wall', rotation: 90 },   // 북단 거점의 동쪽 착륙 대비
  '5,4': { skin: 'rock', rotation: 270 },   // 북단·중앙 사이 서쪽 전초
  '5,7': { skin: 'wreck', rotation: 90 },   // 유도로의 버려진 차: 동쪽 전초
  '7,4': { skin: 'rubble', rotation: 0 },   // 중앙 거점 서쪽 (서쪽 마을과 활주로 사이)
  '8,11': { skin: 'bush', rotation: 0 },   // 동쪽 착륙 부대의 접근로
  '9,13': { skin: 'crater', rotation: 0 },   // 부속 단지 앞: 공격군 중간 자리
  '11,10': { skin: 'sandbag', rotation: 90 },   // 계류장 동쪽 방어 (격납고 옆)
  '13,4': { skin: 'bush', rotation: 0 },   // 남서쪽에서 계류장으로 돌아가는 길
};
SCENARIOS.push({
  id: 'hostomel',
  nameKey: 'scen.hostomel.name', descKey: 'scen.hostomel.desc', subKey: 'scen.hostomel.sub',
  tags: ['asym', 'fires', 'twoPlayer'],
  bgm: null,                 // 이 시나리오의 음악 (화면 전용). 예: 'sound/bgm_hostomel' — 확장자 없이 적으면 .m4a → .mp3 → .wav 순으로 찾음. null 이면 음악 없음
  bgmLoopTrim: [0, 0],       // 반복할 때 건너뛸 앞·뒤 빈 구간 (초)
  scaleMeters: 275,
  // 지형을 두는 이유: 북쪽 숲 두 줄 = 지상 부대가 숨어 들어오는 숲길 (9열) · 서쪽 마을 = 서쪽 착륙을 막는 거점 · 북동 건물 = 중앙 거점의 동쪽 방패 ·
  // 격납고 (9~10행) = 계류장의 동쪽 방패 · 부속 단지 = 동쪽 착륙 부대의 발판 · 나무줄 (5·10·11행) = 착륙 지점에서 숨어 다가가는 길 ·
  // 남쪽 숲 = 방어 증원이 들어오는 가림 · 남서쪽 강 = 서쪽 착륙 부대가 남쪽으로 돌아가는 폭을 좁힘
  map: [
    '.......ff.ff....',
    '.......ff.ff....',
    '.......e........',
    '.....e..........',
    '..........e.....',
    'ff..e..e....ffff',
    '........##......',
    '....e...........',
    '..##.......e....',
    '..##.....##.#e..',
    'ff.......##.##..',
    '~.ff......e.....',
    '~~.........#.##.',
    '.~~.e......#.#..',
    '..~~......ff....',
    '...~~ff...ff....',
  ],
  sides: {
    def: { role: 'def', nameKey: 'side.def', color: '#1e88e5' },
    att: { role: 'att', nameKey: 'side.att', color: '#e53935' },
  },
  playerSide: 'def',
  turnOrder: ['def', 'att'],
  rounds: 12,                          // 1라운드 ≈ 3시간
  hq: { def: null, att: null },
  objectives: [
    { id: 'RN', nameKey: 'obj.RN', shortNameKey: 'obj.RN.short', pos: [3, 6], startOwner: 'def' },
    { id: 'RC', nameKey: 'obj.RC', shortNameKey: 'obj.RC.short', pos: [7, 6], startOwner: 'def' },
    { id: 'RS', nameKey: 'obj.RS', shortNameKey: 'obj.RS.short', pos: [11, 7], startOwner: 'def' },
  ],
  deployments: [
    // 방어군 시작 배치 (기본 배치 · 공격 AI 의 추정 위치)
    { round: 0, side: 'def', type: 'infantry', pos: [3, 6] }, { round: 0, side: 'def', type: 'infantry', pos: [7, 6] },
    { round: 0, side: 'def', type: 'infantry', pos: [11, 7] }, { round: 0, side: 'def', type: 'infantry', pos: [9, 8] },
    { round: 0, side: 'def', type: 'antitank', pos: [8, 4] },
    { round: 0, side: 'def', type: 'artillery', pos: [10, 4] },
    { round: 0, side: 'def', type: 'signal', pos: [9, 5] },
    // 공격군 공중 강습 투입 (1라운드): 활주로 양옆의 먼 곳 (거점까지 6칸 이상). 앞 2칸 서쪽, 뒤 3칸 동쪽
    { round: 1, side: 'att', type: 'infantry', count: 5, cells: [[4, 1], [11, 1], [3, 12], [7, 12], [12, 12]] },
    { round: 1, side: 'att', type: 'recon', pos: [8, 14] },
    { round: 1, side: 'att', type: 'mortar', count: 2, cells: [[6, 0], [6, 14], [11, 14]] },   // 박격포: 서쪽 1·동쪽 1. 세 번째 칸은 진단용 3기 배치 때만 사용
    // 방어군 증원 (남쪽 가장자리)
    { round: 3, side: 'def', type: 'infantry', count: 3, cells: [[15, 7], [15, 8], [15, 9]] },
    { round: 3, side: 'def', type: 'antitank', pos: [14, 8] },
    { round: 5, side: 'def', type: 'infantry', count: 2, cells: [[14, 6], [14, 7]] },
    { round: 5, side: 'def', type: 'artillery', pos: [14, 9] },
    // 공격군 지상 부대 (북쪽 숲길)
    { round: 8, side: 'att', type: 'armor', count: 2, cells: [[0, 9], [1, 9]] },
    { round: 8, side: 'att', type: 'infantry', count: 3, cells: [[2, 8], [3, 9], [4, 9]] },
    { round: 8, side: 'att', type: 'artillery', pos: [5, 9] },
  ],
  // 엄폐물 (대칭 전장과 같은 규칙): 방향성 엄폐 + 은폐 + 박격포·야포 지형 무시 + 제압 즉사. 엄폐물 칸 'e' 에는 전차·야포가 못 들어감 (TERRAIN_TYPES)
  concealment: { reconRadius: 2, otherRadius: 1 },
  mortarIgnoresTerrain: true,
  suppressKill: true,
  directionalCover: true,
  terrainRules: {
    sandbag: { defense: 2, conceal: true, directional: 'facing' },
    crater:  { defense: 2, conceal: true, directional: 'all' },
    bush:    { defense: 1, conceal: true, directional: 'all' },
    rock:    { defense: 3, conceal: true, directional: 'facing' },
    wreck:   { defense: 3, conceal: true, directional: 'facing' },
    wall:    { defense: 2, conceal: true, directional: 'facing' },
    ditch:   { defense: 2, conceal: true, directional: 'all' },
    rubble:  { defense: 2, conceal: true, directional: 'all' },
  },
  coverCells: HOSTOMEL_COVER_CELLS,
  defaultCover: 'crater',
  placementZones: { def: { rows: [2, 13], cols: [2, 9] }, att: null },
  zoneLabelKey: 'scen.hostomel.zone',
  river: null,
  aiConstants: {},
  aiProfiles: ['easy', 'normal', 'hard'],   // 시작 화면 난이도 목록 (강이 없어 산개전술은 어려움과 같음)
  objectiveCheckAfter: null,
  activations: { def: 4, att: 4 },          // 역할별 한 턴 행동 한도 (직접 해 보며 조절할 시작값)
  fires: {                                  // 간접 화력 (규칙 v7). 값은 직접 해 보며 조절할 시작값
    blindFire: true,                        // 포병·박격포가 안개 속 칸도 목표로 고를 수 있음 (명중은 시야 밖 보정이 깎음)
    mortar: { range: 4, cooldown: 0, indirectPenalty: 0 },
    artillery: { range: 5, cooldown: 1 },
  },
  victory: {
    att: [{ type: 'holdObjectives', count: 2 }, { type: 'annihilation' }],
    def: [{ type: 'surviveRounds', rounds: 12 }, { type: 'annihilation' }],
  },
  terrainNames: { paddy: 'terrain.marsh' },
  overlays: [{ kind: 'runway', col: 6, rows: [2, 13] }],
  // 그림 세트 (PC 리치 테마 전용 장식 정보: 규칙 로직은 읽지 않음). 지형 키는 TERRAIN_TYPES 의 key
  art: {
    cover: {
      files: {
        crater: 'assets/cover/cover_crater.png', bush: 'assets/cover/cover_bush.png', sandbag: 'assets/cover/cover_sandbag.png',
        rock: 'assets/cover/cover_rock.png', rubble: 'assets/cover/cover_rubble.png', wall: 'assets/cover/cover_wall.png', ditch: 'assets/cover/cover_ditch.png', wreck: 'assets/cover/cover_wreck.png',
      },
      cells: HOSTOMEL_COVER_CELLS,
    },
    visual: {
      cover: { crater: { dx: 0, dy: 0, scale: 1 }, bush: { dx: 0, dy: 0, scale: 1 }, sandbag: { dx: 0, dy: 0, scale: 1.25 },
        rock: { dx: 0, dy: 0, scale: 1 }, rubble: { dx: 0, dy: 0, scale: 1.05 }, wall: { dx: 0, dy: 0, scale: 1.5 }, ditch: { dx: 0, dy: 0, scale: 1.05 }, wreck: { dx: 0, dy: 0, scale: 1.25 } },
      units: { scaleInCrater: 0.85, scaleInBush: 0.90, scaleInSandbag: 0.90, fadeBottomCrater: 0.12, sandbagOffset: 0.30, sandbagOverlayAlpha: 0.3, bushOverlayAlpha: 0.6, bushUnitAlpha: 0.85 },
      cellOverrides: {},
    },
    // 전장 흔적·날씨·연기 (소형 전장과 같은 장식 층, 규칙 무관, 리치 테마 전용)
    decals: {
      files: { scorch: 'assets/decal/decal_scorch.png', crater: 'assets/decal/decal_crater.png', tracks: 'assets/decal/decal_tracks.png', debris: 'assets/decal/decal_debris.png' },
      sizes: { scorch: 0.75, crater: 0.55, tracks: 1.4, debris: 1.1 }, density: 0.07, alpha: 0.78,
      weights: { scorch: 0.5, crater: 0.6, tracks: 1, debris: 1.2 }, alphas: { scorch: 0.5, crater: 0.6 }, soften: { scorch: 0.06, crater: 0.04 },
    },
    weather: { birds: [{ row: 3.8, n: 3, dir: 1, ms: 75000, delay: -52000 }, { row: 10.6, n: 2, dir: -1, ms: 110000, delay: -30000 }], clouds: 3, cloudMs: 90000, fog: [{ row: 2.6, w: 0.75, ms: 52000 }, { row: 7.7, w: 0.9, ms: 64000 }, { row: 12.2, w: 0.8, ms: 58000 }] },
    // 공항 바닥 그림 (좌표는 칸 단위 [x, y]). 장식만: 이동·지형·시야와 무관.
    airfield: {
      taxiway: 7.6, links: [2.5, 6.8, 9.5, 12.5],
      tex: { concrete: 'assets/oblique/tex_concrete.jpg', dirt: 'assets/oblique/tex_dirt.jpg' },
      // 포장면 위 전투 흔적 [파일, x, y, 칸 너비, 불투명도]. 납작한 바닥 그림 (엄폐 효과 없음)
      decals: [
        ['assets/oblique/air_skid.png', 6.5, 4.9, 0.7, 0.7], ['assets/oblique/air_skid.png', 6.45, 10.1, 0.8, 0.6], ['assets/oblique/air_hole.png', 6.3, 5.8, 0.45, 0.85],
        ['assets/oblique/air_hole.png', 7.6, 5.2, 0.35, 0.8], ['assets/oblique/air_scorch.png', 8.2, 10.1, 1.5, 0.75], ['assets/oblique/air_debris.png', 7.7, 10.9, 0.8, 0.9],
        ['assets/oblique/air_oil.png', 8.4, 12.2, 0.6, 0.7], ['assets/oblique/air_chips.png', 6.65, 8.9, 0.45, 0.95], ['assets/oblique/air_crater.png', 6.55, 13.4, 0.55, 0.95],
        ['assets/oblique/air_burnt.png', 9.5, 7.2, 0.9, 0.85],
      ],
      apron: { x: 7, y: 9, w: 1.95, h: 3.8, marks: [9.6, 10.6, 12.3] },
      roads: [
        { w: 0.22, pts: [[4.6, 2.2], [4.2, 4.5], [3.4, 6.5], [4.3, 8.8], [4.1, 11], [4.8, 13.8]] },
        { w: 0.22, pts: [[0, 6.6], [1.8, 6.9], [3.4, 6.5]] },
        { w: 0.3, pts: [[10.8, 11.5], [12.5, 11.55], [16, 11.3]] },
        { w: 0.22, pts: [[12.4, 8.6], [12.4, 11.5], [12.5, 14], [13, 16]] },
        { w: 0.22, pts: [[11, 8.4], [11, 11.5]] },
      ],
    },
    smoke: [
      { at: [4, 3], dx: 0.5, dy: 0.5, n: 2, size: 0.7, ms: 7500, ember: [[0.45, 0.55]] },
      { at: [10, 10], dx: 0.5, dy: 0.5, n: 2, size: 0.6, ms: 8200 },
      { at: [12, 13], dx: 0.5, dy: 0.5, n: 2, size: 0.7, ms: 7000, ember: [[0.45, 0.55]] },
    ],
    terrain: {
      plain: 'assets/terrain/plain.jpg', forest: 'assets/terrain/forest.jpg', river: 'assets/terrain/river.jpg',
      paddy: 'assets/terrain/wetland.jpg', city: 'assets/terrain/urban.jpg',
    },
    terrainOffset: { city: [1.45, 2.2] },    // 도심 그림 시작 위치 (칸): 거울 대칭축(x 8.95·14.15, y 8.2·13.4)이 마을 경계 밖에 오게
    unitSet: 'hostomel',                       // assets/units/<unitSet>/<병종 그림>.png
    unitSides: { att: { dir: 'ru', types: ['infantry', 'armor', 'antitank', 'artillery', 'mortar', 'recon', 'signal'], unitScale: { infantry: 1.15 } } },   // 러시아군 그림 세트 (assets/units/ru/)
    overlays: [
      { type: 'runway', src: 'assets/overlays/hostomel/runway-strip.jpg' },   // 위치는 위 overlays 의 runway 표식
    ],
  },
  arrivalRadius: 3,
});
