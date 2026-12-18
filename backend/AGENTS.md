# Backend AGENTS.md

공통 작업 흐름은 [루트 지침](../AGENTS.md)을 따른다. 기능별 요청·응답과 주요 설계는 [PLAN.md](../docs/PLAN.md) 및 해당 기능 계획·상세 명세를 기준으로 한다.

## API 계층과 오류

- Route는 method·path와 middleware·controller를 연결한다. 요청 형식에 맞는 파싱 이후 Zod schema와 validation middleware로 요청 데이터를 검증하고 변환된 값만 넘긴다. 바이너리 검증 등 별도 검증은 기능 명세를 따른다. 허용 필드가 확정된 요청은 기본적으로 `z.object()`를 사용하며, trim 여부는 필드의 의미에 맞춘다. 비밀번호는 trim하지 않는다.
- Controller는 HTTP 경계에서 service를 호출하고 성공 응답을 만든다. Service는 권한·상태 전이 등 비즈니스 규칙을 담당하며 Express 타입에 의존하지 않는다. Repository는 Prisma query를 담당한다.
- 예상 가능한 오류는 `CustomError` 하위 클래스로 Express 오류 흐름에 넘긴다. 에러 클래스는 파일당 하나를 `default export`한다. HTTP 오류 응답은 공통 handler가 만든다.
- DB 오류는 발생 문맥에서 의미가 확정될 때 service에서 변환한다. 같은 Prisma 오류 코드라도 충돌한 제약에 따라 의미가 달라진다.

## 타입과 DB

- HTTP shape는 `api.types.ts`, Express handler 타입은 `handler.types.ts`에 둔다. HTTP 통합 테스트는 API 응답 타입과 `getBody<T>()`를 사용한다. Service 반환 타입이나 로컬 복제 타입으로 HTTP shape를 대체하지 않는다.
- 같은 의미의 타입은 재사용한다. Service·repository mock은 가능하면 실제 함수 타입에서 파생한다. 외부 라이브러리의 값은 경계에서 좁히고 type-aware lint를 우회하지 않는다.
- 기존 TypeScript·ESM import 관례를 따른다. Prisma schema·migration·생성된 client·실제 DB 상태를 구분하고, 데이터 모델 변경은 사용자와 합의한다. `src/generated/`와 `dist/`는 직접 편집하지 않는다.
- 마이그레이션은 기존 개발 DB(`DATABASE_URL`)에 생성·적용하는 것을 기본으로 한다. 수동 SQL이 필요한 경우에도 기존 개발 DB와 테스트 DB(`TEST_DATABASE_URL`, `NODE_ENV=test`)에 미적용 마이그레이션을 적용하고 Prisma Client를 재생성한다. 기존 데이터를 보존하며 DB 초기화는 사용자 승인 없이 하지 않는다. 두 DB의 적용 상태와 로컬 기능 동작을 확인한 뒤 작업을 완료한다.
- 가입 시 handle 생성과 재시도는 [가입 계약](../docs/PLAN.md#rest-계약)을 따른다. 비밀번호 해시는 handle 재시도 바깥에서 한 번만 계산한다.

## 테스트

- HTTP 계약은 endpoint 통합 테스트로 검증한다. Service의 비즈니스 규칙과 인프라 오류 해석은 외부 의존성을 mock한 unit test로 확인한다.
- DB 통합 테스트와 일반 회귀 검증은 기존 `TEST_DATABASE_URL`의 테스트 DB에서 실행한다. 데이터 보존 검증이나 장애 재현 등 기존 DB에서 안전하게 수행할 수 없는 검증에만 임시 DB를 사용한다. 임시 DB 검증은 기존 개발·테스트 DB의 마이그레이션 적용 및 회귀 검증을 대체하지 않는다. DB가 필요한 파일에서만 `integration.setup.ts`를 import하고, 공유 DB를 쓰는 테스트의 파일 병렬 실행을 끈다.
- 각 테스트는 필요한 데이터만 준비한다. 사전 사용자는 `createTestUser`를 우선 사용하고, 검증 대상 endpoint는 직접 호출한다. DB cleanup은 기존 setup에 유지한다.
- 실제 AWS 통합 테스트는 기본 회귀와 분리해 `npm run test:aws`로 실행한다. 운영 구성은 [INFRA.md](../docs/INFRA.md)를 참고한다.
