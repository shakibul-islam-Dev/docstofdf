"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";

export type UiLanguage = "en" | "bn" | "hi" | "es" | "fr" | "de" | "ar";
export type ThemeMode = "light" | "dark";

const LANGUAGE_LABELS: Record<UiLanguage, string> = {
  en: "English",
  bn: "বাংলা",
  hi: "हिन्दी",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  ar: "العربية",
};

const strings = {
  en: {
    brandTag: "Open-source URL-to-Book PDF generator",
    heroTitle: "Turn a website into a PDF book.",
    heroText: "Enter a website or documentation URL. DocuBook discovers pages, lets you choose what to include, and generates a clean, book-style PDF you can download.",
    urlLabel: "Website or documentation URL",
    analyze: "Analyze website",
    manualTitle: "Manual selection",
    manualText: "Pick the pages you want to include.",
    autoTitle: "Automatic collection",
    autoText: "Automatically collect relevant pages.",
    settingsTitle: "Book settings (optional)",
    settingsText: "Customize appearance, content emphasis, or translate the book.",
    discovered: "Discovered pages",
    selectAll: "Select all",
    selectNone: "Select none",
    ready: "Ready to generate",
    generatingExtract: "Extracting",
    translating: "Translating book with Google Translate",
    generate: "Generate book",
    back: "Back",
    print: "Print / Save as PDF",
    noBook: "No book to preview",
    noBookText: "Go back, add some content, and generate a book preview.",
    backWorkspace: "Back to workspace",
    toc: "Table of Contents",
    light: "Light",
    dark: "Dark",
  },
  bn: {
    brandTag: "ওপেন-সোর্স URL-টু-বুক PDF জেনারেটর",
    heroTitle: "ওয়েবসাইটকে PDF বইয়ে রূপান্তর করুন।",
    heroText: "ওয়েবসাইট বা ডকুমেন্টেশনের URL দিন। DocuBook পৃষ্ঠা খুঁজে বেছে নিতে দেয় এবং সুন্দর PDF বই তৈরি করে।",
    urlLabel: "ওয়েবসাইট বা ডকুমেন্টেশন URL",
    analyze: "ওয়েবসাইট বিশ্লেষণ",
    manualTitle: "ম্যানুয়াল নির্বাচন",
    manualText: "যে পৃষ্ঠাগুলো চান সেগুলো বেছে নিন।",
    autoTitle: "স্বয়ংক্রিয় সংগ্রহ",
    autoText: "প্রাসঙ্গিক পৃষ্ঠা স্বয়ংক্রিয়ভাবে সংগ্রহ করুন।",
    settingsTitle: "বইয়ের সেটিংস (ঐচ্ছিক)",
    settingsText: "চেহারা, গুরুত্বপূর্ণ লেখা বা অনুবাদ কাস্টমাইজ করুন।",
    discovered: "খুঁজে পাওয়া পৃষ্ঠা",
    selectAll: "সব নির্বাচন",
    selectNone: "সব বাদ দিন",
    ready: "বই তৈরি করতে প্রস্তুত",
    generatingExtract: "তথ্য সংগ্রহ",
    translating: "Google Translate দিয়ে বই অনুবাদ করা হচ্ছে",
    generate: "বই তৈরি করুন",
    back: "পেছনে",
    print: "প্রিন্ট / PDF হিসেবে সেভ",
    noBook: "প্রিভিউ করার মতো বই নেই",
    noBookText: "পেছনে গিয়ে পৃষ্ঠা নির্বাচন করে বই তৈরি করুন।",
    backWorkspace: "ওয়ার্কস্পেসে ফিরুন",
    toc: "সূচিপত্র",
    light: "আলো",
    dark: "অন্ধকার",
  },
  hi: {
    brandTag: "ओपन-सोर्स URL-से-PDF बुक जनरेटर",
    heroTitle: "वेबसाइट को PDF बुक में बदलें।",
    heroText: "वेबसाइट या दस्तावेज़ URL दें। DocuBook पृष्ठ खोजता है, चयन देता है और सुंदर PDF बुक बनाता है।",
    urlLabel: "वेबसाइट या दस्तावेज़ URL",
    analyze: "वेबसाइट विश्लेषण",
    manualTitle: "मैन्युअल चयन",
    manualText: "जिन पृष्ठों को शामिल करना है उन्हें चुनें।",
    autoTitle: "स्वचालित संग्रह",
    autoText: "प्रासंगिक पृष्ठ स्वतः जोड़ें।",
    settingsTitle: "बुक सेटिंग (वैकल्पिक)",
    settingsText: "दिखावट, मुख्य सामग्री या अनुवाद बदलें।",
    discovered: "मिले हुए पृष्ठ",
    selectAll: "सभी चुनें",
    selectNone: "किसी को न चुनें",
    ready: "बुक बनाने के लिए तैयार",
    generatingExtract: "निकाला जा रहा है",
    translating: "Google Translate से अनुवाद हो रहा है",
    generate: "बुक बनाएं",
    back: "पीछे",
    print: "प्रिंट / PDF सेव करें",
    noBook: "पूर्वावलोकन के लिए कोई बुक नहीं",
    noBookText: "वापस जाएं और बुक बनाने के लिए पृष्ठ चुनें।",
    backWorkspace: "वर्कस्पेस पर लौटें",
    toc: "विषय-सूची",
    light: "हल्का",
    dark: "डार्क",
  },
  es: {
    brandTag: "Generador abierto de libros PDF desde URL",
    heroTitle: "Convierte una web en un libro PDF.",
    heroText: "Introduce una URL de documentación. DocuBook descubre páginas, permite elegirlas y crea un PDF limpio.",
    urlLabel: "URL del sitio o documentación",
    analyze: "Analizar sitio",
    manualTitle: "Selección manual",
    manualText: "Elige las páginas que quieres incluir.",
    autoTitle: "Recopilación automática",
    autoText: "Recopila automáticamente las páginas relevantes.",
    settingsTitle: "Configuración del libro",
    settingsText: "Personaliza apariencia, contenido y traducción.",
    discovered: "Páginas encontradas",
    selectAll: "Seleccionar todo",
    selectNone: "Deseleccionar todo",
    ready: "Listo para generar",
    generatingExtract: "Extrayendo",
    translating: "Traduciendo con Google Translate",
    generate: "Generar libro",
    back: "Volver",
    print: "Imprimir / Guardar PDF",
    noBook: "No hay libro para previsualizar",
    noBookText: "Vuelve y genera una vista previa.",
    backWorkspace: "Volver al espacio",
    toc: "Tabla de contenidos",
    light: "Claro",
    dark: "Oscuro",
  },
  fr: {
    brandTag: "Générateur open source de livre PDF depuis une URL",
    heroTitle: "Transformez un site en livre PDF.",
    heroText: "Saisissez une URL de documentation. DocuBook découvre les pages, vous laisse choisir et crée un PDF propre.",
    urlLabel: "URL du site ou de la documentation",
    analyze: "Analyser le site",
    manualTitle: "Sélection manuelle",
    manualText: "Choisissez les pages à inclure.",
    autoTitle: "Collecte automatique",
    autoText: "Collecte automatiquement les pages pertinentes.",
    settingsTitle: "Paramètres du livre",
    settingsText: "Personnalisez l'apparence, le contenu et la traduction.",
    discovered: "Pages trouvées",
    selectAll: "Tout sélectionner",
    selectNone: "Tout désélectionner",
    ready: "Prêt à générer",
    generatingExtract: "Extraction",
    translating: "Traduction avec Google Translate",
    generate: "Générer le livre",
    back: "Retour",
    print: "Imprimer / Enregistrer PDF",
    noBook: "Aucun livre à prévisualiser",
    noBookText: "Retournez puis générez une prévisualisation.",
    backWorkspace: "Retour à l'espace",
    toc: "Table des matières",
    light: "Clair",
    dark: "Sombre",
  },
  de: {
    brandTag: "Open-Source-URL-zu-PDF-Buch-Generator",
    heroTitle: "Eine Website in ein PDF-Buch verwandeln.",
    heroText: "Geben Sie eine Dokumentations-URL ein. DocuBook findet Seiten, lässt Sie auswählen und erstellt ein sauberes PDF.",
    urlLabel: "Website- oder Dokumentations-URL",
    analyze: "Website analysieren",
    manualTitle: "Manuelle Auswahl",
    manualText: "Wählen Sie die einzuschließenden Seiten.",
    autoTitle: "Automatische Sammlung",
    autoText: "Sammelt relevante Seiten automatisch.",
    settingsTitle: "Bucheinstellungen",
    settingsText: "Design, Inhalt oder Übersetzung anpassen.",
    discovered: "Gefundene Seiten",
    selectAll: "Alle auswählen",
    selectNone: "Alle abwählen",
    ready: "Bereit zum Erstellen",
    generatingExtract: "Extrahieren",
    translating: "Mit Google Translate übersetzen",
    generate: "Buch erstellen",
    back: "Zurück",
    print: "Drucken / PDF speichern",
    noBook: "Kein Buch zur Vorschau",
    noBookText: "Gehen Sie zurück und erstellen Sie eine Vorschau.",
    backWorkspace: "Zurück zum Arbeitsbereich",
    toc: "Inhaltsverzeichnis",
    light: "Hell",
    dark: "Dunkel",
  },
  ar: {
    brandTag: "مولّد مفتوح لتحويل الروابط إلى كتب PDF",
    heroTitle: "حوّل أي موقع إلى كتاب PDF.",
    heroText: "أدخل رابط الموقع أو التوثيق. يكتشف DocuBook الصفحات ويتيح الاختيار وينشئ ملف PDF نظيفًا.",
    urlLabel: "رابط الموقع أو التوثيق",
    analyze: "تحليل الموقع",
    manualTitle: "اختيار يدوي",
    manualText: "اختر الصفحات التي تريد تضمينها.",
    autoTitle: "جمع تلقائي",
    autoText: "يجمع الصفحات ذات الصلة تلقائيًا.",
    settingsTitle: "إعدادات الكتاب",
    settingsText: "خصّص المظهر والمحتوى والترجمة.",
    discovered: "الصفحات المكتشفة",
    selectAll: "تحديد الكل",
    selectNone: "إلغاء تحديد الكل",
    ready: "جاهز لإنشاء الكتاب",
    generatingExtract: "جارٍ الاستخراج",
    translating: "جارٍ الترجمة باستخدام Google Translate",
    generate: "إنشاء الكتاب",
    back: "رجوع",
    print: "طباعة / حفظ PDF",
    noBook: "لا يوجد كتاب للمعاينة",
    noBookText: "عد واختر المحتوى لإنشاء المعاينة.",
    backWorkspace: "العودة إلى مساحة العمل",
    toc: "جدول المحتويات",
    light: "فاتح",
    dark: "داكن",
  },
} satisfies Record<UiLanguage, Record<string, string>>;

interface I18nContextValue {
  language: UiLanguage;
  setLanguage: (language: UiLanguage) => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  t: (key: keyof (typeof strings)["en"]) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<UiLanguage>("en");
  const [theme, setThemeState] = useState<ThemeMode>("light");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const savedLanguage = window.localStorage.getItem("docubook.language") as UiLanguage | null;
      if (savedLanguage && savedLanguage in LANGUAGE_LABELS) setLanguageState(savedLanguage);
      const savedTheme = window.localStorage.getItem("docubook.theme");
      const initialTheme = savedTheme === "dark" || savedTheme === "light"
        ? savedTheme
        : window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
      setThemeState(initialTheme);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
  }, [language, theme]);

  const value = useMemo<I18nContextValue>(() => ({
    language,
    theme,
    setLanguage: (next) => {
      setLanguageState(next);
      window.localStorage.setItem("docubook.language", next);
    },
    setTheme: (next) => {
      setThemeState(next);
      window.localStorage.setItem("docubook.theme", next);
    },
    t: (key) => strings[language][key] ?? strings.en[key] ?? key,
  }), [language, theme]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider.");
  return context;
}

export const UI_LANGUAGE_LABELS = LANGUAGE_LABELS;
