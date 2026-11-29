# Leaves — Current Status

## Current phase

- Branch: `feat/s3`
- MVP 구현 및 Netlify / Render / Neon production 배포 완료.
- 현재 작업: [PLAN.S3.md](PLAN.S3.md) S0. 인프라 및 개발 환경 구성.
- S3, IAM Roles Anywhere 및 CloudFront 구성 완료. CLI Put/Get/Delete 및 CloudFront Signed URL 조회·만료 검증 완료(사용자 확인). 설정 기록: [INFRA.md](INFRA.md).
- 설계 확정: S3 Presigned PUT 직접 업로드, CloudFront Signed URL 조회, CloudFront → S3 접근은 OAC.
- AWS 인증: SDK Default Credential Provider Chain 사용. Local은 IAM Roles Anywhere, Render는 IAM User + Access Key, 향후 EC2는 IAM Role(Instance Profile).
- 기존 프로필 이미지는 URL 저장·렌더링 방식. AWS SDK 미설치, S3/CloudFront 애플리케이션 코드 미구현.

## Next

- S0: SDK 설치 및 로컬 인증·연동 검증(Presigned PUT, CloudFront Signed URL).
- 이후 S1 이미지 등록·조회 slice 진행.

## Open issues / deferred

- 실제 S3 공개 접근 차단·CORS 설정 및 Roles Anywhere 비대화형 인증·SDK 자동 갱신 미검증.
- DB/API 계약, 이미지 제한 및 교체·삭제 시 객체·캐시 처리 정책은 해당 slice에서 결정.
- Render 운영 인증 구성은 S4에서 진행. EC2 이전은 별도 배포 작업.

## Latest verification

- 기존 MVP 기준: Frontend 33 files / 297 tests, Backend 35 files / 219 tests 통과.
- 양쪽 type-check, ESLint, production build 및 local/production browser smoke 통과(기존 MVP 검증).
- S3 SDK 및 애플리케이션 기능은 아직 미검증.

## Production

- Frontend: Netlify — https://leaves-messaging.netlify.app
- Backend: Render — https://odin-messaging-app-sg0a.onrender.com
- Database: Neon PostgreSQL.
