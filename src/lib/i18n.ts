import { useCallback } from 'react'
import { useLang } from './lang'
import type { Lang } from './data'
import { MODULE_STRINGS } from './i18n-modules'
import { MORE_STRINGS } from './i18n-more'

/**
 * Screen text in English, Hindi, Tamil and Assamese.
 * The Hindi, Tamil and Assamese strings are drafts (Dec 2026) and need a native speaker's check before rollout.
 * Use {name} for values filled in at run time.
 */
type T = Record<Lang, string>
const S = {
  // header and navigation
  'app.title': { en: 'Participants', hi: 'प्रतिभागी', ta: 'பங்கேற்பாளர்கள்', as: 'অংশগ্ৰহণকাৰী' },
  'app.language': { en: 'Language', hi: 'भाषा', ta: 'மொழி', as: 'ভাষা' },
  'app.signOut': { en: 'Sign out {name}', hi: '{name} साइन आउट करें', ta: '{name} வெளியேறு', as: '{name} ছাইন আউট কৰক' },
  'nav.all': { en: 'All participants', hi: 'सभी प्रतिभागी', ta: 'அனைத்து பங்கேற்பாளர்கள்', as: 'সকলো অংশগ্ৰহণকাৰী' },
  'nav.enroll': { en: 'Enroll someone', hi: 'नामांकन करें', ta: 'புதியவரைச் சேர்', as: 'নামভৰ্তি কৰক' },
  'common.loading': { en: 'Loading…', hi: 'लोड हो रहा है…', ta: 'ஏற்றுகிறது…', as: 'ল’ড হৈ আছে…' },
  'common.choose': { en: 'Choose', hi: 'चुनें', ta: 'தேர்ந்தெடுக்கவும்', as: 'বাছক' },
  'common.unnamed': { en: 'Unnamed', hi: 'बिना नाम', ta: 'பெயர் இல்லை', as: 'নাম নাই' },
  'common.grade': { en: 'Grade {g}', hi: 'कक्षा {g}', ta: 'வகுப்பு {g}', as: 'শ্ৰেণী {g}' },
  'common.edit': { en: 'Edit', hi: 'बदलें', ta: 'திருத்து', as: 'সম্পাদনা' },
  'common.editPerson': { en: 'Edit {name}', hi: '{name} का विवरण बदलें', ta: '{name} விவரங்களைத் திருத்து', as: '{name}ৰ তথ্য সম্পাদনা কৰক' },

  // participant list
  'list.title': { en: 'All participants', hi: 'सभी प्रतिभागी', ta: 'அனைத்து பங்கேற்பாளர்கள்', as: 'সকলো অংশগ্ৰহণকাৰী' },
  'list.count': { en: '{active} active of {total} enrolled this year', hi: 'इस वर्ष नामांकित {total} में से {active} सक्रिय', ta: 'இந்த ஆண்டு சேர்ந்த {total} பேரில் {active} பேர் செயலில்', as: 'এই বছৰ নামভৰ্তি হোৱা {total} জনৰ ভিতৰত {active} জন সক্ৰিয়' },
  'list.year': { en: 'Year', hi: 'वर्ष', ta: 'ஆண்டு', as: 'বছৰ' },
  'list.search': { en: 'Search name or ID', hi: 'नाम या आईडी खोजें', ta: 'பெயர் அல்லது அடையாள எண் தேடு', as: 'নাম বা আইডি বিচাৰক' },
  'list.allSchools': { en: 'All schools', hi: 'सभी स्कूल', ta: 'அனைத்து பள்ளிகள்', as: 'সকলো বিদ্যালয়' },
  'list.allGrades': { en: 'All grades', hi: 'सभी कक्षाएँ', ta: 'அனைத்து வகுப்புகள்', as: 'সকলো শ্ৰেণী' },
  'list.anyStatus': { en: 'Any status', hi: 'कोई भी स्थिति', ta: 'எந்த நிலையும்', as: 'যিকোনো অৱস্থা' },
  'list.none': { en: 'No one matches these filters.', hi: 'इन फ़िल्टरों से कोई मेल नहीं खाता।', ta: 'இந்த வடிகட்டிகளுக்கு யாரும் பொருந்தவில்லை.', as: 'এই ফিল্টাৰৰ সৈতে কোনো মিল নাই।' },
  'list.noneAction': { en: 'or clear a filter.', hi: 'या कोई फ़िल्टर हटाएँ।', ta: 'அல்லது ஒரு வடிகட்டியை நீக்கவும்.', as: 'বা এটা ফিল্টাৰ আঁতৰাওক।' },
  'list.more': { en: 'Showing 500 of {n}. Search or filter to narrow the list.', hi: '{n} में से 500 दिखाए जा रहे हैं। सूची छोटी करने के लिए खोजें या फ़िल्टर करें।', ta: '{n} இல் 500 காட்டப்படுகிறது. பட்டியலைக் குறைக்க தேடவும் அல்லது வடிகட்டவும்.', as: '{n}ৰ ভিতৰত 500 দেখুওৱা হৈছে। তালিকা সৰু কৰিবলৈ বিচাৰক বা ফিল্টাৰ কৰক।' },
  'list.loadError': { en: 'Couldn’t load participants: {msg}', hi: 'प्रतिभागी लोड नहीं हो सके: {msg}', ta: 'பங்கேற்பாளர்களை ஏற்ற முடியவில்லை: {msg}', as: 'অংশগ্ৰহণকাৰীসকলক ল’ড কৰিব পৰা নগ’ল: {msg}' },
  'list.filter': { en: 'Filter', hi: 'फ़िल्टर', ta: 'வடிகட்டு', as: 'ফিল্টাৰ' },
  'list.all': { en: 'All', hi: 'सभी', ta: 'அனைத்தும்', as: 'সকলো' },
  'list.filterBy': { en: 'Filter by {col}', hi: '{col} से फ़िल्टर करें', ta: '{col} மூலம் வடிகட்டு', as: '{col} অনুসৰি ফিল্টাৰ কৰক' },
  'list.sortBy': { en: 'Sort by {col}', hi: '{col} से क्रमबद्ध करें', ta: '{col} மூலம் வரிசைப்படுத்து', as: '{col} অনুসৰি সজাওক' },
  'list.shown': { en: 'Showing {n} of {total}', hi: '{total} में से {n} दिखाए जा रहे हैं', ta: '{total} இல் {n} காட்டப்படுகிறது', as: '{total}ৰ ভিতৰত {n} দেখুওৱা হৈছে' },
  'list.clear': { en: 'Clear filters', hi: 'फ़िल्टर हटाएँ', ta: 'வடிகட்டிகளை நீக்கு', as: 'ফিল্টাৰ আঁতৰাওক' },
  'list.noId': { en: 'No ID', hi: 'आईडी नहीं', ta: 'அடையாள எண் இல்லை', as: 'আইডি নাই' },
  'col.name': { en: 'Name', hi: 'नाम', ta: 'பெயர்', as: 'নাম' },
  'col.id': { en: 'ID', hi: 'आईडी', ta: 'அடையாள எண்', as: 'আইডি' },
  'col.gender': { en: 'Gender', hi: 'लिंग', ta: 'பாலினம்', as: 'লিংগ' },
  'col.school': { en: 'School', hi: 'स्कूल', ta: 'பள்ளி', as: 'বিদ্যালয়' },
  'col.grade': { en: 'Grade', hi: 'कक्षा', ta: 'வகுப்பு', as: 'শ্ৰেণী' },
  'col.enrolled': { en: 'Enrolled', hi: 'नामांकन', ta: 'சேர்ந்த நாள்', as: 'নামভৰ্তি' },
  'col.status': { en: 'Status', hi: 'स्थिति', ta: 'நிலை', as: 'অৱস্থা' },

  // participant page
  'person.back': { en: '← All participants', hi: '← सभी प्रतिभागी', ta: '← அனைத்து பங்கேற்பாளர்கள்', as: '← সকলো অংশগ্ৰহণকাৰী' },
  'person.noId': { en: 'No participant ID', hi: 'प्रतिभागी आईडी नहीं', ta: 'பங்கேற்பாளர் அடையாள எண் இல்லை', as: 'অংশগ্ৰহণকাৰীৰ আইডি নাই' },
  'person.savedNew': { en: 'Enrolled. You can check the details below.', hi: 'नामांकन हो गया। नीचे विवरण जाँच लें।', ta: 'சேர்க்கப்பட்டது. கீழே விவரங்களைச் சரிபார்க்கலாம்.', as: 'নামভৰ্তি হ’ল। তলত তথ্যবোৰ পৰীক্ষা কৰিব পাৰে।' },
  'person.saved': { en: 'Changes saved.', hi: 'बदलाव सहेजे गए।', ta: 'மாற்றங்கள் சேமிக்கப்பட்டன.', as: 'পৰিৱৰ্তনসমূহ ছেভ হ’ল।' },
  'person.notThisYear': { en: 'Not enrolled in {year}. Earlier years are listed below.', hi: '{year} में नामांकित नहीं। पिछले वर्ष नीचे दिए गए हैं।', ta: '{year} இல் சேர்க்கப்படவில்லை. முந்தைய ஆண்டுகள் கீழே உள்ளன.', as: '{year}ত নামভৰ্তি হোৱা নাই। আগৰ বছৰবোৰ তলত দিয়া হৈছে।' },
  'person.history': { en: 'Enrollment history', hi: 'नामांकन इतिहास', ta: 'சேர்க்கை வரலாறு', as: 'নামভৰ্তিৰ ইতিহাস' },
  'person.changes': { en: 'Changes', hi: 'बदलाव', ta: 'மாற்றங்கள்', as: 'পৰিৱৰ্তন' },
  'person.loadError': { en: 'Couldn’t load this person: {msg}', hi: 'इस व्यक्ति का विवरण लोड नहीं हो सका: {msg}', ta: 'இவரின் விவரங்களை ஏற்ற முடியவில்லை: {msg}', as: 'এই ব্যক্তিৰ তথ্য ল’ড কৰিব পৰা নগ’ল: {msg}' },
  'person.notFound': { en: 'No one with this ID, or you don’t have access to them.', hi: 'इस आईडी से कोई नहीं मिला, या आपको इनकी जानकारी देखने की अनुमति नहीं है।', ta: 'இந்த அடையாள எண்ணில் யாரும் இல்லை, அல்லது உங்களுக்கு அனுமதி இல்லை.', as: 'এই আইডিৰে কোনো নাই, বা আপোনাৰ অনুমতি নাই।' },

  // enroll page
  'enroll.title': { en: 'Enroll someone', hi: 'नामांकन करें', ta: 'புதியவரைச் சேர்', as: 'নামভৰ্তি কৰক' },
  'enroll.sub': { en: 'For {year}. Fields marked * are required.', hi: '{year} के लिए। * वाले खाने ज़रूरी हैं।', ta: '{year} க்காக. * குறியிட்டவை கட்டாயம்.', as: '{year}ৰ বাবে। * চিন থকাবোৰ বাধ্যতামূলক।' },
  'enroll.noYear': { en: 'No current academic year is set up. Ask your admin to add one.', hi: 'चालू शैक्षणिक वर्ष सेट नहीं है। अपने एडमिन से जोड़ने को कहें।', ta: 'நடப்பு கல்வியாண்டு அமைக்கப்படவில்லை. நிர்வாகியிடம் சேர்க்கச் சொல்லுங்கள்.', as: 'চলিত শৈক্ষিক বছৰ ছেট কৰা হোৱা নাই। আপোনাৰ এডমিনক যোগ কৰিবলৈ কওক।' },

  // form
  'form.choicesError': { en: 'Couldn’t load the form’s choices: {msg}', hi: 'फ़ॉर्म के विकल्प लोड नहीं हो सके: {msg}', ta: 'படிவத்தின் தேர்வுகளை ஏற்ற முடியவில்லை: {msg}', as: 'ফৰ্মৰ বিকল্পবোৰ ল’ড কৰিব পৰা নগ’ল: {msg}' },
  'form.participant': { en: 'Participant', hi: 'प्रतिभागी', ta: 'பங்கேற்பாளர்', as: 'অংশগ্ৰহণকাৰী' },
  'form.guardian': { en: 'Parent or guardian', hi: 'माता-पिता या अभिभावक', ta: 'பெற்றோர் அல்லது பாதுகாவலர்', as: 'মাক-দেউতা বা অভিভাৱক' },
  'form.enrollment': { en: 'Enrollment', hi: 'नामांकन', ta: 'சேர்க்கை', as: 'নামভৰ্তি' },
  'form.consent': { en: 'Consent', hi: 'सहमति', ta: 'ஒப்புதல்', as: 'সন্মতি' },
  'f.fullName': { en: 'Full name', hi: 'पूरा नाम', ta: 'முழுப் பெயர்', as: 'সম্পূৰ্ণ নাম' },
  'f.externalId': { en: 'Participant ID', hi: 'प्रतिभागी आईडी', ta: 'பங்கேற்பாளர் அடையாள எண்', as: 'অংশগ্ৰহণকাৰীৰ আইডি' },
  'f.externalIdHint': { en: 'Optional. Your own ID, if you use one', hi: 'वैकल्पिक। अगर आप अपनी आईडी इस्तेमाल करते हैं', ta: 'விருப்பத்தேர்வு. உங்கள் சொந்த அடையாள எண் இருந்தால்', as: 'বৈকল্পিক। আপুনি নিজা আইডি ব্যৱহাৰ কৰিলে' },
  'f.gender': { en: 'Gender', hi: 'लिंग', ta: 'பாலினம்', as: 'লিংগ' },
  'f.dob': { en: 'Date of birth', hi: 'जन्म तिथि', ta: 'பிறந்த தேதி', as: 'জন্মৰ তাৰিখ' },
  'f.address': { en: 'Village or address', hi: 'गाँव या पता', ta: 'கிராமம் அல்லது முகவரி', as: 'গাঁও বা ঠিকনা' },
  'f.disability': { en: 'Disability', hi: 'दिव्यांगता', ta: 'மாற்றுத்திறன்', as: 'দিব্যাংগতা' },
  'f.notRecorded': { en: 'Not recorded', hi: 'दर्ज नहीं', ta: 'பதிவு செய்யப்படவில்லை', as: 'লিপিবদ্ধ কৰা হোৱা নাই' },
  'f.guardianName': { en: 'Name', hi: 'नाम', ta: 'பெயர்', as: 'নাম' },
  'f.guardianHint': { en: 'Needed for anyone under 18', hi: '18 वर्ष से कम उम्र वालों के लिए ज़रूरी', ta: '18 வயதுக்குக் குறைவானவர்களுக்குத் தேவை', as: '18 বছৰৰ তলৰ সকলোৰে বাবে প্ৰয়োজনীয়' },
  'f.relationship': { en: 'Relationship', hi: 'रिश्ता', ta: 'உறவு', as: 'সম্পৰ্ক' },
  'f.phone': { en: 'Mobile number', hi: 'मोबाइल नंबर', ta: 'கைபேசி எண்', as: 'ম’বাইল নম্বৰ' },
  'f.phoneHint': { en: '10 digits', hi: '10 अंक', ta: '10 இலக்கங்கள்', as: '10 টা সংখ্যা' },
  'f.site': { en: 'School or center', hi: 'स्कूल या केंद्र', ta: 'பள்ளி அல்லது மையம்', as: 'বিদ্যালয় বা কেন্দ্ৰ' },
  'f.grade': { en: 'Grade', hi: 'कक्षा', ta: 'வகுப்பு', as: 'শ্ৰেণী' },
  'f.noGroups': { en: 'No groups set up for this school this year', hi: 'इस वर्ष इस स्कूल के लिए कोई समूह नहीं बना', ta: 'இந்த ஆண்டு இந்தப் பள்ளிக்குக் குழுக்கள் அமைக்கப்படவில்லை', as: 'এই বছৰ এই বিদ্যালয়ৰ বাবে কোনো গোট ছেট কৰা হোৱা নাই' },
  'f.chooseSchoolFirst': { en: 'Choose a school first', hi: 'पहले स्कूल चुनें', ta: 'முதலில் பள்ளியைத் தேர்ந்தெடுக்கவும்', as: 'প্ৰথমে বিদ্যালয় বাছক' },
  'f.stage': { en: 'Stage', hi: 'चरण', ta: 'நிலை', as: 'পৰ্যায়' },
  'f.enrolledOn': { en: 'Enrollment date', hi: 'नामांकन तिथि', ta: 'சேர்ந்த தேதி', as: 'নামভৰ্তিৰ তাৰিখ' },
  'f.status': { en: 'Status', hi: 'स्थिति', ta: 'நிலைமை', as: 'অৱস্থা' },
  'f.exitedOn': { en: 'Date they left', hi: 'छोड़ने की तिथि', ta: 'விலகிய தேதி', as: 'এৰি যোৱাৰ তাৰিখ' },
  'f.reason': { en: 'Reason', hi: 'कारण', ta: 'காரணம்', as: 'কাৰণ' },
  'f.consentText': { en: 'Consent was given to record this person’s details for program participation and progress tracking.', hi: 'कार्यक्रम में भागीदारी और प्रगति पर नज़र रखने के लिए इस व्यक्ति का विवरण दर्ज करने की सहमति दी गई।', ta: 'திட்டப் பங்கேற்பு மற்றும் முன்னேற்றக் கண்காணிப்புக்காக இவரின் விவரங்களைப் பதிவு செய்ய ஒப்புதல் அளிக்கப்பட்டது.', as: 'কাৰ্যসূচীত অংশগ্ৰহণ আৰু অগ্ৰগতি নিৰীক্ষণৰ বাবে এই ব্যক্তিৰ তথ্য লিপিবদ্ধ কৰিবলৈ সন্মতি দিয়া হৈছে।' },
  'f.consentBy': { en: 'Given by', hi: 'किसने दी', ta: 'அளித்தவர்', as: 'কোনে দিলে' },
  'f.consentOn': { en: 'Date given', hi: 'तिथि', ta: 'அளித்த தேதி', as: 'দিয়াৰ তাৰিখ' },
  'form.fix': { en: 'Some answers need fixing. They are marked above.', hi: 'कुछ जवाब ठीक करने हैं। उन्हें ऊपर चिह्नित किया गया है।', ta: 'சில பதில்களைத் திருத்த வேண்டும். அவை மேலே குறிக்கப்பட்டுள்ளன.', as: 'কিছুমান উত্তৰ শুধৰাব লাগিব। সেইবোৰ ওপৰত চিহ্নিত কৰা হৈছে।' },
  'form.saveError': { en: 'Couldn’t save: {msg}', hi: 'सहेजा नहीं जा सका: {msg}', ta: 'சேமிக்க முடியவில்லை: {msg}', as: 'ছেভ কৰিব পৰা নগ’ল: {msg}' },
  'form.saving': { en: 'Saving…', hi: 'सहेजा जा रहा है…', ta: 'சேமிக்கிறது…', as: 'ছেভ হৈ আছে…' },
  'form.enroll': { en: 'Enroll', hi: 'नामांकन करें', ta: 'சேர்', as: 'নামভৰ্তি কৰক' },
  'form.save': { en: 'Save changes', hi: 'बदलाव सहेजें', ta: 'மாற்றங்களைச் சேமி', as: 'পৰিৱৰ্তন ছেভ কৰক' },

  // validation
  'v.fullName': { en: 'Enter the full name', hi: 'पूरा नाम लिखें', ta: 'முழுப் பெயரை உள்ளிடவும்', as: 'সম্পূৰ্ণ নাম লিখক' },
  'v.gender': { en: 'Choose a gender', hi: 'लिंग चुनें', ta: 'பாலினத்தைத் தேர்ந்தெடுக்கவும்', as: 'লিংগ বাছক' },
  'v.dob': { en: 'Enter the date of birth', hi: 'जन्म तिथि लिखें', ta: 'பிறந்த தேதியை உள்ளிடவும்', as: 'জন্মৰ তাৰিখ লিখক' },
  'v.dobFuture': { en: 'Date of birth can’t be in the future', hi: 'जन्म तिथि भविष्य की नहीं हो सकती', ta: 'பிறந்த தேதி எதிர்காலத்தில் இருக்க முடியாது', as: 'জন্মৰ তাৰিখ ভৱিষ্যতৰ হ’ব নোৱাৰে' },
  'v.dobOld': { en: 'Check the year of birth', hi: 'जन्म वर्ष जाँचें', ta: 'பிறந்த ஆண்டைச் சரிபார்க்கவும்', as: 'জন্মৰ বছৰ পৰীক্ষা কৰক' },
  'v.phone': { en: 'Enter a 10-digit mobile number', hi: '10 अंकों का मोबाइल नंबर लिखें', ta: '10 இலக்க கைபேசி எண்ணை உள்ளிடவும்', as: '10 টা সংখ্যাৰ ম’বাইল নম্বৰ লিখক' },
  'v.site': { en: 'Choose a school or center', hi: 'स्कूल या केंद्र चुनें', ta: 'பள்ளி அல்லது மையத்தைத் தேர்ந்தெடுக்கவும்', as: 'বিদ্যালয় বা কেন্দ্ৰ বাছক' },
  'v.grade': { en: 'Choose a grade', hi: 'कक्षा चुनें', ta: 'வகுப்பைத் தேர்ந்தெடுக்கவும்', as: 'শ্ৰেণী বাছক' },
  'v.stage': { en: 'Choose a stage', hi: 'चरण चुनें', ta: 'நிலையைத் தேர்ந்தெடுக்கவும்', as: 'পৰ্যায় বাছক' },
  'v.guardianMinor': { en: 'A parent or guardian is needed for anyone under 18', hi: '18 वर्ष से कम उम्र वालों के लिए माता-पिता या अभिभावक ज़रूरी है', ta: '18 வயதுக்குக் குறைவானவர்களுக்கு பெற்றோர் அல்லது பாதுகாவலர் தேவை', as: '18 বছৰৰ তলৰ সকলোৰে বাবে মাক-দেউতা বা অভিভাৱক প্ৰয়োজন' },
  'v.relationship': { en: 'Choose how they are related', hi: 'रिश्ता चुनें', ta: 'உறவைத் தேர்ந்தெடுக்கவும்', as: 'সম্পৰ্ক বাছক' },
  'v.enrolledOn': { en: 'Enter the enrollment date', hi: 'नामांकन तिथि लिखें', ta: 'சேர்ந்த தேதியை உள்ளிடவும்', as: 'নামভৰ্তিৰ তাৰিখ লিখক' },
  'v.enrolledFuture': { en: 'Enrollment date can’t be in the future', hi: 'नामांकन तिथि भविष्य की नहीं हो सकती', ta: 'சேர்ந்த தேதி எதிர்காலத்தில் இருக்க முடியாது', as: 'নামভৰ্তিৰ তাৰিখ ভৱিষ্যতৰ হ’ব নোৱাৰে' },
  'v.exitedOn': { en: 'Enter the date they left', hi: 'छोड़ने की तिथि लिखें', ta: 'விலகிய தேதியை உள்ளிடவும்', as: 'এৰি যোৱাৰ তাৰিখ লিখক' },
  'v.exitedBefore': { en: 'Must be on or after the enrollment date', hi: 'नामांकन तिथि के दिन या उसके बाद की होनी चाहिए', ta: 'சேர்ந்த தேதி அல்லது அதற்குப் பிறகு இருக்க வேண்டும்', as: 'নামভৰ্তিৰ তাৰিখৰ দিনা বা তাৰ পিছত হ’ব লাগিব' },
  'v.reason': { en: 'Say why they dropped out', hi: 'बताएँ कि उन्होंने बीच में क्यों छोड़ा', ta: 'அவர் ஏன் இடைநின்றார் என்று குறிப்பிடவும்', as: 'তেওঁ কিয় মাজতে এৰিলে লিখক' },
  'v.consent': { en: 'Record consent before saving any details beyond the application', hi: 'आवेदन के अलावा कोई विवरण सहेजने से पहले सहमति दर्ज करें', ta: 'விண்ணப்பத்தைத் தாண்டி எந்த விவரத்தையும் சேமிப்பதற்கு முன் ஒப்புதலைப் பதிவு செய்யவும்', as: 'আবেদনৰ বাহিৰে কোনো তথ্য ছেভ কৰাৰ আগতে সন্মতি লিপিবদ্ধ কৰক' },
  'v.consentOn': { en: 'Enter the date consent was given', hi: 'सहमति की तिथि लिखें', ta: 'ஒப்புதல் அளித்த தேதியை உள்ளிடவும்', as: 'সন্মতি দিয়াৰ তাৰিখ লিখক' },
  'v.consentBy': { en: 'Choose who gave consent', hi: 'चुनें कि सहमति किसने दी', ta: 'ஒப்புதல் அளித்தவரைத் தேர்ந்தெடுக்கவும்', as: 'কোনে সন্মতি দিলে বাছক' },
  'v.consentMinor': { en: 'For anyone under 18, a parent or guardian gives consent', hi: '18 वर्ष से कम उम्र वालों के लिए सहमति माता-पिता या अभिभावक देते हैं', ta: '18 வயதுக்குக் குறைவானவர்களுக்கு பெற்றோர் அல்லது பாதுகாவலர் ஒப்புதல் அளிப்பார்', as: '18 বছৰৰ তলৰ সকলোৰে বাবে মাক-দেউতা বা অভিভাৱকে সন্মতি দিয়ে' },

  // sign-in
  'signin.brand': { en: 'Goalkeep IDS', hi: 'Goalkeep IDS', ta: 'Goalkeep IDS', as: 'Goalkeep IDS' },
  'signin.title': { en: 'All your program’s records in one place', hi: 'आपके कार्यक्रम के सभी रिकॉर्ड एक जगह', ta: 'உங்கள் திட்டத்தின் அனைத்துப் பதிவுகளும் ஒரே இடத்தில்', as: 'আপোনাৰ কাৰ্যসূচীৰ সকলো তথ্য এক ঠাইত' },
  'signin.what': { en: 'Enroll participants, take attendance, record assessments and visits, follow up on cases and see progress against your targets. It works on a phone as well as a computer.', hi: 'प्रतिभागियों का नामांकन करें, हाज़िरी लें, आकलन और दौरे दर्ज करें, मामलों पर फ़ॉलो-अप करें और लक्ष्यों के मुकाबले प्रगति देखें। यह फ़ोन और कंप्यूटर दोनों पर चलता है।', ta: 'பங்கேற்பாளர்களைச் சேர்க்கவும், வருகையைப் பதிவு செய்யவும், மதிப்பீடுகளையும் வருகைகளையும் பதிவு செய்யவும், வழக்குகளைப் பின்தொடரவும், இலக்குகளுக்கு எதிரான முன்னேற்றத்தைப் பார்க்கவும். இது தொலைபேசியிலும் கணினியிலும் வேலை செய்யும்.', as: 'অংশগ্ৰহণকাৰী নামভৰ্তি কৰক, উপস্থিতি লওক, মূল্যায়ন আৰু ভ্ৰমণ লিখক, ঘটনাৰ অনুসৰণ কৰক আৰু লক্ষ্যৰ তুলনাত অগ্ৰগতি চাওক। ই ফোন আৰু কম্পিউটাৰ দুয়োটাতে চলে।' },
  'signin.sub': { en: 'Sign in with the Google account your organization registered for you.', hi: 'उस Google खाते से साइन इन करें जो आपकी संस्था ने आपके लिए दर्ज किया है।', ta: 'உங்கள் நிறுவனம் உங்களுக்காகப் பதிவு செய்த Google கணக்கில் உள்நுழையவும்.', as: 'আপোনাৰ প্ৰতিষ্ঠানে আপোনাৰ বাবে পঞ্জীয়ন কৰা Google একাউণ্টেৰে ছাইন ইন কৰক।' },
  'signin.button': { en: 'Sign in with Google', hi: 'Google से साइन इन करें', ta: 'Google மூலம் உள்நுழை', as: 'Google ৰে ছাইন ইন কৰক' },
  'signin.wrong': { en: 'Something went wrong', hi: 'कुछ गड़बड़ हो गई', ta: 'ஏதோ தவறு நடந்தது', as: 'কিবা ভুল হ’ল' },
  'signin.notSetUp': { en: 'Your account isn’t set up yet', hi: 'आपका खाता अभी सेट नहीं हुआ है', ta: 'உங்கள் கணக்கு இன்னும் அமைக்கப்படவில்லை', as: 'আপোনাৰ একাউণ্ট এতিয়াও ছেট কৰা হোৱা নাই' },
  'signin.notSetUpBody': { en: 'You signed in as {email}, but no one has added this email to the IDS. Ask your admin to add you, then sign in again.', hi: 'आपने {email} से साइन इन किया, पर यह ईमेल IDS में जोड़ा नहीं गया है। अपने एडमिन से जोड़ने को कहें, फिर दोबारा साइन इन करें।', ta: 'நீங்கள் {email} ஆக உள்நுழைந்தீர்கள், ஆனால் இந்த மின்னஞ்சல் IDS இல் சேர்க்கப்படவில்லை. உங்கள் நிர்வாகியிடம் சேர்க்கச் சொல்லி, மீண்டும் உள்நுழையவும்.', as: 'আপুনি {email}ৰে ছাইন ইন কৰিছে, কিন্তু এই ইমেইল IDSত যোগ কৰা হোৱা নাই। আপোনাৰ এডমিনক যোগ কৰিবলৈ কওক, তাৰ পিছত পুনৰ ছাইন ইন কৰক।' },
  'signin.signOut': { en: 'Sign out', hi: 'साइन आउट करें', ta: 'வெளியேறு', as: 'ছাইন আউট কৰক' },

  // sync status (offline use)
  'sync.offline': { en: 'Offline. Changes are kept on this device and sync when you’re back online.', hi: 'ऑफ़लाइन। बदलाव इस डिवाइस पर रखे गए हैं और ऑनलाइन होने पर सिंक होंगे।', ta: 'இணைப்பு இல்லை. மாற்றங்கள் இந்தச் சாதனத்தில் சேமிக்கப்பட்டு, இணைப்பு வந்ததும் ஒத்திசைக்கப்படும்.', as: 'অফলাইন। পৰিৱৰ্তনবোৰ এই ডিভাইচত ৰখা হৈছে আৰু অনলাইন হ’লে ছিংক হ’ব।' },
  'sync.needsConnection': { en: 'You’re offline. Offline mode is off on this site, so pages and dropdowns won’t load until you’re back online.', hi: 'आप ऑफ़लाइन हैं। इस साइट पर ऑफ़लाइन मोड बंद है, इसलिए वापस ऑनलाइन होने तक पेज और ड्रॉपडाउन लोड नहीं होंगे।', ta: 'நீங்கள் ஆஃப்லைனில் உள்ளீர்கள். இந்தத் தளத்தில் ஆஃப்லைன் பயன்முறை இல்லை; மீண்டும் இணையத்தில் இணையும் வரை பக்கங்களும் தேர்வுப் பட்டியல்களும் ஏற்றப்படாது.', as: 'আপুনি অফলাইন আছে। এই ছাইটত অফলাইন ম’ড বন্ধ আছে, সেয়ে পুনৰ অনলাইন নোহোৱালৈকে পৃষ্ঠা আৰু ড্ৰপডাউন ল’ড নহ’ব।' },
  'sync.pending': { en: '{n} changes waiting to sync', hi: '{n} बदलाव सिंक होने बाकी हैं', ta: '{n} மாற்றங்கள் ஒத்திசைக்கக் காத்திருக்கின்றன', as: '{n}টা পৰিৱৰ্তন ছিংকৰ বাবে অপেক্ষাত' },
  'sync.error': { en: 'Couldn’t download your data for offline use: {msg}', hi: 'ऑफ़लाइन इस्तेमाल के लिए आपका डेटा डाउनलोड नहीं हो सका: {msg}', ta: 'இணைப்பில்லாமல் பயன்படுத்த உங்கள் தரவைப் பதிவிறக்க முடியவில்லை: {msg}', as: 'অফলাইন ব্যৱহাৰৰ বাবে আপোনাৰ তথ্য ডাউনলোড কৰিব পৰা নগ’ল: {msg}' },
  'sync.first': { en: 'Downloading your data for offline use…', hi: 'ऑफ़लाइन इस्तेमाल के लिए आपका डेटा डाउनलोड हो रहा है…', ta: 'இணைப்பில்லாமல் பயன்படுத்த உங்கள் தரவைப் பதிவிறக்குகிறது…', as: 'অফলাইন ব্যৱহাৰৰ বাবে আপোনাৰ তথ্য ডাউনলোড হৈ আছে…' },
} satisfies Record<string, T>

const ALL: Record<string, T> = { ...S, ...MODULE_STRINGS, ...MORE_STRINGS }
export type Key = keyof typeof S | keyof typeof MODULE_STRINGS | keyof typeof MORE_STRINGS

export function translate(lang: Lang, key: Key | string, vars?: Record<string, string | number>) {
  const row = ALL[key]
  let s = row ? (row[lang] || row.en) : key
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v))
  return s
}

/** t('key', {vars}) in the person's chosen language; falls back to English, then to the key itself. */
export function useT() {
  const { lang } = useLang()
  return useCallback((key: Key | string, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang])
}
