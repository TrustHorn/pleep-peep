"use client";

import { createContext, useContext, useMemo, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { useWorkspaceState } from "./workspace-context";
import { cleanProjects, type Project } from "@/lib/data";

type ProjectsState = [Project[], Dispatch<SetStateAction<Project[]>>];
const ProjectContext = createContext<ProjectsState | null>(null);
const EMPTY: Project[] = [];

export function ProjectProvider({ children }: { children: ReactNode }) {
  const [raw, setProjects] = useWorkspaceState<Project[]>("projects", EMPTY);
  const projects = useMemo(() => cleanProjects(raw), [raw]);
  return <ProjectContext.Provider value={[projects, setProjects]}>{children}</ProjectContext.Provider>;
}

export function useProjects(): ProjectsState {
  const state = useContext(ProjectContext);
  if (!state) throw new Error("useProjects must be used inside ProjectProvider");
  return state;
}
