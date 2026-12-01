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
| fullUrl      | string | 상세 이미지 CloudFront Signed URL |

**Error Responses**

- 400: Invalid request (요청 형식 또는 크롭 좌표 오류)
- 401: Unauthorized
- 403: Forbidden (다른 사용자의 Object Key)
- 404: Not found (원본 객체 없음)
- 409: Conflict (동일 UUID 처리 중 또는 OCC 충돌)
- 422: Unprocessable content (이미지 검증 실패)
- 500: Internal server error (이미지 처리 또는 저장 실패)

**Rules**

- 세부 정책에 따라 Object Key 및 소유권 검증 후 UUID Lock 획득
- 중복 등록 확인 및 version 조회 → 원본 조회·검증 → 이미지 가공·저장 → DB 조건부 갱신 → 원본 정리 → Signed URL 반환
- 실패 시 객체 삭제 및 실패 복구 정책 적용
- 처리 종료 시 UUID Lock 해제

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

|    구분     | 문자열                                    |
| :---------: | ----------------------------------------- |
|  임시 원본  | `uploads/{userId}/{uuid}`                 |
|   썸네일    | `profiles/{userId}/{uuid}/thumbnail.webp` |
| 상세 이미지 | `profiles/{userId}/{uuid}/full.webp`      |
|     DB      | `profiles/{userId}/{uuid}`                |

- CloudFront 읽기 권한은 `profiles/*`로 제한
- `uploads/`에 1일 후 만료 Lifecycle 정책 적용

### 이미지 검증

- Object Key 형식 및 인증된 사용자와의 소유권 일치 여부 확인
- `GetObject`로 원본 조회. 객체 존재 여부 및 실제 용량 검증
- `sharp`를 사용해 정상 디코딩 가능 여부 검증
- 크롭 좌표는 EXIF 방향 보정된 원본 기준 픽셀 단위 정수. 이미지 범위 이내의 정사각형 영역만 허용

### 객체 삭제 및 실패 복구

| Case                        | 임시 원본        | 새 가공 이미지 |
| --------------------------- | ---------------- | -------------- |
| 등록 성공                   | 삭제             | 유지           |
| 이미지 검증 실패            | 삭제             | 없음           |
| 크롭 좌표 오류              | 유지             | 없음           |
| 가공·저장 또는 DB 갱신 실패 | 유지             | 삭제           |
| 등록 요청 없이 방치         | Lifecycle로 삭제 | 없음           |

- 가공 이미지 저장과 DB 갱신이 모두 성공한 후 원본 삭제
- 등록 실패 시 기존 프로필 이미지 유지. DB 갱신 성공 여부가 불확실하면 확인 없이 가공 이미지를 삭제하지 않음
- 원본 삭제 실패: 오류 로그 기록 후 Lifecycle에 위임
- 가공 이미지 삭제 실패: 재시도 후 최종 실패 시 오류 로그 기록
- 삭제 실패로 이미 성공한 등록 결과를 되돌리지 않음

### ==멱등성 및 동시성 제어==

- **동일 UUID 순차 요청**
  - 원본 조회 전 현재 `profileImageKey` 확인
  - 동일 이미지가 이미 등록되어 있으면 후처리 없이 200 반환
- **동일 UUID 동시 요청**
  - UUID 단위 메모리 Lock (`Set`)
  - Lock 획득 실패 시 409 반환, `finally`에서 해제
  - 단일 Node.js 프로세스 전제
- **서로 다른 UUID 동시 요청**
  - 낙관적 동시성 제어(OCC) 및 보상 처리
  - `User.profileImageVersion` 컬럼 추가
  - 후처리 전 version 조회. 가공 이미지 저장 후 기존 version과 일치하는 경우에만 Key 갱신 및 version 증가
  - 충돌 시 해당 요청이 생성한 가공 이미지 삭제 및 409 반환
  - S3 통신 및 이미지 처리 중 DB 트랜잭션을 유지하지 않음

### 미결 사항

- 128 px 미만 크롭 영역 처리 및 WebP 압축 품질
- Signed URL 응답 필드명 및 유효기간
- DB 갱신 결과가 불확실한 경우의 확인 및 보상 처리 세부 구현
- Presigned URL 재사용으로 임시 원본이 재생성되는 경우의 처리
- 현재 이미지가 교체된 후 이전 UUID로 재요청하는 경우의 처리

## 테스트 전략

- 이미지 가공 단위 테스트: 영역별 색상이 다른 fixture로 크롭 정확성 검증. 긴 변 2048 px 제한, 확대 방지, 원본 비율 유지, EXIF 방향 보정 등 세부 정책 검증
- 실제 AWS 통합 테스트는 별도 실행하여 서명 생성 및 CloudFront 접근 정책 검증

## 작업 단계

- [x] S0. 인프라 및 개발 환경 구성
  - [x] AWS 인프라 구성
  - [x] SDK 설치 및 연동 검증
- [ ] S1. 이미지 등록·조회
  - [x] Presigned PUT URL 발급 API 구현
  - [ ] 이미지 등록 API
    - [ ] 요청·응답 및 오류 처리
    - [ ] 원본 조회 및 이미지 검증·후처리 (`sharp`)
    - [ ] 가공 이미지 저장, DB 갱신 및 객체 정리
    - [ ] 멱등성, 동시성 제어 및 실패 복구
  - [ ] Signed URL 조회 및 프론트엔드 연동
- [ ] S2. 이미지 교체
- [ ] S3. 이미지 삭제
- [ ] S4. 운영 환경 인증 구성
- [ ] 운영 기존 이미지 데이터 이전 및 기존 컬럼 제거
