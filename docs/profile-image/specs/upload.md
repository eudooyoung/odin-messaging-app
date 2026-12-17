# 프로필 이미지 등록·교체

## 유스케이스

```mermaid
---
config:
  theme: redux
  layout: dagre
---
usecase-beta
direction LR

actor User("사용자")
systemBoundary "Leaves"
    Upload("프로필 이미지 등록·교체")
    Select("이미지 선택")
    Crop("크롭 영역 조정")
    Display("등록된 이미지 표시")
end

User --> Upload
Upload ..> : include Crop
Upload ..> : include Display
Upload ..> : include Select

classDef primary fill:#ff0
class Upload primary
```

## API 계약

`PUT /users/me/profile-image`

- **Request**
  - Content-Type: `multipart/form-data`
  - Body

    | Field    | Type      | Required | Constraints                                                                                                                               |
    | -------- | --------- | :------: | ----------------------------------------------------------------------------------------------------------------------------------------- |
    | image    | `binary`  |    Y     | <ul><li>형식: JPEG, PNG, WebP</li><li>애니메이션 미지원</li><li>용량: `≤ 5 MiB`</li><li>픽셀 수: `width * height <= 25_000_000`</li></ul> |
    | cropX    | `integer` |    Y     | `>= 0`                                                                                                                                    |
    | cropY    | `integer` |    Y     | `>= 0`                                                                                                                                    |
    | cropSize | `integer` |    Y     | `>= 1`                                                                                                                                    |

- **Response**
  - Status
    - 최초 등록: `201 Created`
    - 교체: `200 OK`
  - Content-Type: `application/json`
  - Body

    | Field        | Type     | Description                  |
    | ------------ | -------- | ---------------------------- |
    | thumbnailUrl | `string` | 썸네일 CloudFront Signed URL |

  - Errors

    | Status                      | Conditions                                           |
    | --------------------------- | ---------------------------------------------------- |
    | `400 Bad Request`           | 요청 형식·데이터·이미지 검증 실패(픽셀 수 초과 포함) |
    | `401 Unauthorized`          | 인증 실패                                            |
    | `413 Content Too Large`     | 이미지 파일 용량 초과                                |
    | `500 Internal Server Error` | 서버 내부 처리 실패                                  |

- **Notes**
  - 이미지 파일 용량 제한은 바이트 단위이며 multipart 부가 데이터는 제외
  - 크롭 좌표 필드는 10진 정수 문자열로 전송
  - 각 필드는 한 번만 전송
  - 크롭 좌표는 EXIF 방향 보정된 원본 이미지 기준의 픽셀 단위 정수
  - 크롭 영역은 이미지 범위 이내여야 함
  - `thumbnailUrl` 유효기간: 발급 시점부터 24시간

## 백엔드

### 워크플로우

- **기본 흐름**

```mermaid
---
config:
  theme: redux
---
sequenceDiagram
    autonumber
    participant Client as 클라이언트
    participant API as 백엔드
    participant S3 as S3
    participant DB as DB

    Client->>API: 이미지 등록·교체 요청
    API->>API: 사용자 인증
    API->>API: multipart 요청 파싱
    API->>API: 요청 데이터 검증
    API->>API: 이미지 검증·가공
    API->>S3: 썸네일·상세 이미지 저장
    S3-->>API: 저장 결과
    API->>DB: 이미지 공통 키 갱신
    DB-->>API: 갱신 결과
    API->>API: 썸네일 CloudFront Signed URL 발급
    API-->>Client: 최초 등록 201 Created / 교체 200 OK
```

- **대안 흐름**

  | 단계 | 조건                             | 처리                |
  | ---- | -------------------------------- | ------------------- |
  | `9`  | 갱신 성공 `&&` 기존 공통 키 존재 | 기존 객체 삭제 시도 |

- **예외 흐름**

  | 단계  | 조건                  |             처리              | 응답 |
  | ----- | --------------------- | :---------------------------: | ---- |
  | `2`   | 인증 실패             |               -               | 401  |
  | `3`   | 요청 형식 오류        |               -               | 400  |
  | `3`   | 이미지 파일 용량 초과 |               -               | 413  |
  | `4`   | 요청 데이터 검증 실패 |               -               | 400  |
  | `5`   | 이미지 내용 검증 실패 |               -               | 400  |
  | `6-7` | 저장 성공 확인 실패   | 해당 요청 객체 보상 삭제 시도 | 500  |
  | `8-9` | 갱신 실패 확정        | 해당 요청 객체 보상 삭제 시도 | 500  |
  | `8-9` | 갱신 결과 불명        |           객체 유지           | 500  |

