# 온라인 서버 (online 브랜치)

정적 파일(게임) + WebSocket 방 코드 릴레이를 한 포트(8090)로 제공한다. 서버는 게임 규칙을 판정하지 않는다.

- 실행: `cd server && docker compose up -d --build` (게임 파일은 읽기 전용 마운트라 게임만 고치면 재빌드 불필요)
- 바인딩: `127.0.0.1:8090`, `${BIND_IP}:8090` (0.0.0.0 금지). `BIND_IP` 는 `server/.env`(커밋 안 함, `.env.example` 참고)에 둔다
- 테스트 페이지: `/online-test` (탭 두 개로 방 만들기/입장/메시지)
- 자동 테스트: `docker run --rm -v "$PWD/..":/repo -w /repo/server node:22-alpine sh -c "npm ci && node --test test/server.test.js"`
- 허용 명령 목록: `src/protocol.js` 의 `CMDS` (게임에 새 행동이 생기면 한 줄 추가)
- 설정(환경변수): `src/config.js`. 공개 주소를 쓰게 되면 `ALLOWED_ORIGINS`, 프록시 뒤에서는 `TRUST_PROXY=1`
- 프로토콜: 클라이언트 `create | join | resume | relay | leave | ping`, 서버 `created | joined | resumed | peer | relay | ack | error | closed | pong`

## C단계: 게임 화면 연결 (js/online.js + ui.js 훅)
- 시작 메뉴의 "온라인 대전" → 방 만들기/코드 입장 → 방장이 시작. 첫 범위는 고정 배치 시나리오 `skirmish` 하나 (`Online.scenarios()`).
- 방장 = 시나리오의 `playerSide`, 손님 = 반대 진영. 컴퓨터 상대 모드의 화면 흐름을 그대로 쓰고, `runAiTurn` 의 `aiTakeTurn` 자리에 `Online.nextTurn`(상대 명령 → 행동 목록)이 들어간다. 상대 턴은 상대가 턴을 끝낸 뒤 한꺼번에 재생.
- 주사위: 방장이 `start{seed, scenario, act, fire}` 를 보내고 양쪽이 `createSeededRng(seed)` 한 스트림을 `resolveAttack` 에서만 쓴다. 행동 한도(act)·화력(fire)은 방장 값으로 고정.
- 턴 끝마다 `sync{hash}` 로 판 지문을 비교해 어긋나면 중단. 상대 명령이 규칙에 어긋나면(엔진 예외) 중단.
- 검증: `node tools/online-test.js` (엔진 두 개로 락스텝 비교), `node tools/test.js` (오프라인 불변).
- 새로고침 복귀: 같은 탭(`sessionStorage`)의 방 코드·토큰으로 `resume{full:true}` → 서버 기록(최대 `LOG_MAX`)을 받아 `Online.replay` 로 판을 다시 만든다. 유예 `GRACE_MS`(60초) 안에 돌아와야 함. 탭을 닫으면 복귀 안 됨.
- 알려진 한계: 복귀한 판은 지난 로그·마지막으로 본 적 표시가 비어 있음, 직접 배치 시나리오 미지원, 상대 행동 실시간 재생 없음, 이탈 시 몰수승 없음.
