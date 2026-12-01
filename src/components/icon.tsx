import {
  Beer,
  Bike,
  Book,
  Briefcase,
  Car,
  CircleDot,
  CreditCard,
  Dumbbell,
  Gamepad2,
  Gift,
  GraduationCap,
  Home,
  Landmark,
  Laptop,
  Palmtree,
  Plane,
  Repeat,
  Shield,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  Target,
  TrendingUp,
  Undo2,
  Users,
  Utensils,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export const ICONS: Record<string, LucideIcon> = {
  beer: Beer,
  bike: Bike,
  book: Book,
  briefcase: Briefcase,
  car: Car,
  "circle-dot": CircleDot,
  "credit-card": CreditCard,
  dumbbell: Dumbbell,
  gamepad: Gamepad2,
  gift: Gift,
  "graduation-cap": GraduationCap,
  home: Home,
  landmark: Landmark,
  laptop: Laptop,
  palmtree: Palmtree,
  plane: Plane,
  repeat: Repeat,
  shield: Shield,
  "shopping-bag": ShoppingBag,
  "shopping-basket": ShoppingBasket,
  smartphone: Smartphone,
  target: Target,
  "trending-up": TrendingUp,
  undo: Undo2,
  users: Users,
  utensils: Utensils,
  wallet: Wallet,
};

export const ICON_NAMES = Object.keys(ICONS);

/** Colored rounded tile with an icon — the visual anchor for categories, accounts, goals. */
export function IconTile({
  name,
  color,
  size = "md",
  className,
}: {
  name: string;
  color: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const I = ICONS[name] ?? CircleDot;
  const box = size === "sm" ? "size-8 rounded-[10px]" : size === "lg" ? "size-12 rounded-[14px]" : "size-10 rounded-xl";
  const icon = size === "sm" ? "size-4" : size === "lg" ? "size-6" : "size-5";
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center", box, className)}
      style={{ background: `color-mix(in oklab, ${color} 16%, transparent)`, color }}
    >
      <I className={icon} strokeWidth={2} />
    </span>
  );
}
