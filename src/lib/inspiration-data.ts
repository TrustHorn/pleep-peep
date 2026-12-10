import type { Platform } from "./data";

export type InspirationCard = {
  id: string;
  title: string;
  hook: string;
  account: string;
  platform: Platform;
  views: number | null;
  likes: number | null;
  saves: number | null;
  url?: string;
  category: "Рецепты и лайфхаки" | "Закулисье и люди" | "Хуки и мифы" | "Эстетика и атмосфера";
  whyItWorked: string;
  keyInsight: string;
  suggestedTopic: string;
  sampleScript: string;
  tags: string[];
};

export type InspirationReference = { topic: string; hook: string; whyItWorked: string; tags: string[] };

export const initialInspirations: InspirationCard[] = [];
