<p align="center">
  <img alt="DGPT" src="public/mark.svg" width="84" />
</p>

<h1 align="center">DGPT for Android</h1>

<p align="center">
  대구대학교 D-GPT 개인 API 키로 사용하는 비공식 Android 학습 도우미 앱
</p>

<p align="center">
  <a href="https://github.com/rlacksdn411/dgpt-app/releases/latest"><img alt="최신 릴리즈" src="https://img.shields.io/github/v/release/rlacksdn411/dgpt-app?style=flat-square&label=release&color=2767ed" /></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-4f9ed4?style=flat-square" /></a>
  <img alt="Android 8+" src="https://img.shields.io/badge/Android-8.0%2B-3ddc84?style=flat-square" />
</p>

<p align="center">
  <a href="https://github.com/rlacksdn411/dgpt-app/releases/latest">최신 APK 다운로드</a> ·
  <a href="docs/DGPT-API-연결-가이드.pdf">API 연결 가이드 (PDF)</a> ·
  <a href="STUDENTS.md">학생용 사용 안내</a>
</p>

> [!NOTE]
> 본 프로젝트는 대구대학교 및 운영사의 공식 배포물이 아닌 **비공식 오픈소스 앱**입니다. 중계 서버 없이 각 사용자가 발급한 개인 API 키로 대구대학교 D-GPT 게이트웨이(`https://gpt-gw.daegu.ac.kr/v1`)에 직접 연결합니다.

---

## 시작하기

Android 8.0 이상 스마트폰과 인터넷 연결만 있으면 됩니다.

