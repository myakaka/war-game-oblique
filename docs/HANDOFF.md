# 온라인 새로고침 복귀 (2026-12-07, 규칙·엔진·AI 불변)

- 끝난 것: 온라인 판 중 새로고침해도 같은 자리로 돌아와 판을 이어 감. 락스텝이라 "시드 + 서버 기록의 명령 순서"만으로 판을 다시 만든다.
- 서버: `resume` 에 `full: true` → 내가 보낸 명령도 `mine: true` 로 순서대로 돌려줌. `resumed` 에 `upTo`(기록 마지막 번호). `rooms.js` `resume`, `protocol.js` `parseClient`. 기존 동작(full 없음)은 그대로.
- 클라이언트(`online.js`): 순수 함수 `replay(st, cmds, rng, mySide, endTurnFn)` — 끝난 턴은 `applyTurn` 후 지문(sync) 비교 → `endTurn`, 끝나지 않은 마지막 턴이 내 것이면 적용, 상대 것이면 돌려줘서 `inbox` 에 넣고 평소처럼 상대 턴 재생. `API.restore/hasSaved/replayInto`. 방 코드·토큰·자리만 `sessionStorage`(같은 탭만, 방을 나가면 지움).
- `ui.js`: `startBattle` 에서 `Online.replayInto`, 복귀 판은 목표 장면 생략, 끝난 판이면 바로 결과, 파일 끝에서 `Online.hasSaved()` 면 `restore()`. 문구 `online.restoring/restoreFail/restoredNote`.
- 결정: 탭을 닫으면 복귀 안 됨(토큰을 오래 두지 않으려고 sessionStorage). 유예 60초(`GRACE_MS`) 안에 돌아와야 함. 서버 기록 3000개(`LOG_MAX`)를 넘으면 복귀 불가.
- 검증: 서버 테스트 18/18, `online-test.js` 13/13(복귀 검사: 4개 시나리오 × 시드 2, 매 턴 끝·내 턴 중간·상대 턴 중간, 지문 변조), `tools/test.js` 285 통과·23 건너뜀(기준 그대로). 서버 재빌드 완료.
- 알려진 것: **브라우저 화면 흐름(`ui.js`)은 자동 테스트가 없음 — 실제 새로고침으로 직접 확인 필요.** 복귀한 판은 지난 로그와 "마지막으로 본 적" 표시가 비어 있음. 복귀 직전 보내지 못한 명령은 사라짐(상대에게도 안 갔으므로 일관됨). 탭 복제는 같은 토큰을 써서 나중 탭이 앞 탭을 밀어냄.
- 다음에 볼 곳: 이탈 시 몰수승 규칙(복귀 유예 시간과 연결), 상대 행동 실시간 재생, 직접 배치 시나리오.

---

# 난이도 설명 정리 + 오늘 마무리 (2026-12-06)

- 문제: 강이 없는 전장(우글레다르, 소형)의 어려움 설명에 "도하 지점" 문구가 나옴. 소형은 대칭 AI인데 일반 문구가 나옴.
- 수정(문구만, 규칙·시드 무관): `strings.js` 에 `profile.hard.desc.vuhledar`(=호스토멜 문구), `profile.{easy,normal,hard}.desc.skirmish`(=대칭 전장 문구) 추가, ko/en. `engine.js` `profileDesc` 가 `profile.<id>.desc.<시나리오id>` 를 먼저 찾음. 테스트 285 통과.
- 상태: 이 문구 수정은 **아직 커밋 안 함**. v28(`bff1352`)까지는 푸시 완료. 미추적 `docs/oblique/props-phone.png`, `reference/캡처.JPG`, `tools/__pycache__/` 는 일부러 둠.
- 로컬 웹서버(`python -m http.server 8765 --bind 127.0.0.1`)는 껐음. 화면 확인·플레이 때 다시 띄우고 Ctrl+F5.
- 다시 시작할 때: 플레이는 `tools/claude-play.js`(`CP.init/ready/view/map/sel/move/attack/scout/wait/end/place/deployDone`) + Chrome. 직접 배치면 러시아가 먼저 배치. 시드 비교 `node tools/check.js` 약 17분.
- 다음에 볼 곳: (1) 난이도 설명 레이아웃·문구 길이(사용자가 더 손볼지 확인) (2) 우글레다르 직접 플레이로 공격 균형 판단(AI 공격은 0~2%), 공격 쪽 박격포 보강은 미룬 상태 (3) 총구 기울기(`PROPS.windows.gun.rot -35`)·유리 조각 크기 실제 화면 확인, 휴대폰·튜토리얼·러시아 쪽 화면 미확인.

---

# 도심이 직접 사격선을 막음 + 우글레다르 마을 열기 (2026-12-06, 규칙 v28)

- 사용자와 하나씩 정한 것: 막는 지형은 **도심만** · 사격선 **중간 칸**만 막고 끝 칸(쏘는 칸·맞는 칸)은 안 막음 · 곡사화기(박격포·포병)는 넘김 · 시야는 그대로 · **모든 전장** 적용(시나리오 `terrainBlocksFire: false`로 끌 수 있음) · 우글레다르 11·14행 도심 6칸을 평지로(안 2: 앞뒤 줄 열기, 거점 4칸과 12~13행 동서 5칸은 도심).
- 함께: 우글레다르 러시아군도 0~5행 직접 배치(`placementZones.ru`, 커밋 c4de3d0). 지난 판(러시아=사람, 우크라이나=Claude, v27): 8라운드 러시아 승, 전멸. 패인은 Claude 운영(1~2R 행동 낭비, 통신병 위치 고정, 시야 밖 사격, 병력 분산).
- 변경: `TERRAIN_TYPES['#'].blocksFire`, `combat.js` `fireBlockedAt`/`diceTargetsFrom`, `ui.js` `fireLines`(사격선 표시), `engine.js` `C.TERRAIN_BLOCKS_FIRE`, `strings.js` rules.dice.1, `vuhledar.js` map, `rules.md`, `test.js`(새 테스트 1, 기대값 3 수정).
- AI: 사격 대상 선택은 같은 함수를 써서 자동 반영. 위험 지도(직접 사격 위협)는 원래 사선을 따지지 않는 근사라 그대로 둠(위험을 높게 봄).
- 그림(화면만): 연기 2곳을 남은 도심 칸으로 옮김. 큰 아파트(landmark `apartment_ruin_a/b`) 칸의 보병·정찰도 창문에 총구가 들어감(`PROPS.windows.<건물>.all` = 창 좌표 전부, 유닛 칸이 덮는 창에서 고름, `ui.js` lmHouse). 연습 판·휴대폰·적군 쪽 화면은 미확인.
- 도심 안에서 쏘면 이어진 도심 칸은 안 막음(B안, 사용자 결정, `diceTargetsFrom`의 inside 표지). 총구 그림은 `PROPS.windows.gun.rot -35`로 아래로 숙임.
- 시드(보통 대 보통, v27→v28 최종): 우글레다르 러 8→0%, 대칭 러 69→61%, 호스토멜 방어 1→0%, 소형 변화 없음. 오류 0. 우글레다르 AI 공격은 사실상 못 이김: 사람 플레이로 확인 필요.
- 다음: 직접 플레이로 균형 확인. 공격 쪽 곡사화기 보강은 일부러 미룸.

---

# AI 길찾기 수정 + 박격포 도심 진입 불가 (2026-12-06, 규칙 v27)

- 버그: 목표가 도심 거점이면 기갑의 `distanceField` 가 전부 무한대라 전차가 서성임(v25 이후). 수정: 가장 가까운 들어갈 수 있는 칸을 목표로.
- 우글레다르 보통 60판: 거점 3칸 안 전차 0.03→4.87/판, 전차 사격 0.73→12.43, 러시아 승 1→2. 시드 100판(수정만, v26): 우글레다르 러 0~9%, 대칭 보통 55:45→65:35, 호스토멜·소형 변화 없음.
- v27(사용자 요청): `#` impassableFor 에 `mortar` 추가. 시작 위치가 도심인 박격포 없음. `check.js --save` 로 기준선 갱신.
- v27 시드 100판 보통(직전→v27): 우글레다르 러 3→8%, 대칭 러 65→69%, 호스토멜 방어 5→1%, 소형 변화 없음. 오류 0.
- 다음: 직접 플레이. 우글레다르 점령 가능 병종은 보병·정찰·통신 계열뿐.

---

# 피탄 면적 확대 (2026-12-06, 규칙 v26)

- 사용자 결정: 박격포 십자 5칸, 포병 3×3 9칸, 모든 전장. 주변 칸 판정 방식은 기존 포병 파편 그대로.
- 임의로 정한 것: 박격포 주변 피해 1(`splashDamage`) · 대각선 칸은 대각선 후퇴(막히면 격파) · 제압은 중심만(사용자 확정, 전 병종) · 기갑은 박격포에 후퇴 없음(사용자 결정, `UNIT_TYPES.mortar.noPush`) · 포병 착탄 퍼짐 간격 절반(1.5초 상한).
- 변경: `UNIT_TYPES.*.blast`(`splash: false` 제거), `engine.js` `blastOffsets`/`blastCells`, `combat.js`, `ai-intel.js`(위험 지도 `mortP` 추가), `ui.js`, `fx.js`, `strings.js`, `rules.md`, `test.js`.
- 검증: 테스트 282 통과·0 실패. 조준 미리보기 두 병종 화면 확인. 시드 기준선은 `check.js --save`.
- 미확인: 실제 착탄 연출 눈으로 보기, 휴대폰, 튜토리얼 손으로 진행. 옛 파일 캐시가 남으면 Ctrl+F5.
- 다음: 사람 직접 플레이로 균형 확인(박격포 오폭, 거점 4칸 밀집 방어가 약해졌는지).

---

# 우글레다르 같이 두기 (2026-12-06, 규칙 v25): 사람=러시아(공격), Claude=우크라이나(방어)

- 결과: 10라운드 방어 성공(우크라이나 승). 생존 우크라이나 3/9, 러시아 8/13. 2인 대전, 직접 배치, 1판.
- 흐름: 먼저 접근한 기갑 2대를 3~5R에 격파. 제압 뒤 추가타로 적 격파 다수. 8~10R에 기갑 증원·박격포로 방어 유닛 급감.
- 방어 전술: 도심 거점 4칸을 유닛으로 채워 진입을 막음. 기갑은 도심 진입 불가라 거점 점령은 보병·정찰 몫.
- 도구: `tools/claude-play.js` + Chrome + `python -m http.server`. 코드·규칙 변경 없음.
- 다음: 사람 의견 듣기(공격이 할 만했는지). 한 판이라 균형 판단 불가.

---

# 도심 규칙 유지 결정 (2026-12-05)

- 사용자 결정: 기갑·야포 도심 진입 불가 유지 (건물에 기갑이 들어오는 것은 맞지 않음). 우글레다르 예외·병력 조정 없음.
- 알고 두는 것: 우글레다르 AI 보통 대 보통 러시아 승 40% → 0% (60판). 규칙 끄면 47%, 야포만 불가 43%. 거점 평지화·라운드 14/18·기갑→보병 교체는 0% 그대로.
- 다음: 사람이 우글레다르 공격을 직접 해 보고 판단 (원인 "마을이 거점을 둘러싸 기갑이 못 접근"은 미확인 추정).

