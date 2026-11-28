import React, { useState } from 'react';
import {
  ArrowLeft,
  Scale,
  Shield,
  FileText,
  Mail,
  Flag,
  CheckCircle2,
  Trash2,
  XCircle,
  ExternalLink,
  SlidersHorizontal,
  Lock,
  Sparkles,
  RefreshCw,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import { useTheme } from '../contexts/ThemeContext';
import { AnonymousModerationReport, Debate, Argument, SocialPost, PostComment } from '../types';
import { formatRelativeTime, formatCompactNumber } from '../utils/format';
import { AdUnitCard } from './AdUnitCard';

export type InfoPageRoute = 'about' | 'privacy' | 'guidelines' | 'contact' | 'moderation';

export interface AiModerationStatus {
  isScanning: boolean;
  lastScannedAt: string | null;
  scannedCount: number;
  totalCount: number;
  aiFlaggedCount: number;
}

interface InfoPagesViewProps {
  activePage: InfoPageRoute;
  reports: AnonymousModerationReport[];
  isAdminUser: boolean;
  adminEmail?: string | null;
  debates?: Debate[];
  argumentsList?: Argument[];
  socialPosts?: SocialPost[];
  postComments?: PostComment[];
  aiModerationStatus?: AiModerationStatus;
  onRunAiModerationScan?: () => void;
  onAdminGoogleSignIn?: () => void;
  onNavigatePage: (page: InfoPageRoute) => void;
  onBackToFeed: () => void;
  onOpenAdSettings: () => void;
  onDismissReport: (reportId: string) => void;
  onDeleteReportedTarget: (report: AnonymousModerationReport) => void;
  onDeleteDebate?: (debateId: string) => void;
  onDeleteArgument?: (argumentId: string) => void;
  onDeleteSocialPost?: (postId: string) => void;
  onDeletePostComment?: (commentId: string) => void;
  onSelectDebate?: (debate: Debate) => void;
}

const PAGE_TABS: Array<{ id: InfoPageRoute; label: string; path: string }> = [
  { id: 'about', label: 'About', path: '/about' },
  { id: 'guidelines', label: 'Community Guidelines', path: '/guidelines' },
  { id: 'privacy', label: 'Privacy Policy', path: '/privacy' },
  { id: 'contact', label: 'Contact', path: '/contact' },
  { id: 'moderation', label: 'Moderation & Safety', path: '/moderation' },
];

export const InfoPagesView: React.FC<InfoPagesViewProps> = ({
  activePage,
  reports,
  isAdminUser,
  adminEmail,
  debates = [],
  argumentsList = [],
  socialPosts = [],
  postComments = [],
  aiModerationStatus,
  onRunAiModerationScan,
  onAdminGoogleSignIn,
  onNavigatePage,
  onBackToFeed,
  onOpenAdSettings,
  onDismissReport,
  onDeleteReportedTarget,
  onDeleteDebate,
  onDeleteArgument,
  onDeleteSocialPost,
  onDeletePostComment,
  onSelectDebate,
}) => {
  const { isDark } = useTheme();
  const configuredContactEmail = 'chandra.oms@gmail.com';
  const configuredEntityName = 'evaad';
  const configuredJurisdiction = 'India';

  // Contact form helper state (opens mailto when VITE_CONTACT_EMAIL is configured)
  const [contactCategory, setContactCategory] = useState('General Inquiry');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [modStatusFilter, setModStatusFilter] = useState<'all' | 'pending' | 'resolved' | 'dismissed'>('all');
  const [modSourceFilter, setModSourceFilter] = useState<'all' | 'ai' | 'community'>('all');
  const [adminTab, setAdminTab] = useState<'queue' | 'debates' | 'arguments' | 'posts'>('queue');
  const [adminSearch, setAdminSearch] = useState('');

  const filteredReports = reports.filter((r) => {
    const status = r.status || 'pending';
    if (modStatusFilter !== 'all' && status !== modStatusFilter) return false;
    const isAiFlag = r.id.startsWith('mod_ai_') || Boolean(r.details?.startsWith('[AI Moderation'));
    if (modSourceFilter === 'ai' && !isAiFlag) return false;
    if (modSourceFilter === 'community' && isAiFlag) return false;
    return true;
  });

  const handleComposeMailto = (e: React.FormEvent) => {
    e.preventDefault();
    if (!configuredContactEmail) return;
    const subject = encodeURIComponent(
      `[evaad ${contactCategory}] ${contactSubject.trim() || 'Website Inquiry'}`
    );
    const body = encodeURIComponent(contactMessage.trim());
    window.location.href = `mailto:${configuredContactEmail}?subject=${subject}&body=${body}`;
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3.5 sm:px-0 pb-12">
      {/* Sub-Navigation Bar for Info & Policy Pages */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 py-2.5 px-3 mb-5 rounded-2xl border backdrop-blur-xl transition-colors ${
          isDark
            ? 'bg-black/75 border-[#141928] shadow-sm'
            : 'bg-white/85 border-slate-200/90 shadow-2xs'
        }`}
      >
        <button
          type="button"
          onClick={onBackToFeed}
          className={`self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            isDark
              ? 'bg-white/[0.05] border-white/[0.1] text-slate-200 hover:bg-white/[0.1]'
              : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200/70'
          }`}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Feed</span>
        </button>

        <nav
          aria-label="Information Pages Navigation"
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0"
        >
          {PAGE_TABS.map((tab) => {
            const active = activePage === tab.id;
            return (
              <a
                key={tab.id}
                href={tab.path}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigatePage(tab.id);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                  active
                    ? isDark
                      ? 'bg-sky-500 text-white border-sky-500 shadow-xs'
                      : 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : isDark
                    ? 'bg-[#080c17]/90 border-[#141928] text-slate-400 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </a>
            );
          })}
        </nav>
      </div>

      {/* Main Content Card */}
      <div
        className={`rounded-2xl border p-5 sm:p-8 space-y-6 ${
          isDark
            ? 'bg-[#060810] border-[#141928] text-slate-200'
            : 'bg-white border-slate-200 text-slate-800 shadow-2xs'
        }`}
      >
        {/* ===================================================================
            1. ABOUT PAGE (/about)
           =================================================================== */}
        {activePage === 'about' && (
          <article className="space-y-6">
            <header className="border-b pb-4 border-slate-200 dark:border-[#141928]">
              <div className="flex items-center gap-2 text-xs font-mono text-sky-400 mb-1">
                <Scale className="w-4 h-4" />
                <span>About evaad</span>
              </div>
              <h1
                className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                Exploring Different Perspectives Through Structured Debate
              </h1>
              <p className={`mt-2 text-sm leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                evaad is a public discussion and debate platform built around a simple principle: understanding a complex issue requires examining the strongest arguments on both sides.
              </p>
            </header>

            <section className="space-y-3">
              <h2 className={`text-lg font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Our Purpose
              </h2>
              <p className="text-sm leading-relaxed">
                Most social feeds reward one-sided echo chambers and rapid outrage. evaad is designed to slow down reactive commentary and organize public discussion into clear, side-by-side viewpoints—what we call the <strong>180° perspective</strong>. Whether the topic involves public policy, technology, work culture, education, or sports, evaad gives every participant an equal structure to present their reasoning.
              </p>
            </section>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                className={`p-4 rounded-xl border space-y-2 ${
                  isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <h3 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  1. Structured Two-Sided Debates
                </h3>
                <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Every debate topic presents a clear proposition where users can vote and submit arguments explicitly marked <strong>For</strong> or <strong>Against</strong>. Readers can view arguments in an alternating timeline to compare opposing points directly.
                </p>
              </div>

              <div
                className={`p-4 rounded-xl border space-y-2 ${
                  isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <h3 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  2. Public Posts &amp; Referenced Statements
                </h3>
                <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  In the <strong>Posts</strong> section, users can share updates, images, videos, or public statements and discuss them in standard comment threads—or use any post as a reference to start a structured For/Against debate.
                </p>
              </div>

              <div
                className={`p-4 rounded-xl border space-y-2 ${
                  isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <h3 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  3. Separate Public &amp; Debate Handles
                </h3>
                <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  To help people connect openly in Posts while evaluating debate arguments strictly on merit, evaad uses a display name and <span className="font-mono">@username</span> in the Posts feed and a separate pseudonymous handle (<span className="font-mono">u/username</span>) in Debates.
                </p>
              </div>

              <div
                className={`p-4 rounded-xl border space-y-2 ${
                  isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <h3 className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  4. Fact-Checking, Summaries &amp; Multi-Language Access
                </h3>
                <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Optional AI-assisted tools help summarize key points on both sides, check factual claims against web sources, and translate discussions across multiple Indian and international languages.
                </p>
              </div>
            </section>

            <section className="pt-2 border-t border-slate-200 dark:border-[#141928] flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => onNavigatePage('guidelines')}
                className="font-bold text-sky-400 hover:underline cursor-pointer"
              >
                Read Community Guidelines →
              </button>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <button
                type="button"
                onClick={() => onNavigatePage('privacy')}
                className="font-bold text-sky-400 hover:underline cursor-pointer"
              >
                Read Privacy Policy →
              </button>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <button
                type="button"
                onClick={() => onNavigatePage('contact')}
                className="font-bold text-sky-400 hover:underline cursor-pointer"
              >
                Contact Us →
              </button>
            </section>
          </article>
        )}

        {/* ===================================================================
            2. COMMUNITY GUIDELINES PAGE (/guidelines)
           =================================================================== */}
        {activePage === 'guidelines' && (
          <article className="space-y-6">
            <header className="border-b pb-4 border-slate-200 dark:border-[#141928]">
              <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 mb-1">
                <Shield className="w-4 h-4" />
                <span>Community Guidelines</span>
              </div>
              <h1
                className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                Rules for Constructive &amp; Respectful Disagreement
              </h1>
              <p className={`mt-2 text-sm leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                evaad welcomes strong opinions and sharp debate. You are never required to agree with other participants, but you must challenge ideas rather than attacking people.
              </p>
            </header>

            <section className="space-y-3">
              <h2 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Core Principle: Challenge the Argument, Never the Person
              </h2>
              <p className="text-sm leading-relaxed">
                Healthy debate depends on good-faith reasoning. Use evidence, examples, and clear logic to support your side. Pseudonymity in the Debates section is provided so ideas can be judged without bias—not as a shield for abuse or unlawful behavior.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Prohibited Content &amp; Conduct
              </h2>
              <div className="space-y-3 text-sm">
                <div
                  className={`p-3.5 rounded-xl border ${
                    isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                    1. Illegal Content &amp; Unlawful Acts:
                  </strong>{' '}
                  Do not post content that violates applicable laws, promotes illegal acts, facilitates fraud, or distributes unlawful material.
                </div>

                <div
                  className={`p-3.5 rounded-xl border ${
                    isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                    2. Threats of Violence &amp; Harm:
                  </strong>{' '}
                  Never threaten violence, encourage self-harm, or incite physical harm against any person, group, or institution.
                </div>

                <div
                  className={`p-3.5 rounded-xl border ${
                    isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                    3. Harassment, Bullying &amp; Targeted Abuse:
                  </strong>{' '}
                  Personal insults, targeted harassment, stalking, intimidation, and sexual harassment are strictly prohibited across both Debates and Posts.
                </div>

                <div
                  className={`p-3.5 rounded-xl border ${
                    isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                    4. Hate Speech &amp; Communal Incitement:
                  </strong>{' '}
                  Do not post slurs, dehumanizing language, or attacks targeting individuals or groups based on religion, caste, race, ethnicity, nationality, gender, sexual orientation, or disability.
                </div>

                <div
                  className={`p-3.5 rounded-xl border ${
                    isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                    5. Doxxing &amp; Privacy Violations:
                  </strong>{' '}
                  Do not publish private personal information (phone numbers, home addresses, private emails, financial details) or attempt to unmask another user&apos;s anonymous debate handle.
                </div>

                <div
                  className={`p-3.5 rounded-xl border ${
                    isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                    6. Spam, Manipulation &amp; Deceptive Media:
                  </strong>{' '}
                  Do not flood threads with repetitive promotional links, artificial vote manipulation, or doctored/fabricated quotes presented as real statements.
                </div>

                <div
                  className={`p-3.5 rounded-xl border ${
                    isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                    7. Copyright &amp; Intellectual Property Infringement:
                  </strong>{' '}
                  Only upload images, video clips, and text that you have the right to share or that qualify as lawful quotation/commentary with proper attribution.
                </div>
              </div>
            </section>

            <section className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#141928]">
              <h2 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                Reporting &amp; Enforcement
              </h2>
              <p className="text-sm leading-relaxed">
                Every debate, argument, social post, and comment on evaad includes a <strong>Report</strong> (flag) button. Reports are submitted without attaching your identity and are reviewed in the platform&apos;s Moderation Queue. Content that violates these guidelines may be removed.
              </p>
            </section>
          </article>
        )}

        {/* ===================================================================
            3. PRIVACY POLICY PAGE (/privacy)
           =================================================================== */}
        {activePage === 'privacy' && (
          <article className="space-y-6">
            <header className="border-b pb-4 border-slate-200 dark:border-[#141928]">
              <div className="flex items-center gap-2 text-xs font-mono text-sky-400 mb-1">
                <FileText className="w-4 h-4" />
                <span>Privacy Policy</span>
              </div>
              <h1
                className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                Privacy Policy &amp; Data Practices
              </h1>
              <p className={`mt-2 text-xs font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Last Updated: October 2026
              </p>
            </header>

            <section className="space-y-2 text-sm leading-relaxed">
              <h2 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                1. Overview
              </h2>
              <p>
                This Privacy Policy explains how <strong>{configuredEntityName || 'evaad'}</strong> (&ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;the platform&rdquo;) collects, uses, stores, and shares information when you use the evaad web application. It is based directly on the technical services integrated into this application.
              </p>
            </section>

            <section className="space-y-2 text-sm leading-relaxed">
              <h2 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                2. Information We Collect &amp; How Profiles Work
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong>Authentication (Firebase Authentication):</strong> When you visit evaad, the application initializes a session using Google Firebase Authentication (supporting guest/anonymous sessions and optional Google Sign-In via popup). If you choose to click <em>Connect Google</em> in Profile &amp; Settings, Firebase Authentication receives your Google account UID and display name to back up your public Posts profile.
                </li>
                <li>
                  <strong>Public Posts Profile:</strong> Content you publish in the <strong>Posts</strong> section (posts, comments, uploaded images/videos, and likes) is stored in Google Cloud Firestore (<code className="font-mono text-xs">social_posts</code>, <code className="font-mono text-xs">post_comments</code>, and <code className="font-mono text-xs">usernames</code> collections) alongside your chosen display name, <code className="font-mono text-xs">@username</code>, and account UID.
                </li>
                <li>
                  <strong>Pseudonymous Debate Handle:</strong> Content you publish in the <strong>Debates</strong> section (debate propositions and For/Against arguments in the <code className="font-mono text-xs">debates</code> and <code className="font-mono text-xs">arguments</code> Firestore collections) is stored with your pseudonymous debate handle (<code className="font-mono text-xs">u/username</code>). The application strips your Google UID and profile photo URL from debate and argument records before writing them to Cloud Firestore.
                </li>
                <li>
                  <strong>Moderation Reports:</strong> When you flag content using the Report button, the report record (<code className="font-mono text-xs">moderation_reports</code> collection) stores only the target item ID, content preview, reason code, optional notes, and timestamp—without your UID, name, or username.
                </li>
                <li>
                  <strong>Voice Dictation, Fact-Checking &amp; Translation:</strong> If you use voice dictation (<code className="font-mono text-xs">/api/transcribe-audio</code>), AI summaries (<code className="font-mono text-xs">/api/summarize-debate</code>), AI moderator chat (<code className="font-mono text-xs">/api/debate-chat</code>), or fact-checking (<code className="font-mono text-xs">/api/check-authenticity</code>), the audio buffer or text you submit is sent to our backend server and processed via the Google Gemini API. Multi-language text translation (<code className="font-mono text-xs">/api/translate-batch</code>) uses the MyMemory Translation API (<code className="font-mono text-xs">api.mymemory.translated.net</code>) and Google Gemini as a fallback.
                </li>
              </ul>
            </section>

            <section className="space-y-2 text-sm leading-relaxed">
              <h2 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                3. Cookies, Local Storage &amp; Google AdSense Advertising Disclosure
              </h2>
              <ul className="list-disc pl-5 space-y-2">
                <li>
                  <strong>Browser Local Storage:</strong> evaad uses browser <code className="font-mono text-xs">localStorage</code> to save your theme preference (dark/light mode), selected UI language, push notification preference, cached feed state for offline resilience, and your local ad preferences (<code className="font-mono text-xs">evaad_ad_preferences_v1</code>).
                </li>
                <li>
                  <strong>Google AdSense &amp; Third-Party Advertising Cookies:</strong> We use Google AdSense (<code className="font-mono text-xs">pagead2.googlesyndication.com</code>) to display advertisements. Third-party vendors, including Google, use cookies, web beacons, IP addresses, or similar technologies to serve ads based on a user&apos;s prior visits to this website or other websites on the internet.
                </li>
                <li>
                  <strong>Personalized vs. Non-Personalized Ads:</strong> Google&apos;s use of advertising cookies enables it and its partners to serve ads to you based on your visit to evaad and/or other sites on the internet. In addition, evaad maintains an on-device topic-tag affinity score (such as <code className="font-mono text-xs">#TECH</code> or <code className="font-mono text-xs">#SPORTS</code>) in your browser&apos;s <code className="font-mono text-xs">localStorage</code> to match relevant in-feed sponsored units without linking your anonymous debate handle.
                </li>
                <li>
                  <strong>How to Opt Out of Personalized Advertising:</strong> You may turn off personalized ads at any time inside evaad by opening <strong>Profile &amp; Settings → Ad Preferences &amp; Privacy</strong> (which switches ads to contextual-only mode and sets <code className="font-mono text-xs">adsbygoogle.requestNonPersonalizedAds = 1</code>). You may also opt out of personalized advertising by Google by visiting{' '}
                  <a
                    href="https://adssettings.google.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    Google Ads Settings <ExternalLink className="w-3 h-3" />
                  </a>{' '}
                  or opt out of third-party vendor cookies at{' '}
                  <a
                    href="https://www.aboutads.info/choices/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    aboutads.info/choices <ExternalLink className="w-3 h-3" />
                  </a>
                  .
                </li>
              </ul>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={onOpenAdSettings}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400 text-xs font-bold hover:bg-sky-500/25 transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Manage Your Ad Preferences &amp; Topic Interests</span>
                </button>
              </div>
            </section>

            <section className="space-y-2 text-sm leading-relaxed">
              <h2 className={`text-base font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                4. Data Sharing, Storage &amp; User Choices
              </h2>
              <p>
                Public debates, arguments, posts, and comments are visible to other visitors of the platform. You can edit or delete debates and arguments created in your current session directly from the interface, sign out of Google at any time in Profile &amp; Settings, or clear your browser storage to reset local preferences.
                {configuredJurisdiction ? ` Governing jurisdiction: ${configuredJurisdiction}.` : ''}
                {configuredContactEmail
                  ? ` For privacy inquiries or content removal requests, contact ${configuredContactEmail}.`
                  : ''}
              </p>
            </section>
          </article>
        )}

        {/* ===================================================================
            4. CONTACT PAGE (/contact)
           =================================================================== */}
        {activePage === 'contact' && (
          <article className="space-y-6">
            <header className="border-b pb-4 border-slate-200 dark:border-[#141928]">
              <div className="flex items-center gap-2 text-xs font-mono text-sky-400 mb-1">
                <Mail className="w-4 h-4" />
                <span>Contact Us</span>
              </div>
              <h1
                className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                  isDark ? 'text-white' : 'text-slate-900'
                }`}
              >
                Get in Touch with evaad
              </h1>
              <p className={`mt-2 text-sm leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Have a question about platform policies, copyright/DMCA notices, privacy requests, or advertising partnerships? Reach out below.
              </p>
            </header>

            <div className="space-y-5">
              <div
                className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <div className="text-xs font-mono text-slate-400">Official Contact Email</div>
                  <div className={`text-base font-bold font-mono ${isDark ? 'text-white' : 'text-slate-900'}`}>
                    {configuredContactEmail}
                  </div>
                </div>
                <a
                  href={`mailto:${configuredContactEmail}`}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold transition-colors whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email Directly</span>
                </a>
              </div>

              <form onSubmit={handleComposeMailto} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-400">
                      Inquiry Topic
                    </label>
                    <select
                      value={contactCategory}
                      onChange={(e) => setContactCategory(e.target.value)}
                      className={`w-full rounded-xl px-3 py-2 text-xs border focus:outline-none ${
                        isDark
                          ? 'bg-[#090d18] border-[#182238] text-white'
                          : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      <option value="General Inquiry">General Inquiry</option>
                      <option value="Moderation / Content Appeal">Moderation / Content Appeal</option>
                      <option value="Privacy & Data Request">Privacy &amp; Data Request</option>
                      <option value="Copyright / DMCA Notice">Copyright / DMCA Notice</option>
                      <option value="Advertising & Partnerships">Advertising &amp; Partnerships</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1 text-slate-400">
                      Subject
                    </label>
                    <input
                      type="text"
                      value={contactSubject}
                      onChange={(e) => setContactSubject(e.target.value)}
                      placeholder="Brief summary of your message"
                      className={`w-full rounded-xl px-3 py-2 text-xs border focus:outline-none ${
                        isDark
                          ? 'bg-[#090d18] border-[#182238] text-white placeholder-slate-500'
                          : 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-slate-400">
                    Message Details
                  </label>
                  <textarea
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Include relevant links, debate/post titles, or details..."
                    className={`w-full rounded-xl p-3 text-xs border focus:outline-none ${
                      isDark
                        ? 'bg-[#090d18] border-[#182238] text-white placeholder-slate-500'
                        : 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                    }`}
                  />
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Open in Email Client</span>
                </button>
              </form>
            </div>
          </article>
        )}

        {/* ===================================================================
            5. ADMIN CONTROL PANEL & MODERATION QUEUE (/moderation)
           =================================================================== */}
        {activePage === 'moderation' && (() => {
          const pendingCount = reports.filter((r) => (r.status || 'pending') === 'pending').length;
          const resolvedCount = reports.filter((r) => r.status === 'resolved').length;
          const dismissedCount = reports.filter((r) => r.status === 'dismissed').length;

          return (
            <article className="space-y-6">
              {/* Section 1: Admin Header & Authentication Banner */}
              <header className="border-b pb-4 border-slate-200 dark:border-[#141928] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-mono text-emerald-400 mb-1">
                    <Shield className="w-4 h-4" />
                    <span>{isAdminUser ? `VERIFIED ADMIN SESSION · ${adminEmail}` : 'CONTENT SAFETY & MODERATION'}</span>
                  </div>
                  <h1
                    className={`text-2xl sm:text-3xl font-extrabold tracking-tight ${
                      isDark ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    {isAdminUser ? 'Admin Control Panel & Triage Console' : 'Moderation & Flagged Content Queue'}
                  </h1>
                  <p className={`mt-1 text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Triage Gemini AI auto-flagged items and community reports across Debates, Arguments, Posts, and Post Comments.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isAdminUser ? (
                    <div className="px-3 py-2 rounded-xl border text-xs font-mono font-bold flex items-center gap-2 bg-emerald-500/15 border-emerald-500/40 text-emerald-400">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Admin Active ({adminEmail})</span>
                    </div>
                  ) : (
                    onAdminGoogleSignIn && (
                      <button
                        type="button"
                        onClick={onAdminGoogleSignIn}
                        className="px-3.5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold cursor-pointer transition-colors flex items-center gap-1.5"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Admin Login (Google)</span>
                      </button>
                    )
                  )}
                </div>
              </header>

              {/* Section 2: Platform Telemetry KPI Strip & Workspace Navigation (Admin Only) */}
              {isAdminUser && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className={`text-xs font-mono uppercase tracking-wider font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      1. Platform Inventory &amp; Queue Volume
                    </h2>
                    <span className="text-[11px] font-mono tabular-nums text-emerald-400">
                      Realtime Sync · Active
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {[
                      { label: 'Total Debates', value: debates.length, color: 'text-sky-400' },
                      { label: 'Debate Comments', value: argumentsList.length, color: 'text-indigo-400' },
                      { label: 'Social Posts', value: socialPosts.length, color: 'text-emerald-400' },
                      { label: 'Post Comments', value: postComments.length, color: 'text-amber-400' },
                      {
                        label: 'Pending Triage',
                        value: pendingCount,
                        color: pendingCount > 0 ? 'text-amber-400' : 'text-emerald-400',
                      },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className={`p-3 rounded-xl border ${
                          isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className={`text-lg sm:text-xl font-extrabold font-mono tabular-nums ${stat.color}`}>
                          {formatCompactNumber(stat.value)}
                        </div>
                        <div className="text-[11px] text-slate-400 font-medium mt-0.5">{stat.label}</div>
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 border-slate-200 dark:border-[#141928]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'queue', label: `Moderation Triage (${reports.length})` },
                          { id: 'debates', label: `Manage Debates (${debates.length})` },
                          { id: 'arguments', label: `Manage Comments (${argumentsList.length})` },
                          { id: 'posts', label: `Manage Social Posts (${socialPosts.length})` },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setAdminTab(tab.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold font-mono tabular-nums transition-colors cursor-pointer border ${
                            adminTab === tab.id
                              ? 'bg-emerald-500 text-white border-emerald-500'
                              : isDark
                              ? 'bg-[#090d18] border-[#161f33] text-slate-300 hover:text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:text-slate-900'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {adminTab !== 'queue' && (
                      <input
                        type="text"
                        value={adminSearch}
                        onChange={(e) => setAdminSearch(e.target.value)}
                        placeholder="Filter items by author or keyword..."
                        className={`px-3 py-1.5 rounded-xl text-xs border focus:outline-none ${
                          isDark
                            ? 'bg-[#050811] border-[#161f33] text-white placeholder-slate-500'
                            : 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                        }`}
                      />
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: MANAGE ALL DEBATES */}
              {adminTab === 'debates' && (
                <div className="space-y-2.5">
                  {debates
                    .filter(
                      (d) =>
                        !adminSearch.trim() ||
                        d.title.toLowerCase().includes(adminSearch.toLowerCase()) ||
                        d.author.name.toLowerCase().includes(adminSearch.toLowerCase())
                    )
                    .map((d) => (
                      <div
                        key={d.id}
                        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400 mb-1">
                            <span>{d.author.name}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(d.createdAt)}</span>
                            <span>·</span>
                            <span className="text-sky-400">FOR {d.forVotes}</span>
                            <span>/</span>
                            <span className="text-rose-400">AGAINST {d.againstVotes}</span>
                          </div>
                          <div
                            onClick={() => onSelectDebate && onSelectDebate(d)}
                            className={`text-sm font-bold cursor-pointer hover:underline ${
                              isDark ? 'text-white' : 'text-slate-900'
                            }`}
                          >
                            {d.title}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {onSelectDebate && (
                            <button
                              type="button"
                              onClick={() => onSelectDebate(d)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                                isDark
                                  ? 'bg-white/[0.04] border-white/[0.1] text-slate-200 hover:bg-white/[0.08]'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              Open
                            </button>
                          )}
                          {onDeleteDebate && (
                            <button
                              type="button"
                              onClick={() => onDeleteDebate(d.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {/* TAB 3: MANAGE ALL ARGUMENTS / COMMENTS */}
              {adminTab === 'arguments' && (
                <div className="space-y-2.5">
                  {argumentsList
                    .filter(
                      (a) =>
                        !adminSearch.trim() ||
                        a.content.toLowerCase().includes(adminSearch.toLowerCase()) ||
                        a.author.name.toLowerCase().includes(adminSearch.toLowerCase())
                    )
                    .map((a) => (
                      <div
                        key={a.id}
                        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400 mb-1">
                            <span
                              className={`px-1.5 py-0.5 rounded font-bold uppercase text-[10px] ${
                                a.side === 'for'
                                  ? 'bg-sky-500/20 text-sky-400'
                                  : 'bg-rose-500/20 text-rose-400'
                              }`}
                            >
                              {a.side}
                            </span>
                            <span>{a.author.name}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(a.createdAt)}</span>
                          </div>
                          <p className={`text-xs sm:text-sm ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                            {a.content}
                          </p>
                        </div>
                        {onDeleteArgument && (
                          <button
                            type="button"
                            onClick={() => onDeleteArgument(a.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer shrink-0 self-end sm:self-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}

              {/* TAB 4: MANAGE SOCIAL POSTS & COMMENTS */}
              {adminTab === 'posts' && (
                <div className="space-y-2.5">
                  {socialPosts
                    .filter(
                      (p) =>
                        !adminSearch.trim() ||
                        p.content.toLowerCase().includes(adminSearch.toLowerCase()) ||
                        p.author.name.toLowerCase().includes(adminSearch.toLowerCase())
                    )
                    .map((p) => (
                      <div
                        key={p.id}
                        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-400 mb-1">
                            <span className="font-bold text-sky-400">{p.author.name}</span>
                            <span>{p.author.handle}</span>
                            <span>·</span>
                            <span>{formatRelativeTime(p.createdAt)}</span>
                          </div>
                          <p className={`text-xs sm:text-sm ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                            {p.content}
                          </p>
                        </div>
                        {onDeleteSocialPost && (
                          <button
                            type="button"
                            onClick={() => onDeleteSocialPost(p.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer shrink-0 self-end sm:self-center"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Post</span>
                          </button>
                        )}
                      </div>
                    ))}
                </div>
              )}

              {/* TAB 1: MODERATION TRIAGE QUEUE */}
              {adminTab === 'queue' && (
                <div className="space-y-5">
                  {/* Gemini AI Content Moderation Service Status Card */}
                  {aiModerationStatus && (
                    <div
                      className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-sky-400 font-bold">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Gemini AI Content Moderation Service</span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{aiModerationStatus.isScanning ? 'Scanning...' : 'Periodic Review Active'}</span>
                          </span>
                        </div>
                        <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          Automatically screens debates and arguments for hate speech, harassment, doxxing, misinformation, and spam—queuing potential violations below for admin triage.
                        </p>
                        <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                          <span>
                            Reviewed:{' '}
                            <strong className={isDark ? 'text-slate-200' : 'text-slate-800'}>
                              {aiModerationStatus.scannedCount}
                            </strong>{' '}
                            / {aiModerationStatus.totalCount} items
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            AI Flagged: <strong className="text-amber-400">{aiModerationStatus.aiFlaggedCount}</strong>
                          </span>
                          {aiModerationStatus.lastScannedAt && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Last scan: {formatRelativeTime(aiModerationStatus.lastScannedAt)}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {onRunAiModerationScan && (
                        <button
                          type="button"
                          disabled={aiModerationStatus.isScanning}
                          onClick={onRunAiModerationScan}
                          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors shrink-0 cursor-pointer disabled:opacity-50 ${
                            isDark
                              ? 'bg-sky-500/15 border-sky-500/30 text-sky-300 hover:bg-sky-500/25'
                              : 'bg-sky-50 border-sky-200 text-sky-700 hover:bg-sky-100'
                          }`}
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${aiModerationStatus.isScanning ? 'animate-spin' : ''}`} />
                          <span>{aiModerationStatus.isScanning ? 'Reviewing...' : 'Review New Content'}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Color-Coded Triage Status Summary Strip (Interactive Filter Cards) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h2 className={`text-xs font-mono uppercase tracking-wider font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        {isAdminUser ? '2. Report Triage Breakdown & Filters' : 'Report Status Breakdown'}
                      </h2>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
                        Showing {filteredReports.length} of {reports.length} total reports
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setModStatusFilter('all')}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          modStatusFilter === 'all'
                            ? isDark
                              ? 'bg-sky-500/15 border-sky-500/50 text-white'
                              : 'bg-sky-50 border-sky-400 text-slate-900'
                            : isDark
                            ? 'bg-[#090d18] border-[#161f33] text-slate-300 hover:border-slate-700'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono uppercase text-sky-400 font-bold">
                          <span>All Reports</span>
                          <Flag className="w-3.5 h-3.5" />
                        </div>
                        <div className="text-xl font-extrabold font-mono tabular-nums mt-1">
                          {reports.length}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">Complete moderation log</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setModStatusFilter('pending')}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          modStatusFilter === 'pending'
                            ? isDark
                              ? 'bg-amber-500/20 border-amber-500/60 text-white'
                              : 'bg-amber-50 border-amber-400 text-slate-900'
                            : isDark
                            ? 'bg-[#090d18] border-[#161f33] text-slate-300 hover:border-amber-500/40'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-amber-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono uppercase text-amber-400 font-bold">
                          <span>Pending Triage</span>
                          <Clock className="w-3.5 h-3.5" />
                        </div>
                        <div className="text-xl font-extrabold font-mono tabular-nums text-amber-400 mt-1">
                          {pendingCount}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">Awaiting admin action</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setModStatusFilter('resolved')}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          modStatusFilter === 'resolved'
                            ? isDark
                              ? 'bg-emerald-500/20 border-emerald-500/60 text-white'
                              : 'bg-emerald-50 border-emerald-400 text-slate-900'
                            : isDark
                            ? 'bg-[#090d18] border-[#161f33] text-slate-300 hover:border-emerald-500/40'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono uppercase text-emerald-400 font-bold">
                          <span>Resolved</span>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </div>
                        <div className="text-xl font-extrabold font-mono tabular-nums text-emerald-400 mt-1">
                          {resolvedCount}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">Content removed</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setModStatusFilter('dismissed')}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          modStatusFilter === 'dismissed'
                            ? isDark
                              ? 'bg-slate-500/25 border-slate-400/60 text-white'
                              : 'bg-slate-200/80 border-slate-400 text-slate-900'
                            : isDark
                            ? 'bg-[#090d18] border-[#161f33] text-slate-300 hover:border-slate-600'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono uppercase text-slate-400 font-bold">
                          <span>Dismissed</span>
                          <XCircle className="w-3.5 h-3.5" />
                        </div>
                        <div className="text-xl font-extrabold font-mono tabular-nums text-slate-400 mt-1">
                          {dismissedCount}
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">Reviewed &amp; kept</div>
                      </button>
                    </div>
                  </div>

                  {/* Secondary Source Filter Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'All Sources' },
                          { id: 'ai', label: 'AI Auto-Flagged' },
                          { id: 'community', label: 'Community Flags' },
                        ] as const
                      ).map((src) => (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() => setModSourceFilter(src.id)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-mono font-semibold border cursor-pointer transition-colors ${
                            modSourceFilter === src.id
                              ? isDark
                                ? 'bg-white/15 text-white border-white/25'
                                : 'bg-slate-800 text-white border-slate-800'
                              : isDark
                              ? 'bg-[#090d18] border-[#161f33] text-slate-400 hover:text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {src.label}
                        </button>
                      ))}
                    </div>

                    <span className="text-xs font-mono tabular-nums text-slate-400">
                      {filteredReports.length} {filteredReports.length === 1 ? 'item' : 'items'} in view
                    </span>
                  </div>

                  {/* Report Queue Cards */}
                  {filteredReports.length === 0 ? (
                    <div
                      className={`p-8 rounded-2xl border text-center space-y-2 ${
                        isDark ? 'bg-[#090d18] border-[#161f33]' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                      <div className={`text-sm font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                        No Flagged Items Match This Filter
                      </div>
                      <p className={`text-xs max-w-md mx-auto ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                        New debates and arguments are periodically reviewed by Gemini AI moderation, and community members can flag any item using the Report icon.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredReports.map((rep) => {
                        const status = rep.status || 'pending';
                        const isAiFlag =
                          rep.id.startsWith('mod_ai_') || Boolean(rep.details?.startsWith('[AI Moderation'));

                        const statusBadge =
                          status === 'resolved' ? (
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold uppercase tracking-wide ${
                                isDark
                                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                  : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                              <span>RESOLVED · REMOVED</span>
                            </span>
                          ) : status === 'dismissed' ? (
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold uppercase tracking-wide ${
                                isDark
                                  ? 'bg-slate-500/15 border-slate-500/35 text-slate-300'
                                  : 'bg-slate-100 border-slate-300 text-slate-700'
                              }`}
                            >
                              <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>DISMISSED · KEPT</span>
                            </span>
                          ) : (
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-bold uppercase tracking-wide ${
                                isDark
                                  ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                                  : 'bg-amber-50 border-amber-300 text-amber-800'
                              }`}
                            >
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                              <span>PENDING TRIAGE</span>
                            </span>
                          );

                        return (
                          <div
                            key={rep.id}
                            className={`p-4 rounded-xl border space-y-3 transition-colors ${
                              status === 'pending'
                                ? isDark
                                  ? 'bg-[#0a0f1d] border-amber-500/30'
                                  : 'bg-white border-amber-300/80'
                                : isDark
                                ? 'bg-[#090d18] border-[#161f33]'
                                : 'bg-slate-50 border-slate-200'
                            }`}
                          >
                            {/* Top Metadata & Status Badge Row */}
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                              <div className="flex flex-wrap items-center gap-2">
                                {isAiFlag ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 font-bold text-[10px]">
                                    <Sparkles className="w-3 h-3" />
                                    <span>AI AUTO-FLAG</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-300 font-bold text-[10px]">
                                    <Flag className="w-3 h-3" />
                                    <span>COMMUNITY REPORT</span>
                                  </span>
                                )}

                                <span
                                  className={`px-2 py-0.5 rounded-md font-bold uppercase text-[10px] border ${
                                    isDark
                                      ? 'bg-white/[0.04] border-white/[0.1] text-slate-200'
                                      : 'bg-slate-100 border-slate-200 text-slate-700'
                                  }`}
                                >
                                  {rep.targetType.replace('_', ' ')}
                                </span>

                                <span className="font-bold text-rose-400 uppercase text-[11px]">
                                  Reason: {rep.reason.replace('_', ' ')}
                                </span>

                                <span aria-hidden="true" className="text-slate-600">·</span>
                                <span className="text-slate-400 tabular-nums">
                                  {formatRelativeTime(rep.createdAt)}
                                </span>
                              </div>

                              {statusBadge}
                            </div>

                            {/* Reported Content Snippet */}
                            <div
                              className={`p-3 rounded-lg border text-xs leading-relaxed ${
                                isDark
                                  ? 'bg-[#050811] border-[#141c2e] text-slate-200'
                                  : 'bg-slate-50 border-slate-200 text-slate-800'
                              }`}
                            >
                              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400 mb-1">
                                Flagged Content Excerpt
                              </div>
                              <div className="italic">&ldquo;{rep.targetPreview}&rdquo;</div>
                            </div>

                            {/* AI or Reporter Notes */}
                            {rep.details && (
                              <div
                                className={`px-3 py-2 rounded-lg border text-xs flex items-start gap-2 ${
                                  isAiFlag
                                    ? isDark
                                      ? 'bg-sky-500/5 border-sky-500/20 text-slate-300'
                                      : 'bg-sky-50/70 border-sky-200 text-slate-700'
                                    : isDark
                                    ? 'bg-white/[0.02] border-white/[0.06] text-slate-400'
                                    : 'bg-white border-slate-200 text-slate-600'
                                }`}
                              >
                                <Sparkles className="w-3.5 h-3.5 text-sky-400 shrink-0 mt-0.5" />
                                <div>
                                  <strong className={isDark ? 'text-white' : 'text-slate-900'}>
                                    {isAiFlag ? 'AI Triage Assessment: ' : 'Reporter Notes: '}
                                  </strong>
                                  <span>{rep.details}</span>
                                </div>
                              </div>
                            )}

                            {/* Triage Actions (Admin Only when Pending) */}
                            {isAdminUser && status === 'pending' && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-[#161f33]">
                                <span className="text-[11px] font-mono text-amber-400">
                                  Action required · Choose to keep or remove target item
                                </span>
                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onDismissReport(rep.id)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                                      isDark
                                        ? 'bg-white/[0.04] border-white/[0.1] text-slate-300 hover:bg-white/[0.08]'
                                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                                    }`}
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Dismiss Flag (Keep)</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => onDeleteReportedTarget(rep)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Remove Content (Resolve)</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })()}
      </div>

      {/* Natural Content Ad Space on Editorial Pages (/about and /guidelines) */}
      {(activePage === 'about' || activePage === 'guidelines') && (
        <AdUnitCard
          placement="content-page"
          onOpenAdSettings={onOpenAdSettings}
        />
      )}
    </div>
  );
};
