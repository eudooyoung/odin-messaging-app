# Profile Image Management via S3

## 목표

> 로컬 이미지를 프로필 이미지로 등록하는 기능을 구현한다.
> AWS S3를 저장소로 사용한다.

## 요구사항

- 프로필 이미지 기능은 <ins>인증된 사용자</ins>만 사용할 수 있다.
- 사용자는 자신의 프로필 이미지를 <ins>등록</ins>할 수 있다.
- 사용자는 자신의 프로필 이미지를 <ins>교체</ins>할 수 있다.
- 사용자는 자신의 프로필 이미지를 <ins>삭제</ins>할 수 있다.
- 사용자는 프로필 이미지를 <ins>조회</ins>할 수 있다.

## 데이터 설계

- **S3 Object Key**

  | 구분        | Object Key                                |
  | ----------- | ----------------------------------------- |
  | 썸네일      | `profiles/{userId}/{uuid}/thumbnail.webp` |
  | 상세 이미지 | `profiles/{userId}/{uuid}/detail.webp`    |
  | 공통 키     | `profiles/{userId}/{uuid}`                |

- **DB**

  | Model | Field      | Type   | Nullable |
  | ----- | ---------- | ------ | -------- |
  | User  | `imageKey` | string | Yes      |

- **Notes**
  - `userId`는 인증된 사용자의 식별자
  - `uuid`는 서버가 등록 요청마다 새로 생성
  - `imageKey`에는 S3 공통 키(`profiles/{userId}/{uuid}`)를 저장
  - 프로필 이미지 미등록 상태는 `null`로 표현
  - 기존 `image` 컬럼은 데이터 이전 완료 후 삭제

## 작업 단계

- [x] S0. 인프라 및 개발 환경 구성
  - [x] AWS 인프라 구성
  - [x] Backend 의존성 정리 및 설치
  - [x] Frontend 의존성 정리 및 설치
- [x] S1. 이미지 등록
  - [x] Backend
    - [x] multipart 요청 파싱 및 입력 검증
    - [x] 이미지 검증 및 가공
    - [x] S3 저장, DB 갱신 및 실패 복구
    - [x] 기존 API 및 불필요한 로직 제거
  - [x] Frontend
    - [x] 이미지 사전 검증 및 크롭
    - [x] 이미지 등록 API 연동 및 인증 복구
    - [x] 진행 상태 표시 및 실패 복구
    - [x] 등록 결과 반영
  - [x] 최종 검증
    - [x] 실제 AWS 연동 검증
    - [x] 브라우저 통합 검증
    - [x] 독립 audit
- [x] S2. 이미지 조회
  - [x] Backend
    - [x] Signed URL 발급 및 캐시 관리
    - [x] 상세 이미지 조회 API
    - [x] 기존 API 썸네일 응답 연동
  - [x] Frontend
    - [x] 썸네일 API 연동 및 캐시 관리
    - [x] 공통 아바타 및 화면별 썸네일 표시
    - [x] 공통 아바타 조작 메뉴
    - [x] 상세 이미지 조회 API 연동 및 모달 구성
    - [x] 상세 이미지 조회 실패 복구 및 요청 수명 관리
  - [x] 최종 검증
    - [x] 실제 AWS 연동 검증
    - [x] 브라우저 통합 검증
    - [x] 독립 audit
- [x] S3. 이미지 교체
  - [x] Backend
    - [x] 기존 이미지 객체 삭제 및 실패 처리
    - [x] Signed URL 캐시 관리
  - [x] Frontend
    - [x] 이미지 교체 동작 검증 및 보완
  - [x] 최종 검증
    - [x] 실제 AWS 연동 검증
    - [x] 브라우저 통합 검증
    - [x] 독립 audit
- [x] S4. 이미지 삭제
  - [x] Backend
    - [x] DB 초기화 및 삭제 API 구현
    - [x] 기존 이미지 객체·Signed URL 캐시 삭제 및 실패 처리
  - [x] Frontend
    - [x] 삭제 확인 모달 및 API 연동
    - [x] 진행 상태 표시 및 실패 복구
    - [x] 삭제 결과 반영
  - [x] 최종 검증
    - [x] 실제 AWS 연동 검증
    - [x] 브라우저 통합 검증
    - [x] 독립 audit
- [ ] S5. 운영 환경 적용
  - [x] AWS 운영 환경 인증 구성
  - [x] Neon 스키마 변경 및 기존 이미지 데이터 이전
  - [ ] 기존 이미지 컬럼 및 관련 코드 제거
  - [ ] Render 백엔드 배포
  - [ ] Netlify 프론트엔드 배포
  - [ ] 운영 환경 통합 검증
  - [ ] 독립 audit

**Notes**

- 의존성은 [specs/upload.md](specs/upload.md)의 기술적 결정을 기준으로 정리
