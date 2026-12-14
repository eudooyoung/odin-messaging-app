# Leaves — Current Status

## 현재 단계와 다음 시작점

- S1 백엔드 워크플로우 1~4단계를 완료했다. `PUT /users/me/profile-image`의 multipart 경로는 JWT 인증 후 파일과 크롭 좌표를 파싱·검증하고, 원본 `Buffer`와 정수 좌표를 컨트롤러에 전달한다. 다음 작업은 이미지 내용 검증 및 가공이다. [작업 단계](PLAN.S3.md#작업-단계) · [API 계약](SPEC.S3.md#api-계약)
- 유효한 multipart 요청은 후속 등록 처리 연결 전까지 `501 Not Implemented`를 반환한다. 현재 프론트엔드는 기존 URL 발급 → S3 원본 직접 PUT → JSON 등록 경로를 사용한다. [라우트](../backend/src/routes/user.routes.ts:24) · [시각적 명세](../design/profile.fig)
- OpenPencil과 Playwright의 정식 도입 여부는 전체 등록 흐름의 브라우저 검증 및 독립 audit 이후 평가한다.

## Latest verification

- 2026-12-14 multipart HTTP 테스트는 RED에서 5개 실패, GREEN에서 30개 통과를 확인했다. 인증 우선 순서(`401`), 형식·누락·중복·좌표 검증(`400`), 정확히 5 MiB 허용과 1바이트 초과(`413`), 내부 오류의 공통 응답(`500`), 검증된 입력의 전달을 확인했다. 이미지 내용·크롭 범위 검증과 multipart 등록 성공(`201`/`200`), 실제 AWS·브라우저 통합은 후속 단계에서 검증한다.
- 백엔드 전체 테스트 301개, 빌드, TypeScript 타입 검사, ESLint, 변경 코드 Prettier 검사가 통과했다. 회귀 검증에는 기존 migration을 적용한 별도 로컬 PostgreSQL과 모의 AWS 응답을 사용했다.
- S0의 프론트엔드 336개 테스트와 빌드가 통과했다. Vite의 기존 500 kB 청크 크기 경고가 남아 있다. 이번 백엔드 작업에서 프론트 검증은 재실행하지 않았다.
- `is-animated` 3.0.22는 Node.js 20 이상을 지원하는 ESM 패키지로 타입을 내장한다. Node `Buffer`와 `Blob.arrayBuffer()`에서 얻은 `ArrayBuffer`로 정적 PNG·WebP, 2프레임 APNG·애니메이션 WebP 판별을 확인했다. 기본 이미지가 유일한 프레임인 APNG는 두 입력 모두 `false`를 반환했다. S1에서 APNG 제한을 검증할 때 이 사례를 포함한다. [PNG 명세](https://www.w3.org/TR/png-3/#acTL-chunk)

## 이월 사항

- `@aws-sdk/s3-request-presigner`는 기존 S3 업로드 URL 발급 코드와 테스트가 사용하므로 해당 호출부와 테스트를 전환한 뒤 제거한다. `@smithy/util-stream`은 기존 S3 원본 읽기 테스트에서 사용하므로 해당 테스트를 전환한 뒤 직접 의존성 제거 여부를 확인한다. 프론트엔드에는 제거 예정인 직접 의존성이 없다.
- 기존 직접 업로드 흐름은 로컬 Chromium 데스크톱·모바일에서 검증했다. 운영 S3 사전 요청은 CORS 거부를 반환했고, 운영 브라우저의 직접 업로드 및 Firefox·WebKit 검증이 남아 있다. S3 직접 공개 접근 차단과 Roles Anywhere 자격 증명 자동 갱신도 운영에서 확인할 항목이다. [현재 운영 구성](INFRA.md)
- 이전 의존성 점검에서 Prisma 7.10.1의 간접 의존성 `effect` 3.20.0에 GHSA-7589-6fvf-x4pw가 보고됐다. 강제 다운그레이드나 override 없이 공식 패치를 기다리기로 했다. 현재 경고 상태와 런타임 영향은 재검증하지 않았다.