---

# 도심에 기갑·야포 진입 불가 (2026-12-05, 규칙 v25)

- 사용자 결정 A(전 전장). `TERRAIN_TYPES['#'].impassableFor`. 우글레다르 ua 포병 (14,7)→(14,9), 춘천 포병 (9,5)→(9,4). 시험 2건의 전제 수정.
- test 282 통과·실패 0. 전체 시드 기준선 저장(28건, 오류 0; 비활성 춘천은 빠짐).
- **우글레다르 AI 대전(보통) 공격 승 44% → 0%**. 거점이 전부 도심이라 기갑 6기가 점유 못 함. 사용자 결정 필요.
- 볼 것: 우글레다르·대칭·튜토리얼·연습 판 거점이 전부 도심이라 보병류만 점유. 균형은 직접 플레이.

---

# 정면형 엄폐물 뒤에 붙기 (2026-12-05, 화면만)

- 모래주머니·바위·담장·부서진 차: 유닛을 막는 방향의 반대편에 붙임(`PROPS.facing`·`PROPS.hug`, richUnitLook). 남향은 엄폐물이 유닛 앞(`.prop-front`). 사방 엄폐는 그대로.
- 확인: 소형 전장 PC(남향·북향). 동·서향(호스토멜)·휴대폰 미확인.
- 결정 대기: 기갑·포병의 도시 진입 불가 (우글레다르·대칭·튜토리얼·연습 판 거점이 전부 도시라 영향 큼).

---

# 호스토멜 새 맵 시드 기준선 저장 (2026-12-05)

- `tools/baseline.json`: 호스토멜 7건만 갱신(v23 맵), 다른 시나리오 28건 불변, rulesVersion 24, 오류 0. 아래 "기준선 미저장" 항목은 해결.
- AI 대 AI 는 공격 승 82~97%(보통·어려움 94~97%). 목표치가 아님. 직접 플레이는 새 맵 사선판 1:1.
- 휴대폰 가로(844x390, 헤드리스) 4개 전장 시작 화면 확인: 깨진 곳 없음.

---

# 건물 창문 병사 (2026-12-05, 화면만)

- 건물 칸의 보병·정찰은 창문에 총구 그림만(`window_gun.png`, 사용자 결정: 상반신은 튀고 벡터 총구는 안 어울림) (`PROPS.windows` 건물별 위치·크기, `richUnitParts` opts.house, `#board .cell:has([data-win]) .prop` 불투명). 장비 병종은 전처럼 건물 앞.
- building_a~f 칸에만 적용. 아파트(2칸 landmark)·빈 마을 칸·덤불 칸은 전처럼.
- 최종(사용자 확인): 총구 `window_muzzle.png`, 멀쩡한 창은 어두운 깨진 조각을 깔고 `'broken'` 창은 그대로. 폐허 f 는 병사 상반신. 건물 안 보병·정찰은 칸 축소·어둡게 끔(위치 어긋남 원인).
- 확인: PC 캡처(연습 판 e·f, 호스토멜 b·c·d, 아군). a 는 호스토멜에 배치된 칸 없음. 우글레다르·대칭·적군·이동 연출·휴대폰 미확인.

---

# 튜토리얼·연습 판 사선 그림 (2026-12-05, 화면만)

- `js/view.js` PROPS.*.tutorial / tutorialPractice: ally→ua, enemy→ru 그림, 마을은 뒤쪽 두 칸만 건물. 연습 판 장식 점대칭. 새 그림 없음.
- 확인: PC 캡처(튜토리얼 1·3·6·8단계, 연습 판 시작). 휴대폰·단계 진행 클릭 미확인.
- 사선 그림 수평 전개 끝(춘천은 비활성이라 제외).

---

# 참호 안 사선 병사 (2026-12-05, 화면만)

- `js/ui.js` richUnitParts 참호 분기: 사선 뷰에서는 분대 그림을 통로 자리에 세우고 아래를 잘라 흐리고 어둡게, 그림자 없음(`TRENCH_OBLIQUE`). 왼쪽 절반 ru 뒤집기 포함. 평면 뷰는 그대로.
- 확인: PC 확대 캡처(양 진영). 왼쪽 절반 뒤집기·휴대폰·테스트 미확인.

---

# 소형 전장 철조망 그림 + 덤불 가림 수정 (2026-12-05, 화면만)

- `assets/oblique/wire_ew.png`(원본 assets/_raw/oblique/). `PROPS.wire`, css `.prop-wire`(진하게·세로 1.35배), rich-map `noWire`.
- 사선 뷰에서는 평면 덮개 층(`coverOverlayHtml`)을 끔: 덤불이 병사를 가렸음. 사선 엄폐물이 있는 모든 전장에 적용.
- 아래 두 항목의 "철조망 남음"·"덤불 속 정찰" 은 해결. 남음: 참호 안 병사는 예전 낱장 그림. 휴대폰·전투 진행 미확인.

---

# 소형 전장 철조망 추가 (2026-12-05, 규칙 v24)

- (4,2)·(5,7) 점대칭 2칸 (모두 6칸). rules.js 버전·docs/rules.md 갱신.
- test 282 통과·실패 0·건너뜀 23. 소형 전장 시드 7건 DIFF(의도, 오류 0) → 기준선 저장. 호스토멜 새 맵 기준선은 여전히 미저장.
- 직접 플레이 확인 전.

---

# 소형 전장 사선 그림 (2026-12-05, 화면만)

- `js/view.js` PROPS.*.skirmish: 사선 병사·엄폐물 연결. 참호·장식은 평면 그대로.
- 남음: 철조망 `assets/oblique/wire_ew.png` (프롬프트 docs/oblique/image-prompts-skirmish.md) 받으면 연결.
- 볼 것: 참호 안 병사는 예전 낱장 그림 그대로. 덤불 속 정찰(7,3)은 그림이 거의 안 보임.
- 확인: PC 캡처만(유닛을 임시로 옮겨 참호·덤불 확인). 휴대폰·전투·테스트 미확인.

---

# 대칭 전장 사선 그림 (2026-12-05, 화면만)

- 새 그림 없음: 폐허 집·나무·엄폐물·병사 재사용. 거점 6칸은 비움. 왼쪽 절반의 ru 는 좌우 뒤집기.
- `js/view.js` PROPS.*.symmetric, 새 `PROPS.mirror`. `js/ui.js` 보드 장식: 아래 절반은 점대칭 짝 칸의 난수를 쓰고 좌우 위치를 뒤집음.
- 9행 마을 건물만 작게(0.7): 거점 유닛이 덜 가려지게. 그 짝인 6행(0.95)과 크기가 다름.
- 확인: PC 시작 화면 캡처 1장. 휴대폰·전투 진행 미확인. 시드 비교 생략(화면만).
- 다음: 소형 전장(참호·철조망 사선 그림 필요).

---

# 우글레다르 사선 그림 (2026-12-05, 화면만)

- 수평 전개 1번. 부서진 아파트 2동·권양탑·사선 도랑(새 그림), 낮은 폐허 집·나무·엄폐물·병사(재사용). 거점 4칸은 흙바닥, 4~5행 평지 방풍림 자리는 덤불만(평면 띠 그림 끔). 사용자 확인 좋음.
- 설정: `js/view.js` PROPS.vuhledar/landmarks/covers/openCells/bushRows/noStrip/squads. 프롬프트: docs/oblique/image-prompts-vuhledar.md.
- 확인: PC 시작 배치 캡처만. 전투 진행·휴대폰·테스트 미확인. 볼 것(선택): 작은 아파트(13,5) 크기, 흙바닥 색.
- 다음: 대칭 전장(장식도 점대칭) → 소형 전장(참호·철조망 사선 그림 필요).

---

# 하루 마감 (2026-12-05, 사선판) — 다음에 여기부터

- **한 것:** ① 호스토멜 사선판 2인 대전 2판 1:1 (아래 기록) ② `tools/claude-play.js` CP.map() 거점 좌표 수정 ③ 양 진영 전 병종 사선 그림 생성·연결, 왼쪽 절반 공격군 좌우 뒤집기 (아래 기록). 마지막 커밋 `aac6eb8` 까지 push. 규칙·수치·지형·배치 변경 없음.
- **수평 전개 계획:** 우글레다르 → 대칭 전장 → 소형 전장 (춘천·튜토리얼은 마지막). 그림만. 전장마다: PC 화면 캡처 → 칸 단위 배치 제안·사용자 확인 → 부족한 그림은 붙여 넣기용 프롬프트 md → 넣고 크기·위치 조정.
  - 우글레다르 필요: 파괴된 마을 건물, 습지, 도랑. 병사 그림 연결(PROPS.squads 는 시나리오별, 진영 id ua/ru).
- **검토 중(결정 안 함): 정찰병 공격 제거.** 이유: 시야 확보가 매우 중요. 두 판에서 정찰 사격이 적 포병 격파에 결정적이었음. 권한 안: A 공격만 제거를 코드 변경 없이 약속으로 한 판 먼저(A 공격 제거 / B 점령 제거 / C 둘 다). 걱정: 호스토멜 방어에는 정찰병이 없어 공격만 약해짐. 정식 규칙이면 rulesVersion·rules.md·AI·테스트·시드 기준선.
- **미확인:** 사선 그림의 휴대폰 화면·`?squash=1`·테스트, 호스토멜 새 맵 시드 기준선 미저장, 이동 연출 중 좌우 뒤집기 안 됨.

---

# 사선 병사·장비 그림 (2026-12-05, 화면만)

- 양 진영 전 병종의 사선 그림(assets/oblique/ru_*, ua_*, 우크라이나 보병은 infantry_a~c). 호스토멜에만 연결: `js/view.js` PROPS.squads(진영:병종)·unitScale(병종별)·faceCenter(지도 왼쪽 절반의 공격군 좌우 뒤집기). `js/ui.js` richUnitParts opts.flip.
- 프롬프트: docs/oblique/image-prompts-soldiers.md, image-prompts-equipment.md.
- 확인: PC 화면 캡처만. 이동 연출 중에는 뒤집기 전 방향. 휴대폰·테스트 미확인.
- 다음: 수평 전개(우글레다르 → 대칭 전장 → 소형 전장), 전장마다 배치를 같이 보며. 그림만, 규칙·지형 불변.

---

# 호스토멜 사선판 2판째 (2026-12-05, 같은 조건)

- 결과: **방어(사람) 승, 12라운드 버팀.** 생존 방어 8/14 · 공격 11/14. 두 판 1:1.
- 사람 전략: 남단은 처음에 버리고 초기 병력을 북단에, 남단은 후속 병력으로 방어. 공격보다 **병력을 북단으로 올리는 것**에 집중.
- 공격 시야: 중앙·북단 모두 뒤에 후속이 있어 비면 바로 채워짐. 쏴서 후퇴시킨 뒤 들어오는 방식으로 되찾음.
- Claude 실수: 남단 쪽 보병 2기(11,1·12,12)를 끝까지 안 움직여 버려진 남단을 압박·확인하지 않음. 10R 마지막 행동을 중앙에 써서 북단을 빼앗김. 2R 은 도구 명령이 행동 1개를 남기고 턴을 끝냄.
- 판단: 1판의 '마지막 점령에 대응 불가'는 후속 배치로 막을 수 있었음. 증원 거리 문제도 처음 배치로 풀림. 규칙·배치 변경 없음.
- 다음에 볼 것: 공격이 남단까지 압박하면 이 방어가 버티는지.

