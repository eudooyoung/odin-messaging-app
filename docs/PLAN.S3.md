# Leaves S3 Profile Image Upload — Handoff

> 2026-11-27 현재. S3 업로드 기능의 세션별 상세 인계 문서. 제품/API 계약은 `docs/project-plan.md`, 전체 진행 상태는 `docs/project-status.md` 참조.

## 블로그 작업 — 완료 (2026-11-27)

- 제목: 개인 PKI 구축 & AWS Roles Anywhere 를 활용한 S3 인프라 설정. 독립 실습 기록으로 PKI 구축 → AWS Console 설정 → Workload 인증 및 검증까지 정리·검토 완료.
- 글에서는 예시 프로젝트 `my-project`, `ca/`·`workload/`, `CN=my-project-workload`, S3 `images/` prefix로 정규화. AWS CLI 및 Signing Helper 설치·서명/체크섬 검증을 포함하고, 사람용 `aws login` 및 CLI를 통한 ARN 조회는 생략. 실제 로컬 파일·AWS 리소스는 변경하지 않았으며 정규화한 절차 전체의 재실행 검증은 하지 않음.
- 블로그 작업 종료. 다음 세션은 아래 구현 재개 시 시작점부터 진행한다.

## 목표 / 아직 미정인 설계

- 기존 프로필 이미지 URL 직접 입력을 **실제 파일 업로드**로 개선한다. Backend Express/TS는 Render, frontend React는 Netlify, DB는 Neon에 배포된 상태.
- 파일 저장소는 AWS S3로 결정. **비공개 버킷 유지**.
- 초기 업로드 후보: backend가 Presigned PUT URL 발급 → browser에서 S3로 직접 업로드. API/DB 변경 여부 및 저장 식별자, 프로필 이미지 조회(GET presign/CloudFront), 갱신·삭제·정리 정책은 아직 미정.
- AWS 외부 워크로드를 대상으로 장기 Access Key 대신 **IAM Roles Anywhere → IAM Role 임시 자격 증명**을 구성·검증한 독립 실습을 완료(로컬 CLI 검증 범위). 실제 운영 적용·인증서 수명주기 관리는 미검증.
- 최종 자체 배포 환경은 EC2라고 사용자 확인(2026-11-26). EC2에서는 Instance Profile 기반 IAM Role을 사용하며 Roles Anywhere는 필수 구성이 아니다. 현재 Render 배포 유지, S3용 Render 전용 인증 설정/배포 보류. 실제 S3 구현 및 로컬 인증 방식 재검토가 다음 작업이다.

## AWS 작업 현재 상태 — 사용자 확인 기준

- AWS 새 가입 환경에서 **Paid Plan 전환 + Advanced 기능 활성화 완료**.
- AWS 로그인에서 접근 가능한 계정: **Leaves 프로젝트 계정**(서비스 리소스), **Personal-AWS Management Account**(조직 정책), **Personal-AWS Identity Delegated Admin**(신원 관리).
- Leaves 최초 버킷은 시드니 리전이었음. 이후 **Unified Settings에서 콘솔 리전 사용 설정을 조정**, Management Account의 조직 SCP `RegionFloor`에 **`ap-northeast-2`(Seoul)** 허용을 설정하여 리전 접근을 검증함.
  - 검증: 서울을 SCP 허용 목록에서 잠시 제거하자 S3 `CreateBucket`이 **SCP explicit deny**로 실패. 서울 리전을 재허용한 후 **Leaves 계정에 서울 리전의 신규 S3 버킷 생성 완료**.
  - `RegionFloor`는 **SCP 내부 Statement의 Sid**이지 정책 이름이 아님. `Root에 연결됨`인 SCP는 Leaves에 상속되므로 동일 정책을 별도로 직접 연결할 필요 없음. 직접 연결이 남아 있는지 정리 여부는 미확인.
  - `aws s3 ls --profile leaves` 결과 서울 버킷 `leaves-profile-images-264013447571-ap-northeast-2-an`만 표시됨. 기존 시드니 버킷은 목록에 없으나 삭제 자체 및 새 버킷의 공개 접근 차단/CORS/lifecycle 설정은 별도 확인하지 않음.
