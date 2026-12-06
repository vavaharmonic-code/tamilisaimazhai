import { ARTWORK_ASSETS } from '../constants/themes';
import { Song, TamilEra, TamilMood } from '../types/music';

const COMPOSER_PATTERNS: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\b(ilaiyaraaja|ilayaraja|raaja|isai\s*gnani|maestro)\b/i, canonical: 'இளையராஜா' },
  { pattern: /\b(a\.?\s*r\.?\s*rahman|ar\s*rahman|rahman|arr)\b/i, canonical: 'ஏ. ஆர். ரஹ்மான்' },
  { pattern: /\b(harris\s*jayaraj|harris)\b/i, canonical: 'ஹாரிஸ் ஜெயராஜ்' },
  { pattern: /\b(yuvan\s*shankar\s*raja|yuvan|u1)\b/i, canonical: 'யுவன் சங்கர் ராஜா' },
  { pattern: /\b(anirudh\s*ravichander|anirudh)\b/i, canonical: 'அனிருத் ரவிச்சந்தர்' },
  { pattern: /\b(vidyasagar|vidya\s*sagar)\b/i, canonical: 'வித்யாசாகர்' },
  { pattern: /\b(g\.?\s*v\.?\s*prakash|gv\s*prakash|gvp)\b/i, canonical: 'ஜி. வி. பிரகாஷ்' },
  { pattern: /\b(santhosh\s*narayanan|sana)\b/i, canonical: 'சந்தோஷ் நாராயணன்' },
  { pattern: /\b(deva|thenisai\s*thendral)\b/i, canonical: 'தேவா' },
  { pattern: /\b(d\.?\s*imman|imman)\b/i, canonical: 'டி. இமான்' },
  { pattern: /\b(m\.?\s*s\.?\s*viswanathan|msv)\b/i, canonical: 'எம். எஸ். விஸ்வநாதன்' },
  { pattern: /\b(sean\s*roldan)\b/i, canonical: 'ஷான் ரோல்டன்' },
  { pattern: /\b(ghibran)\b/i, canonical: 'ஜிப்ரான்' },
  { pattern: /\b(hiphop\s*tamizha|adhi)\b/i, canonical: 'ஹிப்ஹாப் தமிழா' },
  { pattern: /\b(s\.?\s*a\.?\s*rajkumar|sa\s*rajkumar)\b/i, canonical: 'எஸ். ஏ. ராஜ்குமார்' },
  { pattern: /\b(bharadwaj)\b/i, canonical: 'பரத்வாஜ்' },
  { pattern: /\b(karthik\s*raja)\b/i, canonical: 'கார்த்திக் ராஜா' },
  { pattern: /\b(sam\s*c\.?\s*s\.?)\b/i, canonical: 'சாம் சி. எஸ்.' },
  { pattern: /\b(justin\s*prabhakaran)\b/i, canonical: 'ஜஸ்டின் பிரபாகரன்' },
];

const MOOD_PATTERNS: Array<{ pattern: RegExp; mood: TamilMood }> = [
  { pattern: /\b(kuthu|dance|party|mass|beat|folk|dappankuthu|dj|remix)\b/i, mood: 'Kuthu & Dance' },
  { pattern: /\b(gaana|gana|gramiya|village)\b/i, mood: 'Folk & Gaana' },
  { pattern: /\b(devotional|bhakti|amman|murugan|shiva|perumal|mantra|temple|god)\b/i, mood: 'Devotional' },
  { pattern: /\b(rain|mazhai|night|midnight|iravu|sleep|lullaby|chill)\b/i, mood: 'Rain & Night' },
  { pattern: /\b(bgm|theme|ost|instrumental|flute|violin|veena|score)\b/i, mood: 'BGM & Theme' },
  { pattern: /\b(sad|pathos|pain|soul|broken|emotional|sogam|pirivu)\b/i, mood: 'Soulful' },
  { pattern: /\b(love|kadhal|kaadhal|romantic|romance|duet)\b/i, mood: 'Romantic' },
  { pattern: /\b(melody|melodies|soft|evergreen|classic|soothing|unplugged)\b/i, mood: 'Melody' },
];