1. **[최신 Releases](https://github.com/rlacksdn411/dgpt-app/releases/latest)**에서 `DGPT.apk`를 내려받아 설치합니다. *(기존 버전이 있으면 바로 덮어쓰기 업데이트됩니다.)*
2. **[대구대 D-GPT](https://gpt.daegu.ac.kr/user/gpt-main)** 로그인 후 **API키관리 → 새 API키발급**에서 본인 개인 API 키를 발급합니다. *(화면 캡처로 따라 하기: **[API 연결 가이드 (PDF)](docs/DGPT-API-연결-가이드.pdf)**)*
3. 앱 오른쪽 위 **API 연결**에 키를 붙여 넣고 **모델 불러오기**를 누른 뒤, GPT 또는 Claude 모델을 선택해 바로 대화를 시작합니다.

*(학교 게이트웨이가 브라우저 CORS를 허용하지 않아 웹 브라우저와 iPhone Safari에서는 예시 대화만 볼 수 있으며, 실제 AI 대화는 Android 앱에서만 동작합니다.)*

---

## 주요 기능

| 영역 | 기능 |
|---|---|
| **모델 & 대화** | 단일 API 키로 GPT·Claude 전환, 실시간 스트리밍, 모델 즐겨찾기, 답변 분기, 질문 수정·복사, 생각 깊이(빠르게·보통·깊게), 자동 제목 |
| **수식 & 코드** | LaTeX 수식 자동 렌더링(KaTeX), 코드 블록 언어 표시 및 원탭 복사, 인라인 코드·인용구·표 가독성 최적화 |
| **문서 & 이미지** | 카메라·사진·파일 최대 10개 첨부(PDF·DOCX·PPTX·XLSX·HWP 5·HWPX 기기 내 텍스트 추출), 첨부 사진 전체 화면 확대, 답변을 Word·Excel·CSV·PDF·TXT·Markdown으로 저장, 직접 요청한 발표 자료는 PPTX 파일 카드로 생성 |
| **학교생활** | 공개 학사일정·학식(주간 식단)·통학버스·장학·채용·비교과(HEART)·졸업요건·증명서·IT 안내 실시간 조회 *(별도 설정·수동 업데이트 불필요)* |
| **대구대 공지** | 공식 게시판 5곳(학사·국제교류·교내행사·외부기관·채용)에서 날짜·분류별 공지 조회, 첨부파일(PDF·DOCX·HWP 5·HWPX·이미지) 분석, 선택한 GPT·Claude 요약 및 개별 원문 링크 직결 |
| **학습 & 편의** | 대구대 학사 정보 전용 검색 및 학교 서비스 바로가기, 웹 검색 출처 카드, Python 코드 실행, 휴대폰 도구 카드(알람·타이머·캘린더·지도), 공개 HTTPS MCP 연결·테스트, 백그라운드 추론 유지 및 완료 알림 |
| **음성 & 맞춤 설정** | 음성 입력, TTS 읽어 주기(목소리·0.5~3배속), 맞춤 지침·기억·추천 질문, 대화 날짜별 분류·본문 검색 미리보기, 라이트/다크 테마, 글자 크기(작게·기본·크게), 5개 언어(한국어·English·简体中文·日本語·Tiếng Việt) |
| **업데이트 안내** | 앱 실행 시(12시간 간격) 및 **설정 → 정보 → 업데이트 확인**에서 GitHub 최신 릴리즈 확인 *(API 키·대화 내용 미전송)* |

처음 설치 시 **외부 도구(MCP), 검색 위치, 기억, 추천 질문, 앱 잠금, API 키 저장**은 모두 꺼짐(OFF) 상태로 시작합니다.

---

## 보안 및 개인정보 보호

- **중계 서버 없음**: API 키와 대화 내용은 개발자 서버를 거치지 않고 기기에서 대구대 D-GPT 서버로만 직접 전송됩니다.
- **API 키 격리**: 키는 Android Java 계층에서만 보관하며, 웹 화면에는 자리표시자(`__android_keystore__`)만 유지됩니다. 저장을 선택하면 Android Keystore(AES-GCM)로 암호화됩니다.
- **로컬 암호화**: 대화 기록·사진·맞춤 설정은 IndexedDB에 AES-256-GCM으로 암호화해 기기에만 저장되며(`allowBackup="false"`), 기록을 남기지 않으려면 **임시 대화**를 사용할 수 있습니다.
- **최소 권한**: `INTERNET`, `USE_BIOMETRIC`(앱 잠금), `SET_ALARM`(알람·타이머 카드), `ACCESS_COARSE_LOCATION`(검색 위치에서 '내 위치'를 켠 경우에만 요청), `FOREGROUND_SERVICE` / `POST_NOTIFICATIONS`(백그라운드 추론 유지 및 완료 알림) 외에 카메라·마이크·저장소·부팅 권한을 요구하지 않습니다.

---

## 면책 및 주의 사항

- 본 앱은 **무보증(AS-IS)**으로 제공되는 비공식 개인 프로젝트이며, 대구대학교와 무관합니다.
- 사용에 따른 **개인 크레딧 차감**, AI 응답의 정확성, 로컬 데이터 손실, 학교 API 정책 변경으로 인한 서비스 중단 등에 대해 개발자는 책임을 지지 않습니다.
- 개인 API 키를 타인과 공유하거나 공개 게시판·채팅방에 올리지 마세요. 키가 노출된 경우 대구대 D-GPT 포털에서 즉시 삭제하고 재발급하세요.
- 학교 API 직접 호출 정책 및 허용 여부는 학교 측 최신 안내를 확인해 주세요.

---

## 소스 빌드

Linux x86-64, Node.js, JDK 17+, `curl`, `zip`, `unzip`, `sha256sum` 환경에서 빌드합니다.

```bash
npm ci
npm run build
npm run android
```

- 빌드 결과물: `android/build/DGPT.apk`
- 앱 서명 키는 최초 빌드 시 `~/.local/share/dgpt/mobile.p12`에 자동 생성됩니다. **서명 키(`.p12`)와 비밀번호 파일(`.pass`)은 절대 저장소에 커밋하거나 외부에 공유하지 마세요.**

---

## 라이선스

본 프로젝트는 [MIT License](LICENSE)를 따릅니다. 포함된 오픈소스 라이브러리와 아이콘 라이선스는 [public/licenses.txt](public/licenses.txt)에서 확인할 수 있습니다.
