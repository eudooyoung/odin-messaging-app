# Leaves — Current Status

## 현재 단계와 다음 시작점

- S0 의존성 설치와 회귀 검증을 완료했다. 다음 작업은 S1 백엔드 multipart 요청 파싱 및 입력 검증이다. [작업 단계](PLAN.S3.md#작업-단계)
- 현재 구현은 URL 발급 → S3 원본 직접 PUT → 등록 순서다. S1은 `PUT /users/me/profile-image`로 이미지와 크롭 좌표를 한 번에 전달하는 계약을 기준으로 진행한다. [API 계약](SPEC.S3.md#api-계약) · [시각적 명세](../design/profile.fig)
- OpenPencil과 Playwright의 정식 도입 여부는 전체 등록 흐름의 브라우저 검증 및 독립 audit 이후 평가한다.

## Latest verification

- 2026-12-14 백엔드 271개, 프론트엔드 336개 테스트와 양쪽 빌드가 통과했다. 백엔드는 기존 migration을 적용한 별도 로컬 PostgreSQL과 모의 AWS 응답을 사용했다. 실제 AWS 및 브라우저 통합 검증은 S1 범위다. Vite 빌드에는 기존 500 kB 청크 크기 경고가 남아 있다.
- `is-animated` 3.0.22는 Node.js 20 이상을 지원하는 ESM 패키지로 타입을 내장한다. Node `Buffer`와 `Blob.arrayBuffer()`에서 얻은 `ArrayBuffer`로 정적 PNG·WebP, 2프레임 APNG·애니메이션 WebP 판별을 확인했다. 기본 이미지가 유일한 프레임인 APNG는 두 입력 모두 `false`를 반환했다. S1에서 APNG 제한을 검증할 때 이 사례를 포함한다. [PNG 명세](https://www.w3.org/TR/png-3/#acTL-chunk)

## 이월 사항

- `@aws-sdk/s3-request-presigner`는 기존 S3 업로드 URL 발급 코드와 테스트가 사용하므로 해당 호출부와 테스트를 전환한 뒤 제거한다. `@smithy/util-stream`은 기존 S3 원본 읽기 테스트에서 사용하므로 해당 테스트를 전환한 뒤 직접 의존성 제거 여부를 확인한다. 프론트엔드에는 제거 예정인 직접 의존성이 없다.
- 기존 직접 업로드 흐름은 로컬 Chromium 데스크톱·모바일에서 검증했다. 운영 S3 사전 요청은 CORS 거부를 반환했고, 운영 브라우저의 직접 업로드 및 Firefox·WebKit 검증이 남아 있다. S3 직접 공개 접근 차단과 Roles Anywhere 자격 증명 자동 갱신도 운영에서 확인할 항목이다. [현재 운영 구성](INFRA.md)
- 이전 의존성 점검에서 Prisma 7.10.1의 간접 의존성 `effect` 3.20.0에 GHSA-7589-6fvf-x4pw가 보고됐다. 강제 다운그레이드나 override 없이 공식 패치를 기다리기로 했다. 현재 경고 상태와 런타임 영향은 재검증하지 않았다.
