import type { WritingIssue } from '../types.js';

const ENGLISH_TYPOS: Record<string, string> = {
  teh: 'the',
  recieve: 'receive',
  recieved: 'received',
  seperate: 'separate',
  seperately: 'separately',
  definately: 'definitely',
  definatly: 'definitely',
  occured: 'occurred',
  occassion: 'occasion',
  accomodate: 'accommodate',
  goverment: 'government',
  untill: 'until',
  wich: 'which',
  becuase: 'because',
  beleive: 'believe',
  calender: 'calendar',
  commitee: 'committee',
  enviroment: 'environment',
  existance: 'existence',
  grammer: 'grammar',
  independant: 'independent',
  knowlege: 'knowledge',
  neccessary: 'necessary',
  priviledge: 'privilege',
  publically: 'publicly',
  recomend: 'recommend',
  refered: 'referred',
  sucessful: 'successful',
  succesful: 'successful',
  tommorow: 'tomorrow',
  wierd: 'weird',
  writting: 'writing',
  thier: 'their',
  adress: 'address',
  langauge: 'language',
  acheive: 'achieve',
  apparantly: 'apparently',
  arguement: 'argument',
  begining: 'beginning',
  bussiness: 'business',
  collegue: 'colleague',
  concious: 'conscious',
  embarass: 'embarrass',
  foriegn: 'foreign',
  immediatly: 'immediately',
  maintenence: 'maintenance',
  noticable: 'noticeable',
  persistant: 'persistent',
  relevent: 'relevant',
  similiar: 'similar',
};

const AN_EXCEPTIONS = /^(?:hour|honest|honor|honour|heir|herb|mri|html|http|sql|api|xml|ssl|ssh|sms|pdf|faq|nba|fbi)/i;
const A_EXCEPTIONS = /^(?:uni(?:ver|que|form|t|corn|on)|user|use(?:d|ful)?|europe(?:an)?|one|once|eu\b|ufo\b|url\b)/i;

