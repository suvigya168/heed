export default function Logo({ size = "md" }: { size?: "md" | "lg" }) {
  const cls = size === "lg" ? "text-6xl" : "text-3xl";
  return (
    <span dir="ltr" className={`${cls} font-extrabold tracking-tight text-charcoal`} aria-label="heed">
      heed<span className="text-orange">.</span>
    </span>
  );
}
