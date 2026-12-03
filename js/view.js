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
