// Public notice boards are read in notices.ts. Other school services open externally.
import { lang } from './i18n'

type Names = { ko: string; en: string; zh: string; ja: string; vi: string }
export type Service = { id: string; url: string; names: Names }

const s = (id: string, url: string, names: Names): Service => ({ id, url, names })

export const services: Service[] = [
  s('lms', 'https://lms.daegu.ac.kr', {
    ko: '스마트 LMS',
    en: 'Smart LMS',
    zh: '智慧学习平台 (LMS)',
    ja: 'スマートLMS',
    vi: 'Smart LMS',
  }),
  s('attend', 'https://attend.daegu.ac.kr:8082/', {
    ko: '전자출결',
    en: 'E-attendance',
    zh: '电子考勤',
    ja: '電子出欠',
    vi: 'Điểm danh điện tử',
  }),
  s('sugang', 'https://sugang.daegu.ac.kr', {
    ko: '수강신청',
    en: 'Course registration',
    zh: '选课系统',
    ja: '履修登録',
    vi: 'Đăng ký học phần',
  }),
  s('student', 'https://tigersstd.daegu.ac.kr/', {
    ko: '학생종합정보시스템',
    en: 'Student information system',
    zh: '学生综合信息系统',
    ja: '学生総合情報システム',
    vi: 'Hệ thống thông tin sinh viên',
  }),
  s('portal', 'https://portal.daegu.ac.kr', {
    ko: '포털시스템',
    en: 'University portal',
    zh: '门户系统',
    ja: 'ポータルシステム',
    vi: 'Cổng thông tin trường',
  }),
  s('cert', 'https://daegu.certpia.com/', {
    ko: '인터넷 증명발급',
    en: 'Online certificates',
    zh: '网上证明办理',
    ja: 'オンライン証明書発行',
    vi: 'Cấp giấy chứng nhận trực tuyến',
  }),
  s('scholarship', 'https://www.daegu.ac.kr/page/99', {
    ko: '장학제도',
    en: 'Scholarships',
    zh: '奖学金制度',
    ja: '奨学金制度',
    vi: 'Học bổng',
  }),
  s('library', 'https://lib.daegu.ac.kr/', {
    ko: '중앙도서관',
    en: 'Central library',
    zh: '中央图书馆',
    ja: '中央図書館',
    vi: 'Thư viện trung tâm',
  }),
  s('dorm', 'https://dorm.daegu.ac.kr/', {
    ko: '비호생활관',
    en: 'Biho dormitory',
    zh: '飞虎学生宿舍',
    ja: '飛虎生活館（寮）',
    vi: 'Ký túc xá Biho',
  }),
  s('counsel', 'https://tigersext.daegu.ac.kr/StdConsult', {
    ko: '학생상담',
    en: 'Student counseling',
    zh: '学生咨询',
    ja: '学生相談',
    vi: 'Tư vấn sinh viên',
  }),
  s('heart', 'https://heart.daegu.ac.kr/', {
    ko: '비교과시스템',
    en: 'Extracurricular programs',
    zh: '非教学课程系统',
    ja: '課外プログラム',
    vi: 'Chương trình ngoại khóa',
  }),
  s('schedule', 'https://www.daegu.ac.kr/schedule/detail?schedule_info_seq=1', {
    ko: '학사일정',
    en: 'Academic calendar',
    zh: '校历',
    ja: '学年暦',
    vi: 'Lịch học vụ',
  }),
  s('notice', 'https://www.daegu.ac.kr/article/DG159/list', {
    ko: '학사공지',
    en: 'Academic notices',
    zh: '教务通知',
    ja: '学事のお知らせ',
    vi: 'Thông báo học vụ',
  }),
  s('dgpt', 'https://gpt.daegu.ac.kr/user/gpt-main', {
    ko: 'D-GPT (크레딧·API 키)',
    en: 'D-GPT (credits, API keys)',
    zh: 'D-GPT（额度与 API 密钥）',
    ja: 'D-GPT（クレジット・APIキー）',
    vi: 'D-GPT (tín dụng, khóa API)',
  }),
]
export const serviceName = (x: Service) => x.names[lang]
export const findService = (id: string) => services.find((x) => x.id === id.trim().toLowerCase())

// Questions about the school itself. These search daegu.ac.kr only.
export const wantsSchool = (text: string) =>
  /대구대|우리\s*(학교|대학)|학교\s*(공지|일정|홈페이지|행사)|(?:장학|교내행사|국제교류|어학교육|예비군|도서관)\s*공지|학사\s*(일정|공지|안내)|수강\s*(신청|정정|변경|포기)|계절\s*(수업|학기)|휴학|복학|자퇴|졸업\s*(요건|학점|논문|시험|인증)|등록금|장학금|생활관|기숙사|학생증|증명서\s*발급|비교과|전자출결|스마트\s*lms|daegu\.ac\.kr|daegu\s+univ|大邱大学|大邱大學|Đại\s*học\s*Daegu/i.test(
    text,
  )

// Told to the model for school questions: what it may point to, as a hidden marker the
// app shows as buttons under the answer.
export const schoolRule = () =>
  '사용자는 대구대학교 학생입니다. 학교에 관한 질문이면 대구대학교 공식 정보(daegu.ac.kr)를 근거로 답하세요. 공지를 언급할 때에는 해당 게시글의 상세 페이지(/article/게시판코드/detail/글번호)를 찾아 인용하고, 다른 정보는 해당 안내 원문을 인용하세요. 학교 첫 화면이나 게시판 목록을 개별 공지의 출처로 사용하지 마세요. 글번호나 링크를 추측하지 마세요. 확실하지 않은 날짜나 기준은 학교 공지에서 확인하라고 안내하세요. 답변과 직접 관련된 학교 서비스가 아래 목록에 있으면 답변 맨 끝 줄에 [[DU: id1 | id2]] 형식으로 최대 3개까지 붙이세요(관련 없으면 붙이지 마세요). 링크 주소를 본문에 직접 쓰지 마세요.\n' +
  services.map((x) => '- ' + x.id + ': ' + x.names.ko).join('\n')

export function isSchoolHome(url: string) {
  try {
    const { hostname, pathname } = new URL(url)
    return (
      /^(?:(?:www|m)\.)?daegu\.ac\.kr$/.test(hostname) &&
      /^\/(?:main(?:\/stu)?|index(?:\.html?)?)?\/?$/i.test(pathname)
    )
  } catch {
    return false
  }
}