---

# 호스토멜 사선판 2인 대전 (2026-12-05, 사람=방어, Claude=공격)

- 결과: **공격(Claude) 승, 11라운드** 거점 2곳(북단 3,6 · 중앙 7,6) 점령. 생존 방어 8/14 · 공격 11/14. 아래는 공격 시야 기준.
- 흐름: 1~5R 정찰 앞세운 소모전(북단 보병이 맞을 때마다 후퇴) → 6R 제압된 적 포병 격파 → 7R 중앙 점령을 미루고 대기(Claude 실수: 방어 보병이 먼저 들어감, 정찰 격파) → 8R 북단 점령, 증원 도착 → 8~10R 안 보이는 중앙에 포병·박격포 사격, 제압 뒤 격파 → 11R 빈 중앙에 보병 진입.
- 관찰(한 판, 사람 의견 아직 없음):
  1. "제압 → 아무 명중이면 격파"가 매우 셈 (격파 대부분)
  2. 거점 위치가 공개라 안 보고 쏘는 사격이 강함 (지키려면 그 칸에 서야 함)
  3. 맞으면 후퇴하므로 격파 없이도 거점이 비워짐
  4. 공격이 라운드 마지막 차례 + 라운드 끝 승리 판정 → 마지막 점령에 방어가 대응 못 함
  5. 증원은 행동 4 때문에 일부만 쓰임
- 사람(방어) 의견: 초반까지 중앙을 완전히 장악했다고 느껴 무조건 이길 줄 알았는데 졌음. 이렇게 전개될 줄 몰랐음.
- 사람 의견 2: 북단(3행)이 방어 증원 위치(14~15행)에서 너무 멀어, 이동 2 보병을 남은 턴과 행동을 써 가며 올리기 어려움. (데이터: 방어 증원 3·5R 은 남쪽, 공격 증원 8R 은 북단 옆 0~5행 9열)
- 다음: 2·4번부터 검토. 규칙 변경은 하나씩 질문하며 결정.
- 도구: `tools/claude-play.js` `CP.map()` 거점 좌표 오류 수정.

---
# 호스토멜 새 맵 (2026-12-04, 규칙 v23)

- 한 것: 새 지형·거점(남단 → 계류장)·시작/착륙/증원 칸·엄폐물 10칸(js/scenarios/hostomel.js), 활주로·유도로·계류장·흙길·곡선 강 그림(rich-map.js drawAirfield/drawApron, 데이터 art.airfield).
- 확인: PC 1600x1000 배치 화면, AI 1턴. test 282 통과·실패 0(건너뜀 23, 옛 맵을 전제한 시험 2건 수정). 호스토멜 시드 7건 DIFF(의도, 오류 0), 기준선 저장 안 함. 휴대폰·평면(?squash=1) 미확인.
- 12-04 2차: 강습을 활주로 양옆(거점 6칸 이상)으로, 북쪽 숲 축소, 지형마다 이유를 주석으로. 볼 것: 방어 배치 구역(2~9열)·균형 직접 확인. engine.js 진단용 호스토멜 좌표(3201줄 부근)는 옛 값.
- 그림 대기: docs/oblique/asset-prompts-2.md (격납고·막사·수송기·사선 엄폐물).

---
# 사선 뷰 시험판 (2026-12-03, 원본 폴더 2 의 복사본)

- 규칙·AI·시나리오·튜토리얼 불변. 좌표 계산은 js/view.js(VIEW.squash 0.6, ?squash=, ?debug=1), 그리기·입력은 ui.js, 가슴 높이는 fx.js(o.lift).
- 확인: test 282 통과, squash=1 원본과 픽셀 동일(3화면), 390x844 클릭·이동·공격. 시드 비교·layout-check 는 안 돌림.
- 알려진 것: 앞뒤로 붙은 유닛은 뒤 유닛의 위쪽 절반만 눌림. 실기기·튜토리얼 완주·착탄 연출·2인 대전 미확인.
- git 원격: github.com/myakaka/war-game-oblique (원본 war-game 과 분리). Pages: https://myakaka.github.io/war-game-oblique/

---
# 전체 정리 (2026-12-03, 큰 변경 전 기록) — 규칙 v22, 복원 태그 `stable-before-big-change`

- **게임:** 턴제 격자 전략 게임 사수(Hold the Line). HTML+CSS+JS만, AI 대전·2인 대전. 온라인 대전은 시작 전.
- **전장:** 소형 전장(참호전)·호스토멜·우글레다르·대칭 전장. 춘천은 숨김, 튜토리얼·연습 판 별도.
- **규칙:** 주사위 규칙이 유일한 표준(옛 전환 코드 삭제). 엄폐·은폐, 방향성 엄폐, 제압 즉사, 박격포·야포 지형 무시를 4개 전장에 적용. 참호·철조망은 소형 전장. 통신은 이동과 정찰 중 하나(v22).
- **기능·화면:** 맵 만들기(10x10), 관리자 편성, 목표 표시줄, 주사위 연출, 튜토리얼, 올리브 테마, 병종·지형 그림, 연기·날씨.
- **검증(11-29 기록, 12-03에 다시 돌리지 않음):** test 282 통과·실패 0·건너뜀 23, 시드 비교 실행 28건 SAME(DIFF 7은 숨긴 춘천이 기준선에만 남은 것).
- **남은 결정:** "점령은 보병만" 정식 규칙화, 방어 행동 6 대 13기 구조, 정찰병 추가·기관총류.
- **플레이 결과:** 우글레다르 역할 바꾼 두 판 1:1.
- **직접 확인 대기·알려진 문제·후순위:** 아래 11-29 항목.
- **문서 수정안(미승인):** CLAUDE.md script 순서에 `combat.js`·`dice-fx.js` 빠짐.

---
# 현재 상태 (2026-11-29 정리) — 규칙 v22

- **v22(11-29):** 통신은 이동과 정찰 중 하나만(원래 규칙, 사용자 확인). `canUnitScout` 에 `u.moved`, `intro.scout` ko/en, rules.md, 정찰 시험 수정. 화면 동작은 전과 같음. 검증: test.js 282 통과·실패 0(건너뜀 23), 전체 `check.js` 실행한 28건 모두 SAME(999초). DIFF 7은 숨긴 춘천이 비교에서 빠져 기준선에만 남은 것. **기준선은 다시 저장하지 않음**(버전 표기는 21). 아래 v13 기록의 "이동 뒤 정찰 가능"은 옛 내용

## 호스토멜 사선 그림 (2026-12-04, 화면만)
- 시설·엄폐물 사선 그림, 콘크리트·흙길 질감, 바닥 흔적, 공항 소품을 넣음. 강은 곡선을 빼고 원래 칸 단위 물 그림으로 되돌림.
- 위치·크기: `js/view.js` PROPS.landmarks/covers. 바닥 질감·흔적: `hostomel.js` art.airfield.tex/decals, `rich-map.js` drawAirfield/drawApron.
- 시트 자르기: `tools/cut-sheet.py`(2·3차 소품·흔적 시트는 4x2 칸 자르기). 원본은 `assets/_raw/oblique/`. 프롬프트: `docs/oblique/image-prompts-map.md`.
- PC 화면만 확인. 휴대폰, `?squash=1`/`?props=0`, 테스트는 미확인. `plane_parked` 미사용.

## 휴대폰 가로 전용 (2026-12-03)
- 터치 + 폭 600px 이하 세로 화면은 #rotate-gate 안내가 덮음 (index.html, style.css, strings rotate.*). 처음 목표였던 '390px 세로'는 사용자 결정으로 대체.
- 사선 뷰는 화면 크기와 무관하게 사진풍 테마가 기본 (ui.js autoTheme). 저장된 테마 선택이 있으면 그것을 따름.
- 확인: 헤드리스 390x844 안내, 844x390 전투 화면. 실제 휴대폰·터치·성능·테스트 미확인.

## 사선 에셋 적용 (2026-12-03)
- assets/oblique/ 건물 6·나무 6·병사 4(infantry_d 는 앞모습이라 미사용). 원본 assets/_raw/oblique/, 프롬프트 docs/oblique/asset-prompts.md.
- js/view.js PROPS(크기·흩뜨림·startZoom·squads), ui.js buildBoard(장식 배치)·richUnitParts(방어 보병 분대)·startZoomOnOwn, rich-map.js drawDirtTown(네모 도심 사진 대신 흙바닥·흙길). 끄기 ?props=0 (장식·흙바닥·분대·시작 확대 모두).
- 확인: PC 1280x800 스크린샷만. 클릭·이동·공격 연출, 휴대폰, 성능, 테스트 미확인. 도시 칸 알아보기는 사용자가 확인 예정.
- 남음: 러시아군·다른 병종의 사선 그림, 안개 경계의 계단 모양.

## 바로 이어갈 것
1. 역할 바꾼 판 1판 끝(11-29, 우글레다르 v21, 사람=공격, Claude=방어, "보병만 점령"은 약속): **방어 승**(10라운드, 생존 방어 5/9·공격 5/13). 사람 의견 듣기
- **2판째(11-29, v22, 같은 조건):** **공격(사람) 승, 10라운드 방어 전멸**(생존 방어 0/9·공격 8/13). 1~3R 은 거의 안 보이게 대기, 4R 부터 한꺼번에 접근. 방어 3기가 후퇴 막힘으로 격파(정찰·정차 중인 전차를 막는 말로 씀). 점령이 아니라 **전멸**로 끝나 '보병만 점령'은 승패에 영향 없음. 같은 조건 두 판 1:1 → 보병 이동을 안 바꾼 결정(전략으로 이길 수 있음)과 맞음
- 2판 중 정찰이 거점에 들어가 게임이 점령으로 표시한 적 있음(약속상 불인정, 사람이 약속 유지 확인). 정식 규칙이 되면 엔진 점유 판정을 병종으로 제한해야 함
2. "점령은 보병만" 정식 규칙화 결정
3. 검토: 행동 6 대 13기 구조(가설), 정찰병 추가, 방어 광역 유닛(기관총류), 방어 시야가 통신 1기에 달린 점
- 관찰(한 판, Claude 는 공격 보병 시작 위치를 알고 있었음): 거점 4칸을 메우고 이동 2 보병과의 거리를 세면 막판 방어가 확정됨 · 후퇴 막힘 격파 3번(적 전차 2·내 대전차 1) · 제압+아무 피해로 온전한 전차 격파 · 정찰로 은폐 보병을 드러낸 것이 2번 결정적
- 사람(공격) 의견: 꽤 팽팽했음. 포병이 없어 피해 누적보다 **포위해 유닛을 빨리 없애는 것**이 목적(포위하면 방어의 간접 화력도 쓰기 어려움). 가장 큰 걸림은 보병 이동. **결정: 보병 이동은 바꾸지 않음**(전략으로 이길 수 있다고 봄, 11-29). '보병만 점령'은 계속 약속
- 승부 운: 4R 박격포 눈 0(제압 전차 격파, 약 20%), 6R 보병 포격 두 번 빗나감(약 5%), 7R 대전차 34% 후퇴 막힘 격파
- 규칙 변경은 하나씩 질문하며 결정.

