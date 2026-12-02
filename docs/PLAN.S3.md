# Profile Image Management via S3

## 목표

> AWS S3를 프로필 이미지 저장소로 사용한다.

## 요구사항

Users can

- **upload** their profile images
- **update** their profile images
- **delete** their profile images
- **see** profile images

## 설계 결정

- 업로드: Presigned PUT URL
- 후처리: Backend + `sharp`
- 조회: CloudFront Signed URL
- DB:
  - `profileImageKey`에 Object Key prefix 저장
  - 기존 `profileImage` URL은 운영 데이터 이전 완료 후 삭제
- AWS 인증:
  - Local: IAM Roles Anywhere
  - Render: IAM User
  - EC2: IAM Role

## API 계약

### `POST /users/me/profile-image/upload-url`

- 프로필 이미지 업로드용 Presigned PUT URL 발급

**Request Body**

| Field       | Type    | Required | Constraints                       |
| ----------- | ------- | -------- | --------------------------------- |
| contentType | string  | Yes      | image/jpeg, image/png, image/webp |
| size        | integer | Yes      | 1~5,242,880 bytes (5 MB)          |

**Response**

| Field     | Type   | Description       |
| --------- | ------ | ----------------- |
| uploadUrl | string | Presigned PUT URL |
| objectKey | string | S3 Object Key     |

**Error Responses**

- 400: Invalid image request (`INVALID_IMAGE_REQUEST`)
  - `contentType` 누락 또는 지원하지 않는 MIME 타입
  - `size` 누락 또는 정수가 아닌 값
  - `size`가 1 byte 미만 또는 5,242,880 bytes 초과
- 401: Unauthorized
- 413: Payload Too Large (JSON 본문 100 KiB 초과)
- 500: Internal server error

**Rules**

- Object Key 형식: `uploads/{userId}/{uuid}`
- 유효기간 5분

### `PUT /users/me/profile-image`

- 프로필 이미지 업로드

**Request Body**

| Field       | Type    | Required | Constraints                |
| ----------- | ------- | -------- | -------------------------- |
| objectKey   | string  | Yes      | `uploads/{userId}/{uuid}`  |
| crop.x      | integer | Yes      | 0 이상                     |
| crop.y      | integer | Yes      | 0 이상                     |
| crop.width  | integer | Yes      | 1 이상, crop.height와 동일 |
| crop.height | integer | Yes      | 1 이상, crop.width와 동일  |

**Response**

| Field        | Type   | Description                       |
| ------------ | ------ | --------------------------------- |
| thumbnailUrl | string | 썸네일 CloudFront Signed URL      |
| detailUrl    | string | 상세 이미지 CloudFront Signed URL |

**Error Responses**

- 400: Invalid request (요청 형식 또는 크롭 좌표 오류)
- 401: Unauthorized
- 403: Forbidden (다른 사용자의 Object Key)
- 404: Not found (원본 객체 없음 및 동일 UUID 미등록)
- 409: Conflict (OCC 충돌 및 현재 등록된 UUID 불일치)
- 413: Payload Too Large (JSON 본문 100 KiB 초과)
- 422: Unprocessable content (이미지 검증 실패)
- 500: Internal server error (이미지 처리 또는 저장 실패)

**Rules**

- Object Key 및 소유권 검증
- 중복 등록 확인 및 version 조회
- 등록 시도별 `attemptId` 생성
- 실패 시 객체 삭제 및 실패 복구 정책 적용

## 세부 정책

### 이미지 입력·후처리·출력

- 입력:
  - JPEG, PNG, WebP
  - 최대 5 MB
  - 최대 25,000,000 pixels

- 후처리

  | Type      | Resolution         | Aspect Ratio   | Crop        |
  | --------- | ------------------ | -------------- | ----------- |
  | Thumbnail | 128 × 128 px       | 1:1            | 사용자 지정 |
  | Full      | 긴 변 최대 2048 px | 원본 비율 유지 | 없음        |
  - Full은 긴 변이 2048 px 이하인 원본을 확대하지 않음

- 출력:
  - WebP
  - EXIF 방향 보정 후 불필요한 메타데이터 제거

### Object Key

