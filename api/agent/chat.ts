import type { IncomingMessage, ServerResponse } from 'http';

interface RagamProfile {
  tamil: string;
  english: string;
  aliases: string[];
  arohanam: string;
  avarohanam: string;
  mood?: string;
}

interface SongRagamEntry {
  pattern: RegExp;
  title: string;
  movie: string;
  composer: string;
  raagamTamil: string;
  raagamEnglish: string;
  arohanam: string;
  avarohanam: string;
  noteTamil: string;
}

export interface AgentActionDto {
  type:
    | 'set_transpose'
    | 'play_song'
    | 'toggle_play'
    | 'next_song'
    | 'prev_song'
    | 'open_modal'
    | 'set_category'
    | 'set_theme'
    | 'set_eq'
    | 'set_sleep';
  label: string;
  value?: string | number;
  autoExecute?: boolean;
}

export interface AgentRagamCardDto {
  songTitle?: string;
  movieOrArtist?: string;
  raagamTamil: string;
  raagamEnglish: string;
  arohanam?: string;
  avarohanam?: string;
  sruthi?: string;
  tempo?: string;
  sourceLabel: string;
}

const RAGAM_DB: RagamProfile[] = [
  { tamil: 'மோகனம்', english: 'Mohanam', aliases: ['mohanam', 'mohana', 'bhupali', 'bhoop'], arohanam: 'S R2 G3 P D2 S', avarohanam: 'S D2 P G3 R2 S', mood: 'இனிமை & மங்களம்' },
  { tamil: 'கல்யாணி', english: 'Kalyani', aliases: ['kalyani', 'mechakalyani', 'yaman', 'kalyan'], arohanam: 'S R2 G3 M2 P D2 N3 S', avarohanam: 'S N3 D2 P M2 G3 R2 S', mood: 'மகிழ்ச்சி & கம்பீரம்' },
  { tamil: 'சங்கராபரணம்', english: 'Shankarabharanam', aliases: ['shankarabharanam', 'sankarabharanam', 'bilawal'], arohanam: 'S R2 G3 M1 P D2 N3 S', avarohanam: 'S N3 D2 P M1 G3 R2 S', mood: 'உற்சாகம் & காவியம்' },
  { tamil: 'கரஹரப்பரியா', english: 'Kharaharapriya', aliases: ['kharaharapriya', 'karaharapriya', 'kafi'], arohanam: 'S R2 G2 M1 P D2 N2 S', avarohanam: 'S N2 D2 P M1 G2 R2 S', mood: 'பக்தி & கருணை' },
  { tamil: 'ஹம்சத்வனி', english: 'Hamsadhwani', aliases: ['hamsadhwani', 'hamsadwani'], arohanam: 'S R2 G3 P N3 S', avarohanam: 'S N3 P G3 R2 S', mood: 'புத்துணர்ச்சி & மங்களம்' },
  { tamil: 'ஹிந்தோளம்', english: 'Hindolam', aliases: ['hindolam', 'hindola', 'malkauns'], arohanam: 'S G2 M1 D1 N2 S', avarohanam: 'S N2 D1 M1 G2 S', mood: 'ஆழம் & இரவு' },
  { tamil: 'சுத்த தன்யாசி', english: 'Suddha Dhanyasi', aliases: ['suddha dhanyasi', 'shuddha dhanyasi', 'udayaravichandrika', 'dhani'], arohanam: 'S G2 M1 P N2 S', avarohanam: 'S N2 P M1 G2 S', mood: 'இளமை & மெல்லிசை' },
  { tamil: 'கீரவாணி', english: 'Keeravani', aliases: ['keeravani', 'kiravani', 'kirwani'], arohanam: 'S R2 G2 M1 P D1 N3 S', avarohanam: 'S N3 D1 P M1 G2 R2 S', mood: 'சோகம் & காதல்' },
  { tamil: 'சிந்துபைரவி', english: 'Sindhubhairavi', aliases: ['sindhubhairavi', 'sindhu bhairavi'], arohanam: 'S R2 G2 M1 P D1 N2 S', avarohanam: 'S N2 D1 P M1 G2 R1 S', mood: 'உணர்ச்சி & தாலாட்டு' },
  { tamil: 'மாயாமாளவகௌளை', english: 'Mayamalavagowla', aliases: ['mayamalavagowla', 'mayamalavagaula', 'bhairav'], arohanam: 'S R1 G3 M1 P D1 N3 S', avarohanam: 'S N3 D1 P M1 G3 R1 S', mood: 'விடியல் & பக்தி' },
  { tamil: 'ஹரிகாம்போஜி', english: 'Harikambhoji', aliases: ['harikambhoji', 'harikamboji', 'khamaj'], arohanam: 'S R2 G3 M1 P D2 N2 S', avarohanam: 'S N2 D2 P M1 G3 R2 S', mood: 'காதல் & மென்மை' },
  { tamil: 'நடபைரவி', english: 'Natabhairavi', aliases: ['natabhairavi', 'nadabhairavi', 'asavari'], arohanam: 'S R2 G2 M1 P D1 N2 S', avarohanam: 'S N2 D1 P M1 G2 R2 S', mood: 'இரவு & மெல்லிசை' },
  { tamil: 'ஹனுமத்தோடி / தோடி', english: 'Hanumatodi (Todi)', aliases: ['hanumatodi', 'todi', 'thodi'], arohanam: 'S R1 G2 M1 P D1 N2 S', avarohanam: 'S N2 D1 P M1 G2 R1 S', mood: 'கம்பீரம் & கருணை' },
  { tamil: 'ஆபேரி', english: 'Abheri', aliases: ['abheri', 'bhimpalasi', 'karnataka devagandhari'], arohanam: 'S G2 M1 P N2 S', avarohanam: 'S N2 D2 P M1 G2 R2 S', mood: 'இனிமை & ஏக்கம்' },
  { tamil: 'சிவரஞ்சனி', english: 'Shivaranjani', aliases: ['shivaranjani', 'sivaranjani'], arohanam: 'S R2 G2 P D2 S', avarohanam: 'S D2 P G2 R2 S', mood: 'வலி & காதல்' },
  { tamil: 'பூபாளம்', english: 'Bhoopalam', aliases: ['bhoopalam', 'bhupalam'], arohanam: 'S R1 G2 P D1 S', avarohanam: 'S D1 P G2 R1 S', mood: 'விடியற்காலை' },
  { tamil: 'சாருகேசி', english: 'Charukesi', aliases: ['charukesi', 'charukeshi'], arohanam: 'S R2 G3 M1 P D1 N2 S', avarohanam: 'S N2 D1 P M1 G3 R2 S', mood: 'ஏக்கம் & காதல்' },
  { tamil: 'சண்முகப்பிரியா', english: 'Shanmukhapriya', aliases: ['shanmukhapriya', 'shanmugapriya'], arohanam: 'S R2 G2 M2 P D1 N2 S', avarohanam: 'S N2 D1 P M2 G2 R2 S', mood: 'வீரம் & பக்தி' },
  { tamil: 'கல்யாணவசந்தம்', english: 'Kalyanavasantham', aliases: ['kalyanavasantham'], arohanam: 'S G2 M1 D1 N3 S', avarohanam: 'S N3 D1 P M1 G2 R2 S', mood: 'நேசம் & ஆழம்' },
  { tamil: 'மதுவந்தி', english: 'Madhuvanti', aliases: ['madhuvanti', 'madhuvanthi'], arohanam: 'S G2 M2 P N3 S', avarohanam: 'S N3 D2 P M2 G2 R2 S', mood: 'மாலை & ரொமான்ஸ்' },
  { tamil: 'வாசஸ்பதி', english: 'Vachaspati', aliases: ['vachaspati'], arohanam: 'S R2 G3 M2 P D2 N2 S', avarohanam: 'S N2 D2 P M2 G3 R2 S', mood: 'தெளிவு & இசை' },
  { tamil: 'சாரமதி', english: 'Saramati', aliases: ['saramati', 'saramathi'], arohanam: 'S R2 G2 M1 P D1 N2 S', avarohanam: 'S N2 D1 M1 G2 S', mood: 'சோகம் & ஆழம்' },
  { tamil: 'மத்யமாவதி', english: 'Madhyamavati', aliases: ['madhyamavati', 'madhyamavathi'], arohanam: 'S R2 M1 P N2 S', avarohanam: 'S N2 P M1 R2 S', mood: 'மங்களம் & அமைதி' },
  { tamil: 'ஆரபி', english: 'Arabhi', aliases: ['arabhi', 'aarabi'], arohanam: 'S R2 M1 P D2 S', avarohanam: 'S N3 D2 P M1 G3 R2 S', mood: 'மங்களம்' },
  { tamil: 'நாட்டை', english: 'Nattai', aliases: ['nattai', 'nata', 'naattai'], arohanam: 'S R3 G3 M1 P D3 N3 S', avarohanam: 'S N3 P M1 R3 S', mood: 'தொடக்கம் & வீரம்' },
  { tamil: 'ரீதிகௌளை', english: 'Reethigowlai', aliases: ['reethigowlai', 'reetigowla', 'ritigaula'], arohanam: 'S G2 R2 G2 M1 N2 D2 M1 N2 N2 S', avarohanam: 'S N2 D2 M1 G2 M1 P M1 G2 R2 S', mood: 'மென்மை & கருணை' },
  { tamil: 'காம்போஜி', english: 'Kambhoji', aliases: ['kambhoji', 'kamboji', 'kambodhi'], arohanam: 'S R2 G3 M1 P D2 S', avarohanam: 'S N2 D2 P M1 G3 R2 S', mood: 'மகிழ்ச்சி & மரபு' },
  { tamil: 'காபி', english: 'Kapi', aliases: ['kapi', 'kaapi', 'pilu'], arohanam: 'S R2 M1 P N3 S', avarohanam: 'S N2 D2 N2 P M1 G2 R2 S', mood: 'காதல் & உணர்ச்சி' },
  { tamil: 'பந்துவராளி', english: 'Pantuvarali', aliases: ['pantuvarali', 'kamavardhani', 'purvi'], arohanam: 'S R1 G3 M2 P D1 N3 S', avarohanam: 'S N3 D1 P M2 G3 R1 S', mood: 'கருணை & பக்தி' },
  { tamil: 'ஆனந்தபைரவி', english: 'Anandabhairavi', aliases: ['anandabhairavi', 'ananda bhairavi'], arohanam: 'S G2 R2 G2 M1 P D2 P S', avarohanam: 'S N2 D2 P M1 G2 R2 S', mood: 'தாலாட்டு & அமைதி' },
  { tamil: 'தர்பாரி கானடா', english: 'Darbari Kanada', aliases: ['darbari kanada', 'darbari', 'kanada'], arohanam: 'S R2 G2 M1 P D1 N2 S', avarohanam: 'S D1 N2 P M1 P G2 M1 R2 S', mood: 'இரவு & கம்பீரம்' },
  { tamil: 'தேஷ்', english: 'Desh', aliases: ['desh'], arohanam: 'S R2 M1 P N3 S', avarohanam: 'S N2 D2 P M1 G3 R2 S', mood: 'மழை & மகிழ்ச்சி' },
  { tamil: 'கம்மாஸ்', english: 'Khamas', aliases: ['khamas', 'khamaj'], arohanam: 'S M1 G3 M1 P D2 N2 S', avarohanam: 'S N2 D2 P M1 G3 R2 S', mood: 'காதல் & நளினம்' },
  { tamil: 'ஹம்சாநந்தி', english: 'Hamsanandi', aliases: ['hamsanandi', 'sohini'], arohanam: 'S R1 G3 M2 D2 N3 S', avarohanam: 'S N3 D2 M2 G3 R1 S', mood: 'மாலை & ஆழ்ந்த காதல்' },
  { tamil: 'பஹாடி', english: 'Pahadi', aliases: ['pahadi'], arohanam: 'S R2 G3 P D2 S', avarohanam: 'S N3 D2 P M1 G3 R2 S', mood: 'மலை & தென்றல்' },
  { tamil: 'பிலஹரி', english: 'Bilahari', aliases: ['bilahari'], arohanam: 'S R2 G3 P D2 S', avarohanam: 'S N3 D2 P M1 G3 R2 S', mood: 'காலை & உற்சாகம்' },
  { tamil: 'லதாங்கி', english: 'Latangi', aliases: ['latangi', 'lathangi'], arohanam: 'S R2 G3 M2 P D1 N3 S', avarohanam: 'S N3 D1 P M2 G3 R2 S', mood: 'உணர்ச்சி & தாகம்' },
  { tamil: 'சுபபந்துவராளி', english: 'Subhapantuvarali', aliases: ['subhapantuvarali', 'shubhapantuvarali', 'todi hindustani'], arohanam: 'S R1 G2 M2 P D1 N3 S', avarohanam: 'S N3 D1 P M2 G2 R1 S', mood: 'ஆழ்ந்த துக்கம் & பக்தி' },
  { tamil: 'அமிர்தவர்ஷினி', english: 'Amritavarshini', aliases: ['amritavarshini', 'amruthavarshini'], arohanam: 'S G3 M2 P N3 S', avarohanam: 'S N3 P M2 G3 S', mood: 'மழை & அருள்' },
  { tamil: 'ஆபோகி', english: 'Abhogi', aliases: ['abhogi'], arohanam: 'S R2 G2 M1 D2 S', avarohanam: 'S D2 M1 G2 R2 S', mood: 'தெளிவு & இனிமை' },
  { tamil: 'பிருந்தாவன சாரங்கா', english: 'Brindavana Saranga', aliases: ['brindavana saranga', 'vrindavani sarang'], arohanam: 'S R2 M1 P N3 S', avarohanam: 'S N2 P M1 R2 S', mood: 'மதியம் & புத்துணர்ச்சி' },
  { tamil: 'பெஹாக் / கேதார்', english: 'Behag', aliases: ['behag', 'bihag', 'kedar'], arohanam: 'S G3 M1 P N3 D2 N3 S', avarohanam: 'S N3 D2 P M2 G3 M1 G3 R2 S', mood: 'இரவு & காதல்' },
  { tamil: 'பாகேஸ்ரீ', english: 'Bageshri', aliases: ['bageshri', 'bageshwari', 'sriranjani'], arohanam: 'S G2 M1 D2 N2 S', avarohanam: 'S N2 D2 M1 P D2 G2 M1 R2 S', mood: 'நள்ளிரவு & காதல்' },
  { tamil: 'சரஸ்வதி', english: 'Saraswathi', aliases: ['saraswathi', 'saraswati'], arohanam: 'S R2 M2 P D2 S', avarohanam: 'S N2 D2 P M2 R2 S', mood: 'பக்தி & கல்வி' },
  { tamil: 'ஸ்ரீராகம்', english: 'Sri', aliases: ['sri raga', 'sri ragam', 'shree'], arohanam: 'S R2 M1 P N2 S', avarohanam: 'S N2 P D2 N2 P M1 R2 G2 R2 S', mood: 'மங்களம்' },
  { tamil: 'கானடா', english: 'Kanada', aliases: ['kanada'], arohanam: 'S R2 G2 M1 D2 N2 S', avarohanam: 'S N2 P M1 G2 M1 R2 S', mood: 'நளினம் & பக்தி' },
];

