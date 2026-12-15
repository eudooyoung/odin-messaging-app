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
    | Field | Type | Description |
    | ------ | ------ | ---------------- |
    | handle | `string` | 사용자 고유 handle |

- **Response**
  - Status: 200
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

### 썸네일 이미지 조회 - 기존 API 응답 본문 변경

- **프로필 조회:** `GET /users/{handle}`
  | Field | Type |
  | --- | --- |
  | `thumbnailUrl` | `string\|null` |

- **사용자 검색:** `GET /users`
  | Field | Type |
  | --- | --- |
  | `[].thumbnailUrl` | `string\|null` |

- **대화 목록 조회:** `GET /conversations`
  | Field | Type |
  | --- | --- |
  | `conversations[].otherUser.thumbnailUrl` | `string\|null` |

- **대화방 조회:** `GET /conversations/{id}`
  | Field | Type |
  | --- | --- |
  | `participants[].thumbnailUrl` | `string\|null` |

### Notes

- `detailUrl`: 상세 이미지 CloudFront Signed URL
- `thumbnailUrl`: 썸네일 CloudFront Signed URL
- 이미지 미등록 시 `null`
- URL 유효기간: 24시간
- 기존 API 응답에서 `profileImage` 제거

## 백엔드

### 워크플로우

- **기본 흐름**

- **대안 흐름**

  | 단계 | 조건 | 처리 | 응답 |
  | ---- | ---- | ---- | ---- |
  |      |      |      |      |

- **예외 흐름**

  | 단계 | 조건 | 처리 | 응답 |
  | ---- | ---- | ---- | ---- |
  |      |      |      |      |

### 정책

- **기술적 결정**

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

- **기술적 결정**
