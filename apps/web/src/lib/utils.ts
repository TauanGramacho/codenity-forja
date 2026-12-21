import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...valores: ClassValue[]) => twMerge(clsx(valores));
