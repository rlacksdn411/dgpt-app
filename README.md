<p align="center">
  <img alt="DGPT" src="public/mark.svg" width="84" />
</p>

<h1 align="center">DGPT for Android</h1>

<p align="center">
  대구대학교 D:GPT를 스마트폰 앱으로 편하게 쓰는 비공식 Android 학습 도우미 앱
</p>

<p align="center">
  <a href="https://github.com/rlacksdn411/dgpt-app/releases/latest"><img alt="최신 릴리즈" src="https://img.shields.io/github/v/release/rlacksdn411/dgpt-app?style=flat-square&label=release&color=2767ed" /></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-4f9ed4?style=flat-square" /></a>
  <img alt="Android 8+" src="https://img.shields.io/badge/Android-8.0%2B-3ddc84?style=flat-square" />
</p>

<p align="center">
  <a href="https://github.com/rlacksdn411/dgpt-app/releases/latest"><b>앱 다운로드 (DGPT.apk)</b></a> ·
  <a href="docs/DGPT-API-연결-가이드.pdf"><b>API 연결 가이드 (PDF)</b></a> ·
  <a href="STUDENTS.md">상세 사용 안내</a>
</p>

> [!TIP]
> **처음이신가요? 3분 만에 끝내는 그림 가이드를 먼저 보세요!**
> 빨간 네모만 순서대로 따라 누르면 누구나 쉽게 연결할 수 있습니다.
> 👉 **[DGPT 앱 API 연결 가이드 (PDF 열기 / 다운로드)](docs/DGPT-API-연결-가이드.pdf)**

> [!NOTE]
> 이 앱은 대구대학교 공식 앱이 아닌 **비공식 오픈소스 앱**입니다. 중간 서버 없이 내 휴대폰에서 대구대학교 D:GPT 서버로만 직접 연결됩니다.

---

## 3분 만에 시작하기

Android 8.0 이상 스마트폰만 있으면 됩니다. *(현재 Android 전용이며 iPhone은 지원하지 않습니다.)*