export function extractDriveFolderId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch?.[1]) return folderMatch[1];
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParamMatch?.[1]) return idParamMatch[1];
  if (/^[a-zA-Z0-9_-]{12,}$/.test(trimmed)) return trimmed;
  return trimmed;
}

function toTitleCaseIfAllCaps(text: string): string {
  const letters = text.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 3 && letters === letters.toUpperCase()) {
    return text
      .toLowerCase()
      .replace(/(^|\s)\S/g, (char) => char.toUpperCase());
  }
  return text;
}

const KNOWN_THIRD_PARTY_SITES =
  'masstamilan|starmusiq|sensongs|isaimini|isaiminiya|isaidub|tamilwire|tamiltunes|tamilmp3|tamilanda|tamilrockers|kuttyweb|kuttywap|pagalworld|pagalfree|mp3juices|mp3quack|mp3paw|musicmobi|loudtronix|songspk|songs\\.pk|downloadming|djpunjab|mr-?jatt|raagjatt|naasongs|atozmp3|webmusic|mymp3song|songslover|y2mate|savefrom|tubidy|waptrick|fakaza|trendybeatz|highqualitymp3|musiqclub|tamildada|tamilplay|tamilbeat|tamilkey|chennaimp3|southmp3|raaga|gaana|saavn|jiosaavn|wynk|hungama';

const TLD_LIST =
  'com|in|info|net|org|me|co|io|fm|mobi|to|tv|cc|ws|xyz|site|online|club|pro|live|biz|app|dev|tk|ml|ga|cf|gq|pw|pk|uk|us|au|ca|de|fr|ru|eu|asia|world|top|icu|vip|buzz|fun|store|blog|tech|space|link|click|download|songs|music|audio';

const BRACKETED_DOMAIN_CORE = `(?:https?:\\/\\/)?(?:www\\.)?[a-z0-9][a-z0-9-]{1,}(?:\\.[a-z0-9-]{2,})*\\.(?:${TLD_LIST})(?:\\.[a-z]{2,3})?(?![a-z0-9])`;

// For unbracketed standalone domains, disallow hyphens in the host unless explicitly prefixed with www./http(s)://
// so hyphen-separated song titles like "Allah-Un-Aanai-SomeSite.com" only strip "-SomeSite.com".
const STANDALONE_DOMAIN_CORE = `(?:(?:https?:\\/\\/|www\\.)[a-z0-9][a-z0-9-]{1,}(?:\\.[a-z0-9-]{2,})*|(?<![a-z0-9])[a-z0-9]{2,}(?:\\.[a-z0-9]{2,})*)\\.(?:${TLD_LIST})(?:\\.[a-z]{2,3})?(?![a-z0-9])`;

const BRACKETED_THIRD_PARTY_REGEX = new RegExp(
  `[-–—_|\\s]*[\\(\\[\\{][^\\)\\]\\}]*(?:${BRACKETED_DOMAIN_CORE}|\\b(?:${KNOWN_THIRD_PARTY_SITES})\\b|www\\.|https?:\\/\\/|free\\s*download|songs?\\s*download|mp3\\s*download)[^\\)\\]\\}]*[\\)\\]\\}]`,
  'gi'
);

const STANDALONE_SITE_REGEX = new RegExp(
  `[-–—_|@\\s]*\\b(?:${KNOWN_THIRD_PARTY_SITES})(?:\\.[a-z]{2,6})?\\b`,
  'gi'
);

const STANDALONE_DOMAIN_REGEX = new RegExp(
  `[-–—_|@\\s]*${STANDALONE_DOMAIN_CORE}`,
  'gi'
);

const DOWNLOAD_SPAM_REGEX =
  /[-–—_|\s]*\b(?:tamil\s+movie\s+mp3\s+songs?\s+download|movie\s+mp3\s+songs?\s+download|mp3\s+songs?\s+download|songs?\s+download|free\s+mp3\s+download|free\s+download|download\s+mp3)\b/gi;

