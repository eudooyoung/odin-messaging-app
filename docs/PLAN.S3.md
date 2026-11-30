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
- 조회: CloudFrond Signed URL
- AWS 인증:
  - Local: IAM Roles Anywhere
  - Render: IAM User
  - EC2: IAM Role

## 작업 단계

- [x] S0. 인프라 및 개발 환경 구성
  - [x] S3 구성
  - [x] IAM Roles Anywhere 구성
  - [x] CloudFront 구성
  - [x] SDK 설치 및 연동 검증
- [ ] S1. 이미지 등록·조회
- [ ] S2. 이미지 교체
- [ ] S3. 이미지 삭제
- [ ] S4. 운영 환경 인증 구성
