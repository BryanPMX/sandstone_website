import { LeadCaptureSection } from "@/components/LeadCaptureSection";
import { getTurnstileSiteKey } from "@/config";
import { CONTACT_CTA } from "@/constants/site";

type ContactFormProps = {
  heading?: string;
  subheading?: string;
};

export function ContactForm({
  heading = "Let’s Talk Real Estate",
  subheading = "Buying, selling, renting, or just exploring? Tell us how we can help.",
}: ContactFormProps) {
  const turnstileSiteKey = getTurnstileSiteKey();

  return (
    <LeadCaptureSection
      formType="contact"
      sectionId="contact"
      heading={heading}
      subheading={subheading}
      ctaLabel={CONTACT_CTA}
      turnstileSiteKey={turnstileSiteKey}
    />
  );
}