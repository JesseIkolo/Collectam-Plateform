import { useEffect, useState } from "react";
import { SiteHeader } from "../components/SiteHeader";
import { FaqSection, Hero, Impact, InstawasteTeaser, SiteFooter } from "../components/Sections";
import { WaitlistDialog } from "../components/WaitlistDialog";
import { getWaitlistCount } from "../lib/api";
import type { Profile } from "../lib/waitlist";

/** Figma : Template · Site · Accueil (flow 2, écrans L1 à L3). */
export default function Landing() {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<Profile>("menage");
  const [count, setCount] = useState<number | null>(null);

  const refreshCount = () => { getWaitlistCount().then(setCount); };
  useEffect(refreshCount, []);

  const join = (p: Profile = "menage") => {
    setProfile(p);
    setOpen(true);
  };

  return (
    <>
      <SiteHeader onJoin={() => join()} />
      <main>
        <Hero count={count} onJoin={join} />
        <InstawasteTeaser />
        <Impact />
        <FaqSection />
      </main>
      <SiteFooter onJoin={() => join()} />
      <WaitlistDialog open={open} onOpenChange={setOpen} profile={profile} onJoined={refreshCount} />
    </>
  );
}
