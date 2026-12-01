"use client";

import { useState } from "react";
import { Back, Camera, Check, Clock, Lines, Lock } from "../icons";
import { Btn, Card, Logo } from "../ui";

/** Welcome + camera explainer, shown on first visit (design screens 7-8). */
export default function Onboarding({ onDone }: { onDone: (next: "train" | "analyze") => void }) {
  const [step, setStep] = useState(0);
  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-2">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-8 pt-6 lg:max-w-lg lg:justify-center">
        {step === 0 ? (
          <>
            <Logo />
            <Card className="mt-6 grid-bg relative aspect-[4/3] overflow-hidden lg:hidden">
              <HeroFigure />
              <div className="absolute right-4 top-4 rounded-xl bg-surface-2 px-4 py-2 text-xs text-muted">Reps</div>
            </Card>
            <h1 className="font-display mt-8 text-4xl font-semibold leading-tight">A coach that counts every rep and checks your form.</h1>
            <p className="mt-4 text-fg-2">
              Prop your phone up, start a set, and FormPulse tracks your joints in real time. You get live cues and a breakdown when you finish.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm">
              {["Squat, push-up, curl, lunge, shoulder press", "Spoken cues so you don't need to look", "Everything runs on your device"].map((t) => (
                <li key={t} className="flex items-center gap-3">
                  <Check size={18} className="text-accent-text" />
                  {t}
                </li>
              ))}
            </ul>
            <Dots step={0} />
            <Btn className="mt-6 w-full" onClick={() => setStep(1)}>
              Get started
            </Btn>
            <button className="mt-4 text-sm text-fg-2 hover:text-fg" onClick={() => onDone("analyze")}>
              Analyze a saved video instead
            </button>
          </>
        ) : (
          <>
            <button onClick={() => setStep(0)} aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full border border-line-soft bg-surface">
              <Back size={18} />
            </button>
            <span className="mt-6 grid h-12 w-16 place-items-center rounded-2xl bg-sel text-accent-text">
              <Camera size={26} />
            </span>
            <h1 className="font-display mt-6 text-3xl font-semibold leading-tight">FormPulse needs your camera to see your movement</h1>
            <p className="mt-4 text-fg-2">
              We find 33 points on your body in each frame and turn them into joint angles. That&apos;s how reps get counted and form gets checked.
            </p>
            <div className="mt-6 space-y-3">
              <Info icon={<Lock size={18} />} title="Video stays on this device" text="Frames are processed in your browser and never uploaded." />
              <Info icon={<Lines size={18} />} title="Only numbers are saved" text="Rep counts, angles and faults, on this device. No images or clips." />
              <Info icon={<Clock size={18} />} title="On only during a set" text="The camera turns off when you end the set." />
            </div>
            <p className="mt-5 text-xs leading-relaxed text-muted">
              FormPulse gives general fitness feedback and is not medical advice. Stop if you feel pain, and check with a qualified professional before starting a new programme.
            </p>
            <Dots step={1} />
            <Btn className="mt-6 w-full" onClick={() => onDone("train")}>
              Continue
            </Btn>
            <button className="mt-4 text-sm text-fg-2 hover:text-fg" onClick={() => onDone("analyze")}>
              Analyze a saved video instead
            </button>
          </>
        )}
      </div>
      <div className="grid-bg relative hidden overflow-hidden border-l border-line-soft lg:block">
        <HeroFigure big />
        <div className="absolute bottom-16 left-12 right-12">
          <span className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-on-accent">Good depth</span>
          <h2 className="font-display mt-4 text-4xl font-semibold">Every rep counted. Every rep checked.</h2>
          <p className="mt-3 text-fg-2">Pose tracking runs in your browser. Your video never leaves the device.</p>
        </div>
      </div>
    </div>
  );
}

function Dots({ step }: { step: number }) {
  return (
    <div className="mt-auto flex justify-center gap-1.5 pt-8">
      {[0, 1].map((i) => (
        <span key={i} className={`h-1.5 rounded-full ${i === step ? "w-6 bg-accent" : "w-1.5 bg-line"}`} />
      ))}
    </div>
  );
}

function Info({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <Card className="flex gap-3 p-4">
      <span className="mt-0.5 text-fg-2">{icon}</span>
      <div>
        <div className="font-semibold">{title}</div>
        <div className="text-sm text-muted">{text}</div>
      </div>
    </Card>
  );
}

/** Stylised side-on squatter, drawn with the overlay's lime strokes. */
function HeroFigure({ big = false }: { big?: boolean }) {
  return (
    <svg viewBox="0 0 200 200" className={`absolute ${big ? "left-1/4 top-[8%] h-[60%]" : "inset-0 m-auto h-[85%]"}`} fill="none" stroke="#c8f04a" strokeWidth={4} strokeLinecap="round">
      <circle cx="104" cy="34" r="13" />
      <path d="M104 47 L98 98 L132 118 L120 166 L138 168" />
      <path d="M102 60 L80 84 L62 86" opacity={0.75} />
      {[[104, 47], [98, 98], [132, 118], [120, 166], [80, 84], [62, 86]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={5} fill="#0b0e13" />
      ))}
    </svg>
  );
}
