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
    - [x] 프로필 화면 변경 및 이미지 선택·검증
    - [ ] 크롭 모달 및 좌표 계산
    - [ ] 업로드 및 등록 API 연동
    - [ ] 상태 표시 및 실패 복구
    - [ ] 전체 브라우저 검증 및 독립 audit
- [ ] S2. 이미지 조회
- [ ] S3. 이미지 교체
- [ ] S4. 이미지 삭제
- [ ] S5. 운영 환경 인증 구성
  - [ ] Render IAM User 자격 증명 및 CloudFront 서명 키 주입
- [ ] 운영 기존 이미지 데이터 이전 및 기존 컬럼 제거