### 정책

- **접근 제한**
  - 인증된 사용자가 자신의 프로필 이미지만 등록할 수 있음
- **입력 검증**
  - 실제 바이너리 형식 검증
  - 다중 프레임 APNG 및 애니메이션 WebP 검증(단일 프레임 APNG는 허용)
  - 전체 이미지 디코딩 전에 픽셀 수 제한 적용
- **이미지 가공**
  - 썸네일 크기: `128 × 128 px`
  - 썸네일 크롭: EXIF 방향 보정(회전 및 반전) 후 크롭 적용
  - 상세 이미지: 원본 비율을 유지하며 긴 변을 최대 2048px로 제한(원본보다 확대하지 않음)
  - 출력 형식: WebP
  - 메타데이터: EXIF 방향 보정 후 불필요한 메타데이터 제거
- **등록 일관성**
  - 두 이미지 모두 저장 성공이 확인된 경우에만 DB 갱신
  - DB 갱신 성공을 등록 완료 시점으로 간주
  - 응답 상태 코드 결정(DB 갱신 직전 기준): `imageKey === null ? 201 : 200`
- **멱등성**
  - 보장 범위 제외
- **동시성**
  - 동시 실행 허용
  - 마지막 DB 갱신 성공 결과를 최종 상태로 인정
  - 이미지 교체가 포함된 동시 요청 상황에서 발생하는 이전 Signed URL 캐시의 재생성 허용
- **객체 관리**
  - 요청별 S3 객체 키 격리
  - 보상 삭제는 해당 요청의 객체로 제한
  - 미참조 객체의 잔존 허용
  - 원본 이미지는 저장하지 않음