## 직접 확인 대기
- [ ] 소형 전장 새 배치·철조망(진입하면 이동 끝), 엄폐물 정면 방향과 그림, 영어 `철조망/Barbed wire`
- [ ] 호스토멜·우글레다르·대칭 전장 AI의 엄폐물 활용
- [ ] 영어 화면(메뉴 제목, 새 문구)·모바일, 연기·날씨 움직임
- [ ] 맵 만들기 영어·휴대폰 화면·파일 내보내기/가져오기, 튜토리얼 처음부터 끝까지

## 알려진 문제
- 도우미 도구: `end()` 전에 이동 후 사격이 남은 유닛을 알려 주지 않음, 아군이 사격선을 막는 경우를 놓침
- AI: 정찰을 안 씀, 은폐 전용 가중치 없음

## 후순위
- 소리 5개(`shell_whistle`, `score_up`, `objective_captured`, `victory`, `defeat`)·BGM, 통신 유닛 그림(사용자 준비), 맵 만들기 확장, 도시·숲 방어 정립(규칙 변경), 다른 시나리오 땅 톤, 병종 추가(마지막)
- AI 위협 추정을 주사위 식으로(시드 기준선 재저장 필요), 이어하기(사용자가 꺼낼 때만)

---
# HANDOFF (2026-11-22 ~ 11-27) — 맵 만들기·엄폐 확대(v18~v21)·같이 두기
(파일 맨 아래에 있던 기록을 옮김. 위에서 아래로 오래된 것부터)

- 맵 만들기(시작 메뉴 '맵 만들기'): js/custom-map.js(순수 로직: `sanitizeCustomMap`·`buildCustomScenario`(소형 전장을 복사해 맵·배치·이름만 바꿈)·`registerCustomMap`·저장소·파일 내보내기/가져오기), ui.js `showMapEdit`(10×10 편집 화면). 저장 키 `chuncheon1950.customMaps`, 최대 12개, 유닛은 자기 진영 끝 3줄에만, 진영당 최대 6기. 이름은 런타임에 `scen.custom.<id>.name` 키로 ko/en 에 넣음. 시드 비교 대상 아님(저장소에서 등록).
- 엄폐 표현 변경: 노출돼도 엄폐 때 그림(크기·어둡기·군인 배치·덮개) 유지, 붉은 테두리+배지만 추가. 사격 튀어오름(popUp)과 노출 해제 복귀 연출 삭제(`popup.up/down` 설정은 미사용).
- 할 일(다음에 볼 곳): ① 맵 만들기 미확인: 영어 화면, 휴대폰 화면(칸 44px 미만), 실제 파일 내보내기·가져오기 ② 내 맵을 지운 뒤 지난 게임 기록 조회(ui.js `SCENARIOS.find(...).nameKey` 가 undefined 일 수 있음) ③ 맵 만들기 확장형(거점·증원·승리 조건·크기 변경)은 요청 시 ④ 엄폐 연출: 첫 노출 깜빡임·박격포 화면 직접 확인 ⑤ AI 은폐 가중치 ⑥ 미추적 `assets/terrain/skirmish_assets.zip` 처리 결정.
- 방향성 엄폐(규칙 v14, 소형 전장 `directionalCover`): 참호 +4(통로를 따라 오는 종사 +0, 외톨이 전방위), 모래주머니 +2(정면 한 방향, rotation 0=N 시계 방향), 구덩이 +2, 수풀 +1(전방위), 박격포는 지형 무시. 함수 `getTerrainDefenseBonus`(js/combat.js), 데이터 `terrainRules`·`coverCells`(그림 art.cover.cells 와 같은 객체)·`defaultCover`. UI: 계산 줄 방향 표시, 호버 배지 `정면 +4`, `?debug=1` 보호 변 표시. AI: 공격·후퇴 평가는 자동 반영, 위험 지도는 기록된 적 위치 기준 근사. 내 맵은 엄폐물 칸 종류·방향을 칸 좌표로 자동 지정. 검증: test 278 통과, 소형 전장 시드 6건 DIFF(의도, 오류 0)·기준선 갱신, 다른 시나리오 시드 비교는 안 돌림(플래그 없으면 코드 안 탐). 알려진 것: 구덩이는 은폐 그대로(terrainRules.conceal 은 참고용), 방향 규칙 직접 플레이 확인 전.
- 터치 방향 표식: `showBalloon`(ui.js)이 엄폐물 빈 칸 탭 시 종류 이름·실제 방어 값(`defModTextAt`)·방향 문구(`coverNoteHtml`)와 함께 `coverFacingSvg` 표식을 `hlHover`에 3초 표시(`ui.balloonMark`), `hideBalloon`이 지움. 한계: 유닛 선택 중 탭은 이동 처리라 말풍선·표식 없음. 헤드리스 모바일 에뮬레이션으로만 확인(실기기 전), test 279 통과, 화면만 바꿨으므로 시드 비교 생략.
- 춘천 비활성화: `chuncheon.js`에 `hidden: true`(시작 화면·시드 비교 제외, 데이터·테스트 유지). `ui.js` `fallbackScenarioId`: 저장된 선택이 없거나 숨김이면 소형 전장 → 목록 첫 번째. `DEFAULT_SCENARIO_ID`는 그대로('chuncheon', 엔진·테스트 기본값). test 279 통과. 다음: 소형 전장과 나머지 전장(호스토멜·우글레다르·대칭) 격차 줄이기 — 그림·화면 먼저, 규칙(엄폐물·은폐·방향성 엄폐)은 전장별 결정 뒤 rulesVersion 갱신.
- 격차 줄이기 1단계(그림): 호스토멜·우글레다르·대칭 전장 art 에 전장 흔적(decals)·날씨(weather)·연기·잔불(smoke) 추가(소형 전장과 같은 층, 규칙 무관).
- 격차 줄이기 2단계(규칙 v18, 대칭 전장): 엄폐물 8종 16칸(점대칭 8쌍, 4~11행 평지) + `concealment`·`directionalCover`·`terrainRules`(소형 전장과 같은 값)·`coverCells`·art.cover/visual. 엄폐물 `e`·참호 `T` 는 `impassableFor: [armor, artillery]`(TERRAIN_TYPES) → 큰 유닛은 배치·이동 불가, 숨는 건 보병·정찰·박격포·통신·대전차병(통신·대전차병은 소형으로 결정). 결정: 대칭 전장에 박격포·야포 지형 무시(`ignoresTerrainWeapon`, combat.js)·제압 즉사(`suppressKill`)도 켬, 참호·철조망 없음. 검증: test 280 통과, 시드 symmetric 7건 DIFF(의도, 오류 0)·기준선 갱신, skirmish 7건 SAME.
- 다음에 볼 곳: 호스토멜·우글레다르 엄폐물(비대칭이라 균형 확인, 질문하며 진행) · 통신 유닛 그림 따로 제작(사용자 준비) · 대칭 전장 AI가 엄폐물을 노리는지 직접 플레이 확인.
- 격차 줄이기 3단계(규칙 v19, 호스토멜): 방어군 쪽 평지 9칸 엄폐물(활주로 5열·시작·낙하·증원 칸 제외, 정면형 동쪽 90) + 대칭 전장과 같은 규칙 세 가지(은폐·박격포/야포 지형 무시·제압 즉사)·방향성 엄폐·art.cover. 방침: 이 세 규칙은 "어디든 적용"(사용자 결정, 우글레다르도 배치와 함께 켬). 변경: 엄폐물·참호 진입 불가는 전차·야포뿐(대전차병은 들어감, TERRAIN_TYPES `e`·`T`). 검증: test 281 통과, 시드 hostomel·symmetric 14건 DIFF(의도, 오류 0)·기준선 갱신, skirmish 7건 SAME.
- 다음에 볼 곳: 우글레다르 엄폐물 위치(질문하며) · 호스토멜 AI(역할형)가 엄폐물을 쓰는지 직접 플레이 · 방어 승률은 AI끼리 기준 이미 0~1%(원래 그랬음) · 통신 유닛 그림(사용자 준비).
- 격차 줄이기 4단계(규칙 v20, 우글레다르): 방어군 쪽 평지 10칸 엄폐물(9~12행, 정면형은 북쪽 0, 배치·거점·숲·습지 피함) + 은폐·방향성·제압 즉사·박격포/야포 지형 무시(`vuhledar.js` `VUHLEDAR_COVER_CELLS`, terrainRules, art.cover/visual). 전차·야포는 못 들어감, 대전차병은 들어감. 호스토멜과 같은 8종 그림.
- 다음에 볼 곳: 우글레다르 직접 플레이로 균형 확인(방어군 엄폐 vs 기갑 돌파) · 호스토멜·우글레다르 AI(역할형)의 엄폐물 활용 · 툴팁 문구 시나리오별 · 영어·모바일 화면
- 같이 두기 도우미 `tools/claude-play.js`(2인 대전에서 Claude 가 한 진영을 둠, 게임 코드 변경 없음, DOM 읽기+클릭만): `CP.init(side)`→`ready/view/map/sel/move/attack/scout/wait/end`. 안개: 내 가림막을 `ready()`로 넘긴 뒤에만 읽음. 헤드리스 우글레다르에서 확인(안개 보호 4가지, 이동·안개 속 사격·보이는 적 박격포 사격·정찰·대기·턴 넘기기, 정찰 사거리 밖은 오류).
- 다음에 볼 곳: 실제 크롬에서 확인(미확인) · 직사 공격·이동/사격 선택 창의 '이동'·승패 창은 따로 시험 안 함.
- 같이 두기 1판(우글레다르 v20, 사람=방어, Claude=공격): 6라운드 러시아군 점령승(정찰 1기). 승부 사격 5번 연속 성공(약 18%)이라 한 판으로 균형 판단 불가. 사람 의견: 이전 AI 는 중앙 직진 → 중앙 집중 배치, 우회에 느린 대전차병·포를 못 옮김. 다음 판은 마을 방어 실험(맵 변경은 보류).
- 도구 수정: 가짜 pointerdown 이 지도 틀까지 올라가 사람 클릭이 막히던 버그 · `CP.sel` 이 '이동 후 공격 가능' 칸(화면 빗금)을 따로 알려 줌.
- 도구에 남은 문제: `end()` 전에 이동 후 사격이 남은 유닛을 알려 주지 않음 · 이동 후 사격 칸(빗금)은 그 자리에서 대상이 있는지까지는 알려 주지 않음(아군이 사격선을 막는 경우 놓침).
- 같이 두기 2판(우글레다르 v20): 방어(사람) 승 확정적. 사람 의견: 앞쪽 보병은 기갑 진격을 늦추는 미끼(공격 측이 보병을 무시하고 포·박격포·통신을 노렸다면 졌을 것) · 시야<사거리 + 정찰·통신의 중요성은 좋은 점 · 전력 감소 후 패배는 의도 · 검토 중: 보병 활용, 정찰병 증가, 방어 측 광역 방어 유닛(기관총류). 아직 규칙·맵 변경 없음, 하나씩 질문하며 결정.
- 규칙 v21(우글레다르): 공격 보병 4기 시작 위치 (5,2)(4,6)(4,9)(4,11). 사람이 정한 보병 역할: 마을 점령 마무리 · 전차가 못 들어가는 엄폐물 처리 · 야포/박격포 시선 분산. 테스트 282 통과·0 실패, 우글레다르 DIFF(의도)·소형 SAME·오류 0, 기준선 갱신. 다음 질문: 점령을 보병만으로 할지(미적용). 후보 보류: 정찰 증가, 방어 측 기관총류.
- 같이 두기 3판(v21, "보병만 점령"은 약속으로만): 방어(사람) 승. 공격 보병이 2라운드부터 교전, 5라운드에 마을 줄 도달, 방어의 박격포·전차 행동을 끌어냄(사람: "보병이 오니 짜증"). 보병의 직접 격파는 0. 대신 공격 전차 6대 중 4대가 0~1행에서 한 번도 못 움직임 → 근본 원인은 행동 제한 6 대 13기로 보임(가설). 이번 판은 서쪽 우회를 설명으로 노출해 우회 효과 판단 보류.
- 3판 뒤 사람 의견: 방어는 자원이 한정돼 어려웠음(보병도 포위·제압사로 격파 가능) · 박격포·포·정찰(눈)을 잃으면 거의 끝나는 구도 · 방어 행동 4번은 "아슬아슬" · "보병만 점령" 정식 규칙화는 아직 미정.
- 다음에 볼 곳: 역할 바꾼 판(사람 공격, Claude 방어. 도구에 직접 배치 기능이 먼저 필요) → "보병만 점령" 정식 규칙화 결정 · 행동 6 대 13기 구조 · 정찰병 추가/방어 광역 유닛(기관총류) 검토 · 방어의 눈이 통신 1기에 달린 점. 규칙 변경은 하나씩 질문하며.


