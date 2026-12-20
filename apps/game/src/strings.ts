// Every string the player can see. All of it is Urdu (hard rule 2); numbers use Western digits.
import shared from './share-strings.json';
import type { PlayerLayer } from './config';

export const REGION_NAMES: Record<string, string> = shared.regions;
export const PROVINCE_NAMES: Record<string, string> = { ...shared.regions, islamabad: 'اسلام آباد' };

export const KIND_NAMES: Record<string, string> = {
  city: 'شہر',
  district: 'ضلع',
  mountain: 'پہاڑ',
  pass: 'درہ',
  glacier: 'گلیشیئر',
  valley: 'وادی',
  lake: 'جھیل',
  dam: 'ڈیم',
  park: 'قومی پارک',
  desert: 'صحرا',
  island: 'جزیرہ',
  fort: 'قلعہ',
  mosque: 'مسجد',
  shrine: 'مزار',
  archaeological: 'آثارِ قدیمہ',
  monument: 'یادگار',
  heritage: 'تاریخی مقام',
};

export const LAYER_NAMES: Record<PlayerLayer, string> = {
  provinceLines: 'صوبوں کی حدیں',
  districtLines: 'اضلاع کی حدیں',
  elevation: 'بلندی',
  rivers: 'دریا',
  lakes: 'جھیلیں',
  roads: 'سڑکیں',
  labels: 'دریاؤں اور موٹروے کے نام',
};

export const S = {
  name: shared.name,
  tagline: shared.tagline,
  loading: 'نقشہ لوڈ ہو رہا ہے',
  loadFailed: 'نقشہ لوڈ نہیں ہو سکا۔ براہِ کرم صفحہ دوبارہ کھولیں۔',
  retry: 'دوبارہ کوشش کریں',
  howTo: 'ہم ایک جگہ کا نام بتائیں گے، آپ نقشے پر بتائیں کہ وہ کہاں ہے۔',
  region: 'علاقہ',
  allPakistan: 'پورا پاکستان',
  questions: 'سوالات کی تعداد',
  start: 'کھیل شروع کریں',
  credits: 'ماخذ اور شکریہ',
  inviteHeading: 'دوستوں کو بھی بتائیں',
  questionOf: (n: number, total: number) => `سوال ${n} (کل ${total})`,
  tapMap: 'نقشے پر وہ جگہ چھوئیں جہاں آپ کے خیال میں یہ واقع ہے',
  movePin: 'نشان بدلنے کے لیے نقشے پر دوبارہ چھوئیں',
  confirm: 'تصدیق کریں',
  hint: 'اشارہ',
  hintNote: 'اشارہ لینے پر زیادہ سے زیادہ 70 پوائنٹس ملیں گے',
  province: 'صوبہ',
  exact: 'بالکل درست!',
  kmAway: (km: number) => `${km.toLocaleString('en-US')} کلومیٹر دور`,
  next: 'اگلا سوال',
  seeResult: 'نتیجہ دیکھیں',
  layers: 'نقشے کی تہیں',
  resetView: 'پورا نقشہ',
  quit: 'کھیل ختم کریں',
  close: 'بند کریں',
  yourScore: 'آپ کا اسکور',
  outOf: shared.outOf,
  verdict: (score: number) =>
    score >= 90 ? 'شاندار! آپ پاکستان کو خوب جانتے ہیں۔' : score >= 70 ? 'بہت خوب!' : score >= 40 ? 'اچھی کوشش!' : 'مشق جاری رکھیں، اگلی بار بہتر ہوگا۔',
  shareHeading: 'اپنا اسکور شیئر کریں',
  whatsapp: 'واٹس ایپ',
  facebook: 'فیس بک',
  linkedin: 'لنکڈ اِن',
  shareMore: 'مزید طریقے',
  copyLink: 'لنک کاپی کریں',
  copied: 'لنک کاپی ہو گیا',
  saveImage: 'تصویر محفوظ کریں',
  scoreCardAlt: 'اسکور کارڈ',
  playAgain: 'دوبارہ کھیلیں',
  home: 'شروع کا صفحہ',
  yourAnswers: 'آپ کے جوابات',
  points: (p: number) => `${p} پوائنٹس`,
  withHint: 'اشارے کے ساتھ',
  photoAlt: (name: string) => `${name} کی تصویر`,
  back: 'واپس',
  creditsPhotos: 'تصاویر',
  creditsPhotosNone: 'ابھی کھیل میں کوئی تصویر شامل نہیں۔ تصاویر شامل ہونے پر ہر تصویر کا مصنف، لائسنس اور ماخذ یہاں درج ہوگا۔',
  creditsData: 'ڈیٹا',
  creditsDataIntro: 'نقشہ اور مقامات ان ذرائع سے تیار کیے گئے ہیں:',
  creditsLibraries: 'لائبریریاں',
  creditsLibrariesIntro: 'یہ کھیل ان اوپن سورس لائبریریوں سے بنا ہے:',
  license: 'لائسنس',
};

/** Data sources for the credits screen. Proper names stay in Latin script (hard rule 2). */
export const DATA_CREDITS: Array<{ name: string; license: string; use: string }> = [
  { name: 'UN OCHA — Pakistan Subnational Administrative Boundaries', license: 'CC BY-IGO', use: 'سرحد، صوبوں اور اضلاع کی حدیں' },
  { name: 'Natural Earth', license: 'Public Domain', use: 'دریا، جھیلیں اور سڑکیں' },
  { name: 'Terrain Tiles (Mapzen, AWS Open Data)', license: 'Open data; see its attribution list', use: 'بلندی' },
  { name: 'Wikidata', license: 'CC0', use: 'مقامات کے نام اور محلِ وقوع' },
  { name: 'Pakistan Bureau of Statistics — Census 2023', license: '', use: 'شہروں کی آبادی' },
  { name: 'Noto Nastaliq Urdu', license: 'OFL-1.1', use: 'خط' },
];