- 기존 IAM User `leaves-s3-uploader` 및 사용자 인라인 정책 `LeavesS3ProfileImagesAccess` 존재. 기존 Access Key 발급/활성 상태는 미확인. 과거 사용자 인라인 정책은 새 Role에 자동 적용되지 않음.
- **새 고객 관리형 IAM 정책 `LeavesProfileImagesAccess` 생성 완료**, Leaves 계정.
  - 정책의 Resource가 처음에는 `.../profiles`로 되어 있어 PutObject AccessDenied 발생. 콘솔에서 `arn:aws:s3:::leaves-profile-images-264013447571-ap-northeast-2-an/profiles/*`로 수정 후 Put/Get/Delete 모두 성공. `s3:ListBucket` 추가 없이 객체 접근 검증 완료.
- **IAM Roles Anywhere 리소스 생성 완료** (Leaves 계정, 서울 리전, 사용자 확인).
  - Trust Anchor: `leaves-root-ca`, External certificate bundle에 자체 CA 공개 인증서 등록. 자동 revocation 설정 비활성화; 현재 인증서에는 CRL 배포 URL 없음.
  - IAM Role: `LeavesRenderS3Role`, 기존 고객 관리형 정책 `LeavesProfileImagesAccess` 연결. Trust Policy는 Principal `rolesanywhere.amazonaws.com`, Actions `sts:AssumeRole`, `sts:TagSession`, `sts:SetSourceIdentity`; 조건은 실제 `aws:SourceAccount`, `aws:SourceArn`(Trust Anchor ARN, ArnEquals), `aws:PrincipalTag/x509Subject/CN = leaves-render`(StringEquals). 기존 Restrict Access To Service Principal 경고 사라짐(사용자 확인).
  - 기존 Role 실제 이름은 `LeavesRenderS3ROle`로 대소문자 오타가 있었음. CLI로 기존 Trust Policy 확보 → 관리형 정책 연결 해제 → Role 삭제 → 기존 Trust Policy로 `LeavesRenderS3Role` 재생성 → 관리형 정책 연결 완료. Roles Anywhere Profile의 Role을 콘솔에서 교체하고 새 Role로 인증 성공 확인.
  - Profile: `leaves-render-profile`, 위 Role 연결, 세션 3600초 및 별도 session policy 없음으로 안내; Trusted Identity Propagation 비활성화 안내, 기본 Attribute Mapping 사용. 생성 완료(사용자 확인), 실제 상세 설정은 CLI로 재확인 가능.
  - Trust Anchor/Profile/Role ARN 세 개는 CLI로 조회하여 확보 완료(사용자 확인). 임시 자격 증명 발급 및 S3 Put/Get/Delete 검증 완료.

## 자체 CA / 로컬 준비 — 완료

- AWS Private CA 비용 때문에 자체 CA(OpenSSL) 기반 Trust Anchor 선택. 공식 블로그 수동 발급 절차를 기준으로 진행했으며 운영용 인증서 갱신·폐기·CRL 및 키 보호는 별도 검토 필요.
- Ubuntu 프로젝트 외부 `~/.local/share/pki/leaves/` 사용. Helper MCP는 저장소 외부 접근 불가.
- `ca/`, `certificates/` 권한 700. `v3.ext`는 `[req]`, `[v3_ca]`, `[v3_cert]`, `[req_distinguished_name]` 정의.
- `ca/ca-key.pem`: RSA 2048, AES-256 암호화, 권한 600 확인, `openssl rsa -in ca/ca-key.pem -check -noout` → RSA key ok.
- `ca/ca-cert.pem`: 자체 서명 Root CA, SHA-256, 1095일, CA:TRUE/Certificate Sign, 국가 KR 및 지역 Seoul. 생성/속성 확인.
- `certificates/render-key.pem`, `certificates/render.csr`: `openssl req -newkey rsa:2048 -sha256 -keyout certificates/render-key.pem -out certificates/render.csr -subj "/CN=leaves-render"`로 별도 암호화 개인 키 및 CSR 생성.
- `certificates/render-cert.pem`: CA로 CSR 서명, SHA-256, 30일, `-extfile v3.ext -extensions v3_cert`로 CA:FALSE/Digital Signature 적용. `openssl verify -CAfile ca/ca-cert.pem certificates/render-cert.pem` 및 x509 속성 검증 모두 사용자 확인 완료.
- KeePassXC 설치 및 DB 생성, `Leaves CA`, `Leaves Render` 항목에 서로 다른 passphrase 저장. CA 개인 키는 Render로 배포하지 않음. Render 개인 키는 AES-256-CBC로 재암호화해 호환성 해결. 무인 실행 방식은 미정.
- AWS Signing Helper 1.8.6 Linux x86_64를 `~/.local/bin/aws_signing_helper`에 설치. 공식 SHA-256 비교(`sha256sum -c`), 실행 권한 부여 및 version 확인 단계 완료(사용자 보고).

