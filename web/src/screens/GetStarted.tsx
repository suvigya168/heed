import { ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Button from "../components/Button";
import Logo from "../components/Logo";

export default function GetStarted() {
  const navigate = useNavigate();
  return (
    <main className="flex flex-1 flex-col px-7 pb-8 pt-14">
      <Logo size="lg" />
      <h1 className="mt-10 text-4xl font-extrabold leading-tight">
        Important things deserve to be <span className="text-orange">heard.</span>
      </h1>
      <p className="mt-5 text-lg leading-relaxed text-muted">
        A voice-first reminder app to send, receive and actually heed the things that matter.
      </p>

      <div className="flex flex-1 items-center justify-center py-8" aria-hidden="true">
        <svg viewBox="0 0 200 90" className="w-56">
          <path
            d="M20 30 C 20 75, 180 75, 180 30"
            fill="none"
            stroke="#FFE5D1"
            strokeWidth="26"
            strokeLinecap="round"
          />
          <circle cx="100" cy="84" r="5" fill="#E58B48" />
        </svg>
      </div>

      <Button
        className="w-full"
        onClick={() => navigate("/setup/permissions")}
        icon={<ArrowRight className="order-last h-5 w-5" />}
      >
        Get Started
      </Button>
    </main>
  );
}
