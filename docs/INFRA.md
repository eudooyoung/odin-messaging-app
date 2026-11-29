# Infrastructure

## AWS

- 계정: Leaves(서비스 리소스), Personal-AWS Management(조직 정책), Personal-AWS Identity Delegated Admin(신원 관리)
- Paid Plan 전환 및 Advanced 기능 활성화
- 리전: `ap-northeast-2` (서울)
- 조직 SCP `RegionFloor` Statement에서 서울 리전 허용

## S3

- 버킷: `leaves-profile-images-264013447571-ap-northeast-2-an`
- 객체 prefix: `profiles/`
- IAM 관리형 정책: `LeavesProfileImagesAccess`
- 허용 권한: `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`

## CloudFront

- S3 Origin 및 OAC 구성, CloudFront의 S3 읽기 권한 설정
- URL 서명용 RSA 2048 키 쌍 생성, Public Key 및 Key Group 등록
- Viewer access restriction: Trusted key groups
- CLI 검증(사용자 확인): S3 업로드 성공, 일반 CloudFront URL 접근 차단(MissingKey), Signed URL 조회 성공, 만료 후 접근 차단(403)
- 서명용 개인 키는 저장소 외부에서 관리

## PKI / IAM Roles Anywhere

- OpenSSL 기반 자체 Root CA 및 워크로드 인증서 발급
- Root CA: RSA 2048, SHA-256, 유효기간 1095일
- 워크로드 인증서: CN=`leaves-render`, RSA 2048, SHA-256, 유효기간 30일
- 인증서 및 개인 키 저장 경로: `~/.local/share/pki/leaves/`
- 개인 키 암호: KeePassXC 관리
- Trust Anchor: `leaves-root-ca`
- Role: `LeavesRenderS3Role` — `LeavesProfileImagesAccess` 연결
- Profile: `leaves-render-profile`
- Role 신뢰 조건: SourceAccount, Trust Anchor ARN, 인증서 Subject CN

## 로컬 인증 / 검증

- AWS CLI 설치 및 서명 검증 완료
- 사람용 인증: `aws login --profile leaves`
- 워크로드 인증: `leaves-render` 프로필, `credential_process` 기반
- AWS Signing Helper 1.8.6 설치: `~/.local/bin/aws_signing_helper`
- 워크로드 개인 키 AES-256-CBC 재암호화 후 인증 성공
- Roles Anywhere 임시 자격 증명 발급 및 S3 객체 업로드·다운로드·삭제 검증 완료
