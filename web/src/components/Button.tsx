import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "orange" | "outline" | "ghost";

const styles: Record<Variant, string> = {
  primary: "bg-charcoal text-ivory hover:bg-black disabled:bg-line disabled:text-muted",
  orange: "bg-orange text-white hover:bg-orange-dark disabled:bg-line disabled:text-muted",
  outline: "border border-line bg-white text-charcoal hover:bg-peach/40 disabled:text-muted",
  ghost: "text-charcoal hover:bg-peach/40 disabled:text-muted",
};

export default function Button({
  variant = "primary",
  icon,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: ReactNode }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 text-base font-semibold transition-colors disabled:cursor-not-allowed ${styles[variant]} ${className}`}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