---
# HANDOFF (2026-11-26) — 규칙 v17: 통신 정찰이 은폐 유닛도 보여 줌
- `engine.js isHiddenFrom`: 자기 진영 통신 정찰 3x3 칸 안은 은폐 유닛도 보임(정찰한 진영 턴 끝까지). 은폐 규칙 시나리오(소형 전장·내 맵)만 해당, 통신 유닛 없으면 변화 없음. rulesVersion 17, docs/rules.md 갱신.
- 이유: 통신은 한 턴을 써서 보여 주는 역할이라 은폐도 풀어야 한다는 결정.
- 검증: test.js 279 통과(새 테스트 1), `check.js --only skirmish` 7건 SAME, 기준선 재저장(버전 표기).
- 확인 필요: 관리자 모드로 통신 유닛을 넣어 직접 정찰해 보기.

---
# HANDOFF (2026-11-26 추가) — 날씨 층: 구름 그림자·안개·새 (소형 전장, 규칙 변경 없음)
- `ui.js weatherLayerHtml`, css `.cloud-shadow/.fog-band/.bird-flock`, 데이터 `skirmish.js art.weather {birds, clouds, cloudMs, fog}`. 유닛(z7)·연기(z6) 아래, 연출 줄이기 시 정지(새는 숨김).
- 새: 주기의 앞 12%만 지도를 가로지르고 나머지는 숨음, 날개 퍼덕임, 옅은 그림자. 구름·안개는 처음 너무 옅어 진하기를 올림.
- 검증: test.js 278 통과, 고정 프레임 화면 확인. 움직임·실제 플레이 단계는 헤드리스로 못 봄(직접 확인 필요). 시드 비교 생략(화면 전용).

---
# HANDOFF (2026-11-26) — 엄폐물 표시 정리 + 정찰 소리 (규칙 변경 없음)
- 엄폐물 종류 이름(바위·담장 등)을 툴팁·유닛 카드·요약에 표시(`ui.js cellTerrainNameKey`), 정면 한 방향 종류는 "정면 ○쪽 사격만 막음" 줄 + 호버 시 막는 변에 붉은 방향 표식(`coverFacingSvg`).
- 툴팁/카드의 엄폐 방어 값을 종류별 실제 값으로 표시(수풀 1, 구덩이·담장·도랑·잔해·모래주머니 2, 바위·차 3). 이전엔 전부 +2로 잘못 표시. 주사위 규칙에서는 "명중률 보정" 줄 숨김.
- `audio.js`: 정찰은 보병 이동 소리(`vehicleTypes`에서 recon 제거, 모든 시나리오).
- 검증: test.js 278 통과, PC 화면 확인. 규칙 값은 그대로라 시드 비교 생략.
- 알려진 문제: 방향 표식은 마우스 호버만(터치 탭 미확인), 영어·모바일 화면 미확인.

---
# HANDOFF (2026-11-25 추가 2) — 소형 전장 화면 다듬기 (규칙 변경 없음)
- `rich-map.js`: 엄폐물·철조망 그림자(`K.objShadow`), 흔적 장식 변형(뒤집기·크기·번짐·뭉침, `decals.weights/alphas/soften`), 참호 타일 이음매 블렌딩(`visual.trench.blendRatio`). 참호 PNG 풀색 보정(원본 `assets/_raw/trench_before_v2/`).
- 연기·잔불: `ui.js smokeLayerHtml`, css `.smoke-puff/.ember/.spark`, 데이터 `skirmish.js art.smoke`(소형 전장만, 연출 줄이기 지원). 유닛(z7) 아래 z6.
- 검증: `check.js --only skirmish` 전부 SAME(190초), PC 화면 확인. 연기 움직임은 헤드리스로 못 찍어 직접 확인 필요.
- 알려진 문제: 그림자는 `art.cover/wire` 있는 모든 시나리오에 적용됨(소형 전장 외 해당 여부 미확인), 연기 위치가 내 맵에도 같은 좌표로 뜰 수 있음.
- 다음 후보: 엄폐물 툴팁 종류 이름·정면 방향 표시, 구름 그림자/안개 층.

---
# HANDOFF (2026-11-25 추가) — 맵 만들기 편집기에 새 지형
- 팔레트에 철조망(`x`)·바위(`R`)·부서진 차(`W`)·담장(`L`)·도랑(`D`)·잔해(`B`) 추가. 규칙 변경 없음(rulesVersion 16 그대로), 시드 비교 해당 없음.
- `custom-map.js`: `CUSTOM_MAP.TERRAIN`·`COVER_KIND`, `customCoverCells`가 새 글자를 종류로 지정, `buildCustomScenario`가 R/W/L/D/B를 `e`로 바꿔 규칙에 넘김. 예전엔 `x`가 저장 때 평지로 바뀌었으나 이제 유지.
- `ui.js` ME_TERRAIN/ME_GLYPH, `strings.js` terrain.rock 등, `style.css` me-wire 등.
- 검증: test.js 278 통과/0 실패, PC 1280x800 편집기 화면 확인. 영어·모바일·플레이 화면 미확인.
- 알려진 문제: 엄폐물 방향은 좌표 자동(직접 선택 불가), 툴팁은 여전히 "엄폐물".

---
# HANDOFF (2026-11-25) — 소형 전장 풍성하게: 새 지형 + 회색 전장 땅 + 흔적 장식 (rulesVersion 16)

## 끝난 것
- 규칙 v16(소형 전장만): 철조망 `x`(`TERRAIN_TYPES`, 이동 3, `partialEntry`로 보병도 진입, 방어·은폐 없음), 엄폐물 종류 바위·부서진 차 +3 정면, 담장 +2 정면, 도랑·잔해 +2 전방위(`skirmish.js terrainRules`). 맵·`coverCells`는 점대칭 쌍으로 배치(바위·차·담장·잔해·도랑 각 2, 철조망 4). `docs/rules.md` v16.
- 화면(`ui.js`·`rich-map.js`·css): 숲·도시·산·논·강 위 유닛 표시 `DESIGN.rich.terrainLook`, 이동 끝날 때 칸 표시로 부드럽게 `settleLook`(`lookTween` 처음 사용). 땅 질감 섞기 `art.groundPatches`, 흔적 장식 `art.decals`(평지 칸, 칸 해시 배치), 철조망 그림 `art.wire`, 참호 가장자리 번짐 `visual.trench.featherRatio`. 새 엄폐물 종류의 유닛 표시는 비슷한 기존 것을 빌림(`richUnitLook`).
- 그림: 엄폐물 5종·철조망·흔적 4종·땅 3종 추가. `tools/prep-assets.py`가 마젠타 배경 제거·크기 줄이기·참호 올리브색 보정을 함(원본은 `assets/_raw/`, gitignore). 부서진 차 그림은 90도 눕혀 정면이 위쪽.
- 검증: `test.js` 301건 278 통과·실패 0(시험의 칸 좌표 하나만 맵 변경에 맞춤: `(6,3)`→`(0,3)`), `check.js --only skirmish --save` 기준선 35건 저장. 화면은 PC 1280x800 한 장씩.

## 확정한 결정
- 잔해 이동 비용은 1: 엄폐물 칸은 이동 비용이 종류별로 달라지지 않는 구조라 평지와 같게 함(표의 2에서 낮춤).
- 흔적 장식은 작고 흐리게(진짜 엄폐물 구덩이와 헷갈리지 않게). `getImageData`를 쓰지 않아 `file://` 실행 유지.

## 알려진 문제
- 툴팁 이름은 엄폐물 종류와 상관없이 '엄폐물'. 맵 만들기는 새 종류·철조망을 아직 못 고름(자동 지정은 구덩이·수풀·모래주머니만).
- AI는 새 지형을 따로 모름(기존 방어 평가·이동 비용을 그대로 씀). 도시·숲·강 그림은 아직 초록 톤.
- 모바일·영어 화면 확인 안 함.

---
# HANDOFF (2026-11-24) — 주사위 규칙 표준 2단계: 튜토리얼 재작성 + 옛 규칙 전환 코드 삭제 (rulesVersion 15)

## 끝난 것
- 직사 사격선(`ui.js fireLines`)을 모든 시나리오로 확대.
- 튜토리얼이 주사위 규칙으로 돈다: 시드 attack 14·retreat 1(결과 의도 유지), 문구 `tr.forest/tr.fog/tc.terrain.2/tc.fog.4` 재작성, `tutorialParams`의 forest/plain/city는 방어 보너스, fog는 `DICE_RULES.blindPenalty`.
- 규칙 세트 개념 삭제: `RULES.RULESET`, `setRuleset/rulesetOf/isDiceRules`(combat.js), 시나리오 `ruleset` 필드·검증·`SCENARIO_RULESET`·`simulateGames` 규칙 인자, 문구 `scenErr.ruleset`. 엔진·AI·화면의 classic 분기(`getAttackableTiles`, AI 후보·위험도·포병 위험 지도, 유닛 카드·규칙 화면·병종 표)를 주사위 쪽만 남김. 새 함수 `assertDiceStats()`(수치 표 오류면 판 시작 거부, `newGame`·`simulateGames`).
- 죽은 문구·함수 정리: `introHitRuleHtml`, `intro.hit*`, `rules.dmg`, `stat.atkSoft/atkArmor`, `rules.th.atk`, `rules.dice.tut`.
- 시험: 옛 규칙 전용 시험 삭제·개조(규칙 세트 API, 시나리오 규칙 고정), `MISS`를 주사위용(0.1)으로, 안개·박격포·정찰 시험은 주사위 필드로 판정. test.js 301건 통과 278·실패 0.
- 시드: 삭제 전후 빠른 지문(시나리오 5종 x 2프로필 x 6판) 동일, `check.js` 전체 35건 모두 SAME(기준선 v15 그대로, 1054초).

