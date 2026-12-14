# Leaves — Current Status

## 현재 단계와 다음 시작점

- S1 백엔드 등록 및 기존 직접 업로드 경로 정리를 완료했다. `PUT /users/me/profile-image`는 multipart 등록을 처리하고, 직전 `imageKey` 상태에 따라 `201` 또는 `200`과 서명된 썸네일 URL을 반환한다. [작업 단계](PLAN.S3.md#작업-단계) · [API 계약](SPEC.S3.md#api-계약)
- S1 프론트엔드 이미지 사전 검증 및 크롭을 완료했다. MIME, 5 MiB, 2,500만 픽셀, 디코딩, 애니메이션을 확인한 뒤 기존 Canvas 크롭을 사용한다. 단일 프레임 APNG는 허용하며, 미리보기에는 백엔드와 같은 기본 PNG 픽셀을 사용한다. [사전 검증](../frontend/src/features/users/validateProfilePhoto.ts) · [프론트엔드 작업 단계](PLAN.S3.md#작업-단계)
- S1 프론트엔드 등록 API 연동 및 인증 복구를 완료했다. 등록 버튼이 원본과 크롭 좌표를 XHR multipart로 보낸다. Fetch와 XHR은 갱신 요청을 공유하고 갱신 성공 시 원 요청을 한 번 재시도한다. 전송 인터페이스에서 업로드 시작·진행·본문 전송 완료·인증 갱신 진입, 취소 사유와 최종 HTTP 상태를 확인할 수 있다. [등록 요청](../frontend/src/features/users/registerProfilePhoto.ts) · [공통 인증 복구](../frontend/src/api/authRecovery.ts)
- 다음 작업은 진행 상태 표시 및 실패 복구다. 전송 이벤트를 화면에 연결하고 인증 갱신 및 재시도를 포함한 총 60초 타임아웃을 적용한다. 사용자 정보 캐시 갱신은 이후 등록 결과 반영 단계에서 진행한다.
- DB는 앞선 마이그레이션의 `imageKey`와 레거시 `profileImage`를 사용한다. [마이그레이션](../backend/prisma/migrations/20261214080000_use_image_key_for_profile_images/migration.sql)
- OpenPencil과 Playwright의 정식 도입 여부는 전체 등록 흐름의 브라우저 검증 및 독립 audit 이후 평가한다.

## Latest verification

- 2026-12-14 RED에서 제거 계약 테스트 2개가 실패했다. 제거 후 기존 발급 API `404`, 기존 JSON 등록 `400`과 함께 multipart 인증·입력 검증, `201`/`200`, 동시 갱신, 실패 복구, 서명 URL 만료를 검증했다. 관련 테스트 68개가 통과했다.
- 백엔드 전체 테스트 286개, 빌드, TypeScript 타입 검사, ESLint, 변경 코드 Prettier 검사가 통과했다. 전체 회귀에는 별도 로컬 PostgreSQL과 모의 S3 응답을 사용했다.
- 직접 업로드 전용 의존성 `@aws-sdk/s3-request-presigner`, `@smithy/util-stream`과 관련 잠금 항목을 제거했다. AWS 테스트는 서버의 S3 저장 헬퍼를 사용하도록 전환했다. AWS 테스트 3개의 수집을 확인했다.
- 앞선 로컬 마이그레이션 검증에서 기존 키와 `null` 상태, 레거시 URL 보존 및 Prisma 모델과의 일치를 확인했다. 운영 마이그레이션은 미수행이다.
- 사전 검증 RED에서 7개 실패를 확인했다. Chromium에서 단일 프레임 APNG의 기본 이미지와 유일한 애니메이션 프레임이 다를 때의 픽셀 차이를 발견해, 미리보기 복사본과 원본 파일 보존을 검증하는 RED 3개를 추가로 확인했다. 수정 후 관련 테스트 68개가 통과했다.
- 모의 API를 사용한 Chromium 데스크톱·모바일에서 파일 오류 메시지, 단일 프레임 APNG 기본 이미지 픽셀, JPEG·PNG·WebP EXIF 픽스처 24개, 확대·축소, 마우스·터치 이동 및 경계 제한을 확인했다. 기존 빌드와 모바일 크롭 화면의 캡처가 일치했다.
- 등록 전송 RED에서 기존 등록 로직이 XHR을 열지 않아 계약 테스트 2개가 실패했다. 구현 후 multipart 필드, `200`/`201`, Fetch·XHR의 동시 갱신, 최종 `401`과 갱신 서버 오류 구분, 전송 이벤트, 네트워크 오류 및 취소를 검증했다.
- 모의 API를 사용한 Chromium 데스크톱·모바일에서 교차 출처 multipart 요청의 원본 바이트·크롭 좌표·쿠키, 최초 등록 `201`, `401` 후 Fetch 갱신과 XHR 재요청 `200`, 갱신 `401` 종료를 확인했다.
- 프론트엔드 전체 테스트 357개, TypeScript를 포함한 빌드, ESLint, 변경 코드 Prettier 검사가 통과했다. Vite의 기존 500 kB 청크 크기 경고가 재현됐다.

## 이월 사항

- 기존 직접 업로드용 S3 구성 정리, S3 직접 공개 접근 차단, Roles Anywhere 자격 증명 자동 갱신 확인은 후속 운영 단계의 범위다. S1 최종 검증에서는 실제 백엔드·AWS를 거쳐 multipart 경로를 확인한다. [현재 운영 구성](INFRA.md)
- 이전 의존성 점검에서 Prisma 7.10.1의 간접 의존성 `effect` 3.20.0에 GHSA-7589-6fvf-x4pw가 보고됐다. 강제 다운그레이드나 override 없이 공식 패치를 기다리기로 했다. 현재 경고 상태와 런타임 영향은 재검증하지 않았다.
