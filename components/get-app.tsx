"use client";

import { useEffect, useState, type ReactNode } from "react";
import { homeFontClass } from "@/app/fonts";
import { PlayTestersForm } from "@/components/get/play-testers-form";
import { Footer } from "@/components/home/Footer";
import { Nav } from "@/components/home/Nav";
import { btnGold, card, container, eyebrow } from "@/components/home/ui";
import { APP_RELEASE, formatSha256 } from "@/config/app-release";
import { detectKind, type DeviceKind } from "@/lib/device";
import { useTwa } from "@/components/twa-provider";

const APK_HREF = APP_RELEASE.href;

export function GetApp({ initialKind }: { initialKind: DeviceKind }) {
  const twa = useTwa();
  const [kind, setKind] = useState<DeviceKind>(initialKind);

  useEffect(() => {
    setKind(detectKind(window.navigator.userAgent || "", window.navigator.maxTouchPoints, window.navigator.platform));
  }, []);

  return (
    <div className={`vh ${homeFontClass} min-h-screen bg-[#0A0D12] text-[#E6EDF3]`}>
      <Nav showDeals={false} twa={twa} />
      <main className={`${container} max-w-3xl pb-16 pt-10`}>
        <p className={eyebrow}>The app</p>
        <h1 className="font-display mt-3 text-4xl font-semibold tracking-tight text-[#E6EDF3] sm:text-5xl">
          Get SlabVault on your phone
        </h1>
        <p className="mt-4 max-w-xl text-[17px] leading-7 text-[#AEB8C4]">
          Your portfolio and net payout, in one number, on your home screen. Android phones can install the app from
          this page. On iPhone, add it to the Home Screen in Safari.
        </p>

        <div className={`${card} mt-8 p-4 text-[15px] leading-6 text-[#E6EDF3]`}>
          If you already installed SlabVault from this page, uninstall that copy before you install from Google Play. The Play version is signed with a different key, so it will not replace the current app.
        </div>
        <PhoneShots />
        {twa ? (
          <p className="mt-10 text-[16px] leading-7 text-[#AEB8C4]">You&apos;re already in the Android app.</p>
        ) : kind === "android" ? (
          <AndroidPanel />
        ) : kind === "ios" ? (
          <>
            <IosPanel />
            <ComingToPlay />
          </>
        ) : (
          <DesktopPanel />
        )}
        {(twa || kind === "android") && <ComingToPlay />}
        <Changelog />
      </main>
      <Footer twa={twa} />
    </div>
  );
}

function PhoneShots() {
  return (
    <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-6">
      <figure>
        <PhoneFrame src="/get/portfolio-phone.png" alt="SlabVault portfolio screen showing total value, gain, and value by vault, with demo data." />
        <figcaption className="mt-3 text-center text-sm text-[#AEB8C4]">Portfolio</figcaption>
      </figure>
      <figure>
        <PhoneFrame src="/get/payout-phone.png" alt="SlabVault inventory screen showing net payout after fees for each slab, with demo data." />
        <figcaption className="mt-3 text-center text-sm text-[#AEB8C4]">Net payout</figcaption>
      </figure>
    </div>
  );
}

function PhoneFrame({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="rounded-[1.75rem] border border-[#2A313C] bg-[#020617] p-2 shadow-[0_20px_50px_rgba(0,0,0,0.45)] sm:rounded-[2rem] sm:p-2.5">
      <div className="overflow-hidden rounded-[1.25rem] bg-[#020617] sm:rounded-[1.5rem]">
        <img src={src} alt={alt} width={360} height={720} className="block h-auto w-full" />
      </div>
    </div>
  );
}

