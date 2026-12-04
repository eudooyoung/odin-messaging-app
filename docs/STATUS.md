# Leaves — Current Status

## 현재 단계와 다음 시작점

- S1 프론트엔드의 업로드 및 등록 API 연동을 완료했다. [작업 단계](PLAN.S3.md#작업-단계)
- 다음 작업은 등록 진행 상태와 단계별 실패 복구다. 현재 Save photo는 URL 발급, 원본 직접 PUT, 등록을 순서대로 진행하며 성공 응답의 썸네일을 표시한다. [텍스트 명세](SPEC.S3.md#프론트엔드) · [시각적 명세](../design/profile.fig)
- OpenPencil과 Playwright의 정식 도입 여부는 전체 등록 흐름의 브라우저 검증 및 독립 audit 이후 평가한다.

## Latest verification

- 2026-12-04 CloudFront Free 구독 활성화 전후의 배포, Web ACL, 키 그룹, OAC, S3 정책과 CORS를 비교했다. 기존 WebP의 서명 CloudFront 요청은 `200`, 비서명 요청과 S3 직접 요청은 `403`이었다. Cost Explorer에 활성화 당일 청구 내역이 아직 반영되지 않았다. [운영 구독 상태](INFRA.md#cloudfront)
- 2026-12-04 프론트엔드 전체 336개 테스트와 백엔드 URL 발급·등록 API 43개 테스트가 통과했다. 백엔드 테스트는 분리된 로컬 DB와 모의 AWS 응답을 사용했다. TypeScript·Vite 빌드, ESLint, 변경 파일 Prettier도 통과했다. Vite 청크 크기 경고와 변경 범위 밖 Prettier 경고는 남아 있다.
- Chromium 데스크톱·모바일에서 별도 로컬 출처에 대한 실제 CORS 사전 요청, 쿠키 없는 원본 PUT, 크롭 좌표 등록과 썸네일 표시를 확인했다. 인증 계정 변경과 라우트 이탈 중 후속 등록이 중단됨을 확인했다.
- 운영 S3 사전 요청은 CORS 거부를 반환했다. 운영 브라우저의 S3 PUT 및 등록까지의 연결과 Firefox·WebKit은 미검증이다. [운영 S3 구성](INFRA.md#s3)
- 2026-12-02 최종 등록 API audit에서 동일 UUID·OCC, 시도별 가공 파일 격리, DB 갱신 응답 유실 후 재시도, 지연된 S3 작업을 확인했다. 백엔드 271개, 프론트엔드 297개, AWS 통합 5개와 백엔드 TypeScript·ESLint 검사가 통과했다.
- 2026-12-02 S3 읽기 전용 조회에서 `uploads/` Lifecycle 규칙 활성화 및 버킷 버전 관리 미설정을 확인했다.
- 실제 발급 URL로 S3에 업로드하고 등록한 뒤 CloudFront에서 두 WebP를 조회했다. 등록 후 원본에 만료 헤더가 붙는 것을 확인했다. 검증용 객체의 실제 만료 시점과 브라우저의 S3 직접 업로드는 관찰하지 않았다.
- 잘못된 JSON은 `400`, 공통 JSON 크기 제한 초과는 `413`, 내부 오류는 `500`으로 검증했다.

## 이월 사항

- 운영 S3의 브라우저 CORS 허용, S3 직접 공개 접근 차단, Roles Anywhere 자격 증명 자동 갱신 검증이 남아 있다. [현재 운영 구성](INFRA.md)
- 이전 의존성 점검에서 Prisma 7.10.1의 간접 의존성 `effect` 3.20.0에 GHSA-7589-6fvf-x4pw가 보고됐다. 강제 다운그레이드나 override 없이 공식 패치를 기다리기로 했다. 현재 경고 상태와 런타임 영향은 재검증하지 않았다.
