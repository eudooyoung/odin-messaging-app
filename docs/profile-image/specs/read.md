# 프로필 이미지 조회

## 유스케이스

```mermaid
---
config:
  theme: redux
  layout: dagre
---
usecase-beta

actor User("사용자")
systemBoundary "Leaves"
    Profile("프로필 조회")
    Search("사용자 검색")
    List("대화 목록 조회")
    Chat("대화방 조회")
    Thumbnail("썸네일 조회")
    Detail("상세 이미지 조회")
end

User --> Thumbnail
User --> Detail
Profile ..> : include Thumbnail
Search ..> : include Thumbnail
List ..> : include Thumbnail
Chat ..> : include Thumbnail
Detail ..> : extend Profile

classDef primary fill:#ff0
class Thumbnail,Detail primary
```

## API 계약

### 상세 이미지 조회

`GET /users/{handle}/profile-image/detail`

- **Request**
  - Path Parameters

    | Field  | Type     | Description        |
    | ------ | -------- | ------------------ |
    | handle | `string` | 사용자 고유 handle |

- **Response**
  - Status: `200 OK`
  - Content-Type: `application/json`
  - Body

    | Field     | Type           |
    | --------- | -------------- |
    | detailUrl | `string\|null` |

  - Errors

    | Status                      | Conditions                    |
    | --------------------------- | ----------------------------- |
    | `401 Unauthorized`          | 인증 실패                     |
    | `404 Not Found`             | 요청한 handle의 사용자 미존재 |
    | `500 Internal Server Error` | 서버 내부 처리 실패           |

- **Notes**
  - `detailUrl`: 상세 이미지 CloudFront Signed URL
  - `detailUrl: null when imageKey === null`
  - Signed URL 유효기간: 발급 시점부터 24시간

### 썸네일 이미지 조회 - 기존 API 응답 본문 변경

- **프로필 조회:** `GET /users/{handle}`

  | Field          | Type           |
  | -------------- | -------------- |
  | `thumbnailUrl` | `string\|null` |

- **사용자 검색:** `GET /users`

  | Field             | Type           |
  | ----------------- | -------------- |
  | `[].thumbnailUrl` | `string\|null` |

- **대화 목록 조회:** `GET /conversations`

  | Field                                    | Type           |
  | ---------------------------------------- | -------------- |
  | `conversations[].otherUser.thumbnailUrl` | `string\|null` |

- **단일 대화 조회:** `GET /conversations/{id}`

  | Field                         | Type           |
  | ----------------------------- | -------------- |
  | `participants[].thumbnailUrl` | `string\|null` |

- **Notes**
  - `thumbnailUrl`: 썸네일 CloudFront Signed URL
  - `thumbnailUrl: null when imageKey === null`
  - Signed URL 유효기간: 발급 시점부터 24시간
  - 기존 API 응답에서 `profileImage` 제거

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
    participant DB as DB

    Client->>API: 상세 이미지 조회 요청
    API->>API: 사용자 인증
    API->>DB: 이미지 공통 키 조회
    DB-->>API: 이미지 공통 키 반환
    API->>API: 상세 이미지 CloudFront Signed URL 조회·발급
    API-->>Client: 200 OK
```

- **대안 흐름**

  | 단계 | 조건                |          처리          | 응답 |
  | ---- | ------------------- | :--------------------: | ---- |
  | `4`  | `imageKey === null` | `detailUrl: null` 반환 | 200  |

- **예외 흐름**

  | 단계  | 조건                 | 처리 | 응답 |
  | ----- | -------------------- | :--: | ---- |
  | `2`   | 사용자 인증 실패     |  -   | 401  |
  | `3-4` | handle 사용자 미존재 |  -   | 404  |

### 정책

- **접근 제한**
  - Signed URL은 인증된 사용자에게만 발급
  - 발급된 URL은 인증 세션과 독립적으로 사용 가능
  - URL 공유 및 로그아웃 이후에도 만료 전 접근 가능함을 허용
- **Signed URL 캐싱**
  - 썸네일·상세 이미지에 적용
  - 저장소: 서버 메모리
  - 인터페이스: `Map<S3 객체 키, { 이미지 주소, 만료 기한 }>`
  - 재사용 조건: `남은 유효기간 > 1시간`
  - 캐시 미존재 또는 재사용 조건 불충족 시 신규 발급 및 캐시 갱신
  - 최대 항목 수: `10,000`
  - 제거 전략: Least Recently Used
    - 재사용 및 갱신 시 캐시 사용 순서 갱신
    - 용량 초과 시 가장 오래 사용하지 않은 캐시 제거
- **오류 처리**
  - 예외 발생 시 이후 기본 흐름 중단
  - 예상하지 못한 내부 오류는 500 반환
- **기술 결정**
  - 사용자 인증: JWT
  - DB 조회: Prisma
  - Signed URL 발급: `@aws-sdk/cloudfront-signer`
  - Signed URL 캐싱: JavaScript `Map`
  - LRU: `Map`의 삽입 순서를 활용한 직접 구현

## 프론트엔드

### 워크플로우

- **진입 조건**: [공통 아바타 조작 워크플로우](common.md#워크플로우)에서 상세 이미지 조회 흐름으로 전환

- **기본 흐름(상세 이미지)**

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
    participant CF as CloudFront

    UI-->>User: 상세 이미지 모달 및 로딩 상태 표시
    UI->>API: 이미지 조회 API 요청
    API-->>UI: 이미지 주소 반환
    UI->>CF: 이미지 요청
    CF-->>UI: 이미지 반환
    UI-->>User: 로딩 종료 및 이미지 출력
```

