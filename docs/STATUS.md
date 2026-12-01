# Leaves — Current Status

## Current phase

- Branch: `feat/profile-image`
- MVP 구현 및 Netlify / Render / Neon production 배포 완료.
- [PLAN.S3.md](PLAN.S3.md) S0 완료, S1 이미지 등록·조회 진행 중.
- S3, IAM Roles Anywhere 및 CloudFront 구성 완료. CLI Put/Get/Delete 및 CloudFront Signed URL 조회·만료 검증 완료(사용자 확인). 설정 기록: [INFRA.md](INFRA.md).
- 설계 확정: S3 Presigned PUT 직접 업로드, Express + `sharp` 후처리, CloudFront Signed URL 조회, CloudFront → S3 접근은 OAC. Lambda 도입 보류.
- AWS 인증: SDK Default Credential Provider Chain 사용. Local은 IAM Roles Anywhere, Render는 IAM User + Access Key, 향후 EC2는 IAM Role(Instance Profile).
- AWS SDK 설치 완료: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@aws-sdk/cloudfront-signer`.
- 로컬 AWS CLI/SDK 인증 프로필: `leaves-workload`. PKI 디렉터리: `~/.local/share/pki/leaves/ca/`, `~/.local/share/pki/leaves/workload/` (사용자 확인). CloudFront 개인 키: `~/.local/share/cloudfront/leaves/private-key.pem` (`.env` 확인). 세부 설정은 [INFRA.md](INFRA.md) 참조. AWS Role/Profile/CN 변경은 확인되지 않음.
- `S3_BUCKET`, `CLOUDFRONT_DOMAIN`, `CLOUDFRONT_KEY_PAIR_ID`, `CLOUDFRONT_PRIVATE_KEY_PATH`는 env schema/config 및 `.env.example`에 반영 완료. `AWS_PROFILE`, `AWS_REGION`은 SDK가 직접 읽음. 개인키 경로는 환경별 절대 경로 사용(Render는 Secret Files 예정). Render 환경변수 반영은 미확인.
- `User.profileImageKey` nullable 컬럼 추가(기존 `profileImage` 유지), 로컬 개발·테스트 DB 마이그레이션 완료(사용자 확인).
- `POST /users/me/profile-image/upload-url` 구현 및 통합 테스트 작성 완료. 인증된 사용자별 Object Key 생성, `lib/s3.ts`에서 5분 유효 Presigned PUT URL 발급 및 Content-Type/Length 서명. JPEG/PNG/WebP, 1~5,242,880 bytes 허용. 현재 구현의 `profiles/{userId}/{uuid}`는 새 설계에 따라 `uploads/{userId}/{uuid}`로 변경 예정.
- 이미지 등록 설계 논의 및 [PLAN.S3.md](PLAN.S3.md) 업데이트 완료. 사용자 지정 크롭 썸네일(128×128) 및 상세 이미지(긴 변 최대 2048px)를 WebP로 저장, 원본은 임시 저장 후 삭제. DB에는 가공 이미지의 공통 prefix 저장.
- 동일 UUID 순차 요청은 현재 DB Key 확인, 동시 요청은 UUID 단위 메모리 Lock(단일 프로세스 전제), 서로 다른 UUID의 동시 요청은 `profileImageVersion` 기반 OCC 및 보상 처리로 대응하기로 결정. 삭제 작업 큐 도입 보류.
- 이번 세션의 신규 작업은 설계 및 문서 업데이트까지 완료. 후처리 코드, DB version 컬럼, AWS 정책 변경은 미착수.

## Next

- S1 다음 작업: [PLAN.S3.md](PLAN.S3.md)의 작업 단계 순서대로 진행. 먼저 AWS IAM 정책(`uploads/*` 권한 추가), S3 Bucket Policy(CloudFront 읽기 범위 `profiles/*` 제한), Lifecycle(`uploads/` 1일 후 만료) 확인 및 변경. 기존 AWS 인증 설정 유지.
- 이후 Presigned PUT URL 발급 Key 및 테스트 변경 → OCC용 DB 컬럼 추가 → 이미지 등록 API(`PUT /users/me/profile-image`) 테스트 및 구현 → CloudFront Signed URL 조회 및 프론트엔드 연동.
- 구현 전 해당 작업에 필요한 미결 사항을 PLAN.S3.md에서 확인하고 사용자와 결정. 확정된 설계는 불필요하게 재논의하지 않음.
- 기존 URL은 이전 완료까지 조회 fallback으로 유지. 운영 배포 단계에서 기존 이미지를 S3로 이전하고 검증 후 기존 컬럼 제거.
- AWS SDK 통합 테스트는 `backend/src/tests/aws/`에 위치. `npm test`에서는 기본 제외, `npm run test:aws`로 별도 실행하도록 opt-in 설정 완료(코드 확인, 분리 후 실행 결과는 미확인).
- 사용자에게 구현에 참고할 수 있는 공식 SDK/Vitest 문서의 구체적인 관련 부분을 함께 안내. 기존 결정에 대한 질문은 변경 요청으로 간주하지 않는다.

## Open issues / deferred

- 실제 S3 공개 접근 차단·CORS 설정 및 SDK 자격 증명 자동 갱신 미검증. Roles Anywhere 비대화형 인증은 GREEN.
- 이미지 등록 API 계약 및 임시 원본·실패한 가공 객체 정리 정책은 PLAN.S3.md에 반영 완료. 작은 크롭 영역, WebP 품질, Signed URL 필드명·유효기간, DB 갱신 결과 불확실 시 보상 처리, Presigned URL 재사용 및 이전 UUID 재요청은 미결 사항으로 유지.
- 이미지 교체·삭제 시 기존 객체 및 캐시 처리 정책은 해당 slice에서 결정.
- Render 운영 인증 구성은 S4에서 진행. EC2 이전은 별도 배포 작업.
- npm audit: Prisma 7.10.1 → @prisma/config 7.10.1 → effect 3.20.0 ReDoS(GHSA-7589-6fvf-x4pw). `--omit=dev`에서도 보고됨. 강제 다운그레이드/override 없이 공식 패치 대기하기로 함. 런타임 악용 가능성 미확인.

## Latest verification

- 기존 MVP 기준: Frontend 33 files / 297 tests, Backend 35 files / 219 tests 통과.
- 양쪽 type-check, ESLint, production build 및 local/production browser smoke 통과(기존 MVP 검증).
- AWS SDK 통합 테스트 4개 GREEN(사용자 확인): 임시 자격 증명 획득, Presigned PUT 업로드(200), CloudFront Signed URL 조회(200 및 본문 일치), 서명 없는 URL 조회(403). 고유한 객체 키 사용 및 `finally`에서 객체 삭제.
- 업로드 URL 발급 API 통합 테스트 8개 작성 및 정적 검토 완료(초기 정상 요청 GREEN 사용자 확인, 최종 전체 실행 결과 미확인). 실제 헤더 서명 동작 및 브라우저 업로드 검증은 남음.

## Production

- Frontend: Netlify — https://leaves-messaging.netlify.app
- Backend: Render — https://odin-messaging-app-sg0a.onrender.com
- Database: Neon PostgreSQL.
