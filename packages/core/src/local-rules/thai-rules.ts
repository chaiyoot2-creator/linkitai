import { segmentThaiWords } from '../offsets.js';
import type { IssueCategory, IssueSeverity, ToneProfile, WritingIssue } from '../types.js';

interface WordRule {
  wrong: string;
  replacements: string[];
  category: IssueCategory;
  severity: IssueSeverity;
  ruleId: string;
  titleTh: string;
  titleEn: string;
  explanationTh: string;
  explanationEn: string;
  /** Optional tone filter; if set, triggers only on matching tones. */
  tones?: ToneProfile[];
}

const THAI_SPELLING_MAP: Array<[string, string[], string]> = [
  ['กระเพรา', ['กะเพรา'], 'ชื่อพืชคือ "กะเพรา" ไม่มีตัว ร ที่พยางค์แรก'],
  ['ผัดกระเพรา', ['ผัดกะเพรา'], 'คำที่ถูกต้องตามพจนานุกรมคือ "ผัดกะเพรา"'],
  ['อนุญาติ', ['อนุญาต'], 'คำว่า "อนุญาต" ไม่มีสระอิที่ตัว ต'],
  ['อณุญาต', ['อนุญาต'], 'คำที่ถูกต้องใช้ น หนู: "อนุญาต"'],
  ['สังเกตุ', ['สังเกต'], 'คำว่า "สังเกต" ไม่มีสระอุที่ตัว ต'],
  ['รสชาด', ['รสชาติ'], 'คำที่ถูกต้องคือ "รสชาติ"'],
  ['กฏหมาย', ['กฎหมาย'], 'คำว่า "กฎหมาย" ใช้ ฎ ชฎา'],
  ['กฏ', ['กฎ'], 'คำว่า "กฎ" ใช้ ฎ ชฎา (ไม่ใช่ ฏ ปฏัก)'],
  ['ปฎิบัติ', ['ปฏิบัติ'], 'คำว่า "ปฏิบัติ" ใช้ ฏ ปฏัก'],
  ['คลีนิค', ['คลินิก'], 'คำที่ถูกต้องตามราชบัณฑิตฯ คือ "คลินิก"'],
  ['ประสพการณ์', ['ประสบการณ์'], 'คำที่ถูกต้องใช้ บ ใบไม้: "ประสบการณ์"'],
  ['มาตราฐาน', ['มาตรฐาน'], 'คำที่ถูกต้องไม่มีสระอาหลัง ร: "มาตรฐาน"'],
  ['โอกาศ', ['โอกาส'], 'คำที่ถูกต้องลงท้ายด้วย ส เสือ: "โอกาส"'],
  ['ลิขสิทธ์', ['ลิขสิทธิ์'], 'คำว่า "ลิขสิทธิ์" มีสระอิและไม้ทัณฑฆาตบน ธ'],
  ['เซ็นต์', ['เซ็น'], '"เซ็น" (ลงนาม) ไม่มี ต์ การันต์'],
  ['ปรากฎ', ['ปรากฏ'], 'คำว่า "ปรากฏ" ใช้ ฏ ปฏัก'],
  ['บรรณยากาศ', ['บรรยากาศ'], 'คำที่ถูกต้องมี ณ/น เพียงตัวเดียว: "บรรยากาศ"'],
  ['มุขตลก', ['มุกตลก'], 'คำที่หมายถึงเรื่องขำขันเขียนว่า "มุกตลก"'],
  ['หลอกหลวง', ['หลอกลวง'], 'คำที่ถูกต้องคือ "หลอกลวง"'],
  ['ขมับ', ['ขมับ'], ''],
  ['พึ่งพอใจ', ['พึงพอใจ'], 'คำที่ถูกต้องคือ "พึงพอใจ" (ไม่มีไม้เอก)'],
  ['ปราถนา', ['ปรารถนา'], 'คำที่ถูกต้องมี ร เรือก่อน ถ ถุง: "ปรารถนา"'],
  ['สัมพัน', ['สัมพันธ์'], 'คำที่ถูกต้องคือ "สัมพันธ์"'],
  ['ศีรษะ', ['ศีรษะ'], ''],
  ['ศรีษะ', ['ศีรษะ'], 'คำที่ถูกต้องคือ "ศีรษะ" (สระอีอยู่บน ศ)'],
  ['ลายเซน', ['ลายเซ็น'], 'คำที่ถูกต้องคือ "ลายเซ็น"'],
  ['กระทันหัน', ['กะทันหัน'], 'คำที่ถูกต้องคือ "กะทันหัน" ไม่มี ร เรือ'],
  ['ทะยอย', ['ทยอย'], 'คำที่ถูกต้องคือ "ทยอย" ไม่มีสระอะ'],
  ['สัปดาร์', ['สัปดาห์'], 'คำที่ถูกต้องลงท้ายด้วย ห์: "สัปดาห์"'],
  ['ปราศจาก', ['ปราศจาก'], ''],
  ['คำนวน', ['คำนวณ'], 'คำที่ถูกต้องลงท้ายด้วย ณ เณร: "คำนวณ"'],
  ['งบประมาณ', ['งบประมาณ'], ''],
  ['งบประมาน', ['งบประมาณ'], 'คำที่ถูกต้องลงท้ายด้วย ณ เณร: "งบประมาณ"'],
  ['อนุโลม', ['อนุโลม'], ''],
  ['อนาคต', ['อนาคต'], ''],
  ['อานิสงฆ์', ['อานิสงส์'], 'คำที่ถูกต้องลงท้ายด้วย ส์: "อานิสงส์"'],
  ['บุคลากร', ['บุคลากร'], ''],
  ['บุคคลากร', ['บุคลากร'], 'คำที่ถูกต้องมี ค ควายตัวเดียว: "บุคลากร"'],
  ['ไตรมาส', ['ไตรมาส'], ''],
  ['ไตรมาตร', ['ไตรมาส'], 'ช่วงเวลา 3 เดือนเขียนว่า "ไตรมาส"'],
  ['อินทรี', ['อินทรี'], ''],
  ['คลองเลื่อย', ['คล้อยหลัง'], ''],
  ['ผลัดเปลี่ยน', ['ผลัดเปลี่ยน'], ''],
  ['ประณีต', ['ประณีต'], ''],
  ['ปราณีต', ['ประณีต'], 'คำที่ถูกต้องคือ "ประณีต" (ไม่มีสระอา)'],
  ['รังเกียด', ['รังเกียจ'], 'คำที่ถูกต้องลงท้ายด้วย จ จาน: "รังเกียจ"'],
  ['ขี้เกียด', ['ขี้เกียจ'], 'คำที่ถูกต้องลงท้ายด้วย จ จาน: "ขี้เกียจ"'],
  ['พยัค', ['พยัคฆ์'], 'คำที่ถูกต้องคือ "พยัคฆ์"'],
  ['สุภาพบุรุต', ['สุภาพบุรุษ'], 'คำที่ถูกต้องลงท้ายด้วย ษ ฤๅษี: "สุภาพบุรุษ"'],
  ['กังวาล', ['กังวาน'], 'คำที่ถูกต้องลงท้ายด้วย น หนู: "กังวาน"'],
  ['เจตนา', ['เจตนา'], ''],
  ['เจตนารม', ['เจตนารมณ์'], 'คำที่ถูกต้องคือ "เจตนารมณ์"'],
  ['วิเคราะ', ['วิเคราะห์'], 'คำที่ถูกต้องมี ห์: "วิเคราะห์"'],
  ['อภิปราย', ['อภิปราย'], ''],
  ['อภิปลาย', ['อภิปราย'], 'คำที่ถูกต้องใช้ ร เรือ: "อภิปราย"'],
  ['ก๋วยเตี๋ยว', ['ก๋วยเตี๋ยว'], ''],
  ['ก๊วยเตี๋ยว', ['ก๋วยเตี๋ยว'], 'คำที่ถูกต้องใช้ไม้จัตวา: "ก๋วยเตี๋ยว"'],
  ['ปลั๊กไฟ', ['ปลั๊กไฟ'], ''],
  ['ทักษะ', ['ทักษะ'], ''],
  ['ทักสะ', ['ทักษะ'], 'คำที่ถูกต้องใช้ ษ ฤๅษี: "ทักษะ"'],
  ['ผูกพันธ์', ['ผูกพัน'], 'คำที่ถูกต้องไม่มี ธ การันต์: "ผูกพัน"'],
  ['สมดุลย์', ['สมดุล'], 'คำที่ถูกต้องไม่มี ย การันต์: "สมดุล"'],
  ['สรรหา', ['สรรหา'], ''],
  ['ผลไม้', ['ผลไม้'], ''],
  ['กิตติมศักดิ์', ['กิตติมศักดิ์'], ''],
  ['อักษรศาสตร์', ['อักษรศาสตร์'], ''],
  ['อัธยาศัย', ['อัธยาศัย'], ''],
  ['อัธยาสัย', ['อัธยาศัย'], 'คำที่ถูกต้องใช้ ศ ศาลา: "อัธยาศัย"'],
  ['อุปสรรค', ['อุปสรรค'], ''],
  ['อุปสัก', ['อุปสรรค'], 'คำที่ถูกต้องคือ "อุปสรรค"'],
  ['เด็ดขาด', ['เด็ดขาด'], ''],
  ['เด็ดขาต', ['เด็ดขาด'], 'คำที่ถูกต้องลงท้ายด้วย ด เด็ก: "เด็ดขาด"'],
  ['น่าเชื่อถือ', ['น่าเชื่อถือ'], ''],
  ['หน้าเชื่อถือ', ['น่าเชื่อถือ'], 'ควรใช้ "น่า" (น่าเชื่อถือ) ไม่ใช่ "หน้า"'],
  ['หน้าสงสาร', ['น่าสงสาร'], 'ควรใช้ "น่า" (น่าสงสาร) ไม่ใช่ "หน้า"'],
  ['หน้าเสียดาย', ['น่าเสียดาย'], 'ควรใช้ "น่า" (น่าเสียดาย) ไม่ใช่ "หน้า"'],
  ['น่าตา', ['หน้าตา'], 'ควรใช้ "หน้า" (หน้าตา) ไม่ใช่ "น่า"'],
];

