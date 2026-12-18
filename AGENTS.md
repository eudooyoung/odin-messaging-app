# AGENTS.md

사용자는 시스템에 대한 의도를 관리한다. AI는 그 의도를 구현하는 데 필요한 프로젝트 지식을 관리한다.

## 작업 범위와 판단

- 작업 범위를 frontend, backend 또는 둘 모두로 좁힌다. 루트 지침과 관련 하위 지침을 함께 읽고, 작업에 필요한 명세와 상태 문서만 연다.
- 사용자의 명시적 지시, 관련 하위 지침, 루트 지침, 기존 코드 관례 순으로 작업한다. 합의된 요구사항과 설계 결정은 유지하며, 현재 PLAN·SPEC의 계약과 기존 구현 또는 HANDOFF의 기록이 다를 경우 PLAN·SPEC을 구현 목표로 삼고 차이를 보고한다.
- 제품 요구사항, 외부 API·이벤트 계약, 데이터 모델, 아키텍처의 주요 결정을 새로 내려야 하면 선택지와 영향을 설명하고 사용자에게 판단을 요청한다. 합의가 끝난 범위의 구현·테스트·문서 정리는 자율적으로 진행한다.
- 기존 구조와 로직을 재사용한다. 사용자가 위임한 작업 단계에 한정하고, 후속 단계의 구현을 선행하지 않는다. 기능 변경과 무관한 리팩토링·추상화·의존성 추가를 피한다.

## 개발과 검증

- 기능 개발과 버그 수정은 TDD로 진행한다. 관련 구현과 테스트를 확인한 뒤 테스트 작성 → RED 확인 → 최소 구현 → GREEN 확인 → 관련 회귀 검증까지 자율적으로 진행한다. 조사·리뷰·테스트 작성만 요청된 작업은 해당 범위에 한정한다.
- 의존성 정리는 현재 명세와 실제 사용 여부를 기준으로 한다. 기존 구현이 사용하는 의존성은 해당 구현의 제거·전환 시점까지 유지하고, 준비 단계에서는 기존 테스트·빌드로 회귀를 검증한다.
- 양쪽에 걸친 기능은 API·이벤트 계약을 먼저 확인하고, 백엔드 동작을 검증한 뒤 프론트엔드를 연결한다.
- 테스트는 관찰 가능한 결과와 계약에 집중한다. 각 사례의 목적을 명확히 하고 기존 fixture와 작은 helper를 재사용한다. 반복 사례에는 매개변수화 테스트를 사용한다. 호출 순서·횟수는 경쟁, 재시도, 취소처럼 그 자체가 계약일 때 검증한다.
- 기존 개발·테스트 환경과 검사 설정을 우선 사용한다. 기존 환경으로 수행할 수 없는 검증에만 임시 환경을 사용하며, 필요성과 검증 범위를 명확히 한다. 실패를 감추기 위한 임시 설정은 만들지 않는다. 관련 검증부터 실행하고 변경의 영향에 따라 전체 회귀 범위를 정한다. 환경 변경이 필요한 작업은 기존 로컬 환경에 적용한다.
- 작업 완료 전 기존 개발 환경의 정상 동작을 확인한다. 작업 중 생성한 임시 자원과 직접 실행한 프로세스를 정리하고, 사용자가 기존에 실행 중인 프로세스나 사용 중인 자원은 임의로 종료·삭제하지 않는다. 정리하지 못한 항목은 보고한다.
- 단계별 구현 보고는 작업 범위, 명세 충족 여부(요구사항·판정·판정 근거), 회귀 검증, 사용자 판단 필요 사항, 범위 외 변경 순으로 간결하게 작성한다. 현재 작업 단계의 명세만 평가하고 해당 사항이 없는 항목은 생략한다.
- 판정은 충족 / 위반 / 미검증 / 미구현 / 미결정 / 범위 외를 구분한다. 검증 시나리오, 결과, 검증 한계와 추가로 내린 결정을 명확히 기록한다.

