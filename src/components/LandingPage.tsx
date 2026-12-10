import { useState } from 'react';
import { Droplets, Sprout, Power, MessageSquareText, AlertCircle } from 'lucide-react';

interface LandingPageProps {
  onSignIn: () => Promise<void>;
  authError: string | null;
}

const HERO_IMAGE_PATH = '/src/assets/images/smartagri_farm_irrigation_1795064196797.jpg';

export function LandingPage({ onSignIn, authError }: LandingPageProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleLogin = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar: 3-zone contract */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <span className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            SmartAgri Water
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              How it works
            </a>
            <a href="#farmer-tools" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Farm tools
            </a>
          </nav>

          <button
            type="button"
            onClick={handleLogin}
            disabled={signingIn}
            className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {signingIn ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-teal-800 mb-3">
                ESP32 Farm Water Storage &amp; Automated Irrigation
              </p>
              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-tight mb-5" style={{ textWrap: 'balance' }}>
                Know your tank water, soil moisture, and pump status at a glance
              </h1>
              <p className="text-lg text-slate-700 leading-relaxed mb-8 max-w-xl">
                SmartAgri Water connects your field sensors to your phone or computer. Check if your tank has enough water, see when your soil is dry, switch between Automatic and Manual watering, and ask the Water Assistant for simple crop advice.
              </p>

              {authError && (
                <div
                  role="alert"
                  className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 flex items-start gap-3"
                >
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <p className="text-sm font-medium leading-relaxed">{authError}</p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
                <button
                  type="button"
                  onClick={handleLogin}
                  disabled={signingIn}
                  className="min-h-[54px] px-7 py-3.5 rounded-xl bg-teal-700 text-white text-lg font-semibold hover:bg-teal-800 disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-3 cursor-pointer"
                >
                  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                    />
                  </svg>
                  {signingIn ? 'Opening Google Sign-In...' : 'Sign in with Google'}
                </button>
              </div>
              <p className="mt-4 text-sm text-slate-600">
                Sign in with your Google account to open your private farm dashboard.
              </p>
            </div>

            <div className="lg:col-span-6 flex">
              <div className="w-full rounded-2xl overflow-hidden border border-slate-200 bg-white min-h-[260px] lg:min-h-[380px] flex items-center justify-center">
                {!imgFailed ? (
                  <img
                    src={HERO_IMAGE_PATH}
                    alt="Small-scale vegetable farm with elevated water tank, drip irrigation lines, and ESP32 soil moisture sensor"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="p-8 text-center bg-gradient-to-br from-teal-50 to-slate-100 w-full h-full flex flex-col items-center justify-center">
                    <Droplets className="w-12 h-12 text-teal-700 mb-3" />
                    <p className="text-base font-semibold text-slate-800">
                      SmartAgri Water Field System
                    </p>
                    <p className="text-sm text-slate-600 mt-1">
                      Water tank sensor · Soil moisture probe · Automated pump
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Simple Farm Tools Summary */}
        <section id="how-it-works" className="bg-white border-t border-slate-200 py-12 sm:py-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-2">
              Made simple for daily farm checks
            </h2>
            <p className="text-base text-slate-600 mb-8 max-w-2xl">
              Clear numbers, plain words, and green/yellow/red status indicators so you know what your crops need right away.
            </p>

            <div id="farmer-tools" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50">
                <Droplets className="w-7 h-7 text-teal-700 mb-3" />
                <h3 className="text-lg font-bold text-slate-900 mb-2">Tank Water Level</h3>
                <p className="text-base text-slate-700 leading-relaxed">
                  See if your storage tank is Full, Sufficient, or Low. The pump stops automatically at 20% or below to protect it.
                </p>
              </div>

              <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50">
                <Sprout className="w-7 h-7 text-emerald-700 mb-3" />
                <h3 className="text-lg font-bold text-slate-900 mb-2">Soil Moisture</h3>
                <p className="text-base text-slate-700 leading-relaxed">
                  Track whether your field is Dry, Moist, or Too Wet with live readings and past history charts.
                </p>
              </div>

              <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50">
                <Power className="w-7 h-7 text-amber-700 mb-3" />
                <h3 className="text-lg font-bold text-slate-900 mb-2">Easy Pump Control</h3>
                <p className="text-base text-slate-700 leading-relaxed">
                  Let Automatic mode water crops when soil drops below 40%, or switch to Manual mode for one-tap pump control.
                </p>
              </div>

              <div className="p-6 rounded-2xl border border-slate-200 bg-slate-50">
                <MessageSquareText className="w-7 h-7 text-teal-700 mb-3" />
                <h3 className="text-lg font-bold text-slate-900 mb-2">Water Assistant</h3>
                <p className="text-base text-slate-700 leading-relaxed">
                  Ask questions anytime. Get practical advice based on your live field sensors and farm water guidelines.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-slate-50 border-t border-slate-200 py-6">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 text-sm text-slate-600 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>SmartAgri Water</span>
          <span>ESP32 Smart Water Storage &amp; Automated Irrigation</span>
        </div>
      </footer>
    </div>
  );
}
