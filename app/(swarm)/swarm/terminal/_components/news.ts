"use client";

import { NEWS_URL } from "@/lib/hub/deskAsk";
import { NEWS_MS, SLOW_MS, type NewsView } from "@/lib/hub/news";
import { useAnswer, type Answer } from "./answer";

const every = (data: NewsView): number => (data.off ? SLOW_MS : NEWS_MS);
/** The news as our server has it (api/hub/news). */
export const useNews = (on: boolean): Answer<NewsView> => useAnswer(NEWS_URL, on, every);
