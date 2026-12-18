# Infrastructure

- 목적: 현재 배포·운영 구성 및 환경별 접속 방법 기록

## Production (기존 임시 데모 환경)

- Frontend: [Netlify](https://leaves-messaging.netlify.app)
  - Base: `frontend`
  - Build: `npm run build`
  - Publish: `dist`
  - 자동 빌드 중단 (2026-12-19 사용자 확인)
- Backend: [Render](https://odin-messaging-app-sg0a.onrender.com)
  - Root: `backend`
  - Build: `npm ci && npm run build`
  - Start: `npm start`
  - Auto-Deploy 비활성화 (2026-12-19 사용자 확인)
- Database: Neon PostgreSQL
  - Render 백엔드에서 연결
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
- IAM 정책: `LeavesProfileImagesAccess`
  - 객체 Put/Get/Delete: `uploads/*`, `profiles/*`
  - 버킷 List 권한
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

#### 로컬 인증

- 사용자:
  - `aws login --profile leaves`
- 앱 및 SDK:
  - AWS CLI 프로필: `leaves-workload`
  - IAM Roles Anywhere의 `credential_process`로 임시 자격 증명 발급
  - Signing Helper: `~/.local/bin/aws_signing_helper`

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
  - 키 암호: 없음 (비대화형 인증)
  - 키 파일 권한 기준: `600`

#### CloudFront 서명 키

- 로컬 키 경로: `~/.local/share/cloudfront/leaves/private-key.pem`
- 환경 변수: `CLOUDFRONT_PRIVATE_KEY_PATH` (절대 경로)
- 설정 변수: [백엔드 환경 예시](../backend/.env.example)
