// Fixed lists shared by server actions and pages ("use server" files may only export functions).

export const REPORT_REASONS = [
  "Spam or advertising",
  "Harassment or bullying",
  "False or misleading information",
  "Fake account",
  "Inappropriate content",
  "Something else",
];

export const RESOURCE_CATEGORIES = [
  "Job applications",
  "Interview prep",
  "Courses",
  "Study notes",
  "Career guides",
  "Templates",
  "Other",
];

/** Which post types each stage can share (C1 use cases 22, 23, 26, 29). "general" is open to everyone. */
export const POST_TYPES_BY_STAGE = {
  student: ["general", "achievement", "teammate_request"],
  intern: ["general", "achievement", "tip", "teammate_request"],
  graduate: ["general", "tip", "story", "achievement"],
} as const;

export const POST_TYPE_LABEL: Record<string, string> = {
  general: "Update",
  achievement: "Achievement",
  tip: "Application tip",
  story: "How I got this job",
  teammate_request: "Looking for teammates",
};

/** Message reactions: a small, professional set (the database allows only these). */
export const REACTIONS: readonly string[] = ["👍", "👏", "❤️", "💡", "😊", "🙏"];
export const REACTION_LABEL: Record<string, string> = {
  "👍": "Like",
  "👏": "Celebrate",
  "❤️": "Love",
  "💡": "Insightful",
  "😊": "Happy",
  "🙏": "Thanks",
};
