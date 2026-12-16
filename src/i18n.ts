// Every word the app shows, in each language it speaks. Korean is the source; the other
// languages are written as localized UI text (the terms each language's own apps use),
// not word-for-word translations. TypeScript checks that every language has every entry.

export type Lang = 'ko' | 'en' | 'zh' | 'ja' | 'vi'
export type LangChoice = Lang | 'system'

export const languages: { code: Lang; name: string; locale: string }[] = [
  { code: 'ko', name: '한국어', locale: 'ko-KR' },
  { code: 'en', name: 'English', locale: 'en-US' },
  { code: 'zh', name: '简体中文', locale: 'zh-CN' },
  { code: 'ja', name: '日本語', locale: 'ja-JP' },
  { code: 'vi', name: 'Tiếng Việt', locale: 'vi-VN' },
]

const ko = {
  // dialog titles
  tModels: '모델 선택',
  tApi: 'API 연결 설정',
  tPrompts: '프롬프트 모음',
  openService: (name: string) => name + ' 열기',
  tSearch: '대화 검색',
  tBookmarks: '북마크',
  tInstall: '앱 설치',
  tChat: '대화 관리',
  tDelete: '대화 삭제',
  tClear: '모든 대화 삭제',
  // chat screen
  codeSkipped: ' 코드는 생략할게요. ',
  me: '나',
  attached: '[첨부]',
  sources: '출처',
  demoTitle: '예시 대화',
  newChat: '새 대화',
  saveAs: '파일로 저장',
  xlsxLabel: '표를 Excel로 (XLSX)',
  csvLabel: '표를 CSV로',
  txtLabel: '텍스트 (TXT)',
  collapseSidebar: '사이드바 접기',
  expandSidebar: '사이드바 펼치기',
  closeMenu: '메뉴 닫기',
  openMenu: '메뉴 열기',
  outsideMenu: '메뉴 바깥',
  recent: '최근 대화',
  noChats: '아직 대화 기록이 없어요.',
  settings: '설정',
  apiModelSetup: 'API 및 모델 설정',
  viewDemo: '예시 대화 보기',
  connectApi: 'API 연결',
  bookmark: '북마크 추가',
  unbookmark: '북마크 해제',
  tempChat: '임시 대화',
  tempNote: '임시 대화 · 이 기기에 기록을 남기지 않아요.',
  demoNote: '예시 대화 · 미리 작성된 답변이에요.',
  editQuestion: '질문 수정',
  copyAnswer: '답변 복사',
  readAloud: '소리 내어 읽기',
  stopReading: '읽기 중지',
  regenerate: '다시 생성',
  searchingWeb: '웹에서 찾아보고 있어요…',
  runningCode: '코드를 실행해 계산하고 있어요…',
  preparing: '답변을 준비하고 있어요…',
  noAnswer: '아직 답변을 받지 못했어요.',
  retry: '다시 시도',
  apiSettings: 'API 설정',
  greeting: '무엇을 도와드릴까요?',
  tempNotSaved: '이 대화는 기기에 저장되지 않아요.',
  startNewChat: '새 대화 시작하기',
  disclaimer: 'DGPT는 실수할 수 있어요. 중요한 정보는 다시 확인해 주세요.',
  chatTitle: '대화 제목',
  rename: '제목 변경',
  exportChat: '대화 내보내기',
  deleteChat: '대화 삭제',
  confirmClear: '이 기기의 모든 대화와 북마크를 삭제할까요?',
  confirmDelete: '선택한 대화를 삭제할까요?',
  cannotUndo: '삭제한 대화는 복구할 수 없어요.',
  cancel: '취소',
  delete: '삭제',
  // toasts
  needScreenLock: '휴대폰에 화면 잠금(PIN, 패턴, 지문 등)을 먼저 설정해 주세요.',
  historyReset: '이전 대화 기록을 복호화할 수 없어 새로 시작했어요.',
  historyFailed: '대화 기록을 열지 못했어요. 새 대화는 계속 쓸 수 있어요.',
  saveFailedStorage: '기기에 저장하지 못했어요. 저장 공간을 확인해 주세요.',
  settingsSaveFailed: '설정을 저장하지 못했어요.',
  settingsSaveFailedStorage: '설정을 저장하지 못했어요. 기기의 저장 공간을 확인해 주세요.',
  instructionsSaved: '맞춤 지침을 저장했어요.',
  noSpeech: '이 브라우저는 읽어 주기를 지원하지 않아요.',
  pickPdfNative: '인쇄 화면에서 "PDF로 저장"을 골라 주세요.',
  pickPdfBrowser: '인쇄 창에서 PDF로 저장을 골라 주세요.',
  noTable: '답변에 표가 없어요.',
  fileMakeFailed: '파일을 만들지 못했어요.',
  fileOpen: '열기',
  fileSave: '파일 저장',
  filePeek: '내용 보기',
  fileMaking: '파일 만드는 중…',
  noViewer: '이 파일을 열 앱이 없어서 저장 위치를 고르도록 했어요.',
  fileKinds: {
    docx: 'Word 문서',
    pptx: 'PowerPoint 프레젠테이션',
    xlsx: 'Excel 스프레드시트',
    pdf: 'PDF 문서',
    md: 'Markdown 문서',
    txt: '텍스트 문서',
  },
  madeBy: 'DGPT로 작성',
  chatCopied: '대화를 복사했어요.',
  exportFailed: '대화를 내보내지 못했어요.',
  maxFiles: (n: number) => `파일은 최대 ${n}개까지 첨부할 수 있어요.`,
  sharedFailed: '공유한 내용을 읽지 못했어요.',
  fileSaved: '파일을 저장했어요.',
  fileSaveFailed: '파일을 저장하지 못했어요.',
  lockOn: '앱 잠금을 켰어요.',
  lockOff: '앱 잠금을 껐어요.',
  lockUnchanged: '확인하지 못해 앱 잠금 설정을 바꾸지 않았어요.',
  notifyOn: '백그라운드 답변 알림을 켰어요.',
  notifyOff: '백그라운드 답변 알림을 껐어요.',
  notifyNeedPerm: '휴대폰 알림 권한을 허용해야 완료 알림을 받을 수 있어요.',
  remembered: (s: string) => '기억했어요: ' + s,
  keySaveFailed: '키를 저장하지 못했어요. 다시 입력해 주세요.',
  keyDeleteUnknown: '키 삭제를 확인할 수 없어요. 앱 저장 공간을 확인해 주세요.',
  sessionOnly: '저장하지 못했어요. 현재 실행 중에만 설정을 사용해요.',
  apiSaved: 'API 설정을 저장했어요.',
  apiDisconnected: 'API 연결을 해제했어요.',
  answerCopied: '답변을 복사했어요.',
  copyManually: '복사할 문장을 길게 눌러 선택해 주세요.',
  modelListSaveFailed: '변경한 모델 목록을 저장하지 못했어요.',
  modelSessionOnly: '모델 설정은 이번 실행 중에만 유지돼요.',
  // composer
  voiceUnavailable: '음성 입력을 사용할 수 없어요. 키보드의 마이크 버튼을 이용해 주세요.',
  browserVoice: '이 브라우저에서는 키보드의 음성 입력을 이용해 주세요.',
  voiceFailed: '음성 입력을 시작하지 못했어요. 마이크 권한을 확인해 주세요.',
  editing: '메시지 수정 중',
  cancelEdit: '수정 취소',
  message: '메시지',
  listening: '듣고 있어요…',
  placeholder: 'DGPT에게 무엇이든 물어보세요',
  attach: '첨부',
  camera: '카메라',
  photos: '사진',
  files: '파일',
  answerStyle: '답변 스타일',
  effortLabel: '생각 깊이',
  efforts: [
    ['빠르게', '간단한 질문에 빨리 답하고 크레딧을 아껴요.'],
    ['보통', '모델의 기본 설정이에요.'],
    ['깊게', '어려운 문제를 더 오래 생각해요. 느리고 크레딧을 더 써요.'],
  ] as [string, string][],
  effortClaude: 'Claude 모델에는 적용되지 않아요.',
  searchPlace: '검색 위치',
  places: { phone: '내 위치', off: '사용 안 함' },
  placeHints: {
    phone: '휴대폰의 대략적인 위치(동네 이름만)를 써요.',
    off: '위치 없이 검색해요.',
  },
  locating: '위치를 찾는 중…',
  locateFailed: '위치를 찾지 못했어요. 위치 권한과 휴대폰 위치 설정을 확인해 주세요.',
  phoneOnly: '이 기능은 Android 앱에서만 쓸 수 있어요.',
  mcpTitle: 'MCP',
  actReady: '아래 내용을 확인하고 실행할 항목을 눌러 주세요.',
  branch: '여기서 대화 분기',
  branched: '분기',
  branchReady: '원본을 남기고 새 대화를 만들었어요.',
  working: '처리 중…',
  mcpList: '등록한 서버',
  mcpTest: '연결 테스트',
  mcpOK: '연결됨 · 사용 가능한 도구',
  mcpFail: '연결 실패 · 주소와 서버 상태를 확인하세요.',
  mcpAuth: '인증이 필요한 서버는 지원하지 않아요.',
  mcpTestNote: '휴대폰에서 도구 목록만 확인해요. 학교를 통한 실행 여부는 다를 수 있어요.',
  mcpCustom: '서버 직접 추가',
  mcpName: '이름 (선택)',
  mcpWarning: 'GPT가 켜 둔 도구를 사용할 때 대화 내용 일부가 외부 서버에 전달될 수 있어요.',
  mcpIntro: '로그인이 필요 없는 공개 HTTPS 주소를 입력하세요. 추가한 뒤 스위치를 켜면 사용할 수 있어요.',
  mcpDuplicate: '이미 추가한 서버예요.',
  mcpUrl: '서버 주소',
  mcpAdd: '서버 추가',
  mcpBadUrl: '인증 정보나 쿼리가 없는 공개 HTTPS 주소를 입력해 주세요.',
  mcpRemove: (name: string) => name + ' 삭제',
  mcpOn: (n: number) => (n ? n + '개 사용 중' : '꺼짐'),
  actDo: { alarm: '알람 설정', timer: '타이머 시작', event: '캘린더에 추가', map: '지도 열기' },
  actKinds: { alarm: '알람', timer: '타이머', event: '캘린더 일정', map: '지도' },
  actFailed: '이 작업을 할 앱을 찾지 못했어요.',
  allDay: '하루 종일',
  duration: (h: number, m: number, s: number) =>
    [h && h + '시간', m && m + '분', s && s + '초'].filter(Boolean).join(' '),
  styles: [
    ['기본', '질문에 맞춰 자연스럽게 답변해요.'],
    ['간결하게', '핵심만 짧게 정리해요.'],
    ['자세하게', '예시를 들어 단계별로 설명해요.'],
  ] as [string, string][],
  voiceInput: '음성 입력',
  stop: '응답 중지',
  stillReading: '첨부 파일을 읽는 중이에요. 잠시만 기다려 주세요.',
  send: '보내기',
  removeAttachment: (name: string) => name + ' 첨부 삭제',
  // API form and model list
  close: '닫기',
  back: '뒤로',
  directNote:
    '키와 대화는 다른 서버를 거치지 않고 대구대 D-GPT 서버로 바로 전달돼요. 사용료는 본인 크레딧에서 차감돼요.',
  browserBlocked: '학교 서버는 브라우저 호출을 허용하지 않아요. Android 앱에서 사용해 주세요.',
  apiKey: 'API 키',
  keyPlaceholder: '개인 API 키 입력',
  showKey: '키 보기',
  hideKey: '키 숨기기',
  rememberKey: '이 기기에 키 암호화 저장',
  loadingModels: '모델을 불러오는 중…',
  loadModels: '모델 불러오기',
  disconnect: '연결 해제 및 키 삭제',
  demoWithoutKey: '키 없이 예시 대화 보기',
  advanced: (open: boolean) => '고급 설정 ' + (open ? '접기' : '열기'),
  apiFormat: '대화 형식',
  autoFormat: '모델에 맞게 자동 선택',
  claudeNote: 'Claude는 항상 Messages로 연결합니다.',
  reenterKey: '앱을 새로 열면 키를 다시 입력해야 해요.',
  openPortal: '대구대 D-GPT 열기',
  listUpdated: '목록을 업데이트했어요.',
  searchModels: '모델 검색',
  refreshModels: '모델 목록 새로고침',
  sendHint: '모델을 선택하면 작성한 질문을 전송해요.',
  available: (n: number) => `이 키로 사용 가능 · ${n}`,
  noModelMatch: '일치하는 모델이 없어요.',
  changeKey: 'API 키 변경',
  otherModels: '기타',
  searchPlaceholder: '제목 또는 대화 내용 검색',
  noResults: '검색 결과가 없어요.',
  bookmarksEmpty: '대화 상단의 북마크를 누르면 여기에 모여요.',
  noSaved: '아직 저장된 대화가 없어요.',
  // settings
  account: '계정',
  usage: '사용량',
  myUsage: '내 사용량',
  preferences: '환경설정',
  voice: '음성',
  personalization: '사용자 맞춤 인텔리전스',
  display: '화면',
  themeLabel: '화면 테마',
  system: '시스템',
  light: '라이트',
  dark: '다크',
  language: '언어',
  systemLanguage: '휴대폰 언어 따르기',
  security: '보안',
  appLock: '앱 잠금',
  bgNotify: '백그라운드 답변 알림',
  data: '데이터',
  installHome: '홈 화면에 설치',
  clearAll: '모든 대화 삭제',
  dataNote:
    '대화와 맞춤 설정은 암호화해 이 기기에만 저장돼요. 기록을 남기지 않으려면 새 대화에서 임시 대화를 켜세요.',
  customInstructions: '맞춤 지침',
  instructionsHint: '모든 대화의 시스템 프롬프트에 추가돼요.',
  instructionsPlaceholder: '예: 이름은 홍길동 사이버보안전공입니다. 답변은 존댓말로 핵심만 말해주세요.',
  saveInstructions: '지침 저장',
  memory: '기억',
  memoryHint: '대화 중 알려 준 내 정보를 기억해 다음 답변에 활용해요.',
  savedMemories: '저장된 기억',
  memoriesCount: (n: number) => `${n}개`,
  followUps: '추천 질문',
  followUpsHint: '답변 아래에 이어서 물어볼 만한 질문을 보여 줘요.',
  noMemories: '아직 기억한 내용이 없어요.',
  deleteMemory: (m: string) => '기억 삭제: ' + m,
  clearMemories: '기억 모두 삭제',
  // voices
  grades: ['매우 좋음', '좋음', '보통', '낮음'],
  voiceN: (n: number) => `목소리 ${n}`,
  speed: '속도',
  readingSpeed: '읽기 속도',
  typeSpeed: '배속 직접 입력',
  timesUnit: '배',
  voices: '목소리',
  loadingVoices: '목소리를 불러오는 중…',
  noVoices:
    '이 폰에 한국어 목소리가 없어요. 아래 버튼으로 텍스트 음성 변환 설정을 열어 한국어 음성을 내려받아 주세요.',
  autoVoice: '자동 (가장 좋은 목소리)',
  quality: (grade: string, network: boolean) =>
    '음질 ' + grade + (network ? ' · 인터넷 필요' : ' · 기기 내장'),
  offlineFallback: '인터넷이 없으면 기기 내장 목소리로 읽어요',
  openTtsSettings: '폰의 텍스트 음성 변환 설정 열기',
  voiceNote:
    '목소리는 폰에 설치된 음성 엔진(Google, 삼성 등)이 만들어요. 폰 설정에서 엔진을 바꾸거나 음성 데이터를 내려받으면 고를 수 있는 목소리가 늘어나요. 목소리를 누르면 미리 들려줘요.',
  // usage
  period: '기간',
  thisMonth: '이번 달',
  allTime: '전체',
  tokens: (s: string) => `${s} 토큰`,
  requests: (s: string) => `요청 ${s}회`,
  noUsage: (month: boolean): string =>
    month ? '이번 달에 사용한 기록이 없어요.' : '아직 사용한 기록이 없어요.',
  usageLine: (i: string, o: string, r: string) => `입력 ${i} · 출력 ${o} · 요청 ${r}회`,
  usageNoteA:
    '이 기기에서 DGPT로 쓴 토큰만 세요. 웹 검색과 자동 제목처럼 앱이 따로 보낸 요청도 포함돼요. 남은 크레딧은 ',
  usageLink: '대구대 D-GPT',
  usageNoteB: ' 사이트에 로그인해 확인하세요.',
  resetUsage: '사용량 기록 초기화',
  installAndroid: '배포받은 DGPT.apk를 설치하세요. 앱이 대구대 D-GPT 서버에 직접 연결해요.',
  iphoneWeb: 'iPhone · 웹 브라우저',
  iphoneNote: '학교 서버가 브라우저 호출을 허용하지 않아 AI 대화는 할 수 없어요. 예시 대화만 볼 수 있어요.',
  // errors from the gateway
  keyFormat: '공백 없이 API 키를 입력해 주세요.',
  e401: 'API 키를 확인해 주세요. 삭제된 키는 다시 발급받아야 해요.',
  e402: '크레딧이 부족해요. 대구대 D-GPT에서 잔액을 확인해 주세요.',
  e403: '현재 키에 이 모델을 사용할 권한이 없어요. 모델 목록을 새로고침하거나 키를 변경해 주세요.',
  e409: '이미 접수된 요청이에요. 중복 결제를 막기 위해 다시 보내지 않았어요.',
  e413: '대화가 너무 길어요. 새 대화에서 질문하거나 첨부 내용을 줄여 주세요.',
  e429: '요청 한도에 도달했어요. 사용량을 확인하거나 잠시 후 다시 시도해 주세요.',
  eImage:
    '이 모델은 이미지를 받지 않아요. 이미지를 지원하는 모델(GPT 등)로 바꿔 다시 시도하거나, 이미지 없이 새 대화를 시작해 주세요.',
  e400: '요청 형식이 맞지 않아요. 모델과 대화 형식을 확인해 주세요.',
  e404: '사용할 수 없는 모델 또는 요청 경로예요. 모델 목록을 새로고침해 주세요.',
  e5xx: '학교 게이트웨이나 모델 제공사가 일시적으로 응답하지 않아요. 잠시 후 시도해 주세요.',
  eHttp: (status: number) => `API가 응답하지 못했어요. (HTTP ${status})`,
  eJson: '응답이 JSON 형식이 아니에요. API 기본 주소를 확인해 주세요.',
  noModels: '사용 가능한 대화 모델을 찾지 못했어요. 학교의 API 사용 권한을 확인해 주세요.',
  unreadable: '답변을 읽을 수 없어요. 고급 설정에서 대화 형식을 확인해 주세요.',
  pickModel: '현재 키로 사용할 수 있는 모델을 선택해 주세요.',
  tooLarge: '첨부한 파일과 대화가 너무 커요. 새 대화에서 첨부를 줄여 다시 시도해 주세요.',
  timeout: '응답 시간이 초과됐어요. 잠시 후 다시 시도해 주세요.',
  network: '대구대 서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.',
  // attachments
  pdfNoText: (name: string) =>
    name + '에서 글자를 찾지 못했어요. 스캔한 PDF는 사진으로 찍어 이미지로 첨부해 주세요.',
  oldFormat: (name: string) =>
    name +
    '은(는) 예전 형식이라 읽을 수 없어요. 다른 이름으로 저장에서 DOCX·PPTX·XLSX·HWPX나 PDF로 바꿔 올려 주세요.',
  brokenFile: (name: string) => name + ' 파일을 읽지 못했어요. 파일이 손상됐거나 암호가 걸려 있을 수 있어요.',
  emptyDoc: (name: string) => name + '에서 글자를 찾지 못했어요.',
  tooBig: '파일이 너무 커요. 텍스트는 500KB, PDF는 500쪽까지 읽을 수 있어요. 큰 문서는 나눠서 첨부해 주세요.',
  badType:
    '텍스트(TXT, MD, CSV, JSON, LOG), PDF, 워드·PPT·엑셀·한글(HWP 5·HWPX), 이미지 파일만 첨부할 수 있어요.',
  emptyText: '텍스트 파일 내용을 확인해 주세요.',
  readFailed: '파일을 읽지 못했어요.',
  // saved documents
  overview: '개요',
  continued: (title: string) => `${title} (계속)`,
  tableN: (n: number) => `표 ${n}`,
  // what the model is told (only the language parts change)
  replyRule: '',
  titlePrompt: (q: string, a: string) =>
    '다음 대화의 제목을 20자 이내 한국어 명사구로 지어 주세요. 따옴표나 마침표 없이 제목만 쓰세요.\n\n질문: ' +
    q +
    '\n\n답변: ' +
    a,
  // prompt library and the sample chat
  prompts: [
    ['강의 요약', '아래 강의 내용을 핵심 개념 3가지와 시험에 나올 만한 질문으로 정리해 줘.\n\n'],
    ['글쓰기', '아래 글을 자연스럽게 다듬고, 어떤 부분을 왜 수정했는지 설명해 줘.\n\n'],
    ['번역', '다음 내용을 문맥에 맞게 번역하고, 중요한 표현은 따로 정리해 줘.\n\n'],
    ['아이디어', '다음 주제로 대학생이 진행할 수 있는 프로젝트 아이디어 5가지를 제안해 줘.\n\n'],
    ['시험 대비', '다음 시험 범위에서 연습 문제 5개를 내고, 정답과 해설은 맨 아래에 정리해 줘.\n\n'],
    ['학습 계획', '시험 날짜와 남은 진도를 고려해 하루 단위로 복습 계획을 세워 줘.\n\n'],
    ['발표 준비', '다음 내용을 5분 동안 발표할 수 있게 슬라이드 구성과 발표 대본을 만들어 줘.\n\n'],
    ['메일 작성', '다음 용건을 교수님께 정중하게 전달할 수 있도록 메일 제목과 본문을 작성해 줘.\n\n'],
  ] as [string, string][],
  sampleQuestion: '시험이 일주일 남았어. 어떻게 공부하면 좋을까?',
  sampleAnswer:
    '남은 일주일을 **개념 정리 → 문제 풀이 → 복습** 순서로 나눠 보세요.\n\n1. **1~2일 차** · 강의 목차를 훑고, 설명하기 어려운 개념에 표시하세요.\n2. **3~5일 차** · 자료를 덮고 연습 문제를 풀어 보세요. 틀린 이유를 한 줄씩 적어 두면 좋아요.\n3. **6일 차** · 실제 시험 시간에 맞춰 모의시험을 보고 오답을 정리하세요.\n4. **시험 전날** · 표시한 개념과 오답만 가볍게 복습하고 충분히 자세요.',
  // UX enhancements
  copyCode: '코드 복사',
  copied: '복사됨',
  codeCopied: '코드를 복사했어요.',
  scrollBottom: '맨 아래로 이동',
  viewImage: (name: string) => name + ' 크게 보기',
  zoomImage: '확대/축소',
  dateToday: '오늘',
  dateYesterday: '어제',
  dateWeek: '최근 7일',
  dateOlder: '이전 대화',
  clearSearch: '검색어 지우기',
  favorites: '즐겨찾기',
  pinModel: '즐겨찾기 추가',
  unpinModel: '즐겨찾기 해제',
  textSize: '글자 크기',
  textSizes: { small: '작게', normal: '기본', large: '크게' },
  elapsedSec: (s: string) => s + '초',
  copyQuestion: '질문 복사',
  questionCopied: '질문을 복사했어요.',
  tUpdate: '새 버전 안내',
  about: '정보',
  appNotice: '앱 정보 및 저작권',
  unofficialTitle: '비공식 오픈소스 앱 안내',
  unofficialBody:
    '본 앱은 대구대학교 및 D:GPT 운영사의 공식 배포물이 아닌 개인이 제작한 비공식 오픈소스 앱입니다. 중계 서버 없이 사용자가 발급한 개인 API 키로 대구대학교 D:GPT 서버에 직접 연결되며, 무보증(AS-IS)으로 제공됩니다.',
  developerLabel: '개발 · 저작권',
  copyrightNotice: '© 2026 rlacksdn411 · MIT License',
  sourceRepo: 'GitHub 저장소',
  apiGuidePdf: 'API 연결 가이드 (PDF)',
  openSourceLicenses: '오픈소스 라이선스',
  checkUpdate: '업데이트 확인',
  checkingUpdate: '확인 중…',
  upToDate: (v: string) => '최신 버전이에요 (v' + v + ')',
  updateFailed: '업데이트를 확인하지 못했어요. 인터넷 연결을 확인해 주세요.',
  updateHint:
    '새 버전이 나왔어요. GitHub에서 최신 APK를 내려받아 설치하면 기존 대화와 설정이 그대로 유지돼요.',
  downloadUpdate: '업데이트 다운로드',
  later: '나중에',
  crashTitle: '문제가 발생했어요',
  crashHint: '일시적인 화면 오류가 발생했어요. 다시 불러오면 대화 기록은 그대로 유지돼요.',
  reloadApp: '다시 불러오기',
}
export type Dict = typeof ko


