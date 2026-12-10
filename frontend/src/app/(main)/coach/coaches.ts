// The coaches a member can choose. The same ids, names and voices are in backend/ai-service/app/coach.py.
export type Language = "en" | "ar";
export type CoachId = "hannah" | "troy" | "daniel" | "noura" | "fahad" | "lulwa";
export type CoachInfo = { id: CoachId; name: string; language: Language; gender: "female" | "male" };

export const COACHES: (CoachInfo & { style: string })[] = [
  { id: "hannah", name: "Hannah", language: "en", gender: "female", style: "Friendly HR interviewer: motivation, teamwork, “tell me about a time…”" },
  { id: "troy", name: "Troy", language: "en", gender: "male", style: "Tough technical interviewer: your skills and projects, hard follow-ups" },
  { id: "daniel", name: "Daniel", language: "en", gender: "male", style: "Hiring manager: a mix, like a real first interview" },
  { id: "noura", name: "نورة", language: "ar", gender: "female", style: "مقابِلة موارد بشرية ودودة: الدافع والعمل الجماعي والمواقف" },
  { id: "fahad", name: "فهد", language: "ar", gender: "male", style: "مقابِل تقني صارم: مهاراتك ومشاريعك وأسئلة متابعة دقيقة" },
  { id: "lulwa", name: "لولوة", language: "ar", gender: "female", style: "مديرة توظيف: مزيج من الأسئلة مثل مقابلة حقيقية" },
];

export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", ar: "العربية" };
