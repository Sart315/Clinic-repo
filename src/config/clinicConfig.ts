import type { ProblemImageKey } from './clinicMedia';

export interface ProblemCardItem {
  id: string;
  value: string;
  imageKey: ProblemImageKey;
  /** Optional muted looping video URL for this specific health problem */
  videoUrl?: string;
  titleEn: string;
  titleHi: string;
  shortCueEn: string;
  shortCueHi: string;
  detailsEn: string;
  detailsHi: string;
}

export interface IndianTrustMetric {
  id: string;
  value: string;
  labelEn: string;
  labelHi: string;
}

export interface IndianTestimonial {
  id: string;
  patientName: string;
  cityEn: string;
  cityHi: string;
  visitTypeEn: string;
  visitTypeHi: string;
  quoteEn: string;
  quoteHi: string;
  rating: number;
}

export interface ClinicConfig {
  branding: {
    clinicName: string;
    clinicNameHi: string;
    doctorName: string;
    doctorNameHi: string;
    doctorTitleEn: string;
    doctorTitleHi: string;
    qualifications: {
      degree: string;
      experienceEn: string;
      experienceHi: string;
      registrationNo: string;
      languagesEn: string;
      languagesHi: string;
      fellowshipEn: string;
      fellowshipHi: string;
    };
    doctorBioEn: string;
    doctorBioHi: string;
    locationEn: string;
    locationHi: string;
    phoneDisplay: string;
    opdHoursDisplayEn: string;
    opdHoursDisplayHi: string;
    registrationNote: string;
  };
  opd: {
    opdStartTime: string;
    patientsPerHour: number;
    dailyLimit: number;
    bookingOpenTimeIST: string;
    arrivalBufferMinutes: number;
  };
  /** Visual problem cards with specific photos/videos for easy recognition */
  problems: ProblemCardItem[];
  trustMetrics: IndianTrustMetric[];
  indianTestimonials: IndianTestimonial[];
  initialPrototypeQueue: {
    tokenNo: number;
    patientName: string;
    mobile: string;
    problem: string;
    status: 'Waiting' | 'Done';
  }[];
}

/**
 * SINGLE SOURCE OF TRUTH — WHITE-LABEL CLINIC CONFIGURATION
 * Edit doctorName, clinicName, qualifications, problems (with photos/videoUrl),
 * and OPD timing here to customize for any specialist in under 2 minutes.
 */
