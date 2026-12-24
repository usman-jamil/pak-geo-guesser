# Revision 2: new Urdu text to review

Every line below was written by a model and has not been read by a native reader. None of it is marked verified anywhere. The left column is the key in the source file; fix the text there.

## `apps/game/src/strings.ts`

| Key | Text |
|---|---|
| `dailyHeading` | 'آج کا چیلنج' |
| `dailyIntro` | 'ہر روز 5 نئے مقامات، سب کھلاڑیوں کے لیے ایک جیسے۔' |
| `dailyPlay` | 'آج کا چیلنج کھیلیں' |
| `dailyResume` | (n: number, total: number) => `چیلنج جاری رکھیں (سوال ${n}، کل ${total})` |
| `dailyDone` | 'آج کا چیلنج مکمل ہو گیا' |
| `dailySeeResult` | 'نتیجہ دیکھیں اور شیئر کریں' |
| `dailyNext` | 'اگلا چیلنج' |
| `dailyTitle` | (date: string) => `روزانہ چیلنج، ${date}` |
| `dailyScore` | (score: number) => `100 میں سے ${score}` |
| `dailySquaresLabel` | 'ہر سوال کا نتیجہ' |
| `streak` | (days: number) => `سلسلہ: ${days} دن` |
| `bestStreak` | (days: number) => `بہترین سلسلہ: ${days} دن` |
| `streakEnded` | 'پچھلا سلسلہ ختم ہو گیا۔ آج کا چیلنج کھیل کر نیا سلسلہ شروع کریں۔' |
| `dailyPercentile` | (n: number) => `آج آپ کا اسکور ${n}% کھلاڑیوں سے بہتر ہے` |
| `dailyShareHeading` | 'آج کا نتیجہ شیئر کریں' |
| `dailyOnce` | 'روزانہ چیلنج دن میں ایک بار کھیلا جاتا ہے۔ نیا چیلنج پاکستان کے وقت کے مطابق رات 12 بجے آتا ہے۔' |
| `copyResult` | 'نتیجہ کاپی کریں' |
| `copiedResult` | 'نتیجہ کاپی ہو گیا' |
| `standardHeading` | 'اپنی مرضی کا کھیل' |
| `promptHeading` | 'سوال کی قسم' |
| `promptName` | 'نام سے' |
| `promptPhoto` | 'تصویر سے' |
| `promptPhotoNote` | 'صرف تصویر دکھائی جائے گی، نام نہیں۔' |
| `challengeHeading` | 'دوست کا چیلنج' |
| `challengeScore` | (score: number) => `آپ کے دوست نے 100 میں سے ${score} اسکور حاصل کیا۔` |
| `challengeAsk` | 'کیا آپ اس سے بہتر کر سکتے ہیں؟ آپ کو وہی سوالات اسی ترتیب میں ملیں گے۔' |
| `challengeStart` | 'یہی سوالات کھیلیں' |
| `challengeOld` | 'یہ لنک کھیل کے پرانے ڈیٹا سے بنا تھا، اس لیے وہی سوالات اب دوبارہ نہیں بن سکتے۔' |
| `challengeFresh` | 'انہی ترتیبات کے ساتھ نیا کھیل کھیلیں' |
| `questionsCount` | (n: number) => `${n} سوالات` |
| `compareYou` | 'آپ' |
| `compareFriend` | 'آپ کا دوست' |
| `outcomeWon` | 'آپ جیت گئے!' |
| `outcomeLost` | 'اس بار آپ کا دوست آگے رہا۔' |
| `outcomeDraw` | 'مقابلہ برابر رہا۔' |
| `photoPrompt` | 'یہ جگہ کہاں ہے؟' |
| `photoPromptAlt` | 'اس جگہ کی تصویر جس کے بارے میں سوال ہے' |
| `photoEnlarge` | 'تصویر بڑی کریں' |
| `photoLoading` | 'تصویر لوڈ ہو رہی ہے…' |
| `photoSkipped` | 'اس سوال کی تصویر لوڈ نہیں ہو سکی، اس لیے یہ سوال چھوڑ دیا گیا۔' |
| `creditsPhotosIntro` | (n: number) => `کھیل کی ${n} تصاویر ویکی میڈیا کامنز سے لی گئی ہیں۔ ہر تصویر کا مصنف، لائسنس اور ماخذ یہ ہے:` |
| `creditsPhotosShow` | 'تصاویر کی فہرست دیکھیں' |
| `photoSource` | 'ماخذ' |
| `` | 'آپ کے نتائج، روزانہ چیلنج کا سلسلہ اور آپ کی ترتیبات صرف اسی آلے پر محفوظ رہتی ہیں اور کہیں نہیں بھیجی جاتیں۔ براؤزر میں اس سائٹ کا ڈیٹا صاف کرنے سے یہ مٹ جاتی ہیں۔ کھیل ختم ہونے پر صرف کھیل کی قسم اور اسکور بھیجا جاتا ہے، تاکہ بتایا جا سکے کہ آپ کا اسکور کتنے کھلاڑیوں سے بہتر ہے۔ روزانہ چیلنج کی قسم میں اس دن کی تاریخ شامل ہوتی ہے۔ شیئر کیے گئے لنک میں اسکور اور سوالات کے مجموعے کا کوڈ ہوتا ہے، اور شیئر کرنے والے کے بارے میں کچھ نہیں ہوتا۔ کوئی اکاؤنٹ نہیں اور کوئی کوکیز نہیں۔' |
| `` | { name: 'Wikimedia Commons', license: '', use: 'تصاویر' } |

## `libs/share/src/index.ts`

| Key | Text |
|---|---|
| `photoMessage` | 'میں نے {name} میں تصویریں دیکھ کر {count} مقامات پہچانے اور 100 میں سے {score} اسکور حاصل کیا۔' |
| `attempt` | 'یہی سوالات آزمائیں: کیا آپ یہ اسکور توڑ سکتے ہیں؟' |
| `cardAttempt` | 'یہی سوالات آزمائیں' |
| `challengeTitle` | '100 میں سے {score}: کیا آپ یہ اسکور توڑ سکتے ہیں؟' |
| `challengeDescription` | '{scope}{count} سوالات۔ یہی سوالات آزمائیں اور دیکھیں کہ آپ کا اسکور کتنا بنتا ہے۔' |
| `photoChallengeDescription` | 'تصویر دیکھ کر {count} مقامات پہچانیں۔ یہی سوالات آزمائیں اور دیکھیں کہ آپ کا اسکور کتنا بنتا ہے۔' |
| `challengePlay` | 'یہی سوالات کھیلیں' |
| `months` | ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'] |
| `dailyName` | 'روزانہ چیلنج' |
| `dailyHeader` | '{name}، {daily}، {date}' |
| `dailyStreak` | 'سلسلہ: {days} دن' |
| `dailyTitle` | '{daily}، {date}: 100 میں سے {score}' |
| `dailyDescription` | 'میں نے {date} کے روزانہ چیلنج میں 100 میں سے {score} اسکور حاصل کیا۔ آج کے پانچ مقامات آپ بھی آزمائیں۔' |
| `dailyPlay` | 'آج کا چیلنج کھیلیں' |

## Also to check by a person

- On a real WhatsApp chat: which end of the row of squares question 1 lands on. The message puts a right-to-left mark before the score so the squares follow it; in the game, question 1 is the square on the right.
- The 12 month names used in dates (`months` in `libs/share`).
- The photo-only alt text, which must not name the place.