const THAI_LOANWORD_MAP: Array<[string, string, string]> = [
  ['อีเมล์', 'อีเมล', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "อีเมล" (ไม่มีการันต์)'],
  ['อัพเดท', 'อัปเดต', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "อัปเดต"'],
  ['อัพเดต', 'อัปเดต', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "อัปเดต" (ใช้ ป ปลา)'],
  ['แอพพลิเคชั่น', 'แอปพลิเคชัน', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "แอปพลิเคชัน"'],
  ['แอพพลิเคชัน', 'แอปพลิเคชัน', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "แอปพลิเคชัน"'],
  ['เว็ปไซต์', 'เว็บไซต์', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "เว็บไซต์"'],
  ['เวปไซต์', 'เว็บไซต์', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "เว็บไซต์"'],
  ['โปรเจค', 'โปรเจกต์', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "โปรเจกต์"'],
  ['โปรเจ็ค', 'โปรเจกต์', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "โปรเจกต์"'],
  ['กราฟฟิค', 'กราฟิก', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "กราฟิก"'],
  ['กราฟฟิก', 'กราฟิก', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "กราฟิก"'],
  ['คอมเม้นท์', 'คอมเมนต์', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "คอมเมนต์"'],
  ['คอมเม้น', 'คอมเมนต์', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "คอมเมนต์"'],
  ['ซอฟท์แวร์', 'ซอฟต์แวร์', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "ซอฟต์แวร์"'],
  ['อัพโหลด', 'อัปโหลด', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "อัปโหลด"'],
  ['ดาวโหลด', 'ดาวน์โหลด', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "ดาวน์โหลด"'],
  ['ล็อคอิน', 'ล็อกอิน', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "ล็อกอิน"'],
  ['ล๊อกอิน', 'ล็อกอิน', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "ล็อกอิน"'],
  ['คลิ๊ก', 'คลิก', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "คลิก" (ไม่มีไม้ตรี)'],
  ['อินเตอร์เน็ต', 'อินเทอร์เน็ต', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "อินเทอร์เน็ต"'],
  ['ฟังก์ชั่น', 'ฟังก์ชัน', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "ฟังก์ชัน" (ไม่มีไม้เอก)'],
  ['เวอร์ชั่น', 'เวอร์ชัน', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "เวอร์ชัน" (ไม่มีไม้เอก)'],
  ['แพลทฟอร์ม', 'แพลตฟอร์ม', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "แพลตฟอร์ม"'],
  ['อัพเกรด', 'อัปเกรด', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "อัปเกรด"'],
  ['แบ็คอัพ', 'แบ็กอัป', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "แบ็กอัป"'],
  ['สคริปท์', 'สคริปต์', 'ตามหลักทับศัพท์ราชบัณฑิตฯ ใช้ "สคริปต์"'],
];

const REGISTER_PHRASES: WordRule[] = [
  {
    wrong: 'นะค่ะ',
    replacements: ['นะคะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-na',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'หลังคำว่า "นะ" ต้องใช้ "คะ" (เสียงตรี) เสมอ → "นะคะ"',
    explanationEn: 'Always use "คะ" after "นะ" ("นะคะ").',
  },
  {
    wrong: 'ขอบคุณคะ',
    replacements: ['ขอบคุณค่ะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-thank',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'ประโยคบอกเล่า/แสดงความขอบคุณต้องใช้ "ค่ะ" (เสียงเอก) → "ขอบคุณค่ะ"',
    explanationEn: 'Use "ค่ะ" in statement phrases like "ขอบคุณค่ะ".',
  },
  {
    wrong: 'สวัสดีคะ',
    replacements: ['สวัสดีค่ะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-hello',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'คำทักทายต้องใช้ "ค่ะ" (เสียงเอก) → "สวัสดีค่ะ"',
    explanationEn: 'Use "ค่ะ" in greetings like "สวัสดีค่ะ".',
  },
  {
    wrong: 'ขอโทษคะ',
    replacements: ['ขอโทษค่ะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-sorry',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'คำขอโทษต้องใช้ "ค่ะ" → "ขอโทษค่ะ"',
    explanationEn: 'Use "ค่ะ" for apologies ("ขอโทษค่ะ").',
  },
  {
    wrong: 'ไม่ใช่คะ',
    replacements: ['ไม่ใช่ค่ะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-no',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'ประโยคปฏิเสธต้องใช้ "ค่ะ" → "ไม่ใช่ค่ะ"',
    explanationEn: 'Use "ค่ะ" in negative statements ("ไม่ใช่ค่ะ").',
  },
  {
    wrong: 'ใช่คะ',
    replacements: ['ใช่ค่ะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-yes',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'คำตอบรับต้องใช้ "ค่ะ" → "ใช่ค่ะ"',
    explanationEn: 'Use "ค่ะ" when affirming ("ใช่ค่ะ").',
  },
  {
    wrong: 'ไม่ได้คะ',
    replacements: ['ไม่ได้ค่ะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-cannot',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'ประโยคบอกเล่า/ปฏิเสธต้องใช้ "ค่ะ" → "ไม่ได้ค่ะ"',
    explanationEn: 'Use "ค่ะ" in statements ("ไม่ได้ค่ะ").',
  },
  {
    wrong: 'ได้คะ',
    replacements: ['ได้ค่ะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-can',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'คำตอบรับต้องใช้ "ค่ะ" → "ได้ค่ะ"',
    explanationEn: 'Use "ค่ะ" when agreeing ("ได้ค่ะ").',
  },
  {
    wrong: 'ไหมค่ะ',
    replacements: ['ไหมคะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-mai',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'ประโยคคำถามลงท้ายด้วย "คะ" เสมอ → "ไหมคะ"',
    explanationEn: 'Questions always end with "คะ" ("ไหมคะ").',
  },
  {
    wrong: 'มั้ยค่ะ',
    replacements: ['มั้ยคะ', 'ไหมคะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-mai2',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'ประโยคคำถามต้องใช้ "คะ" → "มั้ยคะ" หรือภาษาทางการ "ไหมคะ"',
    explanationEn: 'Questions require "คะ" ("มั้ยคะ" / formal "ไหมคะ").',
  },
  {
    wrong: 'เหรอค่ะ',
    replacements: ['เหรอคะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-rue',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'ประโยคคำถามต้องใช้ "คะ" → "เหรอคะ"',
    explanationEn: 'Questions require "คะ" ("เหรอคะ").',
  },
  {
    wrong: 'หรอค่ะ',
    replacements: ['หรอคะ', 'เหรอคะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-ro',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'ประโยคคำถามต้องใช้ "คะ" → "หรอคะ" หรือ "เหรอคะ"',
    explanationEn: 'Questions require "คะ".',
  },
  {
    wrong: 'อะไรค่ะ',
    replacements: ['อะไรคะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-what',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'ประโยคคำถาม "อะไร" ต้องตามด้วย "คะ" → "อะไรคะ"',
    explanationEn: 'Use "คะ" with question word "อะไร".',
  },
  {
    wrong: 'หรือเปล่าค่ะ',
    replacements: ['หรือเปล่าคะ'],
    category: 'register',
    severity: 'error',
    ruleId: 'th-ka-kha-ornot',
    titleTh: 'ใช้ "คะ/ค่ะ" ไม่ถูกต้อง',
    titleEn: 'Incorrect Thai polite particle',
    explanationTh: 'ประโยคคำถามต้องใช้ "คะ" → "หรือเปล่าคะ"',
    explanationEn: 'Use "คะ" in yes/no questions.',
  },
  {
    wrong: 'นะคับ',
    replacements: ['นะครับ'],
    category: 'register',
    severity: 'warning',
    ruleId: 'th-register-kub',
    titleTh: 'ภาษาพูดไม่ทางการ',
    titleEn: 'Informal spelling',
    explanationTh: 'ในงานเขียนทางการ/ธุรกิจควรใช้ "นะครับ" แทน "นะคับ"',
    explanationEn: 'Use "นะครับ" in formal or business writing.',
    tones: ['formal', 'business', 'academic'],
  },
  {
    wrong: 'คับ',
    replacements: ['ครับ'],
    category: 'register',
    severity: 'warning',
    ruleId: 'th-register-kub-short',
    titleTh: 'ภาษาพูดไม่ทางการ',
    titleEn: 'Informal spelling',
    explanationTh: 'ในงานเขียนทางการ/ธุรกิจควรใช้ "ครับ" แทน "คับ"',
    explanationEn: 'Use "ครับ" in formal or business writing.',
    tones: ['formal', 'business', 'academic'],
  },
];

// Build fast lookup maps excluding identity entries
const SPELLING_RULES = new Map<string, { replacements: string[]; explanationTh: string }>();
for (const [wrong, replacements, explanationTh] of THAI_SPELLING_MAP) {
  if (explanationTh && replacements[0] !== wrong) {
    SPELLING_RULES.set(wrong, { replacements, explanationTh });
  }
}

const LOANWORD_RULES = new Map<string, { replacement: string; explanationTh: string }>();
for (const [wrong, replacement, explanationTh] of THAI_LOANWORD_MAP) {
  if (replacement !== wrong) {
    LOANWORD_RULES.set(wrong, { replacement, explanationTh });
  }
}

function makeIssue(
  ruleId: string,
  start: number,
  end: number,
  original: string,
  replacements: string[],
  category: IssueCategory,
  severity: IssueSeverity,
  titleTh: string,
  titleEn: string,
  explanationTh: string,
  explanationEn: string,
): WritingIssue {
  return {
    id: `${ruleId}:${start}:${end}`,
    start,
    end,
    original,
    replacements,
    category,
    severity,
    source: 'local',
    ruleId,
    titleTh,
    titleEn,
    explanationTh,
    explanationEn,
  };
}

function findAllOccurrences(text: string, needle: string): number[] {
  const indices: number[] = [];
  let cursor = 0;
  while (cursor <= text.length - needle.length) {
    const idx = text.indexOf(needle, cursor);
    if (idx === -1) break;
    indices.push(idx);
    cursor = idx + needle.length;
  }
  return indices;
}

export function runThaiRules(text: string, tone: ToneProfile): WritingIssue[] {
  const issues: WritingIssue[] = [];

  // 1. Invisible encoding bug: double Sara E (\u0E40\u0E40) instead of Sara Ae (\u0E41)
  const doubleSaraERe = /\u0E40\u0E40/g;
  let match: RegExpExecArray | null;
  while ((match = doubleSaraERe.exec(text)) !== null) {
    issues.push(
      makeIssue(
        'th-double-sara-e',
        match.index,
        match.index + 2,
        match[0],
        ['\u0E41'],
        'spelling',
        'error',
        'พิมพ์สระ "เ" ซ้ำสองตัว',
        'Double Sara E (should be แ)',
        'พบการพิมพ์สระ เ สองตัวติดกัน (เ+เ) ควรเปลี่ยนเป็นสระ แ ตัวเดียวเพื่อการค้นหาและตัดคำที่ถูกต้อง',
        'Replace two consecutive "เ" characters with a single "แ" character.',
      ),
    );
  }

  // 2. Duplicate tone marks (e.g. ไม้เอก/โท/ตรี/จัตวา ซ้ำติดกัน)
  const dupToneRe = /([\u0E48-\u0E4B])\1+/g;
  while ((match = dupToneRe.exec(text)) !== null) {
    issues.push(
      makeIssue(
        'th-dup-tonemark',
        match.index,
        match.index + match[0].length,
        match[0],
        [match[1]!],
        'spelling',
        'error',
        'วรรณยุกต์ซ้ำซ้อน',
        'Duplicate Thai tone mark',
        'พบการพิมพ์วรรณยุกต์ซ้ำติดกัน ควรเหลือเพียงตัวเดียว',
        'Remove duplicate Thai tone mark.',
      ),
    );
  }

  // 3. Duplicate upper/lower vowels
  const dupVowelRe = /([\u0E31\u0E34-\u0E3A])\1+/g;
  while ((match = dupVowelRe.exec(text)) !== null) {
    issues.push(
      makeIssue(
        'th-dup-vowel',
        match.index,
        match.index + match[0].length,
        match[0],
        [match[1]!],
        'spelling',
        'error',
        'สระบน/ล่างซ้ำซ้อน',
        'Duplicate Thai vowel mark',
        'พบการพิมพ์สระบนหรือสระล่างซ้ำติดกัน ควรเหลือเพียงตัวเดียว',
        'Remove duplicate Thai vowel mark.',
      ),
    );
  }

  // 4. Register / Polite particle multi-word phrase checks (longer phrases first)
  const wordSegments = segmentThaiWords(text);
  for (const rule of REGISTER_PHRASES) {
    if (rule.tones && !rule.tones.includes(tone)) continue;

    // For short ambiguous "คับ", match strictly via Intl.Segmenter word boundary or
    // known polite-clause endings so valid words like "บังคับ" / "คับแคบ" never false-positive.
    if (rule.wrong === 'คับ') {
      const matchedPositions = new Set<number>();
      for (const seg of wordSegments) {
        if (seg.isWordLike && seg.segment === 'คับ') {
          matchedPositions.add(seg.index);
        }
      }
      for (const pos of findAllOccurrences(text, 'คับ')) {
        if (matchedPositions.has(pos)) continue;
        const prefix = text.slice(Math.max(0, pos - 4), pos);
        const after = text[pos + 3] ?? '';
        const isSafeEnd = after === '' || /[\s.,!?\u0E2F\u0E46]/.test(after);
        const hasSafePrefix =
          isSafeEnd &&
          /(?:แล้ว|ดี|ได้|มาก|นะ|จ้า|ฮะ|ค้า|ล่ะ|สิ|นะ)$/.test(prefix);
        if (hasSafePrefix) {
          matchedPositions.add(pos);
        }
      }
      for (const pos of matchedPositions) {
        issues.push(
          makeIssue(
            rule.ruleId,
            pos,
            pos + rule.wrong.length,
            rule.wrong,
            rule.replacements,
            rule.category,
            rule.severity,
            rule.titleTh,
            rule.titleEn,
            rule.explanationTh,
            rule.explanationEn,
          ),
        );
      }
      continue;
    }

    for (const pos of findAllOccurrences(text, rule.wrong)) {
      // Avoid matching "ได้คะ" when preceded by "ไม่" (handled by "ไม่ได้คะ") or "ใช่คะ" inside "ไม่ใช่คะ"
      if (rule.wrong === 'ได้คะ' && pos >= 3 && text.slice(pos - 3, pos) === 'ไม่') continue;
      if (rule.wrong === 'ใช่คะ' && pos >= 3 && text.slice(pos - 3, pos) === 'ไม่') continue;

      issues.push(
        makeIssue(
          rule.ruleId,
          pos,
          pos + rule.wrong.length,
          rule.wrong,
          rule.replacements,
          rule.category,
          rule.severity,
          rule.titleTh,
          rule.titleEn,
          rule.explanationTh,
          rule.explanationEn,
        ),
      );
    }
  }

  // 5. Token-aware Thai spelling & loanword checks using Intl.Segmenter('th')
  // Plus multi-token exact scan for words segmenter may split (e.g., อัพเดท / กระเพรา / ผัดกระเพรา)
  for (const seg of wordSegments) {
    if (!seg.isWordLike) continue;

    const spell = SPELLING_RULES.get(seg.segment);
    if (spell) {
      issues.push(
        makeIssue(
          `th-spell-${seg.segment}`,
          seg.index,
          seg.end,
          seg.segment,
          spell.replacements,
          'spelling',
          'error',
          'สะกดคำไม่ถูกต้อง',
          'Thai spelling error',
          spell.explanationTh,
          `Suggested spelling: "${spell.replacements[0]}".`,
        ),
      );
    }

    const loan = LOANWORD_RULES.get(seg.segment);
    if (loan) {
      issues.push(
        makeIssue(
          `th-loan-${seg.segment}`,
          seg.index,
          seg.end,
          seg.segment,
          [loan.replacement],
          'loanword',
          'suggestion',
          'คำทับศัพท์ (หลักราชบัณฑิตฯ)',
          'Royal Institute loanword style',
          loan.explanationTh,
          `Recommended Royal Institute transliteration: "${loan.replacement}".`,
        ),
      );
    }
  }

  // Phrase/compound fallback for misspelled terms that Intl.Segmenter splits into pieces
  for (const [wrong, info] of SPELLING_RULES.entries()) {
    if (wrong.length < 4) continue; // Keep short entries strictly token-matched to prevent false positives
    for (const pos of findAllOccurrences(text, wrong)) {
      issues.push(
        makeIssue(
          `th-spell-${wrong}`,
          pos,
          pos + wrong.length,
          wrong,
          info.replacements,
          'spelling',
          'error',
          'สะกดคำไม่ถูกต้อง',
          'Thai spelling error',
          info.explanationTh,
          `Suggested spelling: "${info.replacements[0]}".`,
        ),
      );
    }
  }

  for (const [wrong, info] of LOANWORD_RULES.entries()) {
    if (wrong.length < 4) continue;
    for (const pos of findAllOccurrences(text, wrong)) {
      issues.push(
        makeIssue(
          `th-loan-${wrong}`,
          pos,
          pos + wrong.length,
          wrong,
          [info.replacement],
          'loanword',
          'suggestion',
          'คำทับศัพท์ (หลักราชบัณฑิตฯ)',
          'Royal Institute loanword style',
          info.explanationTh,
          `Recommended Royal Institute transliteration: "${info.replacement}".`,
        ),
      );
    }
  }

  // 6. Mai Yamok (ๆ) missing preceding space: e.g., มากๆ → มาก ๆ
  const maiYamokRe = /([\u0E01-\u0E2E\u0E30-\u0E4E])ๆ/g;
  while ((match = maiYamokRe.exec(text)) !== null) {
    const start = match.index;
    const end = match.index + match[0].length;
    issues.push(
      makeIssue(
        'th-maiyamok-space',
        start,
        end,
        match[0],
        [`${match[1]} ๆ`],
        'punctuation',
        'suggestion',
        'ควรเว้นวรรคก่อนไม้ยมก (ๆ)',
        'Space before Mai Yamok (ๆ)',
        'ตามหลักเกณฑ์ราชบัณฑิตยสภา ควรเว้นวรรคหน้าและหลังเครื่องหมายไม้ยมก (ๆ) เช่น "มาก ๆ"',
        'Add a space before the Thai repetition mark (ๆ).',
      ),
    );
  }

  return issues;
}