function matchCase(source: string, target: string): string {
  if (source === source.toUpperCase() && source.length > 1) return target.toUpperCase();
  if (source[0] && source[0] === source[0].toUpperCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target;
}

export function runEnglishRules(text: string): WritingIssue[] {
  const issues: WritingIssue[] = [];
  let match: RegExpExecArray | null;

  // 1. Consecutive duplicate English words (e.g., "the the", "is is")
  const dupWordRe = /\b(the|a|an|is|are|was|were|to|of|in|on|for|and|or|that|it|with|be|this|we|you)\s+\1\b/gi;
  while ((match = dupWordRe.exec(text)) !== null) {
    const start = match.index;
    const end = match.index + match[0].length;
    issues.push({
      id: `en-dup-word:${start}:${end}`,
      start,
      end,
      original: match[0],
      replacements: [match[1]!],
      category: 'grammar',
      severity: 'error',
      source: 'local',
      ruleId: 'en-dup-word',
      titleTh: 'พิมพ์คำภาษาอังกฤษซ้ำติดกัน',
      titleEn: 'Repeated word',
      explanationTh: `พบคำว่า "${match[1]}" ซ้ำกัน ควรเหลือเพียงคำเดียว`,
      explanationEn: `Remove the repeated word "${match[1]}".`,
    });
  }

  // 2. Curated common English typos
  const wordRe = /\b[A-Za-z]+\b/g;
  while ((match = wordRe.exec(text)) !== null) {
    const raw = match[0];
    const lower = raw.toLowerCase();
    const correction = ENGLISH_TYPOS[lower];
    if (!correction) continue;

    // Skip placeholders or tokens adjacent to underscore/slash (code/URLs)
    const before = match.index > 0 ? text[match.index - 1] ?? '' : '';
    const after = text[match.index + raw.length] ?? '';
    if (before === '_' || after === '_' || before === '/' || after === '/') continue;

    const cased = matchCase(raw, correction);
    issues.push({
      id: `en-typo-${lower}:${match.index}:${match.index + raw.length}`,
      start: match.index,
      end: match.index + raw.length,
      original: raw,
      replacements: [cased],
      category: 'spelling',
      severity: 'error',
      source: 'local',
      ruleId: `en-typo-${lower}`,
      titleTh: 'สะกดคำภาษาอังกฤษไม่ถูกต้อง',
      titleEn: 'Possible spelling mistake',
      explanationTh: `คำว่า "${raw}" น่าจะสะกดเป็น "${cased}"`,
      explanationEn: `Did you mean "${cased}"?`,
    });
  }

  // 3. Basic a / an article check
  const articleRe = /\b(a|an)\s+([A-Za-z]{2,})\b/gi;
  while ((match = articleRe.exec(text)) !== null) {
    const article = match[1]!;
    const nextWord = match[2]!;
    const articleLower = article.toLowerCase();
    const startsWithVowelSound = /^[aeiou]/i.test(nextWord);

    let suggested: string | null = null;
    if (articleLower === 'a' && (AN_EXCEPTIONS.test(nextWord) || (startsWithVowelSound && !A_EXCEPTIONS.test(nextWord)))) {
      // Avoid flagging acronyms spelled all caps except known list
      if (nextWord !== nextWord.toUpperCase() || AN_EXCEPTIONS.test(nextWord)) {
        suggested = 'an';
      }
    } else if (articleLower === 'an' && (A_EXCEPTIONS.test(nextWord) || (!startsWithVowelSound && !AN_EXCEPTIONS.test(nextWord)))) {
      if (nextWord !== nextWord.toUpperCase() || A_EXCEPTIONS.test(nextWord)) {
        suggested = 'a';
      }
    }

    if (suggested) {
      const replacement = `${matchCase(article, suggested)} ${nextWord}`;
      issues.push({
        id: `en-article:${match.index}:${match.index + match[0].length}`,
        start: match.index,
        end: match.index + match[0].length,
        original: match[0],
        replacements: [replacement],
        category: 'grammar',
        severity: 'warning',
        source: 'local',
        ruleId: 'en-article',
        titleTh: 'การใช้ a / an ไม่ถูกต้อง',
        titleEn: 'Article usage (a/an)',
        explanationTh: `ควรใช้ "${matchCase(article, suggested)}" นำหน้า "${nextWord}"`,
        explanationEn: `Use "${matchCase(article, suggested)}" before "${nextWord}".`,
      });
    }
  }

  // 4. Space before punctuation (e.g., "hello , world" -> underlines only " ,")
  const spaceBeforePunctRe = /([A-Za-z0-9])(\s+)([,.;:?!])(?!\d)/g;
  while ((match = spaceBeforePunctRe.exec(text)) !== null) {
    const start = match.index + match[1]!.length;
    const end = match.index + match[0].length;
    issues.push({
      id: `en-space-punct:${start}:${end}`,
      start,
      end,
      original: `${match[2]}${match[3]}`,
      replacements: [match[3]!],
      category: 'punctuation',
      severity: 'suggestion',
      source: 'local',
      ruleId: 'en-space-punct',
      titleTh: 'เว้นวรรคเกินก่อนเครื่องหมายวรรคตอน',
      titleEn: 'Extra space before punctuation',
      explanationTh: `ไม่ควรเว้นวรรคก่อนเครื่องหมาย "${match[3]}"`,
      explanationEn: `Remove the space before "${match[3]}".`,
    });
  }

  // 5. Double spaces between words (ignoring leading indentation on lines)
  const doubleSpaceRe = /(\S)( {2,})(\S)/g;
  while ((match = doubleSpaceRe.exec(text)) !== null) {
    const start = match.index + 1;
    const end = start + match[2]!.length;
    issues.push({
      id: `en-double-space:${start}:${end}`,
      start,
      end,
      original: match[2]!,
      replacements: [' '],
      category: 'punctuation',
      severity: 'suggestion',
      source: 'local',
      ruleId: 'en-double-space',
      titleTh: 'เว้นวรรคซ้อน',
      titleEn: 'Multiple spaces',
      explanationTh: 'พบช่องว่างซ้ำกัน ควรเหลือเพียงช่องว่างเดียว',
      explanationEn: 'Replace multiple consecutive spaces with a single space.',
    });
  }

  return issues;
}
