"use client";

import {useEffect} from "react";
import {useAuth} from "@/store/auth";

export default function AuthInit({children}: { children: React.ReactNode }) {
  useEffect(() => {
    useAuth.getState().loadToken();
  }, []);
  return <>{children}</>;
}