function AndroidPanel() {
  return (
    <section className="mt-10">
      <p className={`${card} p-4 text-[15px] leading-6 text-[#E6EDF3]`}>
        Android will warn this app is from outside Google Play. That&apos;s expected while we&apos;re in testing.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <a href={APK_HREF} className={`${btnGold} min-h-14 w-full px-6 text-lg sm:w-auto`}>
          Download for Android
        </a>
        <p className="text-sm text-[#AEB8C4]">
          Version {APP_RELEASE.version}
          <span aria-hidden="true"> · </span>
          {APP_RELEASE.fileSizeLabel}
          <span aria-hidden="true"> · </span>
          {APP_RELEASE.releasedOnLabel}
        </p>
      </div>
      <ol className="mt-8 flex flex-col gap-4">
        <Step n="1" title="Allow the install">
          Your phone may ask if you trust this browser. Tap Allow so the file can be installed.
        </Step>
        <Step n="2" title="Open the file">
          When the download finishes, tap the file at the bottom of the screen, or find it in Downloads.
        </Step>
        <Step n="3" title="Tap Install">
          Then open SlabVault from your app list, just like any other app.
        </Step>
      </ol>
      <p className="mt-6 text-[15px] font-medium text-[#E6EDF3]">Only download SlabVault from getslabvault.com.</p>
      <Checksums />
      <BrowserInstallNotes />
    </section>
  );
}

function IosPanel() {
  return (
    <section className="mt-10">
      <h2 className="font-display text-2xl font-semibold text-[#E6EDF3]">Add SlabVault to your Home Screen</h2>
      <p className="mt-2 text-[15px] leading-6 text-[#AEB8C4]">Open this page in Safari, then:</p>
      <ol className="mt-6 flex flex-col gap-4">
        <Step n="1" title="Tap Share" icon={<ShareGlyph />}>
          The Share button is the square with an up arrow at the bottom of Safari.
        </Step>
        <Step n="2" title="Tap Add to Home Screen" icon={<AddGlyph />}>
          Scroll the list if you need to. The icon is a square with a plus sign.
        </Step>
        <Step n="3" title="Tap Add">
          Confirm at the top right. Then look for SlabVault on your home screen. It opens full screen, with no Safari bar.
        </Step>
      </ol>
      <p className="mt-6 text-sm leading-relaxed text-[#9BA7B4]">
        Coming to the App Store later. Use Safari for Add to Home Screen — Chrome on iPhone cannot add it the same way.
      </p>
    </section>
  );
}

function DesktopPanel() {
  return (
    <section className="mt-10 flex flex-col gap-8">
      <div className="grid gap-6 md:grid-cols-2">
        <article className={`${card} p-5`}>
          <h2 className="font-display text-2xl font-semibold">Android</h2>
          <p className={`${card} mt-3 border-0 bg-[#0A0D12] p-3 text-[15px] leading-6 text-[#E6EDF3]`}>
            Android will warn this app is from outside Google Play. That&apos;s expected while we&apos;re in testing.
          </p>
          <div className="mt-4">
            <a href={APK_HREF} className={`${btnGold} min-h-14 w-full sm:w-auto`}>
              Download for Android
            </a>
            <p className="mt-3 text-sm text-[#AEB8C4]">
              Version {APP_RELEASE.version}
              <span aria-hidden="true"> · </span>
              {APP_RELEASE.fileSizeLabel}
              <span aria-hidden="true"> · </span>
              {APP_RELEASE.releasedOnLabel}
            </p>
          </div>
          <ol className="mt-5 list-decimal space-y-2 pl-5 text-[15px] leading-6 text-[#AEB8C4]">
            <li>Allow the install if your phone asks whether you trust this browser.</li>
            <li>Open the file from the download, or from Downloads.</li>
            <li>Tap Install, then open SlabVault from your app list.</li>
          </ol>
          <p className="mt-4 text-[15px] font-medium text-[#E6EDF3]">Only download SlabVault from getslabvault.com.</p>
        </article>
        <article className={`${card} p-5`}>
          <h2 className="font-display text-2xl font-semibold">Add SlabVault to your Home Screen</h2>
          <p className="mt-2 text-[15px] leading-6 text-[#AEB8C4]">
            On iPhone or iPad, open this page in Safari. Then: Share, Add to Home Screen, Add.
          </p>
          <ol className="mt-4 flex flex-col gap-3 text-[15px] font-medium text-[#E6EDF3]">
            <li className="flex min-h-12 items-center gap-3">
              <ShareGlyph /> Tap Share — the square with an up arrow at the bottom of Safari.
            </li>
            <li className="flex min-h-12 items-center gap-3">
              <AddGlyph /> Tap Add to Home Screen, then tap Add.
            </li>
          </ol>
          <p className="mt-4 text-sm text-[#9BA7B4]">Coming to the App Store later.</p>
        </article>
      </div>
      <article className={`${card} flex flex-col items-center p-5 text-center`}>
        <h2 className="font-display text-2xl font-semibold">Or scan this with a phone</h2>
        <p className="mt-2 max-w-md text-[15px] leading-6 text-[#AEB8C4]">
          Point the camera at the code to open getslabvault.com/get on the phone.
        </p>
        <img
          src="/get-qr.svg"
          alt="QR code that opens getslabvault.com/get on a phone"
          width={220}
          height={220}
          className="mt-4 size-52 rounded-3xl bg-white p-3"
        />
      </article>
      <Checksums />
      <ComingToPlay />
    </section>
  );
}