const CURATED_GLOBAL_SONGS: SongRagamEntry[] = [
  { pattern: /\bsundari\s*kannal\b/i, title: 'Sundari Kannal Oru Sethi', movie: 'Thalapathi (1991)', composer: 'Ilaiyaraaja', raagamTamil: 'கல்யாணி', raagamEnglish: 'Kalyani', arohanam: 'S R2 G3 M2 P D2 N3 S', avarohanam: 'S N3 D2 P M2 G3 R2 S', noteTamil: 'இளையராஜா கல்யாணி ராகத்தில் அமைத்த காவியப் பாடல்.' },
  { pattern: /\bjanani\s*janani\b/i, title: 'Janani Janani', movie: 'Thaai Mookaambikai (1982)', composer: 'Ilaiyaraaja', raagamTamil: 'கல்யாணி', raagamEnglish: 'Kalyani', arohanam: 'S R2 G3 M2 P D2 N3 S', avarohanam: 'S N3 D2 P M2 G3 R2 S', noteTamil: 'கல்யாணி ராகத்தில் அமைந்த புகழ்பெற்ற பக்திப் பாடல்.' },
  { pattern: /\bamma\s*endru\s*azhaikatha\b/i, title: 'Amma Endru Azhaikatha', movie: 'Mannan (1992)', composer: 'Ilaiyaraaja', raagamTamil: 'கல்யாணி', raagamEnglish: 'Kalyani', arohanam: 'S R2 G3 M2 P D2 N3 S', avarohanam: 'S N3 D2 P M2 G3 R2 S', noteTamil: 'கல்யாணி ராகத்தில் கே.ஜே. யேசுதாஸ் பாடிய பாடல்.' },
  { pattern: /\bpani\s*vizhum\b/i, title: 'Pani Vizhum Malar Vanam', movie: 'Ninaivellam Nithya (1982)', composer: 'Ilaiyaraaja', raagamTamil: 'நாட்டை / சலநாட்டை', raagamEnglish: 'Nattai (Chalanattai)', arohanam: 'S R3 G3 M1 P D3 N3 S', avarohanam: 'S N3 P M1 R3 S', noteTamil: 'நாட்டை ராகத்தில் அமைந்த மிகப் பிரபலமான பாடல்.' },
  { pattern: /\bpadariyae?n\s*padippariyae?n\b/i, title: 'Padariyen Padippariyen', movie: 'Sindhu Bhairavi (1985)', composer: 'Ilaiyaraaja', raagamTamil: 'சாரமதி', raagamEnglish: 'Saramati', arohanam: 'S R2 G2 M1 P D1 N2 S', avarohanam: 'S N2 D1 M1 G2 S', noteTamil: 'சாரமதி ராகத்தில் சித்ரா பாடிய தேசிய விருது பெற்ற பாடல்.' },
  { pattern: /\bpoonkadhavae|poongathave\b/i, title: 'Poongathave Thaal Thiravai', movie: 'Nizhalgal (1980)', composer: 'Ilaiyaraaja', raagamTamil: 'மாயாமாளவகௌளை', raagamEnglish: 'Mayamalavagowla', arohanam: 'S R1 G3 M1 P D1 N3 S', avarohanam: 'S N3 D1 P M1 G3 R1 S', noteTamil: 'மாயாமாளவகௌளை ராகத்தில் தீபன் சக்ரவர்த்தி & உமா ரமணன் பாடிய பாடல்.' },
  { pattern: /\bpillai\s*nila\b/i, title: 'Pillai Nila Irandum', movie: 'Neengal Kettavai (1984)', composer: 'Ilaiyaraaja', raagamTamil: 'மோகனம்', raagamEnglish: 'Mohanam', arohanam: 'S R2 G3 P D2 S', avarohanam: 'S D2 P G3 R2 S', noteTamil: 'மோகன ராகத்தில் அமைந்த இனிமையான தாலாட்டுப் பாடல்.' },
  { pattern: /\bninnukori\s*varnam\b/i, title: 'Ninnukori Varnam', movie: 'Agni Natchathiram (1988)', composer: 'Ilaiyaraaja', raagamTamil: 'மோகனம்', raagamEnglish: 'Mohanam', arohanam: 'S R2 G3 P D2 S', avarohanam: 'S D2 P G3 R2 S', noteTamil: 'மோகன ராக வர்ணத்தை அடிப்படையாகக் கொண்ட பாடல்.' },
  { pattern: /\bmandram\s*vandha\b/i, title: 'Mandram Vandha Thendralukku', movie: 'Mouna Raagam (1986)', composer: 'Ilaiyaraaja', raagamTamil: 'கீரவாணி', raagamEnglish: 'Keeravani', arohanam: 'S R2 G2 M1 P D1 N3 S', avarohanam: 'S N3 D1 P M1 G2 R2 S', noteTamil: 'கீரவாணி ராகத்தில் எஸ்.பி.பி பாடிய பாடல்.' },
  { pattern: /\bthenpandi\s*cheemayile\b/i, title: 'Thenpandi Cheemayile', movie: 'Nayakan (1987)', composer: 'Ilaiyaraaja', raagamTamil: 'சிந்துபைரவி / ரீதிகௌளை', raagamEnglish: 'Sindhubhairavi', arohanam: 'S R2 G2 M1 P D1 N2 S', avarohanam: 'S N2 D1 P M1 G2 R1 S', noteTamil: 'சிந்துபைரவி சாயலில் அமைந்த உணர்ச்சிப்பூர்வ பாடல்.' },
  { pattern: /\bmadhavi\s*pon\s*mayilal\b/i, title: 'Madhavi Pon Mayilal', movie: 'Iru Malargal (1967)', composer: 'M. S. Viswanathan', raagamTamil: 'கரஹரப்பரியா', raagamEnglish: 'Kharaharapriya', arohanam: 'S R2 G2 M1 P D2 N2 S', avarohanam: 'S N2 D2 P M1 G2 R2 S', noteTamil: 'கரஹரப்பரியா ராகத்தில் அமைந்த காலத்தால் அழியாத பாடல்.' },
  { pattern: /\bmarainthirunthu\s*paarkkum\b/i, title: 'Marainthirunthu Paarkkum', movie: 'Thillana Mohanambal (1968)', composer: 'K. V. Mahadevan', raagamTamil: 'சண்முகப்பிரியா', raagamEnglish: 'Shanmukhapriya', arohanam: 'S R2 G2 M2 P D1 N2 S', avarohanam: 'S N2 D1 P M2 G2 R2 S', noteTamil: 'சண்முகப்பிரியா ராகத்தில் பி. சுசீலா பாடிய கிளாசிக்கல் பாடல்.' },
  { pattern: /\bvaseegara\b/i, title: 'Vaseegara', movie: 'Minnale (2001)', composer: 'Harris Jayaraj', raagamTamil: 'நடபைரவி / ரீதிகௌளை சாயல்', raagamEnglish: 'Natabhairavi', arohanam: 'S R2 G2 M1 P D1 N2 S', avarohanam: 'S N2 D1 P M1 G2 R2 S', noteTamil: 'நடபைரவி ராகச் சாயலில் பாம்பே ஜெயஸ்ரீ பாடிய பாடல்.' },
  { pattern: /\bvenmathiye\b/i, title: 'Venmathiye', movie: 'Minnale (2001)', composer: 'Harris Jayaraj', raagamTamil: 'ரீதிகௌளை', raagamEnglish: 'Reethigowlai', arohanam: 'S G2 R2 G2 M1 N2 D2 M1 N2 N2 S', avarohanam: 'S N2 D2 M1 G2 M1 P M1 G2 R2 S', noteTamil: 'ரீதிகௌளை ராகச் சாயலில் அமைந்த பாடல்.' },
  { pattern: /\buyire\s*uyire\b/i, title: 'Uyire Uyire', movie: 'Bombay (1995)', composer: 'A. R. Rahman', raagamTamil: 'ஹரிகாம்போஜி / சாரமதி சாயல்', raagamEnglish: 'Harikambhoji', arohanam: 'S R2 G3 M1 P D2 N2 S', avarohanam: 'S N2 D2 P M1 G3 R2 S', noteTamil: 'பம்பாய் படத்தில் ஏ.ஆர். ரஹ்மான் அமைத்த பாடல்.' },
  { pattern: /\bmunbe\s*vaa\b/i, title: 'Munbe Vaa En Anbe Vaa', movie: 'Sillunu Oru Kaadhal (2006)', composer: 'A. R. Rahman', raagamTamil: 'சாருகேசி / தர்பாரி கானடா', raagamEnglish: 'Charukesi / Darbari Kanada', arohanam: 'S R2 G3 M1 P D1 N2 S', avarohanam: 'S N2 D1 P M1 G3 R2 S', noteTamil: 'ஸ்ரேயா கோஷல் & நரேஷ் ஐயர் பாடிய ராகச் சிறப்புமிக்க பாடல்.' },
  { pattern: /\bchinna\s*chinna\s*aasai\b/i, title: 'Chinna Chinna Aasai', movie: 'Roja (1992)', composer: 'A. R. Rahman', raagamTamil: 'சங்கராபரணம்', raagamEnglish: 'Shankarabharanam', arohanam: 'S R2 G3 M1 P D2 N3 S', avarohanam: 'S N3 D2 P M1 G3 R2 S', noteTamil: 'சங்கராபரண ராகத்தில் மின்மினி பாடிய எளிய இனிமையான பாடல்.' },
  { pattern: /\bvennilave\s*vennilave\b/i, title: 'Vennilave Vennilave', movie: 'Minsara Kanavu (1997)', composer: 'A. R. Rahman', raagamTamil: 'கீரவாணி', raagamEnglish: 'Keeravani', arohanam: 'S R2 G2 M1 P D1 N3 S', avarohanam: 'S N3 D1 P M1 G2 R2 S', noteTamil: 'கீரவாணி ராகத்தில் ஹரிஹரன் & சாதனா சர்கம் பாடிய பாடல்.' },
  { pattern: /\bkannalane|kehna\s*hi\s*kya\b/i, title: 'Kannalane / Kehna Hi Kya', movie: 'Bombay (1995)', composer: 'A. R. Rahman', raagamTamil: 'ஆபேரி / கரஹரப்பரியா', raagamEnglish: 'Abheri / Kharaharapriya', arohanam: 'S G2 M1 P N2 S', avarohanam: 'S N2 D2 P M1 G2 R2 S', noteTamil: 'சித்ரா பாடிய ஆபேரி / கரஹரப்பரியா ராகப் பாடல்.' },
  { pattern: /\bennavale\s*adi\s*ennavale\b/i, title: 'Ennavale Adi Ennavale', movie: 'Kaadhalan (1994)', composer: 'A. R. Rahman', raagamTamil: 'பெஹாக் / காம்போஜி', raagamEnglish: 'Behag / Kambhoji', arohanam: 'S G3 M1 P N3 D2 N3 S', avarohanam: 'S N3 D2 P M2 G3 M1 G3 R2 S', noteTamil: 'உன்னிகிருஷ்ணன் பாடிய கிளாசிக்கல் சாயல் கொண்ட பாடல்.' },
  { pattern: /\bpachai\s*nirame\b/i, title: 'Pachai Nirame', movie: 'Alaipayuthey (2000)', composer: 'A. R. Rahman', raagamTamil: 'ஹரிகாம்போஜி / தேஷ்', raagamEnglish: 'Harikambhoji / Desh', arohanam: 'S R2 M1 P N3 S', avarohanam: 'S N2 D2 P M1 G3 R2 S', noteTamil: 'தேஷ் & ஹரிகாம்போஜி ராகச் சாயலில் அமைந்த பாடல்.' },
  { pattern: /\bmargazhi\s*poove\b/i, title: 'Margazhi Poove', movie: 'May Madham (1994)', composer: 'A. R. Rahman', raagamTamil: 'ஹிந்தோளம்', raagamEnglish: 'Hindolam', arohanam: 'S G2 M1 D1 N2 S', avarohanam: 'S N2 D1 M1 G2 S', noteTamil: 'ஹிந்தோள ராகத்தில் ஷோபா சங்கர் பாடிய மெலடி.' },
  { pattern: /\bmalargale\s*malargale\b/i, title: 'Malargale Malargale', movie: 'Love Birds (1996)', composer: 'A. R. Rahman', raagamTamil: 'சரஸ்வதி / ரீதிகௌளை', raagamEnglish: 'Saraswathi / Reethigowlai', arohanam: 'S R2 M2 P D2 S', avarohanam: 'S N2 D2 P M2 R2 S', noteTamil: 'சரஸ்வதி ராகச் சாயலில் அமைந்த அழகிய பாடல்.' },
  { pattern: /\bagaya\s*vennilave\b/i, title: 'Agaya Vennilave', movie: 'Arangetra Velai (1990)', composer: 'Ilaiyaraaja', raagamTamil: 'ஹம்சத்வனி', raagamEnglish: 'Hamsadhwani', arohanam: 'S R2 G3 P N3 S', avarohanam: 'S N3 P G3 R2 S', noteTamil: 'ஹம்சத்வனி ராகத்தில் அமைந்த டூயட் பாடல்.' },
  { pattern: /\bsenthoo?ra\s*poove\b/i, title: 'Senthoora Poove', movie: '16 Vayathinile (1977)', composer: 'Ilaiyaraaja', raagamTamil: 'நடபைரவி', raagamEnglish: 'Natabhairavi', arohanam: 'S R2 G2 M1 P D1 N2 S', avarohanam: 'S N2 D1 P M1 G2 R2 S', noteTamil: 'நடபைரவி ராகத்தில் எஸ். ஜானகி பாடிய தேசிய விருதுப் பாடல்.' },
  { pattern: /\bsangeetha\s*megam\b/i, title: 'Sangeetha Megam', movie: 'Udhaya Geetham (1985)', composer: 'Ilaiyaraaja', raagamTamil: 'ஆபேரி / கரஹரப்பரியா', raagamEnglish: 'Abheri / Kharaharapriya', arohanam: 'S G2 M1 P N2 S', avarohanam: 'S N2 D2 P M1 G2 R2 S', noteTamil: 'உதய கீதம் படத்தில் எஸ்.பி.பி பாடிய பாடல்.' },
  { pattern: /\bsingara\s*velane\s*deva\b/i, title: 'Singara Velane Deva', movie: 'Konjum Salangai (1962)', composer: 'S. M. Subbaiah Naidu', raagamTamil: 'ஆபேரி', raagamEnglish: 'Abheri', arohanam: 'S G2 M1 P N2 S', avarohanam: 'S N2 D2 P M1 G2 R2 S', noteTamil: 'எஸ். ஜானகி பாடிய ஆபேரி ராகக் கிளாசிக்கல் பாடல்.' },
  { pattern: /\bkanmani\s*anbodu\b/i, title: 'Kanmani Anbodu Kadhalan', movie: 'Guna (1991)', composer: 'Ilaiyaraaja', raagamTamil: 'சங்கராபரணம்', raagamEnglish: 'Shankarabharanam', arohanam: 'S R2 G3 M1 P D2 N3 S', avarohanam: 'S N3 D2 P M1 G3 R2 S', noteTamil: 'சங்கராபரண ராகச் சாயலில் அமைந்த பாடல்.' },
  { pattern: /\bvatapi\s*ganapatim\b/i, title: 'Vatapi Ganapatim Bhaje', movie: 'Carnatic Kriti (Muthuswami Dikshitar)', composer: 'Muthuswami Dikshitar', raagamTamil: 'ஹம்சத்வனி', raagamEnglish: 'Hamsadhwani', arohanam: 'S R2 G3 P N3 S', avarohanam: 'S N3 P G3 R2 S', noteTamil: 'ஹம்சத்வனி ராகம் மற்றும் ஆதி தாளத்தில் அமைந்த கீர்த்தனை.' },
  { pattern: /\balaipayuthey?\s*kanna\b/i, title: 'Alaipayuthey Kanna', movie: 'Carnatic Kriti / Film', composer: 'Oothukkadu Venkata Kavi', raagamTamil: 'கானடா', raagamEnglish: 'Kanada', arohanam: 'S R2 G2 M1 D2 N2 S', avarohanam: 'S N2 P M1 G2 M1 R2 S', noteTamil: 'கானடா ராகம் மற்றும் ஆதி தாளத்தில் அமைந்த புகழ்பெற்ற பாடல்.' },
  { pattern: /\bkurai\s*ondrum\s*illai\b/i, title: 'Kurai Ondrum Illai', movie: 'Devotional Ragamalika', composer: 'Rajaji / K. V. Mahadevan / M.S.', raagamTamil: 'சிவரஞ்சனி, காபி, சிந்துபைரவி (ராகமாலிகை)', raagamEnglish: 'Shivaranjani / Kapi / Sindhubhairavi', arohanam: 'S R2 G2 P D2 S', avarohanam: 'S D2 P G2 R2 S', noteTamil: 'பல்லவி சிவரஞ்சனி, சரணங்கள் காபி மற்றும் சிந்துபைரவி ராகங்களில் அமைந்துள்ளது.' },
  { pattern: /\bennake\s*ennaka\b/i, title: 'Ennake Ennaka', movie: 'Jeans (1998)', composer: 'A. R. Rahman', raagamTamil: 'மோகனம் / கல்யாணி சாயல்', raagamEnglish: 'Mohanam', arohanam: 'S R2 G3 P D2 S', avarohanam: 'S D2 P G3 R2 S', noteTamil: 'மோகன சாயலில் அமைந்த மெல்லிசை டூயட் பாடல்.' },
  { pattern: /\btum\s*hi\s*ho\b/i, title: 'Tum Hi Ho', movie: 'Aashiqui 2 (2013)', composer: 'Mithoon', raagamTamil: 'நடபைரவி / ஆசாவரி சாயல் (F Minor)', raagamEnglish: 'Natabhairavi / Natural Minor', arohanam: 'S R2 G2 M1 P D1 N2 S', avarohanam: 'S N2 D1 P M1 G2 R2 S', noteTamil: 'நடபைரவி / இயற்கை மைனர் சுர அமைப்பில் உருவான பாடல்.' },
  { pattern: /\baaj\s*jaane\s*ki\s*zid\b/i, title: 'Aaj Jaane Ki Zid Na Karo', movie: 'Classical Ghazal', composer: 'Sohail Rana / Farida Khanum', raagamTamil: 'யமன் (கல்யாணி)', raagamEnglish: 'Yaman (Kalyani)', arohanam: 'S R2 G3 M2 P D2 N3 S', avarohanam: 'S N3 D2 P M2 G3 R2 S', noteTamil: 'ஹிந்துஸ்தானி யமன் (கர்நாடக கல்யாணி) ராகத்தில் அமைந்த கஸல்.' },
];

