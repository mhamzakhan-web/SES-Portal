import React from 'react';
import { Lock, LogIn, ShieldCheck } from 'lucide-react';
import { SesCrest } from './SesCrest';

interface LoginScreenProps {
  signingIn: boolean;
  authError: string | null;
  onGoogleSignIn: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  signingIn,
  authError,
  onGoogleSignIn,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col justify-center p-4 sm:p-8">
      <div className="max-w-5xl w-full mx-auto bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Institutional Brand & Campus Overview */}
        <section className="lg:col-span-7 bg-[#0B1930] text-white p-8 sm:p-10 flex flex-col justify-between gap-8">
          <div className="space-y-6">
            <div className="flex items-center gap-3.5">
              <SesCrest className="w-12 h-12 shrink-0" />
              <div>
                <div className="font-display font-bold text-lg tracking-tight text-white">
                  Skyline Education System
                </div>
                <div className="text-xs font-editorial italic text-amber-400">
                  Sky is the Limit · SES Rawalakot
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                Campus Management &amp; Real-Time Progress Portal
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed max-w-xl">
                Unified academic operations for Junior Wing (Oxford OUP) and Senior Wing (FBISE SSC &amp; HSSC). Sign in to access attendance records, gradebooks, exam datesheets, and parent communication.
              </p>
            </div>

            <div className="border-t border-white/10 pt-6 grid grid-cols-1 sm:grid-cols-3 gap-5 text-xs">
              <div className="space-y-1">
                <div className="font-semibold text-amber-400">Administration</div>
                <p className="text-slate-300 leading-relaxed">
                  Daily digest, exam scheduling, wing analytics, and official black-and-white transcripts.
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-amber-400">Faculty Workspace</div>
                <p className="text-slate-300 leading-relaxed">
                  Mobile-ready roll call, configurable grading scales, and live assessment entry.
                </p>
              </div>
              <div className="space-y-1">
                <div className="font-semibold text-amber-400">Parent Portal</div>
                <p className="text-slate-300 leading-relaxed">
                  Verified access to report cards, attendance logs, upcoming exams, and faculty messaging.
                </p>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 pt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>Flagship Campus, Ghazi-e-Millat Road, Rawalakot, AJK</span>
            <span className="font-mono-tabular">+92 309 9005197</span>
          </div>
        </section>

        {/* Authentication Panel */}
        <section className="lg:col-span-5 bg-white p-8 sm:p-10 flex flex-col justify-center gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Authenticated Access Required</span>
            </div>
            <h2 className="text-xl font-bold text-[#0B1930] tracking-tight">
              Sign in to SES Portal
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Student records, grades, attendance histories, and private notes are protected and only loaded after verifying your account.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed"
            >
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={signingIn}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-lg bg-[#0B1930] text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{signingIn ? 'Signing in...' : 'Sign In with Google'}</span>
            </button>

            <p className="text-[11px] text-slate-500 text-center">
              Use your registered Google account for Campus Admin, Faculty, or Parent access.
            </p>
          </div>

          <div className="border-t border-slate-200 pt-5 space-y-2 text-xs text-slate-600">
            <div className="flex items-center gap-2 font-semibold text-[#0B1930]">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Privacy &amp; Data Protection</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Cloud Firestore security rules · Role-scoped student access · Client-side AES-256-GCM encrypted pastoral notes.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
