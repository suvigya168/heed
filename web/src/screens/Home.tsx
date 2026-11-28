import { Mic } from "lucide-react";
import Logo from "../components/Logo";

/**
 * Milestone 1 home: the app shell and empty state only. Sign-up, contacts and
 * New Reminder arrive in later milestones; no button is shown until it works.
 */
export default function Home() {
  return (
    <main className="flex flex-1 flex-col px-6 pb-8 pt-6">
      <header>
        <Logo />
      </header>
      <section className="flex flex-1 flex-col items-center justify-center text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-peach">
          <Mic className="h-10 w-10 text-orange" />
        </div>
        <h1 className="mt-6 text-2xl font-bold">No reminders yet</h1>
        <p className="mt-2 max-w-xs text-muted">Record a voice reminder to get started.</p>
      </section>
    </main>
  );
}