const loaded: Partial<Record<Lang, Dict>> = { ko }
const loaders: Record<Exclude<Lang, 'ko'>, () => Promise<{ default: Dict }>> = {
  en: () => import('./locales/en'),
  zh: () => import('./locales/zh'),
  ja: () => import('./locales/ja'),
  vi: () => import('./locales/vi'),
}

const KEY = 'dgpt-lang'
const isLang = (v: unknown): v is Lang => languages.some((l) => l.code === v)

// The phone's language when DGPT speaks it; otherwise English for an unknown language.
export function deviceLang(
  list: readonly string[] = typeof navigator === 'undefined'
    ? []
    : (navigator.languages ?? [navigator.language]),
): Lang {
  for (const tag of list) {
    const code = tag?.toLowerCase().split(/[-_]/)[0]
    if (isLang(code)) return code
  }
  return list.length ? 'en' : 'ko'
}
export function readChoice(): LangChoice {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'system' || isLang(v) ? v : 'system'
  } catch {
    return 'system'
  }
}
export const resolve = (choice: LangChoice): Lang => (choice === 'system' ? deviceLang() : choice)

// The live dictionary; modules read T.something at the moment they show it.
export let T: Dict = ko
export let lang: Lang = 'ko'
export const locale = () => languages.find((l) => l.code === lang)!.locale

export function applyLanguage(choice: LangChoice) {
  lang = resolve(choice)
  if (loaded[lang]) T = loaded[lang]!
  if (typeof document !== 'undefined') document.documentElement.lang = lang
  return lang
}
export async function loadLanguage(choice: LangChoice): Promise<Lang> {
  const code = resolve(choice)
  if (!loaded[code]) loaded[code] = (await loaders[code as Exclude<Lang, 'ko'>]()).default
  lang = code
  T = loaded[code]!
  if (typeof document !== 'undefined') document.documentElement.lang = lang
  return lang
}
export async function saveChoice(choice: LangChoice): Promise<Lang> {
  try {
    localStorage.setItem(KEY, choice)
  } catch {}
  return loadLanguage(choice)
}
export async function loadAllDictionaries(): Promise<Record<Lang, Dict>> {
  await Promise.all(
    (['en', 'zh', 'ja', 'vi'] as const).map(async (c) => {
      if (!loaded[c]) loaded[c] = (await loaders[c]()).default
    }),
  )
  return loaded as Record<Lang, Dict>
}