export const clinicConfig: ClinicConfig = {
  branding: {
    clinicName: 'Arogya Heritage Clinic',
    clinicNameHi: 'आरोग्य हेरिटेज क्लिनिक',
    doctorName: 'Dr. Raghavendra Sharma',
    doctorNameHi: 'डॉ. राघवेंद्र शर्मा',
    doctorTitleEn: 'Senior Consulting Specialist & Family Physician',
    doctorTitleHi: 'वरिष्ठ विशेषज्ञ एवं पारिवारिक चिकित्सक',
    qualifications: {
      degree: 'MBBS, MD — General & Family Medicine (14+ Yrs Exp.)',
      experienceEn: '14+ Years Clinical Experience',
      experienceHi: '14+ वर्षों का चिकित्सीय अनुभव',
      registrationNo: 'Reg. No. MCI-48219',
      languagesEn: 'Speaks Hindi & English',
      languagesHi: 'हिन्दी और अंग्रेज़ी में परामर्श',
      fellowshipEn: 'Fellowship in Preventive & Chronic Care',
      fellowshipHi: 'निवारक एवं दीर्घकालिक चिकित्सा में फेलोशिप',
    },
    doctorBioEn:
      'Known for unhurried listening, simple medicine explanations in plain Hindi and English, and punctual OPD token appointments for children, adults, and senior citizens.',
    doctorBioHi:
      'हर मरीज़ की बात ध्यान से सुनना, दवाई को आसान भाषा में समझाना और बिना लंबी लाइन के समय पर इलाज करना हमारी पहचान है। बच्चों, बड़ों और बुजुर्गों के लिए भरोसेमंद परामर्श।',
    locationEn: 'Main Road, Civil Lines, Near City Hospital — 226001',
    locationHi: 'मेन रोड, सिविल लाइन्स, सिटी हॉस्पिटल के पास — 226001',
    phoneDisplay: '+91 98765 43210',
    opdHoursDisplayEn: 'Mon – Sat · 10:00 AM – 06:30 PM IST',
    opdHoursDisplayHi: 'सोमवार – शनिवार · सुबह 10:00 – शाम 06:30',
    registrationNote: 'Netlify Functions & Netlify Blobs Live OPD System',
  },
  opd: {
    opdStartTime: '10:00',
    patientsPerHour: 8,
    dailyLimit: 300,
    bookingOpenTimeIST: '07:00',
    arrivalBufferMinutes: 15,
  },
  problems: [
    {
      id: 'fever-cold',
      value: 'Fever, Cold & Cough / बुखार, सर्दी और खांसी',
      imageKey: 'fever',
      videoUrl: '',
      titleEn: 'Fever, Cold & Cough',
      titleHi: 'बुखार, सर्दी और खांसी',
      shortCueEn: 'High temperature, body ache, throat pain',
      shortCueHi: 'तेज़ बुखार, बदन दर्द, गले में खराश',
      detailsEn:
        'Quick diagnosis and safe recovery plan for viral fever, seasonal flu, and persistent cough.',
      detailsHi: 'वायरल बुखार, मौसमी जुकाम और लगातार खांसी की सही जांच और सुरक्षित इलाज।',
    },
    {
      id: 'child-care',
      value: 'Child Health Checkup / बच्चों की जांच',
      imageKey: 'child',
      videoUrl: '',
      titleEn: 'Child Health Checkup',
      titleHi: 'बच्चों की सेहत व जांच',
      shortCueEn: 'Child fever, growth, cough or weakness',
      shortCueHi: 'बच्चे का बुखार, खांसी, कमज़ोरी या विकास',
      detailsEn: 'Gentle pediatric examination for infants, toddlers, and school-going children.',
      detailsHi: 'शिशुओं और स्कूल जाने वाले बच्चों के लिए सुरक्षित और स्नेहपूर्ण चिकित्सीय जांच।',
    },
    {
      id: 'bp-diabetes',
      value: 'BP & Sugar Checkup / बीपी और शुगर जांच',
      imageKey: 'bp',
      videoUrl: '',
      titleEn: 'BP & Sugar Checkup',
      titleHi: 'बीपी और शुगर की जांच',
      shortCueEn: 'High BP, diabetes, dizziness, regular check',
      shortCueHi: 'हाई बीपी, मधुमेह, चक्कर आना, नियमित जांच',
      detailsEn:
        'Accurate blood pressure, blood sugar review, and easy-to-follow daily medicine guidance.',
      detailsHi: 'बीपी और शुगर की सटीक जांच और रोज़ाना दवाई व खान-पान का आसान मार्गदर्शन।',
    },
    {
      id: 'stomach-pain',
      value: 'Stomach Pain & Gas / पेट दर्द, गैस और एसिडिटी',
      imageKey: 'stomach',
      videoUrl: '',
      titleEn: 'Stomach Pain & Gas',
      titleHi: 'पेट दर्द, गैस व एसिडिटी',
      shortCueEn: 'Acidity, indigestion, loose motion, nausea',
      shortCueHi: 'पेट में जलन, बदहजमी, दस्त या उल्टी',
      detailsEn:
        'Complete digestive care for acidity, stomach cramps, food infection, and appetite loss.',
      detailsHi: 'पेट दर्द, गैस, एसिडिटी, संक्रमण और भूख कम लगने का तुरंत और आरामदायक उपचार।',
    },
    {
      id: 'joint-pain',
      value: 'Joint, Knee & Back Pain / घुटने, कमर और जोड़ों का दर्द',
      imageKey: 'joint',
      videoUrl: '',
      titleEn: 'Joint, Knee & Back Pain',
      titleHi: 'घुटने, कमर व जोड़ों का दर्द',
      shortCueEn: 'Knee ache, shoulder stiffness, back pain',
      shortCueHi: 'घुटने का दर्द, कंधे की जकड़न, कमर दर्द',
      detailsEn: 'Targeted relief and mobility guidance for arthritis, muscle strain, and body pain.',
      detailsHi: 'गठिया, मांसपेशियों के खिंचाव, घुटने और कमर दर्द से राहत के लिए उचित इलाज।',
    },
    {
      id: 'general-checkup',
      value: 'General Consultation / सामान्य जांच व रिपोर्ट दिखाएं',
      imageKey: 'general',
      videoUrl: '',
      titleEn: 'General Checkup & Reports',
      titleHi: 'सामान्य जांच व रिपोर्ट दिखाएं',
      shortCueEn: 'Full checkup, blood reports, follow-up visit',
      shortCueHi: 'पूरी जांच, खून की रिपोर्ट या पुरानी दवाई दिखाएं',
      detailsEn: 'Bring your lab reports or old prescriptions for a clear step-by-step medical review.',
      detailsHi: 'अपनी जांच रिपोर्ट या पुराना पर्चा दिखाएं और डॉक्टर से सरल भाषा में सलाह लें।',
    },
  ],
  trustMetrics: [
    {
      id: 'patients',
      value: '12,500+',
      labelEn: 'Indian Families Treated',
      labelHi: 'परिवारों का सफल इलाज',
    },
    {
      id: 'rating',
      value: '4.9 / 5',
      labelEn: 'Verified Patient Rating',
      labelHi: 'मरीज़ों का भरोसा व रेटिंग',
    },
    {
      id: 'experience',
      value: '14+ Yrs',
      labelEn: 'Dedicated OPD Practice',
      labelHi: 'वर्षों का चिकित्सीय अनुभव',
    },
    {
      id: 'punctual',
      value: 'Zero Wait',
      labelEn: 'Live Token Time System',
      labelHi: 'बिना लंबी लाइन के समय पर इलाज',
    },
  ],
  indianTestimonials: [
    {
      id: 'rev-1',
      patientName: 'Rajesh Tiwari',
      cityEn: 'Lucknow, UP',
      cityHi: 'लखनऊ, उत्तर प्रदेश',
      visitTypeEn: 'BP & Sugar Consultation',
      visitTypeHi: 'बीपी और शुगर परामर्श',
      quoteEn:
        'My father booked his own token using the photo buttons without asking anyone for help. We arrived 10 minutes before our token time and saw the doctor right away.',
      quoteHi:
        'मेरे पिताजी ने बिना किसी की मदद के फोटो देखकर खुद टोकन बुक कर लिया। हम बताए समय से 10 मिनट पहले पहुंचे और तुरंत डॉक्टर साहब से मिल लिए।',
      rating: 5,
    },
    {
      id: 'rev-2',
      patientName: 'Sunita Sharma',
      cityEn: 'Jaipur, Rajasthan',
      cityHi: 'जयपुर, राजस्थान',
      visitTypeEn: 'Child Health Checkup',
      visitTypeHi: 'बच्चों की जांच',
      quoteEn:
        'The doctor explains every medicine calmly in Hindi and never rushes. Having an exact expected time saved us from sitting in a crowded waiting room with a sick child.',
      quoteHi:
        'डॉक्टर हर दवाई को बहुत आराम से हिन्दी में समझाते हैं। सही संभावित समय मिलने से हमें बीमार बच्चे के साथ भीड़ में इंतज़ार नहीं करना पड़ा।',
      rating: 5,
    },
    {
      id: 'rev-3',
      patientName: 'Mohammed Irfan',
      cityEn: 'Indore, MP',
      cityHi: 'इंदौर, मध्य प्रदेश',
      visitTypeEn: 'Fever & Follow-up',
      visitTypeHi: 'बुखार व फ़ॉलो-अप',
      quoteEn:
        'Very clean clinic and honest advice. No unnecessary tests, clear prescription, and the online token receipt made check-in effortless at the desk.',
      quoteHi:
        'बहुत ही साफ क्लिनिक और सही सलाह। कोई फ़ालतू जांच नहीं, साफ पर्चा और ऑनलाइन टोकन से काउंटर पर तुरंत नंबर लग गया।',
      rating: 5,
    },
    {
      id: 'rev-4',
      patientName: 'Kavita Deshmukh',
      cityEn: 'Pune, Maharashtra',
      cityHi: 'पुणे, महाराष्ट्र',
      visitTypeEn: 'Joint & Knee Pain',
      visitTypeHi: 'घुटने व जोड़ों का दर्द',
      quoteEn:
        'Simple website that even elders in our family understand instantly. The live clock and Hindi option make booking stress-free.',
      quoteHi:
        'इतनी आसान वेबसाइट कि घर के बड़े-बुजुर्ग भी तुरंत समझ लें। लाइव घड़ी और हिन्दी भाषा के बटन से बुकिंग बहुत सरल हो गई है।',
      rating: 5,
    },
    {
      id: 'rev-5',
      patientName: 'Anil & Priya Mehta',
      cityEn: 'Ahmedabad, Gujarat',
      cityHi: 'अहमदाबाद, गुजरात',
      visitTypeEn: 'General & Lab Report Review',
      visitTypeHi: 'सामान्य जांच व रिपोर्ट परामर्श',
      quoteEn:
        'Booked Token #5 from home in 20 seconds. We walked in right at our expected slot time and got a thorough 15-minute consultation without any crowd.',
      quoteHi:
        'घर बैठे 20 सेकंड में टोकन #5 बुक हो गया। हम ठीक अपने समय पर क्लिनिक पहुंचे और बिना किसी भीड़ के डॉक्टर से तसल्ली से परामर्श मिला।',
      rating: 5,
    },
    {
      id: 'rev-6',
      patientName: 'Suresh Chandra Yadav',
      cityEn: 'Varanasi, UP',
      cityHi: 'वाराणसी, उत्तर प्रदेश',
      visitTypeEn: 'Stomach & Digestive Care',
      visitTypeHi: 'पेट दर्द एवं पाचन उपचार',
      quoteEn:
        'For the first time a clinic token actually matches the real clock! No waiting for hours on benches—just download the slip and arrive on time.',
      quoteHi:
        'पहली बार किसी क्लिनिक का टोकन समय बिल्कुल घड़ी से मेल खाता है! घंटों बेंच पर बैठने की ज़रूरत नहीं—बस पर्ची डाउनलोड करें और समय पर आएं।',
      rating: 5,
    },
  ],
  initialPrototypeQueue: [
    {
      tokenNo: 1,
      patientName: 'Ramesh Verma',
      mobile: '9810112233',
      problem: 'General Consultation / सामान्य जांच व रिपोर्ट दिखाएं',
      status: 'Done',
    },
    {
      tokenNo: 2,
      patientName: 'Sunita Devi',
      mobile: '9822334455',
      problem: 'BP & Sugar Checkup / बीपी और शुगर जांच',
      status: 'Done',
    },
    {
      tokenNo: 3,
      patientName: 'Ananya Kulkarni',
      mobile: '9876512340',
      problem: 'Fever, Cold & Cough / बुखार, सर्दी और खांसी',
      status: 'Waiting',
    },
    {
      tokenNo: 4,
      patientName: 'Vikramaditya Nair',
      mobile: '9765432109',
      problem: 'Stomach Pain & Gas / पेट दर्द, गैस और एसिडिटी',
      status: 'Waiting',
    },
    {
      tokenNo: 5,
      patientName: 'Meera Joshi',
      mobile: '9845098450',
      problem: 'Child Health Checkup / बच्चों की जांच',
      status: 'Waiting',
    },
    {
      tokenNo: 6,
      patientName: 'Harshvardhan Rao',
      mobile: '9911223344',
      problem: 'Joint, Knee & Back Pain / घुटने, कमर और जोड़ों का दर्द',
      status: 'Waiting',
    },
  ],
};
