"use client";
// "View only" Finance (6 Dec 2026): true for people who can see Finance but not change it.
// Buttons that change things hide; the server refuses them anyway.
import { createContext, useContext } from "react";

export const FinanceViewOnly = createContext(false);
export const useFinanceViewOnly = () => useContext(FinanceViewOnly);