## 확정한 결정
- 퍼센트 명중률 계산(`calcHitBreakdown`의 classic 식, `COMBAT.baseHit` 등)과 `unitStats.classic` 키 이름은 남김: 주사위 규칙이 같은 필드(이동·시야·사거리)를 UNIT_TYPES에서 읽고, 대상이 없는 계산 호출이 이 식으로 떨어질 수 있어 지우면 동작이 바뀔 위험. rules.md에 `classic`은 옛 키 이름이라고 적음.
- 이동 후 공격의 명중 감점은 주사위 규칙에 원래 없었음(문서를 사실대로 고침).

## 알려진 문제 / 다음
- 옛 퍼센트 코드 정리(화면만, 시드 비교 생략): 안 쓰이는 퍼센트 명중률 미리보기(`attackPreviewHtml` 뒷부분, `hitHeadline`, `hitFormulaLine`, `partLabel` 옛 항목)와 문구 27개 삭제, `tutorialParams`의 base/per/mv/min/max/dice 삭제, 이동 후 공격 "명중률 −10%"라고 거짓으로 알리던 문구(`tip.moveAtkOk`, `legend.hl.moveAtk`, `intro.maPenalty`, `status.movedCanAttack`, `status.mortarMoveFire`) 수정.
- **남긴 것과 이유**: 엔진의 퍼센트 식(`calcHitBreakdown` 옛 식, `COMBAT.baseHit/perPoint/fogPenalty/minHit*`, `MOVE_ATTACK_PENALTY`, `DICE_SIDES`)은 AI의 `aiRetreatRisk`(ai-intel.js 551행)가 적 박격포·포병의 위협을 추정할 때 지금도 부른다(탐침으로 확인: 시뮬레이션 호출 26000여 번 모두 박격포·포병). 지우거나 주사위 식으로 바꾸면 AI 평가가 달라져 시드 결과가 바뀐다(AI 변경이라 요청이 있을 때만). `ENABLE_MOVE_ATTACK`은 이동 후 공격 허용 여부 규칙 플래그라 그대로.
- 튜토리얼 말풍선을 사람이 처음부터 끝까지 눌러 본 확인은 안 함(자동 시험은 통과).
- 영어 문구는 새로 쓴 것만 검토.

---
# HANDOFF (2026-11-23, 뒤) — 주사위 규칙을 표준으로 (rulesVersion 15, 1단계 · 미커밋)

## 끝난 것
- `RULES.RULESET` 기본값 `'dice'`, `RULES_VERSION` 15. 모든 시나리오가 주사위 규칙(옛 '데모 2')으로 시작. `ui.js` `setRuleset(SCENARIO_RULESET || 'dice')`.
- 메뉴에서 '데모 2' 항목·시나리오 선택 배지/안내·HUD 배지(`hud-demo2`, index.html)·`ui.demo2` 상태 제거. 문구 `menu.demo2*`, `dice2.badge*`, `dice2.introNote`(ko/en) 삭제.
- engine.js `SCENARIO_RULESET`가 `'classic'`도 받음. 튜토리얼·연습 판은 `startTutorial`/`startPractice`에서 `setRuleset('classic')` 그대로(옛 규칙 코드가 아직 필요한 이유).
- `docs/rules.md` 제목 v15, 맨 위 안내, '주사위 규칙 (표준, v15)'로 개명.
- 검증: test.js 302건 중 279 통과·실패 0(옛 규칙 시험은 파일 맨 위 `E.setRuleset('classic')`로 유지, 기본값 시험 1건 추가). 소형 전장 시드 결과 SAME(trace 해시만 규칙 버전 때문에 DIFF). 새 기준선 `tools/baseline.json` 35건 저장. 헤드리스로 메뉴(3항목, v15)·춘천 판 시작 확인.

## 확정한 결정
- 규칙 수치와 AI 가중치는 그대로(요청 범위 밖). 춘천·호스토멜·우글레다르·대칭 전장의 밸런스는 직접 플레이로 판단.
- 한 번에 지우지 않고 1단계(표준 전환) 후 확인, 2단계(옛 규칙 코드 삭제)로 분리.

## 알려진 문제 / 다음
- 2단계 전에 정할 것: 튜토리얼 문구·단계가 옛 규칙(명중률 %)으로 쓰여 있음. 새 규칙으로 다시 쓸지, 튜토리얼만 옛 규칙으로 남길지.
- 2단계 범위: classic 분기(`isDiceRules`/`rulesetOf` 약 30곳), `unitStats.classic`, `DICE_SIDES`·`ENABLE_MOVE_ATTACK`, 퍼센트 명중률 UI, 옛 규칙 시험, rules.md의 classic 서술. 지운 뒤 시드 결과가 지우기 전과 같아야 함.
- 직사 사격선 표시(`ui.js` 1229행)는 아직 `SCENARIO_RULESET`가 있는 시나리오(소형 전장)에서만 나옴. 모든 시나리오로 넓힐지 확인 필요.

---
# HANDOFF (2026-11-23) — 올리브 상황실 테마 + 메인 메뉴 레이더 (커밋 a2ea4d7, 화면만)

## 끝난 것
- UI 크롬을 파랑에서 어두운 올리브로 교체. `css/style.css` `:root` 변수(`--bg/--panel*/--line*/--text/--muted/--accent/--accent-2`)와 하드코딩 파랑 22곳. 포인트 `--accent #6b7f3a`(버튼 흰 글씨), 메뉴 쪽은 밝은 올리브 `#8aa04c`+어두운 글씨.
- 메인 메뉴(`.menu-card`)와 시나리오 선택(`.scen-page`): 각진 모서리, 왼쪽 막대 버튼, 격자선과 옅은 카모 얼룩 바탕, 모서리 꺾쇠. 메뉴 변수는 모달 안에서만 `--mil*`로 정의(바깥 화면에 새지 않음).
- 레이더(메인 메뉴 뒤, 오버레이 `::before/::after`): 동심원·십자선·동서남북 눈금(정지), 7초 회전 빔. 붉은 마름모 점 4개는 `ui.js` 메뉴 마크업의 `.radar-blips`(문구 없음, `aria-hidden`)이고 빔 각도에 맞춘 음수 `animation-delay`로 켜짐. 점마다 조준 표식과 퍼지는 고리.
- `reduceMotion`·OS 동작 줄이기: 빔 정지, 점 숨김. 1000px 이하 점 숨김(카드가 화면을 덮음).
- 검증: 헤드리스 PC 1280x800, 메뉴·시나리오 선택·게임 화면 확인. 모바일은 메뉴·시나리오 선택만(색 변경 전 배치). 로직 무변경이라 시드 비교 생략.

## 확정한 결정
- 지도(종이 톤)와 진영 색(국군 파랑/북한군 빨강), 지도 위 하이라이트(이동 범위 파랑 등)는 그대로: 역할 구분 색이라 UI 톤과 분리.
- 방위 글자(N/E/S/W)는 문구 규칙 때문에 넣지 않고 눈금만.
- 레이더는 인광 녹색, 적 점만 빨강(상황판 느낌).

## 알려진 문제 / 다음
- 언어 전환으로 메뉴가 다시 그려지면 점 애니메이션만 재시작해 빔과 어긋남(화면 이동 뒤 맞춰짐).
- 확인 못 함: 모바일 게임 화면·설정/규칙/튜토리얼 패널의 색, 메뉴 뒤 지도의 파란 강이 톤과 어긋남(더 어둡게 덮는 안).
- 방향성 엄폐(v14)와 맵 만들기 기록은 아래 111~114행(이전 항목 끝)에 있음.
- 소형 전장 AI 은폐 가중치, 엄폐물 지도는 그대로 남음. 소리 파일 5개·BGM 대기.

---
# HANDOFF (2026-11-22, 저녁) — 참호전(소형 전장 교체) + 은폐 규칙 + 시나리오별 병종 수치 표

## 끝난 것
- `skirmish`를 참호전으로 교체: 10×10, 6기(보병 3·정찰 2·박격포 1), 엄폐물 `e`(+2)·참호 `T`(+4) 지형 추가(rules.js `TERRAIN_TYPES`, `conceals: true`), 점대칭, 12라운드, 주사위 규칙 고정.
- 시나리오별 병종 수치 덮어쓰기 `unitStats: { classic, dice }`(engine.js `loadScenario`, 덮어쓴 시나리오가 있을 때만 되돌림). 정찰 시야 3.
- 승리: `roundLimitAttrition`을 남은 총 체력 → 생존 유닛 수 → 무승부로 변경(`attritionLimitResult`, reason `limitHpTotal/limitUnits/limitDraw`).
- 은폐(시나리오 `concealment`): engine.js `isHiddenFrom`, `getVisibleTiles`(은폐한 적 칸 제외, 유닛 존재용)·`getTerrainVisibleTiles`(안개 덮개·맹사격용), `hiddenBlockerOnLine`+`resolveAttack`(막은 유닛 대신 맞음·사격하면 노출), `startTurn`에서 노출 해제. 박격포 `mortarIgnoresTerrain`(combat.js `diceIndirectNeed`). 제압 즉사 `suppressKill`(engine.js `resolveAttack` 피해 직전 amount=hp, `startTurn`/`endTurn` 의 `suppSeen` 해제 타이밍).
- 화면(ui.js/css): 은폐·노출 배지, 정찰 선택 시 반경 표시, 지형 설명 줄, 막힘 로그, 이미지 지도에서 엄폐물·참호는 기호 타일(`terrVisOf`로 안개 덮개 분리).
- CLAUDE.md 안개 규칙에 은폐 예외 한 줄 추가(승인됨).
- 참호·엄폐물 그림(리치 테마 전용): 시나리오 `art.trench/cover/visual`(skirmish.js), rich-map.js `trenchChoice`·6c 단계(참호 자동 타일·엄폐물 겹쳐 그리기, 파일 없으면 기호), ui.js `richUnitLook`·`lookStyle`·`coverOverlayHtml`·`popUp`·`lookTween`(엄폐 칸 유닛 축소·아래쪽 사라짐·모래주머니/덤불 덮개 층·사격 시 튀어오름·노출 해제 복귀·처음 드러날 때 깜빡임, 설정은 `art.visual.units`, rich-map.js `coverChoice`)·`?debug=1`(칸 좌표·이웃 방향). 파일은 assets/terrain/trench_*.png, assets/cover/cover_*.png. 보정은 `visual.cellOverrides`('행,열' 0부터).
- 검증: 테스트 통과(참호전 4건·승리 순서 개정), 소형 전장 시드 기준선 재저장, AI 8판 시뮬레이션 오류 0, 화면 캡처 확인.

## 알려진 문제 / 다음
- AI 은폐 전용 가중치(엄폐 우선·웅크리기/공세·사격 아끼기)는 아직 없음(기존 평가가 지형 방어를 쓰고 보이는 적만 봄). 직접 플레이 뒤에 정할 것.
- 이미지 지도(리치)에 엄폐물·참호 그림이 없어 기호 타일로 보임. 모바일 화면은 확인하지 않음.
- 규칙서 범례(`?`)에 은폐 설명 없음. 밸런스는 직접 플레이로.