- **캐싱**
  - 이미지 등록·교체 시 썸네일 Signed URL 캐시 저장([조회 명세의 백엔드 정책](read.md#정책) 참조)
  - 이미지 교체 시 기존 상세·썸네일 Signed URL 캐시 삭제
  - 기존 객체의 CDN 캐시는 자연 만료 처리
- **오류 처리**
  - 예외 발생 시 이후 기본 흐름 중단
  - 예상하지 못한 내부 오류는 500 반환
  - 등록 완료 이후 발생한 오류는 등록 상태에 영향을 주지 않음
  - 교체로 인한 기존 객체 삭제 실패는 예외로 다루지 않음
- **기술 결정**
  - 사용자 인증: JWT
  - multipart 요청 파싱: Multer
  - 요청 데이터 검증: Zod
  - 애니메이션 검증: is-animated
  - 이미지 검증·가공: Sharp(픽셀 수 제한은 limitInputPixels 사용)
  - S3 객체 저장·삭제: AWS SDK
  - DB 갱신: Prisma
  - Signed URL 발급: `@aws-sdk/cloudfront-signer`

## 프론트엔드

### 시각 명세

[profile.fig](../design/profile.fig)

- `Profile`
  - `Profile · Default`
  - `Profile · Crop photo`
  - `Profile · Uploading (*)`
  - `Profile · Processing`
  - `Profile · Upload error`
  - `Profile · Uploaded`

### 워크플로우

- **진입 조건**: [공통 아바타 조작 워크플로우](common.md#워크플로우)에서 이미지 등록·교체 흐름으로 전환

- **기본 흐름**

```mermaid
---
config:
  theme: redux
---
sequenceDiagram
    autonumber
    actor User as 사용자
    participant UI as 프론트엔드
    participant API as 백엔드

    UI-->>User: 이미지 선택창 표시
    User->>UI: 이미지 선택
    UI->>UI: 이미지 사전 검증
    UI-->>User: 크롭 모달 표시
    User->>UI: 등록 버튼 클릭
    UI->>UI: 크롭 좌표 확정
    UI->>UI: 등록 진행 상태 전환
    UI->>API: 이미지 등록 API 요청
    API-->>UI: 성공 응답
    UI-->>User: 크롭 모달 닫기
    UI-->>User: 프로필 이미지 갱신
```

- **대안 흐름**

  | 단계 | 조건                            | 처리                             |
  | ---- | ------------------------------- | -------------------------------- |
  | `1`  | 이미지 선택 취소 이벤트 수신    | 기존 화면 유지                   |
  | `4`  | 크롭 영역 조정 이벤트 수신      | 크롭 영역 갱신(반복 가능)        |
  | `4`  | 크롭 취소 버튼 클릭 이벤트 수신 | 크롭 모달 닫기 및 기존 화면 유지 |

- **예외 흐름**

  | 단계  | 조건                                                     | 처리                                                           |
  | ----- | -------------------------------------------------------- | -------------------------------------------------------------- |
  | `3`   | 이미지 사전 검증 실패                                    | 오류 표시 및 기존 화면 유지                                    |
  | `8-9` | 최초 401 응답 수신                                       | 공통 인증 처리(토큰 갱신, 성공 시 원 요청 1회 재시도)          |
  | `8-9` | 인증 세션 종료                                           | 등록 과정 종료, 크롭 모달 닫기 및 선택한 이미지·크롭 상태 폐기 |
  | `8-9` | 인증 세션이 유지된 상태에서 최종 요청 실패 또는 타임아웃 | 등록 진행 상태 해제, 오류 표시, 크롭 상태 유지 및 재요청 허용  |
  | `11`  | 이미지 로딩 실패                                         | 기본 아바타 표시 및 등록 성공 상태 유지                        |

### 정책

- **이미지 사전 검증**
  - API 계약의 Image Constraints를 동일하게 적용
  - 파일 형식은 MIME type으로 사전 확인하고 실제 바이너리 형식 검증은 백엔드에 위임
  - 이미지 디코딩 가능 여부 검증
  - 검증 실패 시 구체적인 오류 원인을 사용자에게 표시
- **크롭 조작**
  - 고정 원형 크롭 가이드 사용
  - 초기 이미지는 중앙에 배치하고 크롭 영역을 채우는 최소 배율 적용
  - 원본 이미지 범위 내 드래그 및 확대·축소 허용
  - 최소 크롭 크기(px): `minCropSize = Math.min(width, height, 128)`
  - 최소 크롭 크기 제한은 UI 조작에만 적용
- **크롭 좌표 변환**
  - 크롭 크기와 좌상단 좌표를 정수로 반올림(단위: px)
  - 반올림된 크롭 크기를 기준으로 원본 이미지의 경계를 벗어나지 않도록 좌표 보정
    - `0 <= cropX <= width - cropSize`
    - `0 <= cropY <= height - cropSize`

- **등록 진행 상태**
  - 등록 진행 중 크롭 모달 유지 및 크롭 조작·버튼 비활성화
  - 등록 중 사용자 취소 불가
  - 진행률 계산 가능 시 `progress = loaded / total`(요청 본문 전송 바이트 / 전체 바이트)
  - 업로드 중 등록 버튼에 원형 진행률 표시기와 `Uploading...` 표시(숫자 백분율 미표시)
  - 진행률 계산 불가 시 회전 스피너와 `Uploading...` 표시
  - 업로드 완료 이벤트 수신 후 서버 응답 수신 전까지 회전 스피너와 `Uploading...` 표시
  - 등록 완료 조건: `200` 또는 `201`
- **실패 복구 및 재요청**
  - 타임아웃은 인증 갱신 및 재시도 포함 총 60초
  - 인증 갱신 중 타임아웃 발생 시 등록 과정 종료
  - 인증 세션 종료 시 선택한 이미지·크롭 상태 폐기
  - 인증 세션이 유지된 상태에서 최종 실패 또는 타임아웃 발생 시 오류 표시, 선택한 이미지 및 크롭 상태 유지, 사용자 조작 재활성화
  - 사용자 재요청 시 전체 이미지 등록 API 요청 재실행
  - 자동 재시도 미지원(공통 인증 갱신에 따른 재시도 제외)
- **등록 결과 반영**
  - 등록 성공 시 크롭 모달 닫기
  - 응답의 `thumbnailUrl`을 이용해 사용자 정보 캐시 직접 갱신
  - 동시 요청에 따른 화면과 DB 상태의 일시적 불일치 허용
  - 이미지 로딩 실패 시 기본 아바타 표시
- **기술 결정**
  - 파일 형식·용량 확인: File API
  - 애니메이션 검증: is-animated
  - 이미지 디코딩·픽셀 수 확인: createImageBitmap
  - 크롭 UI·좌표 계산: Canvas API를 이용한 직접 구현
  - 이미지 등록 요청·업로드 진행률 측정: XMLHttpRequest
  - 공통 인증 처리: 기존 apiFetch의 인증 복구 로직을 전송 방식과 분리하여 Fetch와 XMLHttpRequest에서 공유(토큰 갱신 요청은 Fetch 유지, 동시 갱신 방지 및 원 요청 1회 재시도 유지)
  - 사용자 정보 캐시 갱신: TanStack Query의 setQueryData