## 독립 검증(Audit)

- 큰 기능의 구현이 끝나면 다음 기능으로 넘어가기 전에 독립 audit를 한다. 목적은 가능한 모든 결함을 발견하는 것이 아니라, 현재 기능의 완료 여부를 판단하는 것이다.
- 다음 순서로 검토한다.
  1. 기능 완결성: 실제 개발 환경에서 사용자 흐름의 정상 동작
  2. 명세 충족: 요구사항·계약·정책 충족 여부
  3. 핵심 위험: 보안·데이터 유실·무결성
  4. 코드 품질: 복잡성·가독성·유지보수성
  5. 테스트 품질: 주요 동작과 위험에 대한 검증의 적절성
- 기존 검증 결과를 활용하되 구현 보고서와 테스트 통과 여부에만 의존하지 않는다. 구체적인 필요성이 있는 경우에만 추가 검증한다.
- 명세 위반 여부와 수정 우선순위를 구분한다. 실제 발생 조건·가능성, 사용자 영향, 악용 가능성, 수정 비용, 파급 효과, 작업 범위를 고려한다.
- 발견 사항은 다음과 같이 분류한다.
  - **Blocker**: 완료 전 수정 필요
  - **Improvement**: 개선 가치가 있으나 완료를 차단하지 않음
  - **Observation**: 인지할 사항이나 현재 수정할 실익이 부족함
- 실제 재현, 모의 검증, 이론적 가능성을 구분한다. 발생 빈도를 확인하지 못했으면 추정임을 명시한다.
- Blocker를 해결하고 수정된 부분과 영향 범위만 재검증한다. 이월 사항은 로컬 HANDOFF에 기록한다.
- 최종 완료 가능 여부와 판단 근거를 보고한다.

## Git 관리

- AI는 기능 단위 audit를 통과한 뒤 별도 승인 없이 로컬 커밋을 만든다. 독립적인 문서 정비와 리팩토링은 검증을 마친 뒤 커밋한다.
- 커밋 전 변경 내용을 확인하고 작업 범위와 무관한 변경이나 민감 정보는 제외한다. 변경 목적에 따라 커밋을 분리한다. 커밋 메시지는 기본적으로 `type(scope): description` 형식을 따른다. 작업 보고에 커밋 결과를 포함한다.
- 브랜치 생성·전환·삭제, push·pull·merge, rebase·reset 등 이력 변경은 사용자가 관리한다. AI는 이 작업을 임의로 수행하지 않는다.

## 문서 관리

| 문서 | 역할과 갱신 기준 |
| --- | --- |
| [PLAN.md](docs/PLAN.md) | 제품 의도, 공통 요구사항, 주요 설계·계약, 장기 로드맵의 기준이다. 사용자가 직접 관리한다. |
| [profile-image/PLAN.md](docs/profile-image/PLAN.md) | S3 프로필 이미지 기능의 목표, 요구사항, 개괄 설계와 작업 단계를 다룬다. 사용자가 직접 관리한다. |
| [profile-image/specs/upload.md](docs/profile-image/specs/upload.md) | 프로필 이미지 등록의 API 계약, 세부 정책과 미결 사항을 다룬다. 조회·교체·삭제의 상세 명세는 같은 specs 디렉터리에 기능별로 관리한다. 구현에 필요한 계약을 사용자와 합의하여 구체화한다. |
| `docs/HANDOFF.md` (로컬, Git 추적 제외) | 현재 작업의 단기 문맥, 다음 시작점, 유효한 검증 한계와 이월 사항을 관리한다. 확정된 명세나 완료 작업의 상세 이력을 중복 기록하지 않는다. |
| [INFRA.md](docs/INFRA.md) | AI가 관리하는 실제 운영 구성과 환경별 운영 절차다. 설정이나 확인 상태가 바뀌면 갱신한다. |
| [README.md](README.md) | AI가 관리하는 프로젝트 소개, 아키텍처 개요, 로컬 실행 가이드와 문서 입구다. 독자가 따라야 할 절차나 문서의 위치가 바뀌면 갱신한다. |
| 루트·하위 AGENTS.md | AI 작업 지침이다. 공통 규칙은 루트에, 영역별 구현·테스트 규칙은 하위에 둔다. 작업 방식이 바뀌면 관련 지침의 중복과 충돌을 함께 정리한다. |