---
# HANDOFF (2026-11-22) — 관리자 편성 (미커밋)

## 끝난 것
- 시작 화면 설정 시트의 '관리자' 버튼(AI 대전만) → 양쪽 진영의 (도착 라운드, 병종, 수량)을 직접 편집. 시작 병력과 증원 전부, 시나리오별 `localStorage`(`forces:<id>`) 저장, '기본값으로'·'해제'.
- 엔진: `setForces/forcesDefault/forcesError`(engine.js, 직접 편성 블록 아래), `FORCES_LIMIT`(진영 40·줄 20), `publicReinforcements`(ai-intel.js 한 줄). 화면: `showAdminScreen`(ui.js, 'draft' 오버레이 재사용), `.admin-*` css, 문구 `admin.*`/`forcesErr.*`.
- 결정: 규칙 변경이 아니라 시작 옵션이라 rulesVersion 13 유지. 2인 대전은 상대 구성이 보여서 막음. 직접 편성(draft)과 같이 쓰면 관리자 편성 우선. AI는 편성한 값을 모름(기본값만).
- 새 유닛 자동 배치는 진영 중심에서 가장 가까운 빈 칸(구역 안, 거점 칸 제외), 증원 칸은 같은 진영 기존 도착 칸 재사용.
- 검증: test.js 255 통과(관리자 4건 추가), 브라우저 확인(호스토멜 편집→저장→시작: 방어 8+7, 공격 0+16), 모바일 390px 넘침 없음. 시드 비교 28건 모두 SAME.

## 알려진 문제 / 다음
- 편성을 키우면 균형 판단은 직접 플레이로. 새 병종이 그 진영 그림 세트에 없으면 기호로 대체되는지 확인 못 함.
- 편성 시험은 `E.setForces(forces)` 후 `simulateGames`로 가능(아직 check.js 옵션 없음).

---
# HANDOFF (2026-11-21, 뒤) — 통신 정찰 (rulesVersion 13, 태그 `stable-before-comms-scout`)

## 끝난 것
- 규칙: 통신 +20 명중 보너스 제거(`COMBAT.signalBonus: 0`). 통신이 그 턴의 행동(행동 제한 1회)을 써서 자기 위치에서 6칸 안의 한 지점을 고르면 그 3×3 칸이 **자기 턴이 끝날 때까지** 시야. 이동 뒤 정찰 가능, 하면 그 유닛 행동 끝. classic·dice 공통. 수치는 `RULES.SCOUT {range: 6, radius: 1}`, `UNIT_TYPES.signal.canScout`, dice `commsEffect: 'scout'`.
- 엔진(`engine.js`): `scoutArea`·`canUnitScout`·`getScoutTargets`·`getScoutTiles`·`scoutTilesAround`. `state.scout = {side, tiles}`는 정찰했을 때만 생기고 `endTurn`에서 지움. `getVisibleTiles`가 합산하므로 사격 대상·감점·박격포 보이는 적·목격 기억이 따로 안 바뀜. 이벤트 `scout`는 자기 진영 로그에만 나옴(상대는 정찰 사실도 모름).
- 화면(`ui.js`): `#btn-scout`(통신 선택 때만), 범위 점선·3×3 미리보기·정찰 칸 표시(`DESIGN.hl.scout/scoutZone`), `playerScout`, 터치 첫 탭 미리보기·둘째 탭 확정, `Esc`는 정찰 선택만 취소. 옛 +20 반경·배지·설정 토글·카드 줄은 보너스 0이면 숨김. 문구 `btn.scout`·`intro.scout`·`log.scout` 등 ko/en.
- 확정(요청 추천값): 거리 6, 이동 뒤 정찰 가능, 정찰 칸은 진짜 시야, +20 제거, 쿨다운 없음(행동 1회가 대가), **AI는 정찰을 쓰지 않음**(AI 통신은 이동만).
- 검증: test 251 통과·실패 0(정찰 3개 추가), `check.js --signal20`(+20 되살림) 28건 모두 SAME = 엔진 변경은 +20 제거 말고 결과를 안 바꿈, layout-check 32 SAME, 헤드리스 PC·390x844 확인. 새 기준선 `tools/baseline.json`(28건, rulesVersion 13) 저장 완료. `check.js --signal20`은 v13 이전 기준선 비교용이라 이제 쓸 수 없음.
- 문서: `docs/rules.md` v13(통신 정찰 항목, 명중률 식, dice 통신 줄).

## 알려진 것 / 다음에 볼 곳
- AI가 정찰을 안 써서 AI 쪽 통신은 쓸모가 적음(AI가 쓰게 할지는 요청 시). 균형(거리 6·쿨다운 없음)은 직접 플레이로 판단.
- `signalRange`·`inSignalRange` AI 가중치는 그대로 남아 AI가 통신 근처에 모이는 동작은 유지됨(AI 가중치 동결 원칙).
- 튜토리얼에는 통신이 없어 정찰 단계 없음. 정찰 소리는 `ui_click` 재사용.

# (이전) HANDOFF (2026-11-21) — 러시아군 그림 세트를 춘천 외 전 시나리오에 적용 (커밋 900082f, 화면·그림만 변경)

## 끝난 것
- `art.unitSides`로 `assets/units/ru/` 7종(보병 unitScale 1.15·기갑·대전차·포병·박격포·정찰·통신)을 연결: 호스토멜 `att`, 대칭 전장 `ru`, 튜토리얼·연습 판 `enemy`(두 hidden 시나리오가 공유하는 `art` 객체). 우글레다르는 이미 적용. **춘천은 제외**(그림 테마 없음).
- 우크라이나(방어) 쪽은 기본 `unitSet: 'hostomel'` 그림(방어군용 세트, 이미 제대로 표시됨) 그대로. `ua/`에는 우글레다르 전용 정찰 1장뿐.
- 코드 변경 없음, 시나리오 파일 3개에 설정 한 줄씩(`hostomel.js`, `symmetric.js`, `tutorial.js`). 규칙·수치·AI 불변이라 시드 비교는 건너뜀.
- 검증: `node tools/test.js` 종료 코드 0(건너뜀 18, 취소 0), 호스토멜·대칭 전장 화면에서 러시아군 그림이 나오는 것을 사용자가 직접 확인. 푸시 완료(origin/master).
- 정리: `tools/out/`(`art-sheet.py` 확인용 이미지 2장)은 삭제함. 필요하면 `python tools/art-sheet.py`로 다시 만든다.

## 알려진 것 / 다음에 볼 곳
- 우크라이나군 그림은 `hostomel` 세트로 충분함. 시나리오별로 다르게 하고 싶으면 `assets/units/ua/`에 PNG를 넣고 `unitSides.ua.types`에 추가하면 연결됨.
- 튜토리얼의 적은 특정 국적이 아닌데 러시아군 그림을 씀(사용자 지시 "전체 맵 적용"에 따라 포함). 어색하면 `tutorial.js`의 `unitSides` 한 줄만 빼면 됨.
- 게임 이름 확정: 한국어 `사수`, 영어 `Hold the Line`(`STRINGS.*.gameTitle`, `index.html` `<title>`, 커밋 a64413f). 부제는 그대로. 이어하기(저장)는 사용자 결정으로 후순위.
- 이전 미결: dice 규칙 AI 사격선 이동·피해량, 없는 소리 5개·BGM, 이어하기(후순위), 우글레다르 균형.

# (이전) HANDOFF (2026-11-19) — 우글레다르 러시아군 병종 그림 + 톤 점검 도구 (태그 `stable-before-ru-art`, 화면·그림만 변경)

## 끝난 것
- 연결: 시나리오 `art.unitSides: { 진영: { dir, types, unitScale } }` (우글레다르만). `rich-map.artSources`가 `진영:병종` 키로 `assets/units/<dir>/<파일>.png`를 (optional) 불러오고, `richUnitParts`가 있으면 그 그림(긴 변 기준 크기, `unitScale` 기본 1)을, 없으면 기존 `unitSet` 그림을 쓴다. 다른 시나리오는 `unitSides`가 없어 경로 불변.
- 연결한 그림: ru = infantry(unitScale 1.15)·armor·antitank·artillery·mortar·recon·comms(통신) 7종, ua = recon. (후속: 투명 PNG 보병 교체, 포병만 보정 한도 30%)
- 도구(게임이 불러오지 않음, Python+Pillow+numpy): `tools/art-tone.py`(H·S·V 측정), `tools/art-tone-fix.py`(ru/_orig → ru/ 보정 + 투명 여백 자르고 긴 변 512px), `tools/art-sheet.py`(tools/out/ru-sheet.png, ru-vs-ua.png).
- 보정 결과(7장 모두 실제 값, 기준 중앙값 S 0.222, V 0.411): antitank S−5%·V−16%, armor V+3%, mortar S−3%, recon V−3%, infantry V−16%, artillery S−28%(포병만 한도 30%, `MAXCHG_OF`), comms 그대로. 색상·알파 불변.
- 알려진 것: `ua/_old/recon.png`는 이동이 아니라 복사(기존 정찰 그림은 hostomel 세트라 다른 시나리오가 씀). 우글레다르 기본 배치에는 ru 포병·ua 정찰이 없어 판에서는 안 보임. 보병 원본(투명 PNG)은 ru/_orig/infantry.png.

# HANDOFF (2026-11-18) — 목표 표시: 항상 보이는 목표 표시줄 + 목표 장면 (태그 `stable-before-goal-display`, 화면만 변경)

## 끝난 것: 목표 표시줄과 목표 장면 (규칙·수치·엔진·AI 불변)
- 표시줄(`#goal-bar`): 노란 막대 + 1줄 `목표: {거점 이름} 점령|방어` + 2줄 규칙 화면과 같은 승리 조건 한 줄(`objectiveLineHtml()`을 규칙 화면과 공유). 자리: 좁은 화면 = 지도 아래(지도 높이에서 뺌), PC = 오른쪽 패널 HUD 바로 아래, 휴대폰 가로 = 오른쪽 열 맨 위(지도 크기 불변) — `placeGoalBar`. 높이 700px 미만 좁은 화면은 30px 한 줄(2줄 생략)로 360x640 지도를 323→292px(−10%)에 그침. 게임 화면(`data-screen="game"`)에서만 보임(가림막·배치 중 숨김).
- 목표 장면(`showGoalScene/renderGoalScene/closeGoalScene`, `ui.goalScene`): 지도 50% 어둡게 + 거점 칸 노란 테두리·맥박(`.goal-layer`, 클래스를 `tut-layer`와 나눔: `renderTutMarks`가 비움) + 말풍선(`#goal-bubble`) + 전체 화면 투명 방패(`#goal-shield`: 클릭·Enter·Space·Esc로 닫기, 그동안 다른 입력·줌 잠금). 튜토리얼 1단계 앞(`startTutorial(0)`, n/9에 안 셈), 연습 판 시작마다, 일반 AI 판은 시나리오별 첫 시작 때만(`localStorage chuncheon1950.goalSeen`, 저장 불가면 매번). 2인 대전은 가림막 경로라 안 나옴. AI 첫 턴은 장면을 닫은 뒤 시작.
- 데이터(`js/tutorial.js`, 순수 함수): `goalInfo(sc, side)`, `validateGoalTexts`, `GOAL_DEFAULTS`·`GOAL_LIMITS`(22/28자). 시나리오 선택 필드 `goal: { nameKey?, role?, scene?: { att?, def?: {main, sub} } }`. 튜토리얼·연습·대칭 전장은 `goal.role: 'att'`(양쪽이 거점을 차지하는 판). 거점이 여럿이면 이름은 `노란 구역`. 문구 `goal.*`·`aria.goal*`(ko/en).
- 확정: beats에 넣지 않고 별도 0번 장면(beat는 goal·target·허용 입력이 필요해 검사·진행 로직에 얽힘). 표시줄은 유닛·시야·점유 상태를 읽지 않음(점유 수 표시 안 함).
- 알려진 것: 이어하기 기능이 없어 해당 분기 없음. 표시줄 2줄(승리 조건)은 문장이 길어 말줄임(전체는 `title`·규칙 화면). 영어 문구 길이는 테스트가 검사.
- 검증: 아래 최종 보고 참고.

