# Infrastructure

현재 배포·운영 구성과 환경별 접속 방법을 기록한다. 제품과 배포의 설계 결정은 [PLAN.md](PLAN.md), 이미지 저장 정책은 [PLAN.S3.md](PLAN.S3.md), 최근 검증과 미확인 항목은 [STATUS.md](STATUS.md)를 참고한다.

## Production

| 구성 | 배포 대상 | 실행 설정 |
| --- | --- | --- |
| Frontend | [Netlify](https://leaves-messaging.netlify.app) | Base `frontend`, build `npm run build`, publish `dist` |
| Backend | [Render](https://odin-messaging-app-sg0a.onrender.com) | Root `backend`, build `npm ci && npm run build`, start `npm start` |
| Database | Neon PostgreSQL | Render 백엔드에서 연결 |

서로 다른 origin에서 쿠키 인증을 사용한다. 브라우저의 서드파티 쿠키 차단 설정에 따라 데모 로그인이 제한될 수 있다.

## S3와 CloudFront

- 서비스 리소스는 Leaves 계정의 `ap-northeast-2`(서울)에 있다. 조직 정책은 Personal-AWS Management 계정, 신원 관리는 Personal-AWS Identity Delegated Admin 계정에서 관리한다. SCP `RegionFloor`가 서울 리전을 허용한다.
- S3 버킷은 `leaves-profile-images-264013447571-ap-northeast-2-an`이다. `LeavesProfileImagesAccess` 정책은 `uploads/*`, `profiles/*` 객체의 Put/Get/Delete와 해당 버킷의 List 권한을 부여한다.
- CloudFront는 S3 Origin에 OAC로 연결한다. 버킷에서 CloudFront가 읽을 수 있는 범위는 `profiles/*`이며, 뷰어 접근은 Trusted Key Group의 RSA 2048 키로 서명한 URL을 사용한다.
- `uploads/`의 1일 만료 Lifecycle 규칙이 활성화돼 있고 버킷 버전 관리는 설정돼 있지 않다. 2026-12-02 읽기 전용 조회로 확인했다.

## AWS 인증과 키

- 사람용 로컬 인증은 `aws login --profile leaves`를 사용한다. 로컬 앱과 SDK는 `leaves-workload`의 Roles Anywhere `credential_process`로 임시 자격 증명을 얻는다. Signing Helper는 `~/.local/bin/aws_signing_helper`에 있다.
- Roles Anywhere의 Trust Anchor는 `leaves-root-ca`, Role은 `LeavesRenderS3Role`, Profile은 `leaves-render-profile`이다. Role 신뢰 조건은 SourceAccount, Trust Anchor ARN, 인증서 CN(`leaves-render`)을 확인한다.
- 로컬 PKI의 Root CA는 `~/.local/share/pki/leaves/ca/`, 워크로드 인증서와 키는 `~/.local/share/pki/leaves/workload/`에 둔다. 발급 시 유효기간은 각각 1,095일과 30일이었다. Root CA 키 암호는 KeePassXC에서 관리한다. 워크로드 키는 비대화형 인증을 위해 암호 없이 사용하며 파일 권한은 `600`을 기준으로 한다.
- CloudFront 로컬 서명 키는 `~/.local/share/cloudfront/leaves/private-key.pem`에 두고 `CLOUDFRONT_PRIVATE_KEY_PATH`에는 절대 경로를 지정한다. 설정 변수는 [백엔드 환경 예시](../backend/.env.example)를 참고한다.
- Render IAM User 자격 증명과 CloudFront 키의 운영 주입은 S4 범위다. EC2 이전 시 IAM Role을 쓰는 정책은 [S3 계획](PLAN.S3.md#설계-결정)을 따른다.
