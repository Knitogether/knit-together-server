# 함께뜨자 API

Node.js 22, Express, MongoDB, Redis, Socket.IO를 사용하는 뜨개방 서버입니다.

## 로컬 실행

1. MongoDB와 Redis를 시작합니다.
2. `cp .env.example .env`로 설정을 복사한 뒤 개발용 DB 주소와 임의의 긴 JWT_SECRET을 설정합니다.
3. 소셜 로그인에는 Google·네이버 앱 인증 정보와 등록된 리다이렉트 URL이 필요합니다. 이미지 업로드에는 GCS 프로젝트, 버킷, 서비스 계정 파일 경로를 설정합니다.
4. `npm ci` 후 `npm run dev` 또는 `npm start`로 실행합니다.

[상태 확인](http://127.0.0.1:8000/health)과 [API 문서](http://127.0.0.1:8000/api-docs/)를 제공합니다. MongoDB 또는 Redis가 준비되지 않으면 상태 확인과 API 요청은 503을 반환합니다.

## 테스트

```sh
npm test
KNIT_TEST_PORT=27017 KNIT_REDIS_PORT=6379 npm test
```

기본 실행은 외부 서비스가 필요한 테스트를 건너뜁니다. 전체 실행에는 로컬 테스트용 MongoDB와 Redis를 지정하세요. MongoDB 테스트는 프로세스별 임시 DB를 만들고 종료 시 삭제합니다. 소셜 인증 응답은 모의 처리합니다.

## 구조

- `src/server.js`에서 연결과 리스너를 시작하고 `src/app.js`에서 HTTP 앱을 구성합니다.
- `src/routes`는 요청과 응답, `src/services`는 인증과 회원·방 데이터 처리를 담당합니다.
- `src/websocket`은 접속 상태, 채팅, WebRTC 신호 전달을 담당합니다. 방당 최대 4명이며 메모리에 접속 상태를 관리하므로 PM2 프로세스는 하나로 유지합니다.
- Redis는 로그인 세션을 관리합니다. API는 Bearer 토큰, 소켓은 auth.token을 받습니다.

## 운영 배포

운영 브랜치는 `261018-new`입니다. 이 워크플로가 적용된 PR은 테스트만 수행합니다. 운영 브랜치에 푸시하면 GitHub Actions가 MongoDB와 Redis를 띄워 전체 테스트를 실행하고 성공한 커밋을 배포합니다. 기본 브랜치와 기타 브랜치에 있는 별도 워크플로는 이 변경 범위 밖입니다.

- GitHub 환경 `knit-production`은 운영 브랜치만 허용합니다. 환경 변수는 KNIT_HOST와 KNIT_HOST_KEY, 비밀값은 KNIT_DEPLOY_KEY입니다.
- Oracle의 `~/knit-deploy/.env`가 운영 설정 원본입니다. 변경 사항은 다음 배포부터 적용됩니다. 공개 저장소를 읽기 전용으로 복제하므로 비공개 전환 시 별도 읽기 권한이 필요합니다.
- 배포 키는 `restrict`와 강제 명령으로 `~/knit-deploy/deploy.sh`에만 연결합니다. 이 파일은 서버에 별도 설치합니다. 스크립트를 수정한 경우 운영자가 검토 후 직접 갱신합니다.
- 새 릴리스는 `~/knit-deploy/releases`에서 의존성을 설치하고 18080 포트로 사전 점검합니다. 이후 `~/knit-server` 링크와 PM2 프로세스를 전환합니다. 이때 기존 소켓 연결이 끊기며 짧은 중단이 발생할 수 있습니다.
- 내부 상태, 외부 상태의 커밋 SHA와 방 목록 조회 중 하나라도 실패하면 이전 릴리스로 복귀합니다. DB 변경은 자동으로 되돌리지 않습니다.
- [Actions](https://github.com/Knitogether/knit-together-server/actions)에서 실행 기록을 확인하고 [운영 상태](https://api.knittogether.online/health)의 revision과 비교합니다. 배포 오류는 `~/knit-deploy/probe.log`와 `pm2 logs knit-server`에서 확인합니다.
- 이전 릴리스에는 운영 설정이 들어 있으므로 외부에 공유하지 마세요. 디스크 사용량을 확인하고 현재 및 롤백 대상 릴리스를 보존합니다.
