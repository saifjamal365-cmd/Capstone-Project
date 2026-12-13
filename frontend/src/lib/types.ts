export type Stage = "student" | "intern" | "graduate";

export type ProfileSummary = {
  id: string;
  full_name: string;
  headline: string | null;
  stage: Stage;
  major: string | null;
  graduation_year: number | null;
};

export type Verification = "unverified" | "pending" | "verified" | "flagged" | "rejected";

export type MyProfile = ProfileSummary & {
  auth_user_id: string;
  role: "member" | "admin";
  is_active: boolean;
  verification: Verification;
  bio: string | null;
  linkedin_url: string | null;
  university_email: string | null;
  verified_alt_email: string | null;
  career_goal: string | null;
  target_roles: string[];
  open_to_mentor: boolean;
  seeking_mentor: boolean;
  mentor_topics: string[];
  restricted: boolean;
};

export type Experience = {
  id: string;
  title: string;
  type: "internship" | "apprenticeship" | "job" | "volunteer" | "other";
  start_date: string | null;
  end_date: string | null;
  description: string | null;
  companies: { name: string } | null;
};

export type Milestone = {
  id: string;
  type: string;
  title: string;
  description: string | null;
  happened_on: string | null;
};

export type Project = {
  id: string;
  title: string;
  description: string | null;
  technologies: string[];
};

export type FullProfile = ProfileSummary & {
  bio: string | null;
  linkedin_url: string | null;
  auth_user_id: string | null;
  open_to_mentor: boolean;
  seeking_mentor: boolean;
  mentor_topics: string[];
  career_goal: string | null;
  verification: Verification;
  experiences: Experience[];
  projects: Project[];
  milestones: Milestone[];
  profile_skills: { skills: { name: string } | null }[];
  /** The owner restricted their profile (UC-05). */
  restricted: boolean;
  /** You are seeing only the basics of a restricted profile. */
  limited?: boolean;
};

/** "Data Analyst at Zain" from the current job, if any. */
export type CurrentRole = { title: string; company: string | null; type: Experience["type"] } | null;

/** What profile_private() returns: the fields other members may not read straight from the profiles table. */
export type PrivateFields = {
  id: string;
  bio: string | null;
  location: string | null;
  linkedin_url: string | null;
  career_goal: string | null;
  target_roles: string[];
  university_email: string | null;
  verified_alt_email: string | null;
};
