import Link from "@/components/motion/transition-link";
import { SITE_PERSON } from "@/lib/site/owner";
import { LICENSE_PATH } from "@/lib/comics/rights";

/** Shown on every episode's page. */
export function RightsNotice() {
  return (
    <p className="text-xs text-sub">
      ©{" "}
      <a href={SITE_PERSON.url} rel="author" className="font-medium text-text underline">
        {SITE_PERSON.name}
      </a>
      . This comic is the private property of this website. It is free for individuals to use as it
      is, and companies need a licence.{" "}
      <Link href={LICENSE_PATH} prefetch={false} className="font-medium text-text underline">
        Read the licence
      </Link>
    </p>
  );
}
