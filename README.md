# Leaves

## 소개

1:1 실시간 메시징 서비스

[데모 링크](https://leaves-messaging.netlify.app)(Render 무료 인스턴스의 Cold Start로 첫 요청이 지연될 수 있음)
| 테스트 아이디 | PW |
|--|--|
|demo-user|qwer1234qwer|
|demo-user-2|qwer1234qwer|

## 기능

- **Auth**
  - 회원가입
  - 로그인·자동 로그인
  - 로그아웃
- **Profile**
  - 프로필 조회
  - 프로필 수정
  - 프로필 이미지 등록·조회·교체·삭제
- **Communication**
  - 사용자 검색
  - 1:1 대화 생성·재사용
  - 대화 목록 조회
  - 텍스트 메시지 조회·전송
  - 실시간 메시지 수신

## 기술 스택

- **Frontend:** TypeScript, React, Vite, React Router, TanStack Query, Tailwind CSS
- **Backend:** TypeScript, Node.js, Express, ws, Zod, Sharp
- **Database:** PostgreSQL, Prisma
- **Infrastructure:** Netlify, Render, Neon, AWS S3, CloudFront, AWS IAM, IAM Roles Anywhere
- **Testing:** Vitest, Supertest, React Testing Library, Playwright
- **AI tools:** Codex CLI, Graft CLI, OpenPencil MCP, codex-acp (ACP), AWS CLI, AWS Signing Helper, Render MCP, Netlify MCP, Neon MCP

## Architecture

```mermaid
---
config:
  theme: redux
  layout: dagre
---
flowchart LR
    N["`**Netlify**<br/>(Static Hosting)`"] -->|React App| B["`**Browser**<br/>(React)`"]
    B <-->|REST API · WebSocket| R["`**Render**<br/>(Node.js · Express)`"]
    R <-->|Prisma| DB[("`**Neon**<br/>(PostgreSQL)`")]
    R -->|AWS SDK| S3["`**AWS S3**<br/>(Private Bucket)`"]
    B -->|Signed URL| CF["`**CloudFront**`"]
    CF -->|OAC| S3
```

## 로컬 실행

### 실행 환경

- Node.js 24
- npm
- PostgreSQL
- AWS S3 및 CloudFront
  - AWS 인증 자격 증명
  - CloudFront 서명용 개인 키

### 설치와 환경 설정

저장소 루트에서 실행

```bash
npm ci --prefix backend
npm ci --prefix frontend
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

**Backend (`backend/.env`)**

| 변수                          | 로컬 설정                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------ |
| `PORT`                        | `3000`                                                                               |
| `APP_DEBUG`                   | `false`                                                                              |
| `JWT_SECRET`                  | 직접 생성한 임의의 긴 secret                                                         |
| `FRONTEND_ORIGIN`             | `http://localhost:5173`                                                              |
| `DATABASE_URL`                | `postgresql://<user>:<password>@localhost:5432/leaves_dev?schema=public`             |
| `TEST_DATABASE_URL`           | `postgresql://<user>:<password>@localhost:5432/leaves_test?schema=public` (테스트용) |
| `AWS_PROFILE`                 | 인증이 구성된 로컬 AWS 프로필 이름                                                   |
| `AWS_REGION`                  | S3 버킷 리전 (예: `ap-northeast-2`)                                                  |
| `S3_BUCKET`                   | 프로필 이미지 저장용 S3 버킷 이름                                                    |
| `CLOUDFRONT_DOMAIN`           | CloudFront 배포 도메인 (프로토콜 제외)                                               |
| `CLOUDFRONT_KEY_PAIR_ID`      | 신뢰 키 그룹의 공개 키 ID                                                            |
| `CLOUDFRONT_PRIVATE_KEY_PATH` | CloudFront 서명용 개인 키 파일의 절대 경로                                           |

**Frontend (`frontend/.env`)**

| 변수           | 로컬 설정               |
| -------------- | ----------------------- |
| `VITE_API_URL` | `http://localhost:3000` |

AWS 인증 및 키 설정: [로컬 인증](docs/INFRA.md#로컬-인증), [CloudFront 서명 키](docs/INFRA.md#cloudfront-서명-키)

### DB 준비 및 백엔드 실행

저장소 루트에서 실행

```bash
cd backend
npx prisma migrate deploy
npx prisma generate
npm run dev
```

### 프론트엔드 실행

별도 터미널에서 저장소 루트를 기준으로 실행

```bash
cd frontend
npm run dev
```

### 테스트

`TEST_DATABASE_URL`에 지정한 테스트 DB를 준비한 뒤 저장소 루트에서 실행

```bash
(cd backend && NODE_ENV=test npx prisma migrate deploy)
npm test --prefix backend -- --run
npm test --prefix frontend -- --run
```

## 프로젝트 문서

- [제품 범위와 주요 계약](docs/PLAN.md)
- [S3 프로필 이미지 계획](docs/profile-image/PLAN.md)
- [S3 프로필 이미지 등록 명세](docs/profile-image/specs/upload.md)
- [배포 및 인프라 운영](docs/INFRA.md)

## Third-party assets

- Sidebar icons: [toe-icons](https://github.com/javisperez/toe-icons) by Javisperez, licensed under [Apache-2.0](licenses/Apache-2.0.txt) via [SVG Repo](https://www.svgrepo.com/) (modified: size and fill attributes).
- [Pretendard](https://github.com/orioncactus/pretendard) — [SIL Open Font License 1.1](licenses/OFL-1.1.txt).
- [SUIT](https://github.com/sun-typeface/SUIT) — [SIL Open Font License 1.1](licenses/OFL-1.1.txt).
