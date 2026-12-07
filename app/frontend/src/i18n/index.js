// UI translations.
//
// The studio started with English labels written straight into the components.
// This module is the place those labels move to: one row per language, aligned
// with NAMES, and a lookup that falls back to English when a row is missing or
// a key is unknown. Missing entries are allowed — a half translated language
// still renders the English label instead of a raw key.

const NAMES = [
  "chat", "code", "agents", "models", "image", "video", "music", "tts", "speech",
  "coach", "control", "server", "terminal", "install", "plugins", "settings", "gallery",
];

const ROWS = {
  en: ["Text Chat", "Code Agent", "AI Agents", "Model Manager", "Image Generator", "Video Generator", "Music Studio", "Text to Speech", "Speech Transcriber", "Coach Studio", "Control Center", "Server", "Terminal", "Install & History", "Plugins", "Settings", "Gallery"],
  fr: ["Chat", "Agent code", "Agents IA", "Gestion des modèles", "Générateur d'images", "Générateur vidéo", "Studio musique", "Synthèse vocale", "Transcription audio", "Studio coach", "Centre de contrôle", "Serveur", "Terminal", "Installation & historique", "Extensions", "Réglages", "Galerie"],
  es: ["Chat de texto", "Agente de código", "Agentes IA", "Gestor de modelos", "Generador de imágenes", "Generador de vídeo", "Estudio de música", "Texto a voz", "Transcripción de voz", "Estudio coach", "Centro de control", "Servidor", "Terminal", "Instalación e historial", "Complementos", "Ajustes", "Galería"],
  de: ["Textchat", "Code-Agent", "KI-Agenten", "Modellverwaltung", "Bildgenerator", "Videogenerator", "Musikstudio", "Sprachausgabe", "Spracherkennung", "Coach-Studio", "Kontrollzentrum", "Server", "Terminal", "Installation & Verlauf", "Erweiterungen", "Einstellungen", "Galerie"],
  it: ["Chat testuale", "Agente codice", "Agenti IA", "Gestione modelli", "Generatore immagini", "Generatore video", "Studio musicale", "Sintesi vocale", "Trascrizione audio", "Studio coach", "Centro di controllo", "Server", "Terminale", "Installazione e cronologia", "Estensioni", "Impostazioni", "Galleria"],
  pt: ["Chat de texto", "Agente de código", "Agentes de IA", "Gestor de modelos", "Gerador de imagens", "Gerador de vídeo", "Estúdio de música", "Texto para fala", "Transcrição de fala", "Estúdio coach", "Central de controle", "Servidor", "Terminal", "Instalação e histórico", "Extensões", "Configurações", "Galeria"],
  ar: ["محادثة نصية", "وكيل الأكواد", "وكلاء الذكاء الاصطناعي", "إدارة النماذج", "مولّد الصور", "مولّد الفيديو", "استوديو الموسيقى", "تحويل النص إلى كلام", "تحويل الكلام إلى نص", "استوديو التدريب", "مركز التحكم", "الخادم", "الطرفية", "التثبيت والسجل", "الإضافات", "الإعدادات", "المعرض"],
  zh: ["文本对话", "代码智能体", "AI 智能体", "模型管理", "图像生成", "视频生成", "音乐工作室", "语音合成", "语音转写", "教练工作室", "控制中心", "服务器", "终端", "安装与历史", "插件", "设置", "图库"],
  ja: ["テキストチャット", "コードエージェント", "AI エージェント", "モデル管理", "画像生成", "動画生成", "音楽スタジオ", "音声合成", "音声認識", "コーチスタジオ", "コントロールセンター", "サーバー", "ターミナル", "インストールと履歴", "プラグイン", "設定", "ギャラリー"],
};

export const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "fr", label: "Français" },
  { id: "es", label: "Español" },
  { id: "de", label: "Deutsch" },
  { id: "it", label: "Italiano" },
  { id: "pt", label: "Português" },
  { id: "ar", label: "العربية" },
  { id: "zh", label: "中文" },
  { id: "ja", label: "日本語" },
];

export function currentLanguage() {
  try {
    const saved = localStorage.getItem("ui_language");
    if (saved && ROWS[saved]) return saved;
  } catch (err) { /* private mode: fall through to the browser language */ }
  const browser = String((typeof navigator !== "undefined" && navigator.language) || "en").slice(0, 2).toLowerCase();
  return ROWS[browser] ? browser : "en";
}

export function setLanguage(id) {
  if (!ROWS[id]) return false;
  try { localStorage.setItem("ui_language", id); } catch (err) { /* ignore */ }
  return true;
}

export function t(key) {
  const index = NAMES.indexOf(key);
  if (index < 0) return key;
  const row = ROWS[currentLanguage()] || ROWS.en;
  return row[index] || ROWS.en[index];
}

export default { LANGUAGES, currentLanguage, setLanguage, t };