## AWS CLI — 설치 및 사람용 인증 완료

- 공식 install.sh 및 .sig 다운로드, GPG 공개 키 import 및 서명 검증, 스크립트 실행, aws --version 확인 완료(사용자 보고).
- 현재 AWS 가입 환경의 Identity source는 **AWS Builder ID**, Account access manager 방식. 기존 aws configure sso는 No AWS accounts are available to you 오류 발생. 기존 Permission Set 방식으로 전환하지 않는다.
- **aws login --profile leaves 성공**, AccountFullAccessRole 임시 자격 증명 연결, 기본 리전 ap-northeast-2. aws sts get-caller-identity --profile leaves 확인 완료. 이후 aws login (default profile)으로도 재시도했으며 최종 default 인증 출력은 미확인. 사람용 인증과 Roles Anywhere 워크로드 인증은 별개.
- aws rolesanywhere list-trust-anchors / list-profiles로 ARN 세 개 확보. 프로필 기본 리전 설정 시 --region 생략 가능. 셸 변수 TRUST_ANCHOR_ARN, PROFILE_ARN, ROLE_ARN은 새 터미널에서 사라질 수 있음. 프로젝트 env에 ARN을 저장해 사용함(사용자 보고); 새 Role ARN으로 env를 갱신하도록 안내했으나 실제 파일 확인은 하지 않음. 임시로 저장한 Trust Policy JSON도 필요 없으면 정리. ARN은 비밀이 아님.
- AWS Agent Toolkit 설치 과정에서 Skills/MCP 설정을 진행함. Codex의 실제 설치 설정/권한은 미검증. 사용하지 않는 Cursor/Gemini 설정 디렉터리 정리를 논의했으나 실제 삭제 여부 미확인.

## Signing Helper / AWS CLI 워크로드 인증 — 로컬 검증 완료

- Ubuntu OpenSSL 3.0.13. 시스템 OpenSSL 별도 업그레이드 없이 해결. CA 개인 키는 PBES2/PBKDF2/HMAC-SHA256/AES-256-CBC, 기존 Render 개인 키는 동일 구조에서 des-ede3-cbc(Triple DES).
- 기존 credential-process는 could not parse PEM data, sign-string은 incorrect PKCS#8 private key password 발생. OpenSSL 개인 키/비밀번호 검증 및 Helper 인증서 읽기는 성공. Triple DES 호환성 문제로 판단.
- PKI 루트에서 `openssl pkcs8 -topk8 -in certificates/render-key.pem -out certificates/render-key-aes.pem -v2 aes-256-cbc` 실행. AES-256-CBC 확인, 동일 RSA 키 유지(인증서 재발급 없음). 새 키로 sign-string 및 credential-process 성공(후자는 stdout을 /dev/null로 보내고 SUCCESS 확인).
- 기존 Triple DES 키는 검증 후 교체하도록 안내. 최종 `certificates/render-key.pem` 경로를 사용하는 AWS CLI 인증 및 S3 검증 성공. 원본 파일의 실제 삭제 여부와 chmod 600 실행 여부는 별도 확인하지 않음.
- `~/.aws/config`에 `[profile leaves-render]`, `region = ap-northeast-2`, `credential_process = /home/eudooyoung/.local/bin/aws_signing_helper credential-process --certificate <절대경로> --private-key <절대경로> --trust-anchor-arn <ARN> --profile-arn <ARN> --role-arn <ARN>` 구성. 한 줄로 작성, 파일 경로는 실제 절대 경로 사용. 초기 오류는 = 및 credential-process 서브커맨드 누락. Role 이름 수정 후 정상 동작.
- `aws sts get-caller-identity --profile leaves-render` 검증 및 S3 요청의 assumed-role/LeavesRenderS3Role 확인. 관리자용 leaves와 워크로드용 leaves-render 구분.
- `aws s3 cp`로 /tmp/s3-test.txt를 서울 버킷 profiles/s3-test.txt에 업로드, 다운로드 확인, `aws s3 rm` 삭제 확인(모두 사용자 보고). 다운로드 시 s3-text.txt 오타로 HeadObject 403이 있었으나 파일명 수정으로 해결. 권한 확대하지 않음.
- 암호화된 개인 키의 passphrase를 직접 입력하는 방식은 정상 동작. stdout 리다이렉션 시 프롬프트가 보이지 않을 수 있음. AWS SDK/서버 무인 인증 및 임시 자격 증명 자동 갱신은 미검증. --pkcs8-password 명령행 인자 노출 위험 검토 필요.
- CA 개인 키로 Render 인증서를 서명하고 CA 공개 인증서를 Trust Anchor에 등록. Render 개인 키는 AWS 요청 서명에 사용, AWS는 Render 인증서의 공개 키로 요청 서명과 CA 신뢰 체인을 검증. 두 RSA 키 쌍의 계층적 신뢰 구조. 추후 사용자 요청 시 발급 과정 재정리.
- 작업 방식: 사용자 이해 후 한 단계씩 진행. 짧은 명령, 현재 디렉터리 기준 상대경로(설정 파일은 절대경로), 옵션 의미 설명. CLI와 콘솔 중 사용자 선호에 맞춰 진행. vim 사용, 공식 문서 실제 확인, 검증되지 않은 링크/명령 단정 금지.