function stripThirdPartyWatermarks(text: string): string {
  return text
    .replace(BRACKETED_THIRD_PARTY_REGEX, '')
    .replace(STANDALONE_SITE_REGEX, '')
    .replace(STANDALONE_DOMAIN_REGEX, '')
    .replace(DOWNLOAD_SPAM_REGEX, '')
    .replace(/[\(\[\{]?\b(?:320|256|192|128|96|64)\s*kbps\b[\)\]\}]?/gi, '')
    // Remove any leftover empty brackets/parentheses after stripping
    .replace(/[\(\[\{]\s*[-–—_|•,.\s]*[\)\]\}]/g, '');
}

export function formatSongTitle(rawTitle: string): string {
  const cleaned = stripThirdPartyWatermarks(
    rawTitle.replace(/\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i, '')
  )
    .replace(
      /^\s*tamil\s+old\s+songs\s*[-–—_|\s]*(?:70s\s*[-–—_\s]*80s\s*(?:special\s*)?[-–—_|\s]*)?/i,
      ''
    )
    .replace(/\b(audio\s+vol)\b/gi, 'Audio Vol')
    .replace(/\s*[-–—_]+\s*ARR\b/gi, '')
    .replace(/\s*[\(\[]\s*ARR\s*[\)\]]/gi, '')
    .replace(/\bARR\s*[-–—_]+\s*/gi, '')
    .replace(/\s+ARR$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/^[-–—_|•\s]+|[-–—_|•\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return toTitleCaseIfAllCaps(cleaned || rawTitle);
}

export function cleanFileTitle(fileName: string): string {
  let name = fileName.replace(/\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i, '');
  name = stripThirdPartyWatermarks(name)
    .replace(/\s*[-–—_]+\s*ARR\b/gi, '')
    .replace(/\s*[\(\[]\s*ARR\s*[\)\]]/gi, '')
    .replace(/\bARR\s*[-–—_]+\s*/gi, '')
    .replace(/\s+ARR$/i, '')
    .replace(/\(?\b(320\s*kbps|128\s*kbps|192\s*kbps|256\s*kbps|hq|hd|vbr|mp3|full\s*song|official\s*audio|lyric\s*video)\b\)?/gi, '')
    .replace(/[\(\[\{]\s*[-–—_|•,.\s]*[\)\]\}]/g, '')
    .replace(/^\d{1,3}[._]\s*/, '')
    .replace(/[_]+/g, ' ')
    .replace(/(?<=\S)-(?=\S)/g, ' ')
    .replace(/^[-–—_|•\s]+|[-–—_|•\s]+$/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return formatSongTitle(name || fileName.replace(/\.[^.]+$/, ''));
}

export function detectEra(text: string, year?: string): TamilEra {
  const yrNum = year ? parseInt(year, 10) : NaN;
  if (!Number.isNaN(yrNum)) {
    if (yrNum < 1990) return '1970s-80s Golden';
    if (yrNum < 2000) return '1990s Evergreen';
    if (yrNum < 2010) return '2000s Classics';
    if (yrNum < 2020) return '2010s Modern';
    return '2020s Fresh';
  }
  if (/\b(70s|80s|197\d|198\d|retro|vintage|old\s*gold)\b/i.test(text)) return '1970s-80s Golden';
  if (/\b(90s|199\d|nineties)\b/i.test(text)) return '1990s Evergreen';
  if (/\b(200\d|2k|2000s)\b/i.test(text)) return '2000s Classics';
  if (/\b(201\d|2010s)\b/i.test(text)) return '2010s Modern';
  if (/\b(202\d|latest|new|trending)\b/i.test(text)) return '2020s Fresh';
  return 'Uncategorized';
}

export function pickArtworkForMood(mood: TamilMood, seedString: string): string {
  if (mood === 'Kuthu & Dance' || mood === 'Folk & Gaana') return ARTWORK_ASSETS.kuthu;
  if (mood === 'Devotional' || mood === 'BGM & Theme') return ARTWORK_ASSETS.strings;
  if (mood === 'Rain & Night' || mood === 'Melody' || mood === 'Romantic') {
    return ARTWORK_ASSETS.melody;
  }
  let hash = 0;
  for (let i = 0; i < seedString.length; i++) {
    hash = (hash * 31 + seedString.charCodeAt(i)) | 0;
  }
  const pool = [
    ARTWORK_ASSETS.melody,
    ARTWORK_ASSETS.classic,
    ARTWORK_ASSETS.kuthu,
    ARTWORK_ASSETS.strings,
  ];
  return pool[Math.abs(hash) % pool.length];
}

export function inferTamilMetadata(fileName: string, folderPath: string) {
  const cleaned = cleanFileTitle(fileName);
  const fullContext = `${folderPath} ${fileName}`;

  const yearMatch = fullContext.match(/\b(19[6-9]\d|20[0-2]\d)\b/);
  const year = yearMatch?.[1] ?? '';

  let composer = 'தமிழ் இசை';
  for (const entry of COMPOSER_PATTERNS) {
    if (entry.pattern.test(fullContext)) {
      composer = entry.canonical;
      break;
    }
  }

  let mood: TamilMood = 'General';
  for (const entry of MOOD_PATTERNS) {
    if (entry.pattern.test(fullContext)) {
      mood = entry.mood;
      break;
    }
  }

  let title = cleaned;
  let movie = '';

  const dashParts = cleaned.split(/\s+-\s+/);
  const isCollectionOrVolume =
    dashParts.length >= 3 ||
    /\b(vol|volume|part|disc|cd|side|track|special|jukebox|hits|nonstop|medley)\b/i.test(cleaned) ||
    /^(tamil\s+(old|new|classic|islamic|christian|hindu|devotional)\s+songs?|old\s+songs?)$/i.test(
      dashParts[0]?.trim() || ''
    );
  if (dashParts.length >= 2 && !isCollectionOrVolume) {
    title = dashParts[0].trim();
    const tail = dashParts.slice(1).join(' - ').trim();
    // Avoid using composer acronym (like "Arr") as the movie name
    const isComposerOnly = COMPOSER_PATTERNS.some((p) => p.pattern.test(tail) && tail.length <= 16);
    if (!isComposerOnly) {
      movie = tail;
    }
  }

  if (!movie && folderPath) {
    const segments = folderPath.split('/').filter(Boolean);
    const leaf = segments[segments.length - 1];
    if (leaf && !/^(tamil|songs|mp3|music|drive|root|audio|தமிழ் பாடல்கள்)$/i.test(leaf.trim())) {
      movie = leaf.replace(/\(?\b(19|20)\d{2}\b\)?/g, '').trim();
    }
  }

  const era = detectEra(fullContext, year);
  const coverArt = pickArtworkForMood(mood, `${title}-${movie}-${composer}`);

  const tags: string[] = [];
  if (composer !== 'தமிழ் இசை') tags.push(composer);

  return {
    title: title || cleaned,
    movie: movie || 'தமிழ் தொகுப்பு',
    composer,
    singers: '',
    year,
    era,
    mood,
    tags,
    coverArt,
  };
}

export function applyAutoCleanToSong(song: Song): Song {
  const inferred = inferTamilMetadata(song.fileName, song.folderPath);
  return {
    ...song,
    title: inferred.title,
    movie: song.movie === 'தமிழ் தொகுப்பு' || !song.movie ? inferred.movie : song.movie,
    composer: song.composer === 'தமிழ் இசை' || !song.composer ? inferred.composer : song.composer,
    year: song.year || inferred.year,
    era: song.era === 'Uncategorized' ? inferred.era : song.era,
    mood: song.mood === 'General' ? inferred.mood : song.mood,
    tags: Array.from(new Set([...song.tags, ...inferred.tags])),
  };
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
