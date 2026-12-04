# Profile Image Management via S3 — Specification

## 백엔드

### API 계약

#### `POST /users/me/profile-image/upload-url`

프로필 이미지 업로드용 Presigned PUT URL 발급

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

#### `PUT /users/me/profile-image`

프로필 이미지 업로드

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

### 세부 정책

#### 이미지 입력·후처리·출력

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
  - Thumbnail은 크롭 영역이 128 px 미만이어도 보간하여 128 × 128 px로 생성

- 출력:
  - WebP
  - EXIF 방향 보정 후 불필요한 메타데이터 제거

#### Object Key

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

#### 이미지 검증

- Object Key 형식 및 인증된 사용자와의 소유권 일치 여부 확인
- `GetObject`로 원본 조회. 객체 존재 여부 및 실제 용량 검증
- `sharp`를 사용해 정상 디코딩 가능 여부 검증
- 크롭 좌표는 EXIF 방향 보정된 원본 기준 픽셀 단위 정수. 이미지 범위 이내의 정사각형 영역만 허용

#### 객체 삭제 및 실패 복구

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

#### ==멱등성 및 동시성 제어==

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

#### 미결 사항

- WebP 압축 품질
- Signed URL 응답 필드명 및 유효기간
- Presigned URL 재사용으로 임시 원본이 덮어쓰이거나 재생성되는 경우의 처리
- 현재 이미지가 교체된 후 이전 UUID로 재요청하는 경우의 처리

## 프론트엔드

### 이미지 등록

- 시각적 명세: [profile.fig](../design/profile.fig)
- 폰트 및 입력값 누락을 구현 요구사항으로 간주하지 않음

#### 이미지 선택 및 크롭

##### 목적

- ProfilePage에서 기존 이미지 URL 입력란을 제거
- 일반 프로필 저장과 이미지 등록을 분리
- 기존 URL 데이터는 삭제하지 않음

##### 구현 상세

- 아바타를 클릭하면 파일 선택창을 표시
- 이미지 입력 조건(형식, 용량, 픽셀 수)과 디코딩 가능 여부를 검증
  - 실패 시 아바타 아래에 오류를 표시
- 유효한 이미지 선택 후 크롭 모달을 표시
  - 고정 원형 크롭 가이드
    - 초기 이미지는 중앙에 배치
    - 크롭 영역을 채우는 최소 배율로 표시
  - 이미지 드래그
    - 실제 정사각형 크롭 영역이 원본 범위를 벗어나지 않도록 제한
  - 이미지 확대·축소 슬라이더
    - 확대 시 크롭 영역의 짧은 변은 최소 128 px로 제한
    - 원본의 짧은 변이 128 px 미만이면 추가 확대를 허용하지 않음
- Cancel은 등록하지 않고 모달을 닫음
- Save photo는 EXIF 방향 보정된 원본 기준 정수 크롭 좌표를 확정하고 등록 진행

##### 등록 및 실패 복구

- Presigned URL 발급 → S3 원본 PUT → 이미지 등록 API 순서로 실행
- 등록 진행 중에는 모달을 유지하고 크롭 조작 및 버튼을 비활성화
- 실패 시 크롭 상태를 유지하고 오류를 표시
  - 일시적 실패는 사용자가 Retry를 누를 때 실패 단계부터 재시도
  - 업로드 완료 후 등록 실패는 동일 objectKey와 크롭 좌표를 재사용
- 등록 API가 404를 반환하면 재시도 시 URL 재발급 및 원본 업로드부터 진행
- 422 등 이미지 자체의 문제는 다른 이미지 선택을 유도
- 409는 충돌을 표시
- 등록 성공 시 모달을 닫고 응답의 thumbnailUrl로 등록된 이미지를 즉시 표시
  - 이미지 로딩 실패 시 기본 아바타를 표시하고 등록 성공 상태를 유지
- 새로고침·재접속 후 이미지 조회, 다른 사용자의 이미지 조회 및 기존 이미지 교체는 현재 구현 단계 범위에서 제외
