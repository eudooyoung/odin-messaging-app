# Frontend AGENTS.md

공통 작업 흐름은 [루트 지침](../AGENTS.md)을 따른다. 인증·라우팅·캐시와 REST·WebSocket 계약은 [PLAN.md](../docs/PLAN.md) 및 해당 기능 계획·상세 명세를 기준으로 한다.

## 구조와 상태

- 기능 전용 컴포넌트·hook·schema·query는 해당 `features/` 아래에 둔다. 실제로 공유하는 UI는 `components/`, 공통 HTTP 전송은 `api/`, 라우팅과 접근 제어는 `routes/`에 둔다.
- 공통 `apiFetch`는 HTTP 전송과 인증 복구를 담당한다. endpoint의 상태와 오류는 feature query/mutation에서 해석하고, 컴포넌트는 사용자에게 보여줄 상태를 처리한다.
- 인증은 기존 auth query와 route guard로 관리한다. 인증 전환과 WebSocket 반영에서 기존 query key, pagination 및 캐시 수명 규칙을 지킨다. 취소 가능한 query의 `signal`은 HTTP 요청까지 전달한다.
- 의미 있는 HTML과 접근성을 유지한다. 로딩·빈 결과·오류·취소 중 실제로 가능한 상태와 사용자가 화면에서 벗어날 수 있는 경로를 확인한다. 공유 스타일은 실제 반복이 생길 때 정리한다.

## 시각적 명세

- 상세 명세에서 참조하는 `design/`의 디자인 파일을 화면 구성과 스타일의 기준으로 사용한다. 동작과 정책은 텍스트 명세를 따른다. 불일치하거나 중요한 시각적 결정이 필요한 경우 사용자에게 확인한다.
- OpenPencil 실험 중에는 필요에 따라 `openpencil info`, `tree`, `export`로 `.fig`를 확인하고 실제 브라우저 렌더링 결과와 비교한다. 합의된 디자인 원본을 임의로 변경하지 않는다. 변환·비교 산출물은 Git 추적 대상이 아닌 `artifacts/`에 둔다.

## 테스트와 기능 audit

- Query/mutation 테스트는 endpoint 계약, 의미 있는 오류와 비동기 상태를 검증한다. Component/route 테스트는 사용자가 보는 결과와 접근·이동 흐름을 확인한다. 하위 계층이 이미 검증한 전송 옵션을 반복해서 검증하지 않는다.
- 상태 갱신은 필요한 범위에서 `waitFor`와 `act`로 기다린다. WebSocket stub은 테스트에 필요한 동작과 이벤트만 제공한다. QueryClient를 반복 생성하는 테스트는 fixture로 정리하되 테스트마다 독립된 캐시를 사용한다.
- 독립 audit에서는 route부터 실제 사용자 동작까지 연결되는지, query/mutation과 UI의 상태가 맞는지, REST와 WebSocket의 캐시 갱신 및 인증 전환이 충돌하지 않는지 확인한다.
- 프로필 이미지 등록 실험에서는 Playwright로 브라우저 동작과 시각적 명세의 일치 여부를 해당 단계의 범위에 맞게 검증한다. 모의 API 응답을 사용한 검증과 실제 백엔드·AWS 연동 검증을 구분한다. 정식 E2E 테스트 체계 도입은 실험 평가 후 결정한다.
- 프로필 이미지 등록의 단계별 보고는 작업 범위, 명세 충족 여부(요구사항·판정·판정 근거), 회귀 검증, 사용자 판단 필요 사항, 범위 외 변경 순으로 작성한다. 판정은 충족 / 위반 / 미검증 / 미구현 / 미결정 / 범위 외를 구분한다.
