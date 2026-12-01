# Leaves — Current Status

## Current phase

- Branch: `feat/profile-image`
- MVP 구현 및 Netlify / Render / Neon production 배포 완료
- [PLAN.S3.md](PLAN.S3.md) S0 완료, S1 이미지 등록·조회 진행 중
- S3, IAM Roles Anywhere 및 CloudFront 구성 완료. CLI Put/Get/Delete 및 CloudFront Signed URL 조회·만료 검증 완료(사용자 확인). 설정 기록: [INFRA.md](INFRA.md)
- 설계 확정: S3 Presigned PUT 직접 업로드, Express + `sharp` 후처리, CloudFront Signed URL 조회, CloudFront → S3 접근은 OAC. Lambda 도입 보류
- AWS 인증: SDK Default Credential Provider Chain 사용. Local은 IAM Roles Anywhere, Render는 IAM User + Access Key, 향후 EC2는 IAM Role(Instance Profile)
- AWS SDK 설치 완료: `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, `@aws-sdk/cloudfront-signer`
- 로컬 AWS CLI/SDK 인증 프로필: `leaves-workload`. PKI 디렉터리: `~/.local/share/pki/leaves/ca/`, `~/.local/share/pki/leaves/workload/` (사용자 확인). CloudFront 개인 키: `~/.local/share/cloudfront/leaves/private-key.pem` (`.env` 확인). 세부 설정은 [INFRA.md](INFRA.md) 참조. AWS Role/Profile/CN 변경은 확인되지 않음
- `S3_BUCKET`, `CLOUDFRONT_DOMAIN`, `CLOUDFRONT_KEY_PAIR_ID`, `CLOUDFRONT_PRIVATE_KEY_PATH`는 env schema/config 및 `.env.example`에 반영 완료. `AWS_PROFILE`, `AWS_REGION`은 SDK가 직접 읽음. 개인키 경로는 환경별 절대 경로 사용(Render는 Secret Files 예정). Render 환경변수 반영은 미확인
- `User.profileImageKey` nullable 및 `User.profileImageVersion Int @default(0)` 컬럼 추가(기존 `profileImage` 유지), 로컬 개발·테스트 DB 마이그레이션 완료(사용자 확인)
- `POST /users/me/profile-image/upload-url` 구현 및 통합 테스트 작성 완료. 인증된 사용자별 Object Key 생성, `lib/s3.ts`에서 5분 유효 Presigned PUT URL 발급 및 Content-Type/Length 서명. JPEG/PNG/WebP, 1~5,242,880 bytes 허용. Object Key 및 관련 테스트를 `uploads/{userId}/{uuid}`로 변경 완료
- 이미지 등록 설계 논의 및 [PLAN.S3.md](PLAN.S3.md) 업데이트 완료. 사용자 지정 크롭 썸네일(128×128) 및 상세 이미지(긴 변 최대 2048px)를 WebP로 저장, 원본은 임시 저장 후 삭제. DB에는 가공 이미지의 공통 prefix 저장
- 동일 UUID 순차 요청은 현재 DB Key 확인, 동시 요청은 UUID 단위 메모리 Lock(단일 프로세스 전제), 서로 다른 UUID의 동시 요청은 `profileImageVersion` 기반 OCC 및 보상 처리로 대응하기로 결정. 삭제 작업 큐 도입 보류
- AWS 설정 변경 완료(사용자 확인): IAM 정책 `uploads/*` 추가, S3 Bucket Policy CloudFront 읽기 범위 `profiles/*` 제한, `uploads/` 1일 만료 Lifecycle 추가
- `lib/cloudfront.ts`의 `createCloudfrontSignedUrl()`로 서명 로직 공통화. 개인 키 파일은 호출마다 `readFile()`로 읽으며 별도 키 로딩 모듈 및 캐싱은 도입하지 않음. 현재 유효기간 60초는 임시값
- `sharp`, `aws-sdk-client-mock`, `@smithy/util-stream` 설치 완료
- `backend/src/tests/users/registerProfileImage.test.ts` 정상 등록 통합 테스트 작성 및 정적 검토 완료. S3 Command 모킹, CloudFront 공통 함수 모킹, 실제 `sharp` 및 Prisma DB 사용. 단색 512×384 PNG fixture, 썸네일 128×128/상세 512×384 WebP 및 MIME 타입, 응답·DB prefix·version 1 검증. `beforeEach`에서 S3/CloudFront mock reset, `afterAll`에서 S3 mock restore 적용
- 이미지 등록 API 라우트 및 후처리·저장·OCC 구현은 미착수. 신규 테스트 RED 실행 결과는 미확인

## Next

- S1 다음 작업: `registerProfileImage.test.ts` RED 확인 후 `PUT /users/me/profile-image` 정상 등록 경로 구현 및 GREEN 확인. 현재 라우트·서비스 미구현. 기존 인증 설정 유지
- 이후 실패·경계·멱등성·동시성 및 실패 복구 테스트와 구현 확장 → CloudFront Signed URL 조회 및 프론트엔드 연동. 성공 테스트에서 가공 객체가 삭제되지 않는지 추가 검증 권장. 크롭 정확성 등 이미지 가공 세부 테스트는 별도로 작성
- 구현 전 해당 작업에 필요한 미결 사항을 PLAN.S3.md에서 확인하고 사용자와 결정. 확정된 설계는 불필요하게 재논의하지 않음
- 기존 URL은 이전 완료까지 조회 fallback으로 유지. 운영 배포 단계에서 기존 이미지를 S3로 이전하고 검증 후 기존 컬럼 제거
- AWS SDK 통합 테스트는 `backend/src/tests/aws/`에 위치. `npm test`에서는 기본 제외, `npm run test:aws`로 별도 실행하는 opt-in 설정 유지
- 기존 결정에 대한 질문은 변경 요청으로 간주하지 않는다

## 테스트·구현 가이드 작성 요령

- Helper MCP로 최신 로컬 코드와 PLAN을 확인한 뒤 현재 작성 상태에서 필요한 다음 단계만 안내. 이미 완료된 작업을 반복 제안하지 않음
- 테스트는 사용자와 합의한 성공 경로 우선 TDD 및 Arrange → Act → Assert 순서로 진행. 각 단계별로 사용자가 직접 작성한 코드를 다시 읽고 검토한 후 다음 단계로 넘어감
- 개조식·의사코드 중심으로, 파일/함수/모듈명, 필요한 import·의존성, 입력값, 반환값, 호출 방식, 데이터 변환 과정, 기대값과 검증 방법을 구체적으로 안내. 실제 코드는 명시적으로 요청할 때 제시
- 새 API나 라이브러리는 사용법만 나열하지 말고 앞뒤 데이터 흐름까지 연결하여 설명(예: sharp Buffer → Readable.from → sdkStreamMixin → GetObject 응답 Body → 저장 Command의 Body 검증). 모킹 대상·반환값·타입 좁히기·초기화/복원까지 필요한 내용을 선제적으로 포함
- 공식 문서의 해당 함수·옵션·섹션 링크와 실제 구현 예제를 각 단계에 함께 제공. 링크의 정확성과 관련성을 확인하고, 구현 사례를 찾지 못했다면 명시. 일반 홈페이지 링크나 함수명만으로 구현을 떠넘기지 않음
- 검증 목적과 트레이드오프 설명. 불필요한 전체 호출 횟수 제한이나 과도한 추상화는 피하고, 통합 테스트와 단위 테스트의 책임을 구분. 테스트 실행 결과와 정적 검토 결과를 구분하여 기록

## Open issues / deferred

- 실제 S3 공개 접근 차단·CORS 설정 및 SDK 자격 증명 자동 갱신 미검증. Roles Anywhere 비대화형 인증은 GREEN
- 이미지 등록 API 계약 및 임시 원본·실패한 가공 객체 정리 정책은 PLAN.S3.md에 반영 완료. 작은 크롭 영역, WebP 품질, Signed URL 필드명·유효기간, DB 갱신 결과 불확실 시 보상 처리, Presigned URL 재사용 및 이전 UUID 재요청은 미결 사항으로 유지
- 이미지 교체·삭제 시 기존 객체 및 캐시 처리 정책은 해당 slice에서 결정
- Render 운영 인증 구성은 S4에서 진행. EC2 이전은 별도 배포 작업
- npm audit: Prisma 7.10.1 → @prisma/config 7.10.1 → effect 3.20.0 ReDoS(GHSA-7589-6fvf-x4pw). `--omit=dev`에서도 보고됨. 강제 다운그레이드/override 없이 공식 패치 대기하기로 함. 런타임 악용 가능성 미확인

## Latest verification

- 기존 MVP 기준: Frontend 33 files / 297 tests, Backend 35 files / 219 tests 통과
- 양쪽 type-check, ESLint, production build 및 local/production browser smoke 통과(기존 MVP 검증)
- AWS SDK 통합 테스트 5개 GREEN(사용자 확인): 임시 자격 증명 획득, `uploads/` Presigned PUT 업로드(200), `profiles/` Signed URL 조회(200 및 본문 일치), 서명 없는 조회(403), `uploads/` Signed URL 조회 차단(403). 공통 CloudFront 함수 분리 후에도 GREEN(사용자 확인)
- 업로드 URL 발급 Key 및 테스트 변경 후 전체 테스트 GREEN(사용자 확인). 실제 헤더 서명 동작 및 브라우저 업로드 검증은 남음
- 신규 이미지 등록 정상 경로 통합 테스트 작성·정적 검토 완료. RED/GREEN 실행 결과는 아직 미확인

## Production

- Frontend: Netlify — https://leaves-messaging.netlify.app
- Backend: Render — https://odin-messaging-app-sg0a.onrender.com
- Database: Neon PostgreSQL
