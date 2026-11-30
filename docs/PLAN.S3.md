# Profile Image Management via S3

## 목표

> AWS S3를 프로필 이미지 저장소로 사용한다.

## 요구사항

- Users can
  - **upload** their profile images
  - **update** their profile images
  - **delete** their profile images
  - **see** profile images

## 설계 결정

- 업로드: Presigned PUT URL
- 조회: CloudFront Signed URL
- DB: `profileImageKey`에 S3 Object Key 저장. 기존 `profileImage` URL은 운영 데이터 이전 완료까지 유지.
- 기존 이미지: S3 기반 기능 및 운영 연동 완료 후 이전·검증하고 기존 컬럼 제거.
- AWS 인증:
  - Local: IAM Roles Anywhere
  - Render: IAM User
  - EC2: IAM Role

## API 계약

### POST /users/me/profile-image/upload-url

- 이미지 업로드용 Presigned PUT URL 발급

**Request Body**

| Field       | Type    | Required | Constraints                       |
| ----------- | ------- | -------- | --------------------------------- |
| contentType | string  | Yes      | image/jpeg, image/png, image/webp |
| size        | integer | Yes      | 1~5,242,880 bytes (5mb)           |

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

**Rules**

- Object Key 형식: `profiles/{userId}/{uuid}`
- 유효기간 5분

## 작업 단계

- [x] S0. 인프라 및 개발 환경 구성
  - [x] S3 구성
  - [x] IAM Roles Anywhere 구성
  - [x] CloudFront 구성
  - [x] SDK 설치 및 연동 검증
- [ ] S1. 이미지 등록·조회
  - [x] DB 컬럼 추가
  - [x] Presigned PUT URL 발급 API 구현
  - [ ] 이미지 등록 API
  - [ ] Signed URL 조회 및 프론트엔드 연동
- [ ] S2. 이미지 교체
- [ ] S3. 이미지 삭제
- [ ] S4. 운영 환경 인증 구성
- [ ] 운영 기존 이미지 데이터 이전 및 기존 컬럼 제거