| 구분        | 문자열                                                |
| ----------- | ----------------------------------------------------- |
| 임시 원본   | `uploads/{userId}/{uuid}`                             |
| 썸네일      | `profiles/{userId}/{uuid}/{attemptId}/thumbnail.webp` |
| 상세 이미지 | `profiles/{userId}/{uuid}/{attemptId}/detail.webp`    |
| DB          | `profiles/{userId}/{uuid}/{attemptId}`                |

- `uuid`는 업로드 식별자
- `attemptId`는 서버가 생성하는 등록 시도별 고유 식별자
- 서명 및 삭제에는 해당 이미지의 전체 prefix 사용
- CloudFront 읽기 권한은 `profiles/*`로 제한
- `uploads/`에 1일 후 만료 Lifecycle 정책 적용

### 이미지 검증

- Object Key 형식 및 인증된 사용자와의 소유권 일치 여부 확인
- `GetObject`로 원본 조회. 객체 존재 여부 및 실제 용량 검증
- `sharp`를 사용해 정상 디코딩 가능 여부 검증
- 크롭 좌표는 EXIF 방향 보정된 원본 기준 픽셀 단위 정수. 이미지 범위 이내의 정사각형 영역만 허용

### 객체 삭제 및 실패 복구

| Case                             | 가공 이미지 |
| -------------------------------- | ----------- |
| 등록 성공                        | 유지        |
| 가공·저장 또는 DB 갱신 실패 확정 | 삭제        |
| DB 갱신 결과 불명                | 유지        |

- 임시 원본 삭제는 Lifecycle에 전적으로 위임
- 실패 시 해당 등록 시도의 가공 이미지만 삭제
- DB 갱신 결과 불명 시 가공 이미지 유지 및 오류 로그 기록
- 가공 이미지의 자동 복구 및 정리는 도입하지 않음
- 가공 이미지 삭제 실패 시 재시도 후 최종 실패 시 오류 로그 기록

### 멱등성 및 동시성 제어

- **멱등성**
  - 원본 조회 전 현재 등록된 이미지의 `uuid` 확인
  - 동일 `uuid`가 등록되어 있으면 DB에 저장된 prefix의 Signed URL과 200 반환
  - 원본 조회 결과 객체가 없으면 현재 등록된 `uuid` 재확인. 동일하면 기존 이미지의 Signed URL과 200 반환, 아니면 404 반환

- **동시성 제어**
  - 낙관적 동시성 제어(OCC) 및 보상 처리
  - `User.profileImageVersion` 컬럼 사용
  - 후처리 전 version 조회
  - 가공 이미지 두 개가 모두 저장된 후 version이 일치하는 경우에만 Key 갱신 및 version 증가
  - OCC 충돌 시 해당 시도의 가공 이미지 삭제 및 현재 등록된 `uuid` 재확인
    - 동일 `uuid`: DB에 저장된 prefix의 Signed URL과 200 반환
    - 다른 `uuid` 또는 등록된 이미지 없음: 409 반환
  - 명시적 DB 행 잠금 및 UUID 메모리 Lock은 사용하지 않음
  - S3 통신 및 이미지 처리 중 DB 트랜잭션을 유지하지 않음

### 미결 사항

- 128 px 미만 크롭 영역 처리 및 WebP 압축 품질
- Signed URL 응답 필드명 및 유효기간
- Presigned URL 재사용으로 임시 원본이 덮어쓰이거나 재생성되는 경우의 처리
- 현재 이미지가 교체된 후 이전 UUID로 재요청하는 경우의 처리

## 작업 단계

- [x] S0. 인프라 및 개발 환경 구성
  - [x] AWS 인프라 구성
  - [x] SDK 설치 및 연동 검증
- [ ] S1. 이미지 등록
  - [x] Backend
    - [x] Presigned PUT URL 발급 API 구현
    - [x] 이미지 등록 API
      - [x] 요청·응답 및 오류 처리
      - [x] 원본 조회 및 이미지 검증·후처리 (`sharp`)
      - [x] 가공 이미지 저장, DB 갱신 및 객체 정리
      - [x] 멱등성, 동시성 제어 및 실패 복구
  - [ ] Frontend
- [ ] S2. 이미지 조회
- [ ] S3. 이미지 교체
- [ ] S4. 이미지 삭제
- [ ] S5. 운영 환경 인증 구성
- [ ] 운영 기존 이미지 데이터 이전 및 기존 컬럼 제거
