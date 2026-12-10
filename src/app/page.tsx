"use client";

import Dashboard from "@/components/dashboard";
import { Landing } from "@/components/landing";
import { useAuth } from "@/components/auth-context";

/** Гостям — ознакомительная страница, после входа — обзор пространства. */
export default function HomePage() {
  const { user } = useAuth();
  return user ? <Dashboard/> : <Landing/>;
}
