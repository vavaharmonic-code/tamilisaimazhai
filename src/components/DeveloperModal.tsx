import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Mail,
  MapPin,
  MessageCircle,
  Palette,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ThemeDefinition } from '../types/music';

interface DeveloperModalProps {
  theme: ThemeDefinition;
  open: boolean;
  onClose: () => void;
}

interface TariffItem {
  service: string;
  description: string;
  turnaround: string;
  inr: string;
  usd: string;
}

const WEB_APP_TARIFFS: TariffItem[] = [
  {
    service: 'Custom Interactive Web App / MVP Prototype',
    description:
      'Single-purpose functional web app (calculators, educational tools, quiz engines, booking forms) built with clean UI and deployed live.',
    turnaround: '3 – 5 Days',
    inr: '₹12,000 – ₹25,000',
    usd: '$180 – $350',
  },
  {
    service: 'UI/UX Redesign & Frontend Polishing',
    description:
      'Visual overhaul of existing websites or AI-generated prototypes — fixing typography, color hierarchy, layout alignment, and mobile responsiveness.',
    turnaround: '2 – 4 Days',
    inr: '₹8,000 – ₹18,000',
    usd: '$120 – $250',
  },
  {
    service: 'Google Sheets / Drive Workflow Web Portal',
    description:
      'Custom data-entry frontends, automated report generators, and lightweight internal dashboards connected to Google Workspace.',
    turnaround: '3 – 5 Days',
    inr: '₹10,000 – ₹20,000',
    usd: '$150 – $300',
  },
  {
    service: 'Landing Page & Portfolio Website',
    description:
      'High-clarity single-page or multi-section responsive website with custom visual assets, fast loading, and domain setup.',
    turnaround: '2 – 3 Days',
    inr: '₹7,500 – ₹15,000',
    usd: '$100 – $220',
  },
];

const DESIGN_TARIFFS: TariffItem[] = [
  {
    service: 'Executive Pitch Deck / Corporate Presentation',
    description:
      '12 to 20 custom-designed slides (PowerPoint, Google Slides, or interactive browser deck) with structured data visualization.',
    turnaround: '2 – 4 Days',
    inr: '₹8,000 – ₹16,000',
    usd: '$120 – $240',
  },
  {
    service: 'Brand Identity & Collateral Kit',
    description:
      'Primary logo mark, typography system, color palette, social media templates, and print-ready stationery guidelines.',
    turnaround: '4 – 6 Days',
    inr: '₹10,000 – ₹22,000',
    usd: '$150 – $320',
  },
  {
    service: 'Editorial Report & Print Document Layout',
    description:
      'Multi-page whitepapers, brochures, annual summaries, and training manuals formatted with strict typographic hierarchy and print calibration.',
    turnaround: '3 – 5 Days',
    inr: '₹9,000 – ₹18,000',
    usd: '$140 – $260',
  },
  {
    service: 'Hourly Design & Technical Consultation',
    description:
      'On-demand UI troubleshooting, rapid prototype updates, presentation cleanup, or ongoing monthly retainer support.',
    turnaround: 'Flexible',
    inr: '₹1,200 / hr',
    usd: '$20 / hr',
  },
];

const BILLING_TERMS: Array<{ title: string; detail: string }> = [
  {
    title: 'Milestone Billing',
    detail:
      '50% advance upon scope approval to initiate design and prototyping; remaining 50% upon final review prior to source code or master file handover.',
  },
  {
    title: 'Revisions Included',
    detail:
      'Each fixed-scope package includes up to two rounds of consolidated design and functional refinements. Additional scope changes are billed at the standard hourly rate.',
  },
  {
    title: 'Hosting & Third-Party Costs',
    detail:
      'Free-tier cloud hosting setup (Vercel, GitHub Pages) is included. Custom domain registration, paid API quotas, or commercial font licenses are borne directly by the client.',
  },
  {
    title: 'Source Ownership',
    detail:
      'Full ownership of source code, repositories, and editable design files transfers to the client upon final settlement.',
  },
  {
    title: 'Project Kickoff & Communication',
    detail:
      'Deliverables begin immediately upon receipt of the initial milestone and reference assets. Progress previews are shared via live staging links throughout development.',
  },
];

const FEATURED_PROTOTYPES = [
  { label: 'tamilisaimazhai.vercel.app', href: 'https://tamilisaimazhai.vercel.app/' },
  { label: 'sithiraitamilcalendar.ai.studio', href: 'https://sithiraitamilcalendar.ai.studio/' },
  { label: 'kathaiulagam.vercel.app', href: 'https://kathaiulagam.vercel.app/' },
];

