# 온라인 서버 (online 브랜치)

정적 파일(게임) + WebSocket 방 코드 릴레이를 한 포트(8090)로 제공한다. 서버는 게임 규칙을 판정하지 않는다.

- 실행: `cd server && docker compose up -d --build` (게임 파일은 읽기 전용 마운트라 게임만 고치면 재빌드 불필요)
- 바인딩: `127.0.0.1:8090`, `100.73.23.119:8090` (0.0.0.0 금지)
- 테스트 페이지: `/online-test` (탭 두 개로 방 만들기/입장/메시지)
- 자동 테스트: `docker run --rm -v "$PWD/..":/repo -w /repo/server node:22-alpine sh -c "npm ci && node --test test/server.test.js"`
- 허용 명령 목록: `src/protocol.js` 의 `CMDS` (게임에 새 행동이 생기면 한 줄 추가)
- 설정(환경변수): `src/config.js`. 공개 주소를 쓰게 되면 `ALLOWED_ORIGINS`, 프록시 뒤에서는 `TRUST_PROXY=1`
- 프로토콜: 클라이언트 `create | join | resume | relay | leave | ping`, 서버 `created | joined | resumed | peer | relay | ack | error | closed | pong`
