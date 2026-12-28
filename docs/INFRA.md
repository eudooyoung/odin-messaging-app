# Infrastructure

- 목적: 현재 배포·운영 구성 및 환경별 접속 방법 기록

## Production (기존 임시 데모 환경)

- Frontend: [Netlify](https://leaves-messaging.netlify.app)
  - Base: `frontend`
  - Build: `npm run build`
  - Publish: `dist`
  - 2026-12-28 로컬 `main`의 `a0b78be`에서 프론트엔드 소스를 [수동 배포](https://app.netlify.com/projects/leaves-messaging/deploys/6b32029e57754113b26244e8)했다. 원격 `main`의 `5e1407f`와 프론트엔드가 동일하며, 운영 JS 번들이 로컬 빌드와 일치했다.
  - `VITE_API_URL=https://odin-messaging-app-sg0a.onrender.com` (Netlify 환경 변수와 운영 번들에서 확인)
  - 자동 빌드 중단 (2026-12-19 사용자 확인)
- Backend: [Render](https://odin-messaging-app-sg0a.onrender.com)
  - Root: `backend`
  - Build: `npm ci && npm run build`
  - Start: `npm start`
  - Auto-Deploy 비활성화 (2026-12-28 Render 서비스 설정 확인)
  - 2026-12-28 `main`의 `5e1407f`를 수동 배포했다. 서비스는 `not_suspended`, 배포는 `live`이며 기동 로그와 인증 API 응답을 확인했다.
- Database: Neon PostgreSQL
  - Render 백엔드에서 연결
  - `production` 브랜치의 `neondb`에 Prisma 마이그레이션 7개 적용 완료. 프로필 이미지 경로는 `User.imageKey`에 저장한다.
  - 기존 컬럼 삭제 직전 복구용 브랜치: `before-drop-legacy-profile-image-20261228` (컴퓨트 미연결). 기존 `profileImage`와 이전된 `imageKey`를 함께 보존한다.
  - 이미지 이전 전 수동 스냅샷: `before-s5-profile-images-20261228` (`snap-gentle-flower-b3y1jg46`, 2026-12-28 14:51:41 KST). DB 복구 시 S3 객체는 별도로 대조한다.
- 인증:
  - 서로 다른 Origin에서 쿠키 인증 사용
  - 브라우저의 서드파티 쿠키 차단 설정에 따라 데모 로그인 제한 가능

## AWS

### 계정 및 리전

- 서비스 계정: Leaves
- 리전: `ap-northeast-2` (서울)
- 조직 정책: Personal-AWS Management 계정
- 신원 관리: Personal-AWS Identity Delegated Admin 계정
- 조직 루트 SCP `p-ngmjofjg`의 `RegionFloor`가 서울 리전을 허용한다. `us-east-1`에서는 Leaves의 `AccountFullAccessRole`에 Pricing Plan Manager의 `ListSubscriptions`, `GetSubscription`, `CreateSubscription` 예외가 적용된다. `UpdateSubscription`은 거부된다.

### S3

- 버킷: `leaves-profile-images-264013447571-ap-northeast-2-an`
- 로컬 역할 `LeavesRenderS3Role`의 관리형 정책: `LeavesProfileImagesAccess` (v4)
  - 객체 Put/Get/Delete: `uploads/*`, `profiles/*`
  - 버킷 List 권한
- [Render 운영 인증](#render-운영-인증)은 전용 사용자와 인라인 정책을 사용한다.
- Lifecycle: `uploads/` 1일 후 만료
- 버킷 버전 관리: 미설정
- 2026-12-04 운영 버킷은 Netlify 출처에서 `PUT`과 `Content-Type`을 요청한 브라우저 CORS 사전 요청을 `403 AccessForbidden`으로 거부했다. 해당 조합에 일치하는 CORS 규칙이 적용되기 전까지 운영 브라우저의 직접 업로드가 차단된다.

### CloudFront

- 배포 `E1YJZ7U6ULHIEU`와 Web ACL `CreatedByCloudFront-56fef223`은 2026-12-04부터 CloudFront 정액제 `FREE` 구독 `sub_3MzvfMbcMeRpZWReHhel7FkawB9`에 연결돼 있다. 구독 상태는 `ACTIVE`다.
- Origin: S3
- Origin 접근 인증: Origin Access Control
- 읽기 허용 범위: `profiles/*`
- 뷰어 접근: Signed URL
- 서명 키: Trusted Key Group의 RSA 2048 키
- Free는 월 $0이며 연결된 Web ACL의 표준 규칙과 요청 비용을 포함한다. 기존 S3 요청과 크레딧 적용 범위를 벗어난 스토리지는 별도 요금이 발생할 수 있다. [CloudFront 정액제 적용 범위](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html)

### 인증

#### Render 운영 인증

- 대상: My Workspace의 [`odin-messaging-app` 백엔드](https://dashboard.render.com/web/srv-db2uegks728c73anaru0)
- IAM User: `LeavesRenderProfileImages` (콘솔 로그인 비활성화)
- 인라인 정책 `LeavesRenderProfileImagesWrite`는 [S3 버킷](#s3)의 `profiles/*/*/thumbnail.webp`와 `profiles/*/*/detail.webp`에만 `s3:PutObject`, `s3:DeleteObject`를 허용한다.
- 2026-12-28 확인: 종전 사용자 `leaves-s3-uploader`는 IAM에 키 사용 기록이 없고 정책 대상 버킷이 계정에 없어 Access Key와 인라인 정책을 삭제한 뒤 사용자를 삭제했다.
- 전용 사용자 Access Key 1개를 발급해 Render 서비스의 `AWS_ACCESS_KEY_ID`와 `AWS_SECRET_ACCESS_KEY`에 등록했다. AWS SDK가 기본 자격 증명 체인으로 읽는다.
- 2026-12-28 발급한 키로 로컬에서 STS 사용자 일치와 S3 저장·삭제를 확인했다. Render에서 데모 계정으로 이미지 등록(201), 서명된 썸네일·상세 이미지 조회(각 200), 삭제(204)를 검증했다. 삭제 후 DB 키는 `NULL`이고 테스트 객체는 남아 있지 않았다.
- 서비스에 `AWS_REGION=ap-northeast-2`와 [운영 버킷](#s3)의 `S3_BUCKET`을 설정했다.
- `CLOUDFRONT_DOMAIN`과 `CLOUDFRONT_KEY_PAIR_ID`는 운영 배포의 도메인과 신뢰 키 그룹의 공개 키 ID다.
- Free 서비스는 중단 중 수동 배포가 거부됐다. 이번에는 서비스 재개 직후 커밋 SHA를 지정해 배포했다. 재개 시 기존 버전이 먼저 실행될 수 있다.
- [CloudFront 서명 키](#cloudfront-서명-키)를 Render Secret File로 등록했다. `CLOUDFRONT_PRIVATE_KEY_PATH=/etc/secrets/leaves-cloudfront-s5-private-key.pem`이다. 로컬 서명으로 운영 썸네일과 상세 이미지의 HTTP 200 응답을 확인했다.

#### 로컬 인증

- 사용자:
  - `aws login --profile leaves`
- 앱 및 SDK:
  - AWS CLI 프로필: `leaves-workload`
  - IAM Roles Anywhere의 `credential_process`로 임시 자격 증명 발급
  - Signing Helper: `~/.local/bin/aws_signing_helper`
  - 2026-12-28 인증서 갱신 후 임시 자격 증명 발급과 `aws sts get-caller-identity --profile leaves-workload`로 역할을 확인했다. 운영 버킷의 `profiles/` 아래 고유 테스트 객체를 저장하고 크기를 확인한 뒤 삭제 및 목록에서 제거된 상태까지 검증했다.

#### IAM Roles Anywhere

- Trust Anchor: `leaves-root-ca`
- Role: `LeavesRenderS3Role`
- Profile: `leaves-render-profile`
- Role 신뢰 정책 조건:
  - SourceAccount
  - Trust Anchor ARN
  - 인증서 CN: `leaves-render`

#### 로컬 PKI

- Root CA:
  - 경로: `~/.local/share/pki/leaves/ca/`
  - 발급 시 유효기간: 1,095일
  - 키 암호 관리: KeePassXC
- 워크로드 인증서 및 키:
  - 경로: `~/.local/share/pki/leaves/workload/`
  - 발급 시 인증서 유효기간: 30일
  - 현재 만료 시각: 2027-01-27 14:46:47 KST
  - 키 암호: 없음 (비대화형 인증)
  - 키 파일 권한 기준: `600`

#### CloudFront 서명 키

- 로컬 키 경로: `~/.local/share/cloudfront/leaves/private-key.pem`
- 환경 변수: `CLOUDFRONT_PRIVATE_KEY_PATH` (절대 경로)
- 설정 변수: [백엔드 환경 예시](../backend/.env.example)