function Checksums() {
  return (
    <div className={`${card} mt-8 p-5`}>
      <h2 className="font-display text-xl font-semibold text-[#E6EDF3]">Verify the file</h2>
      <p className="mt-2 text-sm leading-6 text-[#AEB8C4]">
        Optional, if you want to confirm the download matches the release we published. SHA-256 of {APP_RELEASE.fileName},
        and the signing certificate fingerprint.
      </p>
      <dl className="mt-4 space-y-3 text-sm">
        <div>
          <dt className="text-[#9BA7B4]">SHA-256</dt>
          <dd className="mt-1 break-all font-mono text-[12px] leading-5 text-[#E6EDF3]">{formatSha256(APP_RELEASE.sha256)}</dd>
        </div>
        <div>
          <dt className="text-[#9BA7B4]">Signing certificate (SHA-256)</dt>
          <dd className="mt-1 break-all font-mono text-[12px] leading-5 text-[#E6EDF3]">
            {formatSha256(APP_RELEASE.signingCertSha256)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function ComingToPlay() {
  return (
    <section className={`${card} mt-10 p-5`}>
      <h2 className="font-display text-2xl font-semibold text-[#E6EDF3]">Coming to Google Play</h2>
      <p className="mt-2 text-[15px] leading-6 text-[#AEB8C4]">
        Join the Play Store testers group and we&apos;ll email you when the closed test is open. Google requires testers
        to stay opted in for 14 days.
      </p>
      <PlayTestersForm />
    </section>
  );
}

function Changelog() {
  return (
    <section className="mt-10">
      <h2 className="font-display text-2xl font-semibold text-[#E6EDF3]">What&apos;s new in this version</h2>
      <p className="mt-1 text-sm text-[#9BA7B4]">
        Version {APP_RELEASE.version} · {APP_RELEASE.releasedOnLabel}
      </p>
      <ul className="mt-4 list-disc space-y-2 pl-5 text-[15px] leading-6 text-[#AEB8C4]">
        {APP_RELEASE.changelog.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}

function BrowserInstallNotes() {
  return (
    <div className={`${card} mt-8 p-5 text-[15px] leading-6 text-[#AEB8C4]`}>
      <h2 className="font-display text-xl font-semibold text-[#E6EDF3]">Or add the website to your home screen</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5">
        <li>
          <span className="text-[#E6EDF3]">Chrome:</span> tap the three-dot menu, then Add to home screen or Install app.
        </li>
        <li>
          <span className="text-[#E6EDF3]">Samsung Internet:</span> tap the menu, then Add page to, then Home screen.
        </li>
      </ul>
    </div>
  );
}

function Step({
  n,
  title,
  children,
  icon,
}: {
  n: string;
  title: string;
  children: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <li className={`${card} flex gap-4 p-5`}>
      <p className="font-display text-3xl font-semibold text-[#F2B544]">{n}</p>
      <div className="min-w-0">
        <h2 className="flex flex-wrap items-center gap-3 font-display text-xl font-semibold text-[#E6EDF3]">
          {title}
          {icon}
        </h2>
        <div className="mt-1 text-[15px] leading-6 text-[#AEB8C4]">{children}</div>
      </div>
    </li>
  );
}

function ShareGlyph() {
  return (
    <svg viewBox="0 0 48 48" className="size-10 shrink-0 text-[#F2B544]" aria-hidden="true">
      <rect x="10" y="18" width="28" height="24" rx="6" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M24 6v22" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <path d="M16 14l8-8 8 8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function AddGlyph() {
  return (
    <svg viewBox="0 0 48 48" className="size-10 shrink-0 text-[#F2B544]" aria-hidden="true">
      <rect x="6" y="6" width="36" height="36" rx="10" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M24 15v18M15 24h18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