export const DeveloperModal: React.FC<DeveloperModalProps> = ({
  theme,
  open,
  onClose,
}) => {
  const [copiedPhone, setCopiedPhone] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText('+91 8939285768');
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      // Fallback if clipboard API blocked
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3.5 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Developer Profile & Service Tariff"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90dvh] overflow-y-auto isai-scroll rounded-3xl shadow-2xl flex flex-col"
        style={{
          backgroundColor: theme.surface,
          color: theme.textPrimary,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="sticky top-0 z-10 px-4 sm:px-5 pt-4 pb-2.5 flex items-center justify-between gap-2 backdrop-blur-md"
          style={{ backgroundColor: `${theme.surface}F2` }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `${theme.accent}22`,
                color: theme.accent,
              }}
            >
              <Briefcase className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-base font-bold truncate">
                VAVA Harmonic Labs — Service Tariff
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl inline-flex items-center justify-center cursor-pointer transition-opacity hover:opacity-80 shrink-0"
            style={{
              backgroundColor: theme.surfaceElevated,
              color: theme.textMuted,
            }}
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 sm:px-5 pb-5 pt-1 flex flex-col gap-3">
          {/* Developer Contact Card (all details in English for client inquiries) */}
          <div
            className="rounded-2xl p-4 flex flex-col gap-2.5"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="text-lg sm:text-xl font-bold tracking-tight">
                  G. Sakthivel
                </h4>
                <span
                  className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full"
                  style={{
                    backgroundColor: `${theme.accent}22`,
                    color: theme.accent,
                  }}
                >
                  19+ Years Experience
                </span>
              </div>
              <p className="text-xs font-semibold" style={{ color: theme.accent }}>
                Visual Designer &amp; AI-Assisted Web App Prototyper
              </p>
            </div>

            <div
              className="flex flex-col gap-1.5 text-xs"
              style={{ color: theme.textMuted }}
            >
              <div className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
                <span>Karaikal, Puducherry District, India</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
                <span>Mobile: +91 8939285768</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
                <span>vavaharmonic@gmail.com</span>
              </div>
            </div>

            {/* Direct Client Contact Action Buttons */}
            <div className="flex flex-wrap gap-2 pt-1">
              <a
                href="tel:+918939285768"
                className="px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: theme.accent,
                  color: theme.accentText,
                }}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>+91 8939285768</span>
              </a>

              <a
                href="https://wa.me/918939285768"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                }}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>

              <button
                type="button"
                onClick={() => void handleCopyPhone()}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: theme.surface,
                  color: theme.textPrimary,
                }}
              >
                {copiedPhone ? (
                  <>
                    <Check className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Number</span>
                  </>
                )}
              </button>

              <a
                href="mailto:vavaharmonic@gmail.com"
                className="px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity hover:opacity-85"
                style={{
                  backgroundColor: theme.surface,
                  color: theme.textPrimary,
                }}
              >
                <Mail className="w-3.5 h-3.5" />
                <span>Email</span>
              </a>
            </div>
          </div>

          {/* Consulting Overview */}
          <div
            className="rounded-2xl p-3.5 flex flex-col gap-1.5"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <div className="text-xs font-bold" style={{ color: theme.accent }}>
              Service Tariff &amp; Consulting Overview
            </div>
            <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
              Led by G. Sakthivel with over 15 years of senior visual and presentation
              design discipline, VAVA Harmonic Labs partners with startups, educators,
              corporate teams, and growing businesses to deliver responsive,
              production-ready web applications, UI/UX architecture, and executive
              presentations on accelerated timelines.
            </p>
          </div>

          {/* 1. Web Applications & Interactive Prototypes */}
          <div
            className="rounded-2xl p-3.5 flex flex-col gap-2.5"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 shrink-0" style={{ color: theme.accent }} />
              <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wide">
                1. Web Applications &amp; Interactive Prototypes
              </h4>
            </div>
            <p className="text-[11px] leading-relaxed" style={{ color: theme.textMuted }}>
              Every web package includes cross-device testing (desktop, tablet, mobile),
              clean source repository setup, and live cloud deployment (Vercel or GitHub
              Pages).
            </p>

            <div className="flex flex-col gap-2">
              {WEB_APP_TARIFFS.map((item) => (
                <div
                  key={item.service}
                  className="rounded-xl p-3 flex flex-col gap-1.5"
                  style={{ backgroundColor: theme.surface }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="text-xs font-bold leading-snug">
                      {item.service}
                    </span>
                    <span
                      className="text-[10.5px] font-semibold px-2 py-0.5 rounded-lg shrink-0"
                      style={{
                        backgroundColor: `${theme.accent}1F`,
                        color: theme.accent,
                      }}
                    >
                      {item.turnaround}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed" style={{ color: theme.textMuted }}>
                    {item.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs font-bold font-mono-num">
                    <span style={{ color: theme.accent }}>India: {item.inr}</span>
                    <span style={{ color: theme.textPrimary }}>Global: {item.usd}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 2. Presentation & Visual Communication Design */}
          <div
            className="rounded-2xl p-3.5 flex flex-col gap-2.5"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 shrink-0" style={{ color: theme.accent }} />
              <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wide">
                2. Presentation &amp; Visual Communication Design
              </h4>
            </div>
            <p className="text-[11px] leading-relaxed" style={{ color: theme.textMuted }}>
              Executive visual storytelling and brand systems crafted with 15+ years of
              editorial, corporate, and print design discipline.
            </p>

            <div className="flex flex-col gap-2">
              {DESIGN_TARIFFS.map((item) => (
                <div
                  key={item.service}
                  className="rounded-xl p-3 flex flex-col gap-1.5"
                  style={{ backgroundColor: theme.surface }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="text-xs font-bold leading-snug">
                      {item.service}
                    </span>
                    <span
                      className="text-[10.5px] font-semibold px-2 py-0.5 rounded-lg shrink-0"
                      style={{
                        backgroundColor: `${theme.accent}1F`,
                        color: theme.accent,
                      }}
                    >
                      {item.turnaround}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed" style={{ color: theme.textMuted }}>
                    {item.description}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 pt-0.5 text-xs font-bold font-mono-num">
                    <span style={{ color: theme.accent }}>India: {item.inr}</span>
                    <span style={{ color: theme.textPrimary }}>Global: {item.usd}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Engagement & Billing Terms */}
          <div
            className="rounded-2xl p-3.5 flex flex-col gap-2"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" style={{ color: theme.accent }} />
              <h4 className="text-xs sm:text-sm font-bold uppercase tracking-wide">
                3. Engagement &amp; Billing Terms
              </h4>
            </div>
            <div className="flex flex-col gap-1.5">
              {BILLING_TERMS.map((term) => (
                <div
                  key={term.title}
                  className="rounded-xl px-3 py-2 text-[11px] leading-relaxed"
                  style={{ backgroundColor: theme.surface }}
                >
                  <span className="font-bold">{term.title}: </span>
                  <span style={{ color: theme.textMuted }}>{term.detail}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Founder Profile, Career Track Record & Live Prototypes */}
          <div
            className="rounded-2xl p-3.5 flex flex-col gap-2"
            style={{ backgroundColor: theme.surfaceElevated }}
          >
            <h4 className="text-xs font-bold uppercase tracking-wide" style={{ color: theme.accent }}>
              Founder Profile &amp; Track Record — G. Sakthivel
            </h4>
            <div className="flex flex-col gap-1.5 text-[11px] leading-relaxed">
              <div>
                <span className="font-semibold">Education: </span>
                <span style={{ color: theme.textMuted }}>
                  B.Com (Annamalai University) • Higher Diploma in Software Engineering (HDSE, Aptech)
                </span>
              </div>
              <div>
                <span className="font-semibold">Technical &amp; Design Stack: </span>
                <span style={{ color: theme.textMuted }}>
                  Adobe Creative Suite, PowerPoint 360, Google Slides, Infographics &amp; Master Templates,
                  AI-Assisted Prototyping (Claude, Gemini, Google AI Studio, Antigravity), HTML/Web
                  Deployment (Vercel, GitHub).
                </span>
              </div>
              <div>
                <span className="font-semibold">Career History: </span>
                <span style={{ color: theme.textMuted }}>
                  Prezent AI (2023–2026) • Williams Lea Tag (2021–2023 &amp; 2014–2016) •
                  RRD (2019–2021 &amp; 2007–2012) • Pioneer Multilingual Pte, Singapore (2012–2014).
                </span>
              </div>
            </div>

            <div className="pt-1 flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold">Live Featured Prototypes:</span>
              <div className="flex flex-wrap gap-1.5">
                {FEATURED_PROTOTYPES.map((site) => (
                  <a
                    key={site.href}
                    href={site.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 transition-opacity hover:opacity-85"
                    style={{
                      backgroundColor: theme.surface,
                      color: theme.accent,
                    }}
                  >
                    <span>{site.label}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            </div>

            <p className="text-[11px] pt-1" style={{ color: theme.textMuted }}>
              Ready to start a project? Share your project brief or reference materials via
              email (<span className="font-semibold">vavaharmonic@gmail.com</span>) or
              WhatsApp (<span className="font-semibold">+91 8939285768</span>) to receive a
              tailored scope and timeline within 24 hours.
            </p>
          </div>

          {/* Close Button */}
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer transition-opacity hover:opacity-85"
            style={{
              backgroundColor: theme.surfaceElevated,
              color: theme.textPrimary,
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