const KATTAI_NOTES = ['C (1 கட்டை)', 'C# (1½ கட்டை)', 'D (2 கட்டை)', 'D# (2½ கட்டை)', 'E (3 கட்டை)', 'F (4 கட்டை)', 'F# (4½ கட்டை)', 'G (5 கட்டை)', 'G# (5½ கட்டை)', 'A (6 கட்டை)', 'A# (6½ கட்டை)', 'B (7 கட்டை)'];

function shiftNoteLabel(sruthiNote?: string, transposeSemitones = 0): string | undefined {
  if (!sruthiNote) return undefined;
  const noteOrder = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const idx = noteOrder.indexOf(sruthiNote.toUpperCase());
  if (idx < 0) return sruthiNote;
  const shifted = (idx + transposeSemitones + 24) % 12;
  return KATTAI_NOTES[shifted];
}

function isMedleyTitle(title: string): boolean {
  return /\b(vol|volume|part|disc|jukebox|nonstop|medley|audio\s*vol)\b/i.test(title);
}

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk: Buffer) => {
      raw += chunk.toString('utf8');
      if (raw.length > 32768) raw = raw.slice(0, 32768);
    });
    req.on('end', () => {
      try {
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function findCuratedSong(text: string): SongRagamEntry | null {
  for (const entry of CURATED_GLOBAL_SONGS) {
    if (entry.pattern.test(text)) return entry;
  }
  return null;
}

function findRagamInText(text: string): RagamProfile | null {
  const lower = text.toLowerCase();
  for (const ragam of RAGAM_DB) {
    for (const alias of ragam.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`\\b${escaped}\\b`, 'i').test(lower)) {
        return ragam;
      }
    }
    if (text.includes(ragam.tamil)) {
      return ragam;
    }
  }
  return null;
}

async function fetchWithTimeout(url: string, timeoutMs = 3500): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'IsaiMazhaiMusicAgent/1.0 (https://tamilisaimazhai.vercel.app)',
        Accept: 'application/json',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function lookupGlobalSongOnWeb(songQuery: string): Promise<{
  ragam: RagamProfile | null;
  wikiTitle?: string;
  wikiSnippet?: string;
  itunesTitle?: string;
  itunesArtist?: string;
  itunesAlbum?: string;
}> {
  const cleanQuery = songQuery
    .replace(/\b(what|is|the|ragam|raga|of|for|song|find|tell|me|exact|global|music|in|tamil|please|enna|indha|paatu)\b/gi, ' ')
    .replace(/[?!.,"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleanQuery.length < 2) {
    return { ragam: null };
  }

  const wikiSearchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    `${cleanQuery} raga song`
  )}&srlimit=4&format=json&origin=*`;
  const wikiFallbackUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    cleanQuery
  )}&srlimit=3&format=json&origin=*`;
  const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
    cleanQuery
  )}&entity=song&limit=2`;

  const [wikiRes, wiki2Res, itunesRes] = await Promise.allSettled([
    fetchWithTimeout(wikiSearchUrl, 3200),
    fetchWithTimeout(wikiFallbackUrl, 3200),
    fetchWithTimeout(itunesUrl, 3200),
  ]);

  let itunesTitle: string | undefined;
  let itunesArtist: string | undefined;
  let itunesAlbum: string | undefined;

  if (itunesRes.status === 'fulfilled' && itunesRes.value.ok) {
    try {
      const itJson = (await itunesRes.value.json()) as {
        results?: Array<{ trackName?: string; artistName?: string; collectionName?: string }>;
      };
      const top = itJson.results?.[0];
      if (top) {
        itunesTitle = top.trackName;
        itunesArtist = top.artistName;
        itunesAlbum = top.collectionName;
      }
    } catch {
      // ignore iTunes parse error
    }
  }

  const candidatePageIds: number[] = [];
  let wikiTitle: string | undefined;
  let wikiSnippet: string | undefined;

  const collectWikiHits = async (resPromise: PromiseSettledResult<Response>) => {
    if (resPromise.status !== 'fulfilled' || !resPromise.value.ok) return;
    try {
      const data = (await resPromise.value.json()) as {
        query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
      };
      for (const hit of data.query?.search ?? []) {
        const snippetClean = (hit.snippet || '')
          .replace(/<[^>]+>/g, '')
          .replace(/&quot;/g, '"')
          .replace(/&#0?39;/g, "'")
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>');
        if (!wikiTitle) {
          wikiTitle = hit.title;
          wikiSnippet = snippetClean;
        }
        const quickRagam = findRagamInText(snippetClean);
        if (quickRagam) {
          wikiTitle = hit.title;
          wikiSnippet = snippetClean;
        }
        if (!candidatePageIds.includes(hit.pageid) && candidatePageIds.length < 3) {
          candidatePageIds.push(hit.pageid);
        }
      }
    } catch {
      // ignore
    }
  };

  await collectWikiHits(wikiRes);
  if (candidatePageIds.length === 0) {
    await collectWikiHits(wiki2Res);
  }

  if (wikiSnippet) {
    const r = findRagamInText(wikiSnippet);
    if (r) {
      return { ragam: r, wikiTitle, wikiSnippet, itunesTitle, itunesArtist, itunesAlbum };
    }
  }

  if (candidatePageIds.length > 0) {
    try {
      const extractUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&exintro=0&exchars=4500&pageids=${candidatePageIds.join(
        '|'
      )}&format=json&origin=*`;
      const extRes = await fetchWithTimeout(extractUrl, 3200);
      if (extRes.ok) {
        const extJson = (await extRes.json()) as {
          query?: { pages?: Record<string, { title?: string; extract?: string }> };
        };
        for (const page of Object.values(extJson.query?.pages ?? {})) {
          const text = page.extract || '';
          // Look near the song title or raga/ragam mentions first
          const sentences = text.split(/(?<=[.!?])\s+/);
          const relevant = sentences.filter((s) =>
            /raga|ragam|carnatic|scale|melakarta|composed|song/i.test(s)
          );
          const rRelevant = findRagamInText(relevant.join(' ')) || findRagamInText(text);
          if (rRelevant) {
            return {
              ragam: rRelevant,
              wikiTitle: page.title || wikiTitle,
              wikiSnippet: relevant[0] || wikiSnippet,
              itunesTitle,
              itunesArtist,
              itunesAlbum,
            };
          }
        }
      }
    } catch {
      // ignore extract failure
    }
  }

  return { ragam: null, wikiTitle, wikiSnippet, itunesTitle, itunesArtist, itunesAlbum };
}

function parseRequestedTranspose(msg: string): number | null {
  const trimmed = msg.trim();
  if (/^(transpose\s*)?(reset|0|original|normal)(\s*(transpose|st|semitone))?$/i.test(trimmed)) {
    return 0;
  }
  if (/reset.*transpose|transpose.*0|சாதாரண\s*சுருதி/i.test(trimmed)) {
    return 0;
  }
  const explicitMatch = trimmed.match(
    /(?:transpose|pitch|scale|key|கட்டை|சுருதி)?\s*([+-]\s*[1-6])(?:\s*(?:st|semitone|semitones|note|transpose))?/i
  );
  if (explicitMatch) {
    const val = parseInt(explicitMatch[1].replace(/\s+/g, ''), 10);
    if (Number.isFinite(val) && val >= -6 && val <= 6) {
      return val;
    }
  }
  return null;
}

function detectAppControlActions(
  message: string,
  matchedLibrarySongs: Array<{ id: string; title: string }>
): AgentActionDto[] {
  const lower = message.toLowerCase();
  const actions: AgentActionDto[] = [];

  const transposeVal = parseRequestedTranspose(message);
  if (transposeVal !== null) {
    const label = transposeVal > 0 ? `+${transposeVal}` : `${transposeVal}`;
    actions.push({
      type: 'set_transpose',
      label: `Transpose ${label}`,
      value: transposeVal,
      autoExecute: true,
    });
    return actions;
  }

  if (/\b(play\s+next|next\s+song|skip)\b/i.test(lower) || /அடுத்த\s*பாட/i.test(message)) {
    actions.push({ type: 'next_song', label: 'அடுத்த பாடல்', autoExecute: true });
  } else if (/\b(prev|previous\s+song)\b/i.test(lower) || /முந்தைய\s*பாட/i.test(message)) {
    actions.push({ type: 'prev_song', label: 'முந்தைய பாடல்', autoExecute: true });
  } else if (/^(pause|stop|நிறுத்து|play|resume|இசை)$/i.test(lower.trim())) {
    actions.push({ type: 'toggle_play', label: 'இசை / நிறுத்து', autoExecute: true });
  }

  if (
    (/\borange\b/i.test(lower) || /செம்மஞ்சள்|ஆரஞ்சு/.test(message)) &&
    (/\b(theme|color|mode)\b/i.test(lower) || /நிறம்|தீம்/.test(message))
  ) {
    actions.push({ type: 'set_theme', label: 'ஆரஞ்சு தீம்', value: 'sunset-orange', autoExecute: true });
  } else if (
    (/\b(dark|black)\b/i.test(lower) || /கருப்பு|இருள்/.test(message)) &&
    (/\b(theme|color|mode)\b/i.test(lower) || /நிறம்|தீம்/.test(message))
  ) {
    actions.push({ type: 'set_theme', label: 'இருள் தீம்', value: 'obsidian-lime', autoExecute: true });
  }

  if (/\b(open|show|go to)\s*(2k\s*songs?)\b/i.test(lower)) {
    actions.push({ type: 'set_category', label: '2k Songs', value: 'new', autoExecute: true });
  } else if (/\b(open|show|go to)\s*(80s|90s|old)\b/i.test(lower)) {
    actions.push({ type: 'set_category', label: '80s-90s', value: 'old', autoExecute: true });
  } else if (/\b(open|show|go to)\s*classic\b/i.test(lower)) {
    actions.push({ type: 'set_category', label: 'Classic', value: 'classic', autoExecute: true });
  } else if (/\b(open|show|go to)\s*devotional\b/i.test(lower)) {
    actions.push({ type: 'set_category', label: 'Devotional', value: 'devotional', autoExecute: true });
  }

  if (/\b(open|show)\s*ragam\b/i.test(lower) || /ராகம்\s*(திற|பார்)/.test(message)) {
    actions.push({ type: 'open_modal', label: 'ராகம் திரை திற', value: 'ragam', autoExecute: true });
  } else if (/\b(open|show)\s*(capture|mic)\b/i.test(lower) || /குரல்\s*பதிவு\s*திற/.test(message)) {
    actions.push({ type: 'open_modal', label: 'குரல் பதிவு திற', value: 'capture', autoExecute: true });
  } else if (/\b(open|show)\s*(developer|tariff)\b/i.test(lower)) {
    actions.push({ type: 'open_modal', label: 'Developer விவரம்', value: 'developer', autoExecute: true });
  }

  if (matchedLibrarySongs.length > 0 && (/\bplay\b/i.test(lower) || /இசை|கேள்/.test(message))) {
    actions.push({
      type: 'play_song',
      label: `இசை: ${matchedLibrarySongs[0].title}`,
      value: matchedLibrarySongs[0].id,
      autoExecute: true,
    });
  }

  return actions;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'Method not allowed.' }));
    return;
  }

  const body = await readJsonBody(req);
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message) {
    res.statusCode = 400;
    res.end(JSON.stringify({ error: 'Missing message.' }));
    return;
  }

  const ctx = (body.context && typeof body.context === 'object' ? body.context : {}) as {
    currentSong?: { title?: string; movie?: string; composer?: string; singers?: string; year?: string } | null;
    liveAnalysis?: {
      raagamTamil?: string;
      raagamEnglish?: string;
      arohanam?: string;
      avarohanam?: string;
      sruthiNote?: string;
      sruthiKattai?: string;
      sruthiHz?: number;
      tempoBpm?: number;
      timeSignature?: string;
      taalamTamil?: string;
      vocalActiveSwarasTamil?: string[];
    } | null;
    transposeSemitones?: number;
    isPlaying?: boolean;
    themeName?: string;
    totalSongs?: number;
    matchedLibrarySongs?: Array<{ id: string; title: string; movie?: string; composer?: string }>;
  };

  const matchedSongs = Array.isArray(ctx.matchedLibrarySongs) ? ctx.matchedLibrarySongs : [];
  const transposeNow = typeof ctx.transposeSemitones === 'number' ? ctx.transposeSemitones : 0;
  const directActions = detectAppControlActions(message, matchedSongs);

  // 1. Check if user explicitly asked for transpose command
  const transposeCmd = directActions.find((a) => a.type === 'set_transpose');
  if (transposeCmd) {
    const val = Number(transposeCmd.value ?? 0);
    const signStr = val > 0 ? `+${val}` : `${val}`;
    const shiftedSruthi = shiftNoteLabel(ctx.liveAnalysis?.sruthiNote, val);
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        reply:
          val === 0
            ? 'சுருதி மாற்றம் (Transpose) இயல்பான நிலைக்கு (0) மீட்டமைக்கப்பட்டது.'
            : `பாடல் சுருதி ${signStr} அரைச்சுரமாக (semitones) மாற்றப்பட்டது. தாள வேகம் மாறாமல் சுருதி மட்டும் உடனே ${
                val > 0 ? 'உயர்த்தப்பட்டு' : 'குறைக்கப்பட்டு'
              } இசைக்கிறது.${shiftedSruthi ? ` புதிய சுருதி: ${shiftedSruthi}.` : ''}`,
        actions: [
          transposeCmd,
          { type: 'set_transpose', label: '-2', value: -2 },
          { type: 'set_transpose', label: '-1', value: -1 },
          { type: 'set_transpose', label: '0', value: 0 },
          { type: 'set_transpose', label: '+1', value: 1 },
          { type: 'set_transpose', label: '+2', value: 2 },
        ],
        mode: 'kb',
      })
    );
    return;
  }

  // Gather curated & live web knowledge BEFORE calling Gemini or building deterministic reply
  const strippedSongTopic = message
    .replace(
      /\b(what|is|are|the|ragam|raga|arohanam|avarohanam|swara|swaras|sruthi|tempo|of|for|about|song|find|tell|me|exact|global|music|in|tamil|please|this|current|playing|now|enna|indha|paatu|which)\b/gi,
      ' '
    )
    .replace(/(இந்தப்?|தற்போதைய|இப்போது|பாடலின்|பாடல்|பாட்டு|இசைக்கும்|ராகம்|என்ன|சுருதி|வேகம்)/g, ' ')
    .replace(/[?!.,"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const wantsCurrentSongRagam =
    /\b(this\s+song|current\s+song|playing\s+song|now\s+playing|indha\s+paatu)\b/i.test(message) ||
    /இந்தப்?\s*பாட|இப்போது\s*(இசை|ஓடும்|பாடும்)|தற்போதைய\s*பாட/.test(message) ||
    (strippedSongTopic.length === 0 &&
      (/\b(ragam|raga|sruthi|tempo|swara)\b/i.test(message) || /ராகம்|சுருதி/.test(message)));

  const curatedFromMsg = findCuratedSong(message);
  const directRagamProfile = !curatedFromMsg ? findRagamInText(message) : null;
  const currentTitle = ctx.currentSong?.title || '';
  const curatedFromCurrent = currentTitle ? findCuratedSong(currentTitle) : null;

  const isRagamOrSongQuestion =
    /\b(ragam|raga|arohanam|avarohanam|swara|melakarta|sruthi|composer|who\s+sang|movie|song)\b/i.test(
      message
    ) ||
    /ராகம்|ஆரோகணம்|அவரோகணம்|சுரம்|பாடல்/.test(message) ||
    Boolean(curatedFromMsg || directRagamProfile);

  let webLookup: Awaited<ReturnType<typeof lookupGlobalSongOnWeb>> = { ragam: null };
  const queryForWeb = wantsCurrentSongRagam && currentTitle && !isMedleyTitle(currentTitle)
    ? `${currentTitle} ${ctx.currentSong?.movie || ''} ${ctx.currentSong?.composer || ''}`
    : !curatedFromMsg && !directRagamProfile && isRagamOrSongQuestion && !wantsCurrentSongRagam
    ? message
    : '';

  if (queryForWeb) {
    webLookup = await lookupGlobalSongOnWeb(queryForWeb);
  }

  // 2. If GEMINI_API_KEY or AI_GATEWAY_API_KEY is configured, give full rich AI synthesis grounded with live context + web lookup
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  const hasGemini = Boolean(geminiKey && geminiKey !== 'MY_GEMINI_API_KEY');

  let builtRagamCard: AgentRagamCardDto | undefined;
  if (wantsCurrentSongRagam) {
    if (curatedFromCurrent) {
      builtRagamCard = {
        songTitle: curatedFromCurrent.title,
        movieOrArtist: `${curatedFromCurrent.movie} · ${curatedFromCurrent.composer}`,
        raagamTamil: curatedFromCurrent.raagamTamil,
        raagamEnglish: curatedFromCurrent.raagamEnglish,
        arohanam: curatedFromCurrent.arohanam,
        avarohanam: curatedFromCurrent.avarohanam,
        sruthi: shiftNoteLabel(ctx.liveAnalysis?.sruthiNote, transposeNow) || ctx.liveAnalysis?.sruthiKattai,
        tempo: ctx.liveAnalysis?.tempoBpm ? `${ctx.liveAnalysis.tempoBpm} BPM (${ctx.liveAnalysis.timeSignature || '4/4'})` : undefined,
        sourceLabel: 'Curated Musicology + Live Audio',
      };
    } else if (webLookup.ragam && currentTitle) {
      builtRagamCard = {
        songTitle: currentTitle,
        movieOrArtist: ctx.currentSong?.composer || webLookup.itunesArtist || ctx.currentSong?.movie,
        raagamTamil: webLookup.ragam.tamil,
        raagamEnglish: webLookup.ragam.english,
        arohanam: webLookup.ragam.arohanam,
        avarohanam: webLookup.ragam.avarohanam,
        sruthi: shiftNoteLabel(ctx.liveAnalysis?.sruthiNote, transposeNow) || ctx.liveAnalysis?.sruthiKattai,
        tempo: ctx.liveAnalysis?.tempoBpm ? `${ctx.liveAnalysis.tempoBpm} BPM` : undefined,
        sourceLabel: 'Global Web + Live DSP',
      };
    } else if (ctx.liveAnalysis?.raagamEnglish) {
      builtRagamCard = {
        songTitle: currentTitle || 'தற்போதைய பாடல்',
        movieOrArtist: ctx.currentSong?.composer,
        raagamTamil: ctx.liveAnalysis.raagamTamil || ctx.liveAnalysis.raagamEnglish,
        raagamEnglish: ctx.liveAnalysis.raagamEnglish,
        arohanam: ctx.liveAnalysis.arohanam,
        avarohanam: ctx.liveAnalysis.avarohanam,
        sruthi: shiftNoteLabel(ctx.liveAnalysis.sruthiNote, transposeNow) || ctx.liveAnalysis.sruthiKattai,
        tempo: ctx.liveAnalysis.tempoBpm
          ? `${ctx.liveAnalysis.tempoBpm} BPM (${ctx.liveAnalysis.timeSignature || '4/4'})`
          : undefined,
        sourceLabel: 'Live Web Audio DSP',
      };
    }
  } else if (curatedFromMsg) {
    builtRagamCard = {
      songTitle: curatedFromMsg.title,
      movieOrArtist: `${curatedFromMsg.movie} · ${curatedFromMsg.composer}`,
      raagamTamil: curatedFromMsg.raagamTamil,
      raagamEnglish: curatedFromMsg.raagamEnglish,
      arohanam: curatedFromMsg.arohanam,
      avarohanam: curatedFromMsg.avarohanam,
      sourceLabel: 'Global Ragam Knowledge',
    };
  } else if (webLookup.ragam) {
    builtRagamCard = {
      songTitle: webLookup.itunesTitle || webLookup.wikiTitle || message,
      movieOrArtist:
        webLookup.itunesArtist && webLookup.itunesAlbum
          ? `${webLookup.itunesAlbum} · ${webLookup.itunesArtist}`
          : webLookup.itunesArtist || webLookup.wikiTitle,
      raagamTamil: webLookup.ragam.tamil,
      raagamEnglish: webLookup.ragam.english,
      arohanam: webLookup.ragam.arohanam,
      avarohanam: webLookup.ragam.avarohanam,
      sourceLabel: 'Live Global Web (Wikipedia + Music)',
    };
  } else if (directRagamProfile) {
    builtRagamCard = {
      songTitle: `${directRagamProfile.tamil} (${directRagamProfile.english})`,
      movieOrArtist: directRagamProfile.mood,
      raagamTamil: directRagamProfile.tamil,
      raagamEnglish: directRagamProfile.english,
      arohanam: directRagamProfile.arohanam,
      avarohanam: directRagamProfile.avarohanam,
      sourceLabel: 'Carnatic Raga Reference',
    };
  }

  if (hasGemini) {
    try {
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey: geminiKey });

      const systemPrompt = [
        'You are the built-in AI Music Assistant ("இசை மழை AI") inside the Tamil Audio Player "இசை மழை" (Isai Mazhai).',
        'Answer user questions accurately in Tamil (or English if the user asks in English) in concise, helpful paragraphs.',
        'App features you know & can explain:',
        '- Categories: 2k Songs, 80s-90s, Classic, Devotional (Hindu/Islamic/Christian).',
        '- Transpose: Users can shift playback pitch from -6 to +6 semitones (+1, +2, -1, -2, etc.) cleanly without changing tempo using the Transpose pill in the phone player or by asking you.',
        '- Ragam circle: Shows live Ragam, Arohanam, Avarohanam, Sruthi, Tempo, Taalam, live Swara transcription, PNG swara download, MIDI (Violin/Piano/Flute), and SF2 MP3 Ringtone export.',
        '- Capture circle: Voice-only mic capture for male/female voices with Metronome, Sruthi pitch reference, and Gamaka swaras.',
        '- Developer circle: VAVA Harmonic Labs service tariff details.',
        '- Offline downloads, favorites, playlists, Equalizer, Sleep timer, 6 themes (including Orange & Dark).',
        `Live Player State: ${JSON.stringify({
          currentSong: ctx.currentSong || null,
          isPlaying: ctx.isPlaying,
          transposeSemitones: transposeNow,
          liveAnalysis: ctx.liveAnalysis || null,
          matchedLibrarySongs: matchedSongs.slice(0, 5),
        })}`,
        webLookup.wikiSnippet || webLookup.itunesTitle
          ? `Live Global Web Grounding: ${JSON.stringify(webLookup)}`
          : '',
        builtRagamCard ? `Resolved Ragam Match: ${JSON.stringify(builtRagamCard)}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const geminiResp = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `${systemPrompt}\n\nUser Question: ${message}`,
      });
      const aiText = geminiResp.text?.trim();
      if (aiText) {
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            reply: aiText,
            ragamCard: builtRagamCard,
            actions: directActions.length > 0 ? directActions : undefined,
            mode: 'gemini',
          })
        );
        return;
      }
    } catch {
      // Gracefully fall through to deterministic web+kb responder below
    }
  }

  // 3. Deterministic Intelligent Responder (Live Web Grounding + Curated Carnatic KB + App Assistant)
  const replyParts: string[] = [];
  const suggestedActions: AgentActionDto[] = [...directActions];

  if (wantsCurrentSongRagam) {
    if (!ctx.currentSong) {
      replyParts.push(
        'தற்போது எந்தப் பாடலும் தேர்ந்தெடுக்கப்படவில்லை. முதலில் பாடல் பட்டியலில் இருந்து ஒரு பாடலை Play செய்யவும் — அதன் ராகம், சுருதி, தாளம் மற்றும் ஸ்வரங்களை உடனே கூறுகிறேன்!'
      );
      suggestedActions.push({ type: 'set_category', label: '2k Songs திற', value: 'new' });
    } else if (builtRagamCard) {
      const medleyNote = isMedleyTitle(currentTitle)
        ? ' (குறிப்பு: இது தொகுப்பு/Medley கோப்பு என்பதால் நேரலை ஒலியிலிருந்து ராகம் கணிக்கப்பட்டுள்ளது.)'
        : '';
      replyParts.push(
        `"${builtRagamCard.songTitle}" பாடலின் ராகம்: ${builtRagamCard.raagamTamil} (${builtRagamCard.raagamEnglish}).${medleyNote}`
      );
      if (curatedFromCurrent?.noteTamil) {
        replyParts.push(curatedFromCurrent.noteTamil);
      }
      if (transposeNow !== 0 && builtRagamCard.sruthi) {
        replyParts.push(
          `தற்போதைய Transpose: ${transposeNow > 0 ? `+${transposeNow}` : transposeNow} (மாறிய சுருதி: ${builtRagamCard.sruthi}).`
        );
      }
      suggestedActions.push(
        { type: 'open_modal', label: 'ராகம் & ஸ்வரம் திற', value: 'ragam' },
        { type: 'set_transpose', label: '+1', value: 1 },
        { type: 'set_transpose', label: '+2', value: 2 },
        { type: 'set_transpose', label: '-1', value: -1 }
      );
    } else {
      replyParts.push(
        `"${currentTitle}" பாடலை Play செய்து சில வினாடிகள் இசைக்க விடவும் — நேரலை ஆடியோ பகுப்பாய்வு ராகம், சுருதி மற்றும் வேகத்தைக் கணித்துத் தரும்.`
      );
      suggestedActions.push({ type: 'open_modal', label: 'ராகம் திரை திற', value: 'ragam' });
    }
  } else if (curatedFromMsg) {
    replyParts.push(
      `"${curatedFromMsg.title}" (${curatedFromMsg.movie} · ${curatedFromMsg.composer}) பாடல் ${curatedFromMsg.raagamTamil} (${curatedFromMsg.raagamEnglish}) ராகத்தில் அமைந்துள்ளது.`
    );
    replyParts.push(curatedFromMsg.noteTamil);
  } else if (webLookup.ragam && builtRagamCard) {
    replyParts.push(
      `உலகளாவிய இசைத் தகவலின்படி "${builtRagamCard.songTitle}" பாடல் ${webLookup.ragam.tamil} (${webLookup.ragam.english}) ராகத்தை அடிப்படையாகக் கொண்டது.`
    );
    if (webLookup.wikiSnippet) {
      replyParts.push(webLookup.wikiSnippet);
    }
  } else if (directRagamProfile) {
    replyParts.push(
      `${directRagamProfile.tamil} (${directRagamProfile.english}) ராகம்: ${directRagamProfile.mood || 'கர்நாடக இசை ராகம்'}.`
    );
  } else if (/\b(transpose|pitch|scale|semitone)\b/i.test(message) || /சுருதி|மாற்றம்/.test(message)) {
    replyParts.push(
      'இந்த Audio Player-ல் பாடலின் வேகம் (Tempo) மாறாமல் சுருதியை மட்டும் -6 முதல் +6 அரைச்சுரங்கள் (+1, +2, -1, -2) வரை நேரலையில் மாற்றலாம். பிளேயரில் உள்ள Transpose (♫) பொத்தானை அழுத்தவும் அல்லது கீழே உள்ள பொத்தான்களைத் தட்டவும்:'
    );
    suggestedActions.push(
      { type: 'set_transpose', label: '-2', value: -2 },
      { type: 'set_transpose', label: '-1', value: -1 },
      { type: 'set_transpose', label: '0 (இயல்பு)', value: 0 },
      { type: 'set_transpose', label: '+1', value: 1 },
      { type: 'set_transpose', label: '+2', value: 2 }
    );
  } else if (/\b(midi|ringtone|mp3|swara|swaras|sf2|export)\b/i.test(message) || /பதிவிறக்க|ரிங்டோன்|ஸ்வர|சுர/.test(message)) {
    replyParts.push(
      'ராகம் (Ragam) அல்லது Capture திரையில் பாடல்/குரல் ஸ்வரங்களை PNG, MIDI (வயலின், பியானோ, புல்லாங்குழல்), மற்றும் Masterpiece SF2 இசைக்கருவிகளுடன் MP3 ரிங்டோனாகவும் பதிவிறக்கம் செய்யலாம்.'
    );
    suggestedActions.push(
      { type: 'open_modal', label: 'ராகம் திரை திற', value: 'ragam' },
      { type: 'open_modal', label: 'குரல் பதிவு திற', value: 'capture' }
    );
  } else if (/\b(capture|mic|record|sing|voice|metronome|gamaka)\b/i.test(message) || /பாட|குரல்|மைக்/.test(message)) {
    replyParts.push(
      'Capture வட்டத்தை அழுத்தி பின்னணி இசையின்றி மைக் மூலம் பாடினால் (ஆண்/பெண், குறைந்த ஒலியிலும்) சுரங்கள், கமகங்கள், ராகம், சுருதி மற்றும் தாள வேகம் துல்லியமாகப் பதிவாகும். பயிற்சிக்கு மெட்ரோனோம் & ஆதார சுருதி உள்ளது!'
    );
    suggestedActions.push({ type: 'open_modal', label: 'Capture திற', value: 'capture' });
  } else if (/\b(theme|color|orange|dark)\b/i.test(message) || /நிறம்|தீம்|ஆரஞ்சு/.test(message)) {
    replyParts.push(
      'மேலே உள்ள வண்ணத் தீம் (Palette) பொத்தானை அழுத்தி இருள் தீம்கள், பகல் எலுமிச்சை, அல்லது செம்மஞ்சள் ஒளி (Orange) தீமைத் தேர்ந்தெடுக்கலாம்.'
    );
    suggestedActions.push(
      { type: 'set_theme', label: 'ஆரஞ்சு தீம்', value: 'sunset-orange' },
      { type: 'set_theme', label: 'இருள் தீம்', value: 'obsidian-lime' }
    );
  } else if (/\b(developer|price|cost|tariff|contact)\b/i.test(message) || /விலை|தொடர்பு|கட்டண/.test(message)) {
    replyParts.push(
      'Developer வட்டத்தில் VAVA Harmonic Labs (காரைக்கால்) நிறுவனத்தின் முழு சேவை மற்றும் கட்டண விவரங்களைப் பார்க்கலாம்.'
    );
    suggestedActions.push({ type: 'open_modal', label: 'Developer விவரம்', value: 'developer' });
  } else if (/\b(features|help|about|how|guide)\b/i.test(message) || /அம்சங்கள்|உதவி|பற்றி|எப்படி/.test(message)) {
    replyParts.push(
      'இசை மழை (Isai Mazhai) முக்கிய அம்சங்கள்:\n• 2k Songs, 80s-90s, Classic, Devotional பாடல்கள் & ஆஃப்லைன் சேமிப்பு\n• +1/+2/-1/-2 Transpose (தாள வேகம் மாறாமல் சுருதி மாற்றம்)\n• Ragam & Capture: நேரலை ராகம், சுருதி, கமக ஸ்வரங்கள், MIDI & SF2 Ringtone பதிவிறக்கம்\n• VAVA Harmonic Labs Developer விவரம் & Orange/Dark தீம்கள்'
    );
    suggestedActions.push(
      { type: 'set_transpose', label: '+2 Transpose', value: 2 },
      { type: 'open_modal', label: 'ராகம் திற', value: 'ragam' },
      { type: 'open_modal', label: 'Capture திற', value: 'capture' }
    );
  } else if (matchedSongs.length > 0) {
    replyParts.push(
      `உங்கள் கேள்விக்குத் தொடர்புடைய ${matchedSongs.length} பாடல்கள் செயலியில் கிடைத்துள்ளன:`
    );
    for (const s of matchedSongs.slice(0, 3)) {
      suggestedActions.push({ type: 'play_song', label: `▶ ${s.title}`, value: s.id });
    }
  } else if (webLookup.itunesTitle || webLookup.wikiTitle) {
    const songName = webLookup.itunesTitle || webLookup.wikiTitle;
    const extra = [webLookup.itunesAlbum, webLookup.itunesArtist].filter(Boolean).join(' · ');
    replyParts.push(
      `உலகளாவிய இசைத் தேடலில் "${songName}"${extra ? ` (${extra})` : ''} கிடைத்தது.${
        webLookup.wikiSnippet ? ` ${webLookup.wikiSnippet}` : ''
      } இதற்கான துல்லிய ராகக் குறிப்பு பொது விக்கிபீடியா பதிவில் நேரடியாகக் குறிப்பிடப்படவில்லை; எனினும் சுரங்களைக் கணிக்க பாடலை Capture அல்லது Ragam மூலம் பகுப்பாய்வு செய்யலாம்.`
    );
  } else {
    replyParts.push(
      'வணக்கம்! நான் இசை மழை AI உதவியாளர். நீங்கள் கேட்கலாம்:\n• "இந்தப் பாடலின் ராகம் என்ன?"\n• "Sundari Kannal Oru Sethi ragam?" (உலகின் எந்தப் பாடலின் ராகமும்)\n• "+2 transpose" / "-1 transpose" (சுருதி மாற்றம்)\n• பாடல் தேடல், Ragam/Capture/MIDI/Ringtone/Theme உதவி'
    );
    suggestedActions.push(
      { type: 'set_transpose', label: '+2 Transpose', value: 2 },
      { type: 'set_transpose', label: '-1 Transpose', value: -1 },
      { type: 'open_modal', label: 'ராகம் திற', value: 'ragam' }
    );
  }

  res.statusCode = 200;
  res.end(
    JSON.stringify({
      reply: replyParts.join('\n\n'),
      ragamCard: builtRagamCard,
      actions: suggestedActions.length > 0 ? suggestedActions : undefined,
      mode: webLookup.ragam || webLookup.itunesTitle || webLookup.wikiTitle ? 'web+kb' : 'kb',
    })
  );
}
