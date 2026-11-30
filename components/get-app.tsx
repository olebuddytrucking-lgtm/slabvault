"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { homeFontClass } from "@/app/fonts";
import { Footer } from "@/components/home/Footer";
import { VaultDial } from "@/components/home/Logo";
import { btnGold, btnOutline, card, container } from "@/components/home/ui";
import { detectKind, type DeviceKind } from "@/lib/device";

const APK_HREF = "/downloads/slabvault.apk";

export function GetApp({ initialKind }: { initialKind: DeviceKind }) {
  const [kind, setKind] = useState<DeviceKind>(initialKind);

  useEffect(() => {
    setKind(detectKind(window.navigator.userAgent || "", window.navigator.maxTouchPoints, window.navigator.platform));
  }, []);

  return (
    <div className={`vh ${homeFontClass} min-h-screen bg-[#0A0D12] text-[#E6EDF3]`}>
      <header className="border-b border-[#2A313C]/70 bg-[#0A0D12]/90">
        <div className={`${container} flex h-16 items-center justify-between gap-4`}>
          <Link href="/" className="flex min-h-12 items-center gap-2.5" aria-label="SlabVault home">
            <VaultDial />
            <span className="font-display text-lg font-semibold tracking-tight">SlabVault</span>
          </Link>
          <Link href="/login" className={`${btnOutline} min-h-10 px-4 text-sm`}>
            Sign in
          </Link>
        </div>
      </header>
      <main className={`${container} max-w-3xl pb-16 pt-10`}>
        <h1 className="font-display text-4xl font-semibold tracking-tight text-[#E6EDF3] sm:text-5xl">
          Get SlabVault on your phone.
        </h1>
        <p className="mt-4 max-w-xl text-[17px] leading-7 text-[#AEB8C4]">
          On a Samsung or other Android phone, download the app from this page and it will sit with your other apps.
          You can also add the website to your home screen from Chrome or Samsung Internet.
        </p>
        {kind === "android" ? <AndroidPanel /> : kind === "ios" ? <IosPanel /> : <DesktopPanel />}
      </main>
      <Footer />
    </div>
  );
}

function AndroidPanel() {
  return (
    <section className="mt-8">
      <a href={APK_HREF} className={`${btnGold} min-h-14 w-full px-6 text-lg sm:w-auto`}>
        Download for Android
      </a>
      <ol className="mt-8 flex flex-col gap-4">
        <Step n="1" title="Tap Download for Android">
          If your phone asks whether you trust this browser, tap Allow so the file can be installed.
        </Step>
        <Step n="2" title="Open the file">
          When the download finishes, tap the file at the bottom of the screen, or find SlabVault in Downloads.
        </Step>
        <Step n="3" title="Tap Install">
          Then open SlabVault from your app list, just like any other app. It opens the same site you already use,
          full screen, with no browser bar.
        </Step>
      </ol>
      <BrowserInstallNotes />
      <PlayProtectNote />
    </section>
  );
}

function IosPanel() {
  return (
    <section className="mt-8">
      <p className="text-lg font-semibold">On an iPhone or iPad, add it to your home screen in Safari.</p>
      <ol className="mt-6 flex flex-col gap-4">
        <Step n="1" title="Tap Share">
          The Share button is the square with an up arrow at the bottom of Safari.
        </Step>
        <Step n="2" title="Tap Add to Home Screen">
          Scroll the list if you need to. The icon is a square with a plus sign.
        </Step>
        <Step n="3" title="Tap Add">
          Confirm at the top right. Then look for SlabVault on your home screen.
        </Step>
      </ol>
      <p className="mt-8 text-sm leading-relaxed text-[#9BA7B4]">
        Use Safari for Add to Home Screen. Chrome on iPhone cannot add it the same way.
      </p>
    </section>
  );
}

function DesktopPanel() {
  return (
    <section className="mt-8 flex flex-col gap-8">
      <div className="grid gap-6 md:grid-cols-2">
        <article className={`${card} p-5`}>
          <h2 className="font-display text-2xl font-semibold">Android (Samsung)</h2>
          <p className="mt-2 text-[15px] leading-6 text-[#AEB8C4]">
            Open this page on the phone, tap Download for Android, then open the file and tap Install.
          </p>
          <a href={APK_HREF} className={`${btnGold} mt-4 min-h-12`}>
            Download for Android
          </a>
        </article>
        <article className={`${card} p-5`}>
          <h2 className="font-display text-2xl font-semibold">Add to the home screen</h2>
          <p className="mt-2 text-[15px] leading-6 text-[#AEB8C4]">
            In Chrome: the three-dot menu, then Add to home screen or Install app. In Samsung Internet: the menu,
            then Add page to, then Home screen.
          </p>
        </article>
      </div>
      <PlayProtectNote />
    </section>
  );
}

function BrowserInstallNotes() {
  return (
    <div className={`${card} mt-8 p-5 text-[15px] leading-6 text-[#AEB8C4]`}>
      <h2 className="font-display text-xl font-semibold text-[#E6EDF3]">Or add the website to your home screen</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5">
        <li>
          <span className="text-[#E6EDF3]">Chrome:</span> tap the three-dot menu, then Add to home screen or
          Install app.
        </li>
        <li>
          <span className="text-[#E6EDF3]">Samsung Internet:</span> tap the menu, then Add page to, then Home
          screen.
        </li>
      </ul>
    </div>
  );
}

function PlayProtectNote() {
  return (
    <p className="mt-8 text-sm leading-relaxed text-[#9BA7B4]">
      Android may show a Play Protect warning because this copy comes from our website, not the Play Store yet.
      That is expected. If you later install SlabVault from Google Play, uninstall this copy first so the two do
      not conflict.
    </p>
  );
}

function Step({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <li className={`${card} flex gap-4 p-5`}>
      <p className="font-display text-3xl font-semibold text-[#F2B544]">{n}</p>
      <div className="min-w-0">
        <h2 className="font-display text-xl font-semibold text-[#E6EDF3]">{title}</h2>
        <div className="mt-1 text-[15px] leading-6 text-[#AEB8C4]">{children}</div>
      </div>
    </li>
  );
}
