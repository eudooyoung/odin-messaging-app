# Leaves — Current Status

## 현재 단계와 다음 시작점

- S1 백엔드 워크플로우 1~5단계를 완료했다. `PUT /users/me/profile-image`의 multipart 경로는 JWT 인증 후 입력을 파싱·검증하고 썸네일·상세 WebP를 메모리에 생성한다. 다음 작업은 S3 저장, DB 갱신 및 실패 복구다. [작업 단계](PLAN.S3.md#작업-단계) · [API 계약](SPEC.S3.md#api-계약)
- 유효한 multipart 요청은 이미지 가공을 마친 뒤 `501 Not Implemented`를 반환한다. 현재 프론트엔드는 기존 URL 발급 → S3 원본 직접 PUT → JSON 등록 경로를 사용한다. [라우트](../backend/src/routes/user.routes.ts:24) · [시각적 명세](../design/profile.fig)
- OpenPencil과 Playwright의 정식 도입 여부는 전체 등록 흐름의 브라우저 검증 및 독립 audit 이후 평가한다.

## Latest verification

- 2026-12-14 이미지 가공·multipart 테스트는 RED에서 19개 실패, GREEN에서 49개 통과를 확인했다. 실제 형식, 손상된 입력, 2,500만 픽셀 경계, EXIF 회전·반전 및 보정된 크롭 범위, WebP 크기·비율·메타데이터 제거를 검증했다. 다중 프레임 APNG·애니메이션 WebP는 거부하고 단일 프레임 APNG는 허용한다. APNG는 `acTL`의 프레임 수로 `is-animated` 3.0.22의 판별을 보완한다.
- 백엔드 전체 테스트 315개, 빌드, TypeScript 타입 검사, ESLint, 변경 코드 Prettier 검사가 통과했다. 회귀 검증에는 별도 로컬 PostgreSQL과 모의 AWS 응답을 사용했다. multipart의 등록 성공(`201`/`200`)과 실제 AWS·브라우저 통합은 후속 단계에서 검증한다.
- S0의 프론트엔드 336개 테스트와 빌드가 통과했다. Vite의 기존 500 kB 청크 크기 경고가 남아 있다. 이번 백엔드 작업에서 프론트 검증은 재실행하지 않았다.

## 이월 사항

- `@aws-sdk/s3-request-presigner`는 기존 S3 업로드 URL 발급 코드와 테스트가 사용하므로 해당 호출부와 테스트를 전환한 뒤 제거한다. `@smithy/util-stream`은 기존 S3 원본 읽기 테스트에서 사용하므로 해당 테스트를 전환한 뒤 직접 의존성 제거 여부를 확인한다. 프론트엔드에는 제거 예정인 직접 의존성이 없다.
- 기존 직접 업로드 흐름은 로컬 Chromium 데스크톱·모바일에서 검증했다. 운영 S3 사전 요청은 CORS 거부를 반환했고, 운영 브라우저의 직접 업로드 및 Firefox·WebKit 검증이 남아 있다. S3 직접 공개 접근 차단과 Roles Anywhere 자격 증명 자동 갱신도 운영에서 확인할 항목이다. [현재 운영 구성](INFRA.md)
- 이전 의존성 점검에서 Prisma 7.10.1의 간접 의존성 `effect` 3.20.0에 GHSA-7589-6fvf-x4pw가 보고됐다. 강제 다운그레이드나 override 없이 공식 패치를 기다리기로 했다. 현재 경고 상태와 런타임 영향은 재검증하지 않았다.
