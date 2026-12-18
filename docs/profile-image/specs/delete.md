# 프로필 이미지 삭제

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
  Delete("프로필 이미지 삭제")
end

User --> Delete

classDef primary fill:#ff0
class Delete primary
```

## API 계약

`DELETE /users/me/profile-image`

- **Response**
  - Status: `204 No Content`
  - Errors

    | Status                      | Conditions          |
    | --------------------------- | ------------------- |
    | `401 Unauthorized`          | 인증 실패           |
    | `500 Internal Server Error` | 서버 내부 처리 실패 |

- **Notes**
  - `204 No Content even when imageKey === null`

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
    participant S3 as S3

    Client->>API: 이미지 삭제 요청
    API->>API: 사용자 인증
    API->>DB: 이미지 공통 키 초기화(null)
    DB-->>API: 초기화 결과
    API->>S3: 상세·썸네일 이미지 객체 삭제
    S3-->>API: 삭제 결과
    API-->>Client: 204 No Content
```

- **대안 흐름**

  | 단계 | 조건                     | 처리              | 응답 |
  | ---- | ------------------------ | ----------------- | :--: |
  | `4`  | 기존 `imageKey === null` | S3 객체 삭제 생략 | 204  |

- **예외 흐름**

  | 단계  | 조건                       | 처리 | 응답 |
  | ----- | -------------------------- | :--: | ---- |
  | `2`   | 인증 실패                  |  -   | 401  |
  | `3-4` | 초기화 실패 또는 결과 불명 |  -   | 500  |

### 정책

- **접근 제한**
  - 인증된 사용자가 자신의 프로필 이미지만 삭제할 수 있음
- **삭제 일관성**
  - DB 초기화 성공을 삭제 완료 시점으로 간주
  - DB 초기화 성공이 확인된 경우에만 기존 객체 삭제 시도
- **멱등성**
  - 이미지 미등록 상태에서 삭제 요청 수신 시 성공 처리
- **동시성**
  - 동시 실행 허용
  - 마지막 DB 변경 성공 결과를 최종 상태로 인정
  - 기존 이미지 공통 키 조회와 DB 초기화의 원자성 보장
    - 공통 키 조회와 DB 초기화를 한 트랜잭션으로 처리
    - 공통 키 조회에 `Pessimistic Write Lock` 적용
  - 동시 요청으로 인한 이전 Signed URL 캐시 재생성 허용
- **객체 관리**
  - 삭제 대상은 DB 초기화 직전의 공통 키에 해당하는 상세·썸네일 이미지 객체로 제한
  - 미참조 객체의 잔존 허용
- **캐싱**
  - DB 초기화 성공 시 기존 상세·썸네일 Signed URL 캐시 삭제
  - 기존 객체의 CDN 캐시는 자연 만료 처리
- **오류 처리**
  - 예외 발생 시 이후 기본 흐름 중단
  - 예상하지 못한 내부 오류는 500 반환
  - 삭제 완료 이후 발생한 오류는 삭제 상태에 영향을 주지 않음
  - S3 객체 삭제 실패는 예외로 다루지 않음
- **기술 결정**
  - 사용자 인증: JWT
  - DB 갱신: Prisma
  - S3 객체 삭제: AWS SDK

## 프론트엔드

### 워크플로우

- **진입 조건**: [공통 아바타 조작 워크플로우](common.md#워크플로우)에서 프로필 이미지 삭제 흐름으로 전환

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

    UI-->>User: 삭제 확인 모달 표시
    User->>UI: 확인 선택
    UI->>API: 삭제 요청
    API-->>UI: 삭제 완료 응답
    UI->>UI: 삭제 확인 모달 닫기
    UI-->>User: 기본 프로필 이미지 표시
```

- **대안 흐름**

  | 단계 | 조건                     | 처리           |
  | ---- | ------------------------ | -------------- |
  | `1`  | 취소 선택 또는 모달 닫음 | 기존 화면 복귀 |

- **예외 흐름**

  | 단계  | 조건                                                     | 처리                                                                                      |
  | ----- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
  | `3-4` | 최초 401 응답 수신                                       | 공통 인증 처리(토큰 갱신, 성공 시 원 요청 1회 재시도)                                     |
  | `3-4` | 인증 세션 종료                                           | 삭제 과정 종료 및 모달 닫기                                                               |
  | `3-4` | 인증 세션이 유지된 상태에서 최종 요청 실패 또는 타임아웃 | 진행 상태 해제, 오류 표시, 모달 및 기존 썸네일 URL 캐시 유지(별도 재조회 없음), 사용자 재요청 허용 |

### 정책

- **삭제 진행 상태**
  - 삭제·취소 버튼 및 모달 닫기 비활성화
  - 삭제 버튼에 회전 스피너와 `Deleting...` 표시
  - 삭제 중 사용자 취소 불가
- **실패 복구 및 재요청**
  - 타임아웃은 인증 갱신 및 재시도 포함 총 60초
  - 최종 요청 실패 또는 타임아웃 발생 시 진행 상태 해제 및 오류 표시
  - 사용자 재요청 허용
  - 자동 재시도 미지원(공통 인증 갱신에 따른 재시도 제외)
- **삭제 결과 반영**
  - 삭제 성공 시 모달 닫기
  - 사용자 정보 캐시의 `thumbnailUrl`을 `null`로 갱신
  - 동시 요청에 따른 화면과 DB 상태의 일시적 불일치 허용
- **기술 결정**
  - 사용자 정보 캐시 갱신: TanStack Query

### 시각 명세

[profile.fig](../design/profile.fig)

- `Profile`
  - `Profile · Remove photo (Confirm)`
  - `Profile · Removing photo`
  - `Profile · Remove photo (Error)`
  - `Profile · Default`
