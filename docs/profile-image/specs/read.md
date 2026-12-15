# 프로필 이미지 조회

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
    | Field | Type |
    | --------- | -------------- |
    | detailUrl | `string\|null` |

  - Errors

    | Status                      | Conditions                    |
    | --------------------------- | ----------------------------- |
    | `401 Unauthorized`          | 인증 실패                     |
    | `404 Not Found`             | 요청한 handle의 사용자 미존재 |
    | `500 Internal Server Error` | 서버 내부 처리 실패           |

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

- **대화방 조회:** `GET /conversations/{id}`

  | Field                         | Type           |
  | ----------------------------- | -------------- |
  | `participants[].thumbnailUrl` | `string\|null` |

### Notes

- `detailUrl`: 상세 이미지 CloudFront Signed URL
- `thumbnailUrl`: 썸네일 CloudFront Signed URL
- 이미지 미등록 시 `null`
- URL 유효기간: 발급 시점부터 24시간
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
  - 인증된 사용자만 조회 가능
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

- 시각적 명세:

### 워크플로우

- **기본 흐름**

- **대안 흐름**

  | 단계 | 조건 | 처리 |
  | ---- | ---- | ---- |
  |      |      |      |

- **예외 흐름**

  | 단계 | 조건 | 처리 |
  | ---- | ---- | ---- |
  |      |      |      |

### 정책

- **기술 결정**
