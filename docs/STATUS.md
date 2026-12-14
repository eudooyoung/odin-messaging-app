# Leaves — Current Status

## 현재 단계와 다음 시작점

- S1 백엔드 워크플로우 1~9단계를 완료했다. multipart 경로는 요청별 썸네일·상세 WebP를 S3에 저장하고, 사용자 행을 잠근 트랜잭션에서 직전 `imageKey`를 확인해 `201` 또는 `200`과 서명된 썸네일 URL을 반환한다. 다음 작업은 기존 API 및 불필요한 로직 정리다. [작업 단계](PLAN.S3.md#작업-단계) · [API 계약](SPEC.S3.md#api-계약)
- 현재 프론트엔드는 기존 URL 발급 → S3 원본 직접 PUT → JSON 등록 경로를 사용한다. JSON 등록에도 새 DB 갱신 로직을 적용했다. `profileImageKey`는 마이그레이션으로 `imageKey`로 이름을 바꾸고 `profileImageVersion`을 제거했다. 레거시 `profileImage` 값은 유지한다. [라우트](../backend/src/routes/user.routes.ts:24) · [마이그레이션](../backend/prisma/migrations/20261214080000_use_image_key_for_profile_images/migration.sql)
- OpenPencil과 Playwright의 정식 도입 여부는 전체 등록 흐름의 브라우저 검증 및 독립 audit 이후 평가한다.

## Latest verification

- 2026-12-14 RED에서 저장·갱신 계약 11개가 실패했고, GREEN에서 관련 테스트 70개가 통과했다. 실제 로컬 PostgreSQL에서 같은 행의 잠금을 기다린 동시 등록 두 건이 `201`·`200`을 한 번씩 반환했고 최종 키는 `200` 응답과 일치했다. S3 부분 실패와 확정 DB 실패 시 보상 삭제, 결과 불명 및 서명 실패 시 객체 보존, 서명 URL의 60초 만료도 검증했다.
- 기존 JSON 등록을 포함한 백엔드 전체 테스트 318개, 빌드, TypeScript 타입 검사, ESLint, 변경 코드 Prettier 검사가 통과했다. 회귀 테스트는 로컬 PostgreSQL과 모의 S3 응답을 사용했다.
- 별도 로컬 DB에 기존 키가 있는 행과 `null`인 행을 준비해 마이그레이션 전후 키와 레거시 URL이 일치하는 것을 확인했다. 적용 결과와 Prisma 모델 간 스키마 차이도 없었다. 운영 마이그레이션과 실제 AWS·브라우저 검증은 미수행이다.
- S0의 프론트엔드 336개 테스트와 빌드가 통과했다. Vite의 기존 500 kB 청크 크기 경고가 남아 있다. 이번 백엔드 작업에서 프론트 검증은 재실행하지 않았다.

## 이월 사항

- `@aws-sdk/s3-request-presigner`는 기존 S3 업로드 URL 발급 코드와 테스트가 사용하므로 해당 호출부와 테스트를 전환한 뒤 제거한다. `@smithy/util-stream`은 기존 S3 원본 읽기 테스트에서 사용하므로 해당 테스트를 전환한 뒤 직접 의존성 제거 여부를 확인한다. 프론트엔드에는 제거 예정인 직접 의존성이 없다.
- 기존 직접 업로드 흐름은 로컬 Chromium 데스크톱·모바일에서 검증했다. 운영 S3 사전 요청은 CORS 거부를 반환했고, 운영 브라우저의 직접 업로드 및 Firefox·WebKit 검증이 남아 있다. S3 직접 공개 접근 차단과 Roles Anywhere 자격 증명 자동 갱신도 운영에서 확인할 항목이다. [현재 운영 구성](INFRA.md)
- 이전 의존성 점검에서 Prisma 7.10.1의 간접 의존성 `effect` 3.20.0에 GHSA-7589-6fvf-x4pw가 보고됐다. 강제 다운그레이드나 override 없이 공식 패치를 기다리기로 했다. 현재 경고 상태와 런타임 영향은 재검증하지 않았다.
