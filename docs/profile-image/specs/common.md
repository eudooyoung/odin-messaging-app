# 프로필 이미지 공통

## 유스케이스

```mermaid
---
config:
  theme: redux
  layout: dagre
---
usecase-beta

actor Owner("사용자 본인")
actor Visitor("다른 사용자")
systemBoundary "Leaves"
    Menu("프로필 이미지 메뉴 열기")
    Upload("프로필 이미지 등록·교체")
    Detail("상세 이미지 조회")
    Delete("프로필 이미지 삭제")
end

Owner --> Menu
Visitor --> Detail
Upload ..> : extend Menu
Detail ..> : extend Menu
Delete ..> : extend Menu

classDef primary fill:#ff0
class Upload, Detail, Delete primary
```

## 프론트엔드

### 워크플로우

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

    User->>UI: 아바타 클릭
    UI-->>User: 메뉴 표시
    User->>UI: 등록·상세 보기·삭제 중 선택
    UI-->>User: 메뉴 닫기
    UI->>UI: 선택한 기능의 워크플로우로 전환
```

- **대안 흐름**

  | 단계 | 조건                     | 처리                                       |
  | ---- | ------------------------ | ------------------------------------------ |
  | `1`  | 타인의 아바타 클릭       | 메뉴 표시 생략, 상세 이미지 조회 흐름 전환 |
  | `2`  | 기능 선택 없이 메뉴 닫기 | 기존 화면 유지                             |

### 정책

- **메뉴 구성**
  - 프로필 이미지 미존재
    - 이미지 등록
  - 프로필 이미지 존재
    - 이미지 교체
    - 상세 이미지 보기
    - 이미지 삭제

### 시각 명세

[profile.fig](../design/profile.fig)

- `Profile`
  - `Profile · Avatar menu (*)`