# (이전) HANDOFF (2026-11-17) — 데모 2 (주사위 규칙 + 수치 표 + 굴림 연출) (태그 `stable-before-demo2`, `-demo2-stats`, `stable-before-dice-motion`)

## 데모 2: 간접 화력(박격포·포병)도 주사위 규칙 (태그 `stable-before-demo2-indirect`, classic·시드 결과 불변)
- 규칙: 쏘는 쪽이 `max(1, attack − 체력보정)`개를 **한 번** 굴리고, 범위 안 유닛(포병 중심+이웃 4칸, 박격포 중심 한 칸)이 같은 눈을 각자 `N = 방어 + 선 칸 지형 보너스 + (조준 칸까지 거리 −1) + (조준 칸이 내 시야 밖이면 blindPenalty)`로 따짐. 빗나간 유닛은 피해·후퇴·제압 없음, 중심이 명중해야 제압, 아군 오폭은 피해만. 사거리·쿨다운·대상 칸 방식은 classic 그대로.
- 데이터: `RULES.DICE_STATS` mortar `{attack:2, defense:4}`, artillery `{attack:3, defense:3}`(maxRange·bonusDice 불가, `diceStatsErrors`가 검사), `RULES.DICE_RULES.blindPenalty: 2`.
- 코드: `combat.js` `diceIndirectNeed/Area/Chance`, `diceAreaVisible`(화면용 시야 필터), `diceRollFaces`, `isIndirectDiceType`. 엔진 `computeHitChance`(dice.area), `resolveAttack`(이벤트 `diceUnit` 추가, 빗나간 유닛은 hits 에서 제외), AI `aiScoreAttack`(유닛별 확률)·`aiEstimateThreat`·`ai-intel.js` 위험 지도·`retreatGain(pOfVictim)`.
- 화면(`ui.js`): `diceIndHtml/diceIndHead`(시트·툴팁은 보이는 유닛만, 맹사격은 `안 보이는 칸 (+n)`), 호버 배지 `?`/`–`, `diceUnitTagFx`(착탄 뒤 보이는 유닛 위 명중/빗나감), 로그 `log.diceUnit`(보이는 유닛만)·`res.land`, 규칙 `rules.dice.6`. 포탄은 항상 조준 칸에 떨어짐(`fxEv.hit=true`)이라 안 보이는 유닛 결과가 그림으로 새지 않음. 안 보이는 적의 포격은 주사위 연출 없이 착탄만.
- 검증: test 244 통과·실패 0(간접 테스트 6개 추가), classic check.js 28건 SAME(아래 최종 보고 참고). 브라우저 PC·390x844: 시트, 결과, 맹사격, 안 보이는 적 포격.
- 알려진 것: 안 보이는 적의 사격 로그에 굴린 눈은 보임(직접 사격과 같음). AI의 제압·후퇴 평가(`symV2Attack`)는 중심 확률만 씀. 데모 2 피해량은 classic 값. `docs/rules.md` 에는 데모 2 절이 없음.


## 주사위 굴림 연출 (보여 주기만, 엔진·규칙·AI·시뮬레이션 불변)
- 새 파일 `js/dice-fx.js`(fx.js 다음): 상수 `DICE_FX`(배속 내 0.7·상대 1.6, 정지 0.8초+0.2초 간격, 문구 0.5초 뒤, 0.3초 정지, 0.2초 사라짐, 크기 60/52px 등 한 곳), 순수 함수 `diceFxTimeline/Speed/Faces/ShouldPlay/Size/Place/Palette`(테스트 대상), `diceFx.play/cancel`(캔버스 3D 10면체, reference/dice-demo.html 포팅). 호출은 `ui.js` `playDiceFx`(`playAttack` 안 `ev.rule==='dice'` 분기)와 `clearFx`(cancel)뿐. 소리 `dice_roll`·`dice_land`는 `AUDIO.files` 빈 목록(파일 없으면 조용히).
- **적용 범위: `dice` 규칙의 직접 사격만.** classic 굴림은 1~10(0~9 아님)이라 지시대로 적용 중지(기존 숫자 연출 유지), 간접 화력·튜토리얼도 classic 판정이라 그대로. 안 보이는 공격·가림 화면에서는 시작 안 함, 공격자가 안 보이면 병종·보너스 문구 생략. 화면·키 입력으로 건너뛰기, 연출 줄이기는 0.4초 결과만. 색은 공격 진영의 시나리오 색(`SIDES[x].color`)에서 파생(없으면 참고 파일의 파랑/빨강).
- 검증: test 239 통과·18 건너뜀·실패 0(연출 테스트 9개 추가), layout-check 32 SAME, 엔진 쪽 파일(engine·combat·rules·ai-intel·tutorial) 변경 없음(위 classic check.js 28건 SAME 결과 그대로). 브라우저: PC·390x844·360x640, 내 공격·적 공격·건너뛰기·연출 줄이기·classic 불변.
- 해결: 엔진 `resolveAttack` 의 `const t` 가 번역 함수 `t()` 를 가려 불법 공격 오류가 ReferenceError 로 나오던 버그를 `ut` 로 바꿔 고침(커밋 6ecef00, 시드 비교 28건 SAME, 테스트 239 통과). 지도 어둡게는 0.45.

## 데모 2 규칙 세트

## 끝난 것: 규칙 세트 스위치 `ruleset: 'classic' | 'dice'` (rulesVersion 12 그대로, classic 동작·시드 결과 불변)
- 검증: classic `check.js` 28건 모두 SAME(1020초), test 228 통과·18 건너뜀·실패 0(데모 2 테스트 8개 추가), layout-check 32건(시작 화면 6건은 메뉴 항목이 늘어 기준선 갱신). dice 는 4개 시나리오 × 난이도 3 × 진영 2 모두 끝까지 돌고 같은 시드는 같은 결과. 브라우저: PC·390x844에서 확인 시트·주사위 결과·로그·규칙 화면·메뉴.
- 새 모듈 `js/combat.js`(engine.js 다음): `rulesetOf/setRuleset`, `diceBreakdown`(A·D·지형·거리 → N·확률), `diceTargetsFrom`(네 방향 첫 유닛, maxRange), `diceRollAll`. 엔진은 `calcHitBreakdown`(+`from` 인자), `getAttackableTiles`, `resolveAttack`(이벤트에 `rule:'dice', rolls, diceCount, dice{}`), AI 후보(`aiActionOptions`), `simulateGames(opts.ruleset)` 에서 이 함수를 부른다.
- 데이터: `RULES.RULESET`, `RULES.DICE_RULES`(sides 10, terrainDivisor 10, distanceStep 1, `commsEffect: null`), **`RULES.DICE_STATS`**(`js/rules.js`, 병종별 `attack`(주사위 수)·`defense`·`maxRange`(null 무제한)·`bonusDice`{대상 병종: +n}. 수치는 이 표만 고치면 확인 시트·판정·AI·카드·규칙 화면이 같이 바뀜. 표에 attack 이 없으면 직접 사격 없음 = 박격포·포병·통신). 지형 보너스 = −(hitMod%)/10. 표 오류는 `diceStatsErrors()`가 알리고 `setRuleset('dice')`가 던짐.
- 체력 보정: `hpPenalty(u)`(engine.js, classic 과 같은 식). 주사위 수 = `max(1, attack + bonus − hpPenalty)`(attack 이 있는 유닛만), 방어 = `max(0, defense − hpPenalty)`. 확인 시트는 `주사위 4개 (대전차 +2)`·`주사위 1개 (최소)`.
- 화면(`ui.js`): 메인 메뉴 `데모 2` 항목(`ui.demo2`) → 시나리오·시작 설정 그대로 → `newGame` 에서 `setRuleset`(goMenu·튜토리얼은 classic 으로 되돌림). 상단 `데모 2` 칩(`#hud-demo2`), `showDiceConfirm`(주사위 개수·필요한 숫자·계산 한 줄·확률), `showDiceRolls`(굴린 눈 한 줄, 성공한 눈 강조), 로그 `dicelog.dice`, 규칙 화면 `diceRuleHtml`(5줄 + 튜토리얼 안내). 데모 2 에서는 통신 보너스 표시·반경을 숨김.
- 결정: 안 보이는 적은 사격선을 막지도 열지도 않음(안개 규칙, 막는 유닛 존재가 드러나지 않게). 수치 표 단계에서 직접 사격 유닛은 최소 1개 보장이라 명중 불가 조합은 없어짐(통신·간접 화력은 직접 사격 자체가 없음). 피해량(`calcDamage`)은 아직 classic 대인/대기갑 수치 기준. 위협 추정(가상 유닛)은 인접 거리로 계산. 저장: 진행 중 판 저장이 아직 없어 `ruleset` 은 `RULESET` 기본값 classic 과 판 시작 때 고정으로 처리(저장 기능이 생기면 저장 데이터에 `ruleset` 추가, 없으면 classic).
- 알려진 것: AI 이동·위협 계산(engine 1630~1740줄, ai-intel.js)은 아직 classic 기하(인접·맨해튼)라 dice 에서 AI가 사격선에 서는 법을 모름. dice 에서 AI 가 고른 공격이 실행 직전 불가능해 건너뛴 경우가 판당 0~0.3번(hostomel·대칭·부흘레다르). 수치 표 적용 전 1차 측정에서는 명중률이 약 85~90% 였고 일부 시나리오 라운드가 짧아짐(표 적용 뒤 재측정 안 함). 유닛 카드·규칙의 지형 표는 여전히 % 값. 이동 후 공격 비용·이동 후 보정 문구(`intro.maPenalty`)는 dice 에서 보정이 없어도 그대로 표시.
- 다음에 볼 곳: 플레이하며 `DICE_STATS` 수치 조정, 피해량을 `dice` 전용으로 할지 결정, 통신 새 효과(`commsEffect`), AI 사격선 이동, 이어하기(저장 시 ruleset), 유닛 설명 문구(통신 '명중률을 올립니다')가 dice 에서는 틀림.
- 튜토리얼 개편(말풍선·9단계)과 후속 수정은 커밋 2622fcf·149f8e5. 파일 필요: 없는 소리 5개, BGM. 결정 필요: 이어하기, 게임 이름, 우글레다르 균형.