1. **앱 설치하기**
   - **[최신 Releases 페이지](https://github.com/rlacksdn411/dgpt-app/releases/latest)**에서 `DGPT.apk` 파일을 받아 설치합니다.
   - 처음 설치할 때 *"출처를 알 수 없는 앱"* 안내가 나오면 허용을 눌러 주세요. 기존 버전이 설치되어 있다면 그대로 덮어쓰기 업데이트됩니다.
2. **대구대 D:GPT에서 API 키 발급받기**
   - **[대구대 D:GPT](https://gpt.daegu.ac.kr/user/gpt-main)**에 학교 계정으로 로그인합니다.
   - 왼쪽 메뉴 **API키관리** → 오른쪽 위 **새 API키발급**을 눌러 키를 만들고, 화면에 뜬 긴 영문 키(`sk-...`)를 바로 복사합니다.
   - *(어디를 눌러야 할지 헷갈린다면 **[API 연결 가이드 PDF](docs/DGPT-API-연결-가이드.pdf)**의 빨간 테두리를 보고 따라 해 보세요.)*
3. **앱에 붙여넣고 대화 시작하기**
   - DGPT 앱 오른쪽 위 **API 연결** → 복사한 키 붙여넣기 → **모델 불러오기**를 누릅니다.
   - 원하는 AI 모델(추천: **`6 sol`**, 글쓰기: **`claude-sonnet-5-5`**)을 고르면 바로 질문할 수 있습니다.

---

## 이런 걸 할 수 있어요

| 무엇을 할 수 있나요? | 쉬운 설명 |
|---|---|
| **GPT · Claude 한 번에 쓰기** | 한 번만 연결해 두면 여러 AI 모델을 자유롭게 바꿔 가며 질문할 수 있어요. 자주 쓰는 모델은 별표(★)로 고정해 두세요. |
| **학교 생활 바로 물어보기** | *"오늘 학식 뭐 나와?"*, *"하양역 통학버스 시간 알려줘"*, *"이번 학기 종강 언제야?"*, *"오늘 학사공지 정리해 줘"*처럼 물어보면 실시간으로 찾아 정리해 줘요. |
| **과제 문서·사진 분석 & 파일 저장** | 카메라 사진, PDF, 한글(HWP·HWPX), 워드, 엑셀, PPT를 최대 10개까지 올려 요약·분석하고, 답변을 Word·Excel·PPT·PDF 파일로 바로 저장할 수 있어요. |
| **수식·코드 깔끔하게 보기** | 수학 공식이 깨지지 않고 예쁘게 표시되며, 코드는 버튼 한 번으로 깔끔하게 복사할 수 있어요. 첨부 사진은 눌러서 크게 확대해 볼 수 있어요. |
| **다른 앱 보러 나가도 답변 계속** | AI가 답변을 만드는 도중 카톡이나 다른 앱으로 나가도 멈추지 않고 끝까지 작성한 뒤 알림으로 알려 줘요. |
| **음성·편의 기능** | 말로 질문하기(음성 입력), 답변 소리 내어 읽어 주기, 다크 모드, 글자 크기 조절, 대화 검색, 5개 언어(한국어·영어·중국어·일본어·베트남어)를 지원해요. |
| **새 버전 자동 알림** | 앱을 켤 때 새 버전이 나오면 팝업으로 알려 줘서 쉽게 업데이트할 수 있어요. |

---

## 자주 묻는 질문 (FAQ)

- **Q. 앱을 쓰면 제 돈이나 요금이 따로 청구되나요?**
  아니요! 유료 결제나 구독이 전혀 없습니다. 대구대학교에서 재학생에게 제공하는 **본인 D:GPT 무료 크레딧**에서만 사용량만큼 차감됩니다.
- **Q. API 키가 뭔가요?**
  내 대구대 D:GPT 계정을 휴대폰 앱과 연결하는 **비밀번호**입니다. 딱 한 번만 붙여넣고 *"이 기기에 키 암호화 저장"*을 체크해 두면 다음부터는 다시 입력하지 않아도 됩니다.
- **Q. 발급한 키를 복사 못 하고 창을 닫았어요!**
  보안상 다시 볼 수 없지만 걱정하지 마세요. 대구대 D:GPT 사이트 **API키관리**에서 기존 키를 삭제하고 **새 API키발급**으로 다시 만들면 됩니다.
- **Q. 내 대화 내용이나 키가 다른 사람에게 보이나요?**
  아니요. 개발자 서버를 거치지 않고 **내 휴대폰 ↔ 대구대 D:GPT 서버**로만 직접 통신하며, API 키와 대화 기록은 모두 내 휴대폰 내부에 암호화되어 저장됩니다.
- **Q. 더 자세한 기능 설명은 어디 있나요?**
  [STUDENTS.md](STUDENTS.md)에서 모든 기능과 활용 팁을 확인할 수 있습니다.

---

## 주의 사항 및 면책 안내

- 본 앱은 **무보증(AS-IS)**으로 제공되는 비공식 개인 오픈소스 프로젝트이며, 대구대학교 및 운영사와 무관합니다.
- 앱 사용에 따른 **본인 크레딧 차감**, AI 답변의 정확성, 기기 내 데이터 손실, 학교 API 정책 변경으로 인한 서비스 중단 등에 대해 개발자는 책임을 지지 않습니다.
- **본인의 API 키를 친구·단톡방·SNS·블로그에 절대 공유하지 마세요.** 키가 유출됐다면 즉시 대구대 D:GPT 사이트 **API키관리**에서 해당 키를 삭제해 주세요.
- 공용 기기에서는 *"이 기기에 키 암호화 저장"* 체크를 해제하고 사용해 주세요.
- 학교 API 직접 호출 허용 여부는 학교 측 최신 안내를 확인해 주세요.

---

<details>
<summary><b>개발자용 정보 (보안 구조 · 권한 · 직접 빌드 방법)</b></summary>

### 보안 및 개인정보 보호
- **중계 서버 없음**: API 키와 대화 내용은 개발자 서버를 거치지 않고 기기에서 대구대 D:GPT 게이트웨이(`https://gpt-gw.daegu.ac.kr/v1`)로만 직접 전송됩니다.
- **API 키 격리**: 키는 Android Java 계층에서만 보관하며, 웹 화면에는 자리표시자(`__android_keystore__`)만 유지됩니다. 저장을 선택하면 Android Keystore(AES-GCM)로 암호화됩니다.
- **로컬 암호화**: 대화 기록·사진·맞춤 설정은 IndexedDB에 AES-256-GCM으로 암호화해 기기에만 저장되며(`allowBackup="false"`), 기록을 남기지 않으려면 **임시 대화**를 사용할 수 있습니다.
- **기본 꺼짐(OFF)**: 처음 설치 시 외부 도구(MCP), 검색 위치, 기억, 추천 질문, 앱 잠금, API 키 저장은 모두 꺼진 상태로 시작합니다.
- **최소 권한**: `INTERNET`, `USE_BIOMETRIC`(앱 잠금), `SET_ALARM`(알람·타이머 카드), `ACCESS_COARSE_LOCATION`(검색 위치에서 '내 위치'를 켠 경우에만 요청), `FOREGROUND_SERVICE` / `POST_NOTIFICATIONS`(백그라운드 추론 유지 및 완료 알림) 외에 카메라·마이크·저장소·부팅 권한을 요구하지 않습니다.

### 소스 빌드
Linux x86-64, Node.js, JDK 17+, `curl`, `zip`, `unzip`, `sha256sum` 환경에서 빌드합니다.

```bash
npm ci
npm run build
npm run android
```

- 빌드된 APK는 `android/build/DGPT.apk`에 있습니다.
- `npm run android -- --release`를 실행하면 기존 배포본과 서명 인증서를 비교한 뒤 `release/`에 APK, SHA-256 확인 파일, 같은 APK를 포함한 배포 ZIP을 만듭니다. 외부에 업로드하지 않습니다.
- 앱 서명 키는 최초 빌드 시 `~/.local/share/dgpt/mobile.p12`에 자동 생성됩니다. **서명 키(`.p12`)와 비밀번호 파일(`.pass`)은 절대 저장소에 커밋하거나 외부에 공유하지 마세요.**

</details>

---

## 라이선스

본 프로젝트는 [MIT License](LICENSE)를 따릅니다. 포함된 오픈소스 라이브러리와 아이콘 라이선스는 [public/licenses.txt](public/licenses.txt)에서 확인할 수 있습니다.
