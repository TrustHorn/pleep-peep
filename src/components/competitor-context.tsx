"use client";

import { createContext, useContext, useMemo, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useWorkspaceState } from "./workspace-context";
import { cleanAccounts, cleanComments, cleanPosts, type Account, type Comment, type Post } from "@/lib/data";

type State<T> = [T[], Dispatch<SetStateAction<T[]>>];
type DataState = { accounts: State<Account>; posts: State<Post>; comments: State<Comment> };
const DataContext = createContext<DataState | null>(null);
const EMPTY_ACCOUNTS: Account[] = [];
const EMPTY_POSTS: Post[] = [];
const EMPTY_COMMENTS: Comment[] = [];

/** Данные пространства: аккаунты (свои и конкуренты), публикации и комментарии. Общие для команды. */
export function CompetitorProvider({ children }: { children: ReactNode }) {
  const [rawAccounts, setAccounts] = useWorkspaceState<Account[]>("competitors", EMPTY_ACCOUNTS);
  const [rawPosts, setPosts] = useWorkspaceState<Post[]>("posts", EMPTY_POSTS);
  const [rawComments, setComments] = useWorkspaceState<Comment[]>("comments", EMPTY_COMMENTS);
  const accounts = useMemo(() => cleanAccounts(rawAccounts), [rawAccounts]);
  const posts = useMemo(() => cleanPosts(rawPosts), [rawPosts]);
  const comments = useMemo(() => cleanComments(rawComments), [rawComments]);
  const value = useMemo<DataState>(() => ({ accounts: [accounts, setAccounts], posts: [posts, setPosts], comments: [comments, setComments] }), [accounts, setAccounts, posts, setPosts, comments, setComments]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

function useData() {
  const state = useContext(DataContext);
  if (!state) throw new Error("useData must be used inside CompetitorProvider");
  return state;
}

export const useCompetitorAccounts = () => useData().accounts;
export const usePosts = () => useData().posts;
export const useComments = () => useData().comments;