- PLAN 계열 문서는 사용자가 직접 관리한다. AI는 해당 작업을 완료하고 검증한 뒤 해당 작업의 체크박스만 갱신한다. 그 외 내용은 사용자가 명시적으로 수정을 요청하지 않는 한 변경하지 않는다. 후속 작업에 필요한 단기 문맥과 검증 한계는 로컬 HANDOFF에 기록한다.
- 하나의 사실은 담당 문서에서 관리하고 다른 문서에서는 링크로 연결한다. 기능별 상세 계약은 별도 SPEC 문서가 있으면 그곳에서 관리하고, 없으면 해당 계획 문서에서 관리한다. 코드에서 바로 확인할 수 있는 파일 목록, 의존성, 세부 흐름과 테스트 절차는 필요한 설명만 남긴다.
- AI는 운영·상태·안내·작업 지침을 자율적으로 작성하고 갱신·통합·정리한다. 오래된 내용을 교체하고 역할이 겹치는 문서는 통합한다. 합의된 정책을 발견하면 기준 문서로 옮길 수 있으며 의미를 바꾸는 결정은 사용자에게 맡긴다.

Graft 인덱스는 AI가 로컬 캐시로 관리하고, 호출 관계가 부족하면 필요한 분석을 보강한다. 자동 학습과 세션 공유 기능은 사용하지 않는다.

<!-- graft:start -->

## Graft — repo context graph

This repo is indexed in `.trail/cache/`: small linked markdown nodes that explain each
system and carry exact file:line spans, kept in sync with the code through git.

For ANY task here — understanding how something works, finding where code lives,
or scoping a change — get context from the graph before grepping or opening
source files. Re-ask freely (it's cheap) and reuse literal identifiers you
already have (symbol, error string, file name) as the query. New to this repo?
Run `graft map` first — a token-budgeted orientation (dir clusters, hubs,
hotspots), no LLM, no key.

- Run `graft ask "<your question>" --source` → ranked nodes with the relevant
  code spans inlined (each hit's ≤8-line crux by default; `--full` for whole
  definitions when the crux isn't enough). Match the tool to the task shape:
  for understanding or editing, the top node IS the answer — cite its
  `covers:` file:line spans and edit straight from `--source`. For
  exhaustive tasks ("every occurrence / every caller of this pattern"), ranked
  results are top-N, not complete — run `graft grep "<literal>"` instead
  (exhaustive over indexed files, grouped by enclosing symbol), falling back
  to raw `grep -rn` only for unindexed files.
- `graft skeleton <file>` → every definition's signature + span, ~10× cheaper
  than reading the file; use it to skim an API surface.
- `graft callers <symbol>` gives precomputed, exact edges — who calls this.
  Add `--direction out` for what it calls, or `--depth N` to walk
  transitively for the full blast radius. For structural questions, skip
  ranking and use this directly.
- Or browse: `.trail/cache/INDEX.md` lists every node; follow the links.
- Monorepos and folders of multiple repos rank fairly across sub-projects —
  hits carry `[scope/]` labels naming which one they're from. Narrow with
  `graft ask "<task>" --in <scope>/` once you know where you're working.

If a returned span is truncated ("+N more lines"), open the file at that exact
range before finalizing. Only open source files when a node genuinely lacks a
needed detail, and then at the exact file:line the node points to — never
re-read whole files.

After big code changes, refresh the graph with `graft --dir .trail/cache build`
(deterministic, no API key, $0).

<!-- graft:end -->
