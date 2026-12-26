export const languages = {
  "en-IN": { label: "English", nativeName: "English", speaker: "simran_en_customer", wrapUp: "Thank you for your time. This demo call is now complete." },
  "ta-IN": { label: "Tamil", nativeName: "தமிழ்", speaker: "nila_ta_customer", wrapUp: "உங்கள் நேரத்திற்கு நன்றி. இந்த மாதிரி அழைப்பு இப்போது முடிந்தது." },
  "hi-IN": { label: "Hindi", nativeName: "हिन्दी", speaker: "priya_hi_recovery", wrapUp: "आपके समय के लिए धन्यवाद। यह डेमो कॉल अब समाप्त हो गई है।" },
  "kn-IN": { label: "Kannada", nativeName: "ಕನ್ನಡ", speaker: "sahana_kn_customer", wrapUp: "ನಿಮ್ಮ ಸಮಯಕ್ಕೆ ಧನ್ಯವಾದಗಳು. ಈ ಡೆಮೊ ಕರೆ ಈಗ ಮುಗಿದಿದೆ." },
  "te-IN": { label: "Telugu", nativeName: "తెలుగు", speaker: "bindu_te_customer", wrapUp: "మీ సమయానికి ధన్యవాదాలు. ఈ డెమో కాల్ ఇప్పుడు ముగిసింది." },
  "ml-IN": { label: "Malayalam", nativeName: "മലയാളം", speaker: "sreejith_ml_customer", wrapUp: "നിങ്ങളുടെ സമയത്തിന് നന്ദി. ഈ ഡെമോ കോൾ ഇപ്പോൾ അവസാനിച്ചു." },
  "od-IN": { label: "Odia", nativeName: "ଓଡ଼ିଆ", speaker: "ashis_or_customer", wrapUp: "ଆପଣଙ୍କ ସମୟ ପାଇଁ ଧନ୍ୟବାଦ। ଏହି ଡେମୋ କଲ୍ ଏବେ ସମାପ୍ତ ହୋଇଛି।" },
  "bn-IN": { label: "Bengali", nativeName: "বাংলা", speaker: "roopa_bn_conversational", wrapUp: "আপনার সময়ের জন্য ধন্যবাদ। এই ডেমো কলটি এখন শেষ।" },
  "gu-IN": { label: "Gujarati", nativeName: "ગુજરાતી", speaker: "pooja_gu_customer", wrapUp: "તમારા સમય બદલ આભાર. આ ડેમો કોલ હવે પૂર્ણ થયો છે." },
  "mr-IN": { label: "Marathi", nativeName: "मराठी", speaker: "ishita_mr_conversational", wrapUp: "आपल्या वेळेबद्दल धन्यवाद. हा डेमो कॉल आता संपला आहे." },
  "pa-IN": { label: "Punjabi", nativeName: "ਪੰਜਾਬੀ", speaker: "anand_pa_customer", wrapUp: "ਤੁਹਾਡੇ ਸਮੇਂ ਲਈ ਧੰਨਵਾਦ। ਇਹ ਡੈਮੋ ਕਾਲ ਹੁਣ ਸਮਾਪਤ ਹੋ ਗਈ ਹੈ।" },
  "as-IN": { label: "Assamese", nativeName: "অসমীয়া", speaker: null, wrapUp: null },
} as const;

export type LanguageCode = keyof typeof languages;
export type VoiceLanguageCode = Exclude<LanguageCode, "as-IN">;

export function isVoiceLanguage(code: string): code is VoiceLanguageCode {
  return Object.prototype.hasOwnProperty.call(languages, code) &&
    languages[code as LanguageCode].speaker !== null;
}

export function languageLabel(code: string): string {
  return Object.prototype.hasOwnProperty.call(languages, code)
    ? languages[code as LanguageCode].label
    : code;
}