### 우선 참고할 공식 문서

- AWS 블로그 — 실제 CA/인증서 OpenSSL 절차:
  https://aws.amazon.com/ko/blogs/security/use-iam-roles-anywhere-to-help-you-improve-security-in-on-premises-container-workloads/
- Roles Anywhere Getting started:
  https://docs.aws.amazon.com/rolesanywhere/latest/userguide/getting-started.html
- Roles Anywhere Trust model:
  https://docs.aws.amazon.com/rolesanywhere/latest/userguide/trust-model.html
- IAM Access Analyzer warning — Restrict Access To Service Principal:
  https://docs.aws.amazon.com/IAM/latest/UserGuide/access-analyzer-reference-policy-checks.html#access-analyzer-reference-policy-checks-security-warning-restrict-access-to-service-principal
- 사용자 선호: **링크는 가능하면 해당 문장/절차로 이동하는 정확한 앵커 또는 텍스트 하이라이트 링크로 제공**. 확인되지 않은 앵커는 만들지 말 것.

## 구현 재개 시 시작점

1. **실제 프로젝트의 AWS SDK 연동 및 로컬 인증 방식부터 재검토.** EC2 배포 전제를 반영하여 일반 로컬 개발용 임시 자격 증명과 EC2 Instance Profile 기반 인증을 구분한다. 기존 Roles Anywhere의 SDK 연동·무인 인증·자동 갱신 검증은 독립 실습으로 추가 진행할지 미정. 아직 S3 애플리케이션 코드 구현은 시작하지 않음.
2. 실제 버킷 공개 접근 차단/CORS/lifecycle/과금 보호 확인, 미사용 IAM User/Access Key 정리 여부 결정.
3. 업로드 동작·용량·형식·교체/삭제·조회 방식 및 `profileImage` DB/API 계약을 확정하고 **TDD: Backend RED에서 멈춤 → 사용자 지시 후 GREEN → Frontend 연결** 순서 준수.
4. 로컬 기능 검증 이후 EC2 배포 및 Instance Profile 기반 인증 구성 검토. Render 전용 S3 인증 구성은 현재 보류. Render Secret Files(개인 키/인증서), 환경변수(ARN/비밀번호 후보), Helper 설치는 검토만 했으며 적용하지 않음. CA 개인 키 배포 금지.
5. Render 서비스 인증서 30일 유효기간에 유의. 인증서 갱신·폐기/CRL·키 보호 전략 및 임시 자격 증명 자동 갱신은 각각 검증 필요.

## 안전·비용

- S3 버킷 공개 접근 차단, `profiles/*` 최소 권한 유지. Presigned URL 만료/사용자 바인딩/파일 크기와 MIME 검증/남용·비용 제어 검토.
- 인증서 만료 감시 및 갱신은 Roles Anywhere 임시 AWS 자격 증명 자동 갱신과 **별개**.
- Paid/Advanced 상태에서는 크레딧 범위 밖 실제 과금 가능. AWS Private CA는 비용이 크므로 생성 전에 명시적 검토.
- 영구 비밀 값, AWS Access Key, CA/서비스 개인 키, 암호를 챗/레포/문서에 붙여넣지 않기.
