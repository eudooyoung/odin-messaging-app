# Leaves

Leaves는 Node.js / TypeScript와 React로 만든 **1:1 실시간 메시징 애플리케이션**입니다. 사용자 검색부터 대화 생성, 메시지 저장과 실시간 수신까지 프론트엔드와 백엔드를 직접 구현했습니다.

REST API로 서버 데이터를 조회·변경하고, WebSocket으로 새 메시지를 전달합니다. 인증 만료와 연결 끊김, 비동기 요청과 실시간 이벤트가 겹치는 상황에서도 화면이 서버 상태와 일치하도록 설계했습니다.

[데모 링크](https://leaves-messaging.netlify.app)
| 테스트 아이디 | PW |
|--|--|
|demo-user|qwer1234qwer|
|demo-user-2|qwer1234qwer|

## 주요 기능

- 회원가입·로그인·로그아웃과 refresh session을 통한 인증 유지
- 사용자 검색, 공개 프로필 조회와 본인 프로필 수정
- 1:1 대화 생성·재사용, 최근 활동순 대화 목록과 상세 조회
- 텍스트 메시지 조회·전송과 과거 메시지 cursor pagination
- WebSocket `message.created` 이벤트를 통한 상대방의 실시간 메시지 수신
- 인증 상태에 따른 route 접근 제어와 대화 참여자 권한 검증
- 데스크톱·모바일 반응형 메시징 화면

## Architecture

![Leaves runtime architecture](docs/architecture/leaves-runtime.svg)

[인터랙티브 아키텍처 HTML](docs/architecture/leaves-runtime.html)은 다운로드해 브라우저에서 열 수 있습니다. 그림과 내부 근거 경로는 제작 시점의 MVP 스냅샷이며, 현재 운영 구성은 [INFRA.md](docs/INFRA.md)를 참고합니다.

메시지 저장은 REST 요청에서 처리합니다. 저장이 완료되면 WebSocket으로 발신자를 제외한 상대 사용자의 연결에 이벤트를 전달합니다. Express 백엔드는 service와 repository를 거쳐 Prisma로 PostgreSQL에 접근합니다.

프론트엔드와 백엔드는 서로 다른 origin에서 동작하며, production에서는 credentialed cookie 요청으로 인증 상태를 유지하도록 구성했습니다.

## 주요 설계

- HttpOnly 쿠키를 사용하며 동시 `401` 응답은 하나의 refresh 요청을 공유합니다. REST 쓰기 요청과 WebSocket 연결은 서버에서 Origin을 검증합니다.
- 메시지 저장과 대화의 최근 활동 시각 갱신은 하나의 DB 트랜잭션으로 처리합니다.
- REST와 WebSocket에서 받은 메시지는 같은 TanStack Query 캐시에 반영합니다. 재연결 후에는 REST로 누락 메시지를 복구합니다.

## 로컬 실행

Node.js 24, npm, 실행 중인 PostgreSQL이 필요합니다. 아래 명령은 저장소 루트에서 시작합니다.

### 1. 설치와 환경 설정

```bash
npm ci --prefix backend
npm ci --prefix frontend
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

각 `.env`의 placeholder를 채웁니다. 두 서버의 URL과 origin은 아래 예시처럼 맞춥니다.

| 파일            | 변수                | 로컬 설정                                                                                                     |
| --------------- | ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `backend/.env`  | `PORT`              | `3000`                                                                                                        |
| `backend/.env`  | `APP_DEBUG`         | `false`                                                                                                       |
| `backend/.env`  | `JWT_SECRET`        | 직접 생성한 임의의 긴 secret                                                                                  |
| `backend/.env`  | `FRONTEND_ORIGIN`   | `http://localhost:5173`                                                                                       |
| `backend/.env`  | `DATABASE_URL`      | 개발 DB 연결 문자열: `postgresql://<user>:<password>@localhost:5432/leaves_dev?schema=public`                 |
| `backend/.env`  | `TEST_DATABASE_URL` | 테스트 실행 시 별도 DB 연결 문자열: `postgresql://<user>:<password>@localhost:5432/leaves_test?schema=public` |
| `frontend/.env` | `VITE_API_URL`      | `http://localhost:3000`                                                                                       |

`NODE_ENV`는 backend의 실행 script가 설정합니다. 프론트엔드 포트를 변경하면 `FRONTEND_ORIGIN`도 실제 접속 origin에 맞춰 변경해야 합니다.

로컬 S3·CloudFront 인증 설정은 [인프라 운영 문서](docs/INFRA.md#aws-인증과-키)를 참고합니다.

### 2. DB 준비와 백엔드 실행

연결 문자열에 지정한 개발 DB를 먼저 만들고, 기존 migration을 적용한 뒤 Prisma client를 생성합니다.

```bash
cd backend
npx prisma migrate deploy
npx prisma generate
npm run dev
```

DB integration test를 실행하려면 별도의 테스트 DB를 만들고 backend 디렉터리에서 `NODE_ENV=test npx prisma migrate deploy`로 migration을 적용합니다. 테스트는 각 디렉터리에서 `npm test -- --run`으로 실행할 수 있습니다.

### 3. 프론트엔드 실행

새 터미널에서 저장소 루트를 기준으로 실행합니다.

```bash
cd frontend
npm run dev
```

브라우저에서 `http://localhost:5173`에 접속합니다. WebSocket URL은 `VITE_API_URL`에서 자동으로 생성합니다.

## 프로젝트 문서

- [제품 범위와 주요 계약](docs/PLAN.md)
- [S3 프로필 이미지 계획](docs/profile-image/PLAN.md)
- [S3 프로필 이미지 등록 명세](docs/profile-image/specs/upload.md)
- [현재 작업과 최신 검증](docs/STATUS.md)
- [배포 및 인프라 운영](docs/INFRA.md)

## Third-party assets

- Sidebar icons: [toe-icons](https://github.com/javisperez/toe-icons) by Javisperez, licensed under [Apache-2.0](licenses/Apache-2.0.txt) via [SVG Repo](https://www.svgrepo.com/) (modified: size and fill attributes).
- [Pretendard](https://github.com/orioncactus/pretendard) — [SIL Open Font License 1.1](licenses/OFL-1.1.txt).
- [SUIT](https://github.com/sun-typeface/SUIT) — [SIL Open Font License 1.1](licenses/OFL-1.1.txt).
