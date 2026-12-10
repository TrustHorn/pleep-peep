export type TeamNote = {
  id: string;
  targetId: string;
  targetTitle: string;
  author: string;
  authorRole: string;
  createdAt: string;
  text: string;
};

export const initialTeamNotes: TeamNote[] = [];