- **대안 흐름**

  | 단계  | 조건                          | 처리                                    |
  | ----- | ----------------------------- | --------------------------------------- |
  | `1-5` | 로딩 중 모달 닫기             | 조회 과정 종료 및 기존 화면 유지        |
  | `3`   | 이미지 주소 `null` 반환       | 로딩 종료 및 모달 내부 기본 이미지 출력 |
  | `2-5` | 오류 표시 후 재시도 버튼 클릭 | 로딩 상태 표시 및 `2`부터 재실행        |

- **예외 흐름**

  | 단계  | 조건                                       | 처리                                                  |
  | ----- | ------------------------------------------ | ----------------------------------------------------- |
  | `2-3` | 최초 401 응답 수신                         | 공통 인증 처리(토큰 갱신, 성공 시 원 요청 1회 재시도) |
  | `2-3` | 인증 세션 종료                             | 조회 과정 종료 및 모달 닫기                           |
  | `2-3` | 인증 세션이 유지된 상태에서 최종 요청 실패 | 로딩 종료 및 모달 내부 오류 메시지·재시도 버튼 표시   |
  | `4-5` | 이미지 로딩 실패                           | 로딩 종료 및 모달 내부 오류 메시지·재시도 버튼 표시   |

### 정책

- **썸네일 이미지 표시**
  - 표시 범위: 본인·타인 프로필, 사용자 검색 결과, 대화 목록, 대화방 상대방 메시지 영역
  - 대화방 헤더에서는 썸네일 미표시
  - 상대방의 연속 메시지 그룹마다 썸네일 한 번 표시
  - 기존 아바타 크기·형태 유지
  - 이미지 로딩 중 스켈레톤 UI 표시
  - 이미지 미등록 또는 로딩 실패 시 기본 아바타 표시
- **상세 이미지 표시**
  - 본인·타인 프로필 화면에서만 상세 이미지 조회 지원
  - 이미지 비율 유지
  - 모달 내부 가용 영역을 초과하는 경우에만 축소(원본보다 확대하지 않음)
  - 별도의 확대·축소 기능 미지원(브라우저 기본 동작에 위임)
- **조회 진행 상태**
  - 상세 이미지 로딩 중 모달 내부에 회전 스피너 표시
  - 로딩 중 모달을 닫으면 진행 중인 요청 취소 및 이후 수신한 응답 무시
- **캐시 관리**
  - `thumbnailUrl`은 기존 API 응답 캐시에 포함
  - Signed URL 갱신은 기존 API 재조회에 위임
  - Signed URL은 영구 저장하지 않음
  - 상세 이미지 조회 시마다 API 요청하고 `detailUrl`은 해당 모달의 조회 상태에서만 관리
  - 모달을 닫으면 상세 이미지 조회 상태 폐기
  - 이미지 데이터는 HTTP 캐시 정책에 따른 브라우저 기본 캐싱 허용(별도 이미지 캐시 미구현)
- **실패 복구 및 재요청**
  - 상세 이미지 조회 타임아웃: 인증 갱신 및 이미지 로딩 포함 총 60초
  - 타임아웃은 조회 실패와 동일하게 처리
  - 종료된 조회의 이후 응답 및 이미지 로딩 이벤트 무시
  - 상세 이미지 조회 자동 재시도 미지원(공통 인증 갱신에 따른 재시도 제외)
- **기술 결정**
  - 썸네일 URL 캐싱: TanStack Query

### 시각 명세

[profile.fig](../design/profile.fig)

- `Profile`
  - `Profile · Default`
  - `Profile · Uploaded`
  - `Profile · Other user`
  - `Profile · Photo viewer (*)`
- `Search`
  - `Search · User results`
  - `Search · Recent searches`
- `Conversations`
  - `Conversations · List`
  - `Conversations · Room`
- `Components`
  - `Avatar thumbnails · States`
