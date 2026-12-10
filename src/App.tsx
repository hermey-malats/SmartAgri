import { useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  limitToLast,
  onValue,
  orderByChild,
  push,
  query as rtdbQuery,
  ref,
  set,
} from 'firebase/database';
import {
  LayoutDashboard,
  History as HistoryIcon,
  MessageSquareText,
  ShieldCheck,
  LogOut,
} from 'lucide-react';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  missingFirebaseEnvVars,
  rtdb,
  stripUndefined,
} from './firebase';
import {
  DeviceControl,
  DeviceMode,
  FarmGuideline,
  HistoryEntry,
  LIMITS,
  PumpState,
  SUPER_ADMIN_EMAIL,
  SensorReading,
  WaterInteraction,
} from './types';
import { LandingPage } from './components/LandingPage';
import { DashboardPage } from './components/DashboardPage';
import { HistoryPage } from './components/HistoryPage';
import { WaterAssistantPage } from './components/WaterAssistantPage';
import { AdminPage } from './components/AdminPage';

type AppTab = 'dashboard' | 'history' | 'assistant' | 'admin';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');

  // Realtime Database state
  const [reading, setReading] = useState<SensorReading | null>(null);
  const [control, setControl] = useState<DeviceControl | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [rtdbLoading, setRtdbLoading] = useState(true);
  const [rtdbError, setRtdbError] = useState<string | null>(null);

  // Firestore state
  const [guidelines, setGuidelines] = useState<FarmGuideline[]>([]);
  const [interactions, setInteractions] = useState<WaterInteraction[]>([]);
  const [interactionsLoading, setInteractionsLoading] = useState(true);

  const isSuperAdmin = Boolean(
    user && user.emailVerified && user.email?.toLowerCase() === SUPER_ADMIN_EMAIL,
  );

  // Auth listener & profile synchronization
  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthReady(true);
      return;
    }
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (!currentUser) {
        setReading(null);
        setControl(null);
        setHistory([]);
        setGuidelines([]);
        setInteractions([]);
        setActiveTab('dashboard');
        return;
      }

      const userPath = `users/${currentUser.uid}`;
      try {
        const userRef = doc(db, 'users', currentUser.uid);
        const snap = await getDoc(userRef);
        const displayName = (
          currentUser.displayName ||
          currentUser.email?.split('@')[0] ||
          'Farmer'
        ).slice(0, LIMITS.DISPLAY_NAME_MAX);
        const email = (currentUser.email || '').slice(0, LIMITS.EMAIL_MAX);
        const photoURL = currentUser.photoURL
          ? currentUser.photoURL.slice(0, LIMITS.PHOTO_URL_MAX)
          : undefined;
        const adminRole =
          currentUser.emailVerified &&
          currentUser.email?.toLowerCase() === SUPER_ADMIN_EMAIL;

        if (!snap.exists()) {
          await setDoc(
            userRef,
            stripUndefined({
              uid: currentUser.uid,
              displayName,
              email,
              photoURL,
              role: adminRole ? 'admin' : 'farmer',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
          );
        } else {
          await updateDoc(
            userRef,
            stripUndefined({
              displayName,
              email,
              photoURL,
              updatedAt: serverTimestamp(),
            }),
          );
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, userPath);
      }
    });

    return () => unsubscribe();
  }, []);

  // Guard Admin tab if user is not super admin
  useEffect(() => {
    if (activeTab === 'admin' && !isSuperAdmin) {
      setActiveTab('dashboard');
    }
  }, [activeTab, isSuperAdmin]);

  // Realtime Database & Firestore live listeners (only when configured & authenticated)
  useEffect(() => {
    if (!isFirebaseConfigured || !authReady || !user) return;

    setRtdbLoading(true);
    setRtdbError(null);

    const readingsRef = ref(rtdb, 'device/readings');
    const unsubReadings = onValue(
      readingsRef,
      (snapshot) => {
        const val = snapshot.val() as Partial<SensorReading> | null;
        if (val && typeof val.tankLevel === 'number' && typeof val.soilMoisture === 'number') {
          setReading({
            tankLevel: val.tankLevel,
            soilMoisture: val.soilMoisture,
            pumpStatus: val.pumpStatus === 'ON' ? 'ON' : 'OFF',
            mode: val.mode === 'Manual' ? 'Manual' : 'Automatic',
            timestamp: typeof val.timestamp === 'number' ? val.timestamp : Date.now(),
          });
        } else {
          setReading(null);
        }
        setRtdbLoading(false);
        setRtdbError(null);
      },
      (err) => {
        setRtdbLoading(false);
        setRtdbError(
          `Unable to read live sensor data from Firebase Realtime Database (${err.message}). Make sure Realtime Database is enabled and database.rules.json is deployed.`,
        );
      },
    );

    const controlRef = ref(rtdb, 'device/control');
    const unsubControl = onValue(
      controlRef,
      (snapshot) => {
        const val = snapshot.val() as Partial<DeviceControl> | null;
        if (val) {
          setControl({
            mode: val.mode === 'Manual' ? 'Manual' : 'Automatic',
            pumpCommand: val.pumpCommand === 'ON' ? 'ON' : 'OFF',
            updatedBy: typeof val.updatedBy === 'string' ? val.updatedBy : undefined,
            updatedAt: typeof val.updatedAt === 'number' ? val.updatedAt : undefined,
          });
        } else {
          setControl(null);
        }
      },
      (err) => {
        setRtdbError((prev) => prev || `Unable to read pump control state (${err.message}).`);
      },
    );

    const historyQ = rtdbQuery(
      ref(rtdb, 'device/history'),
      orderByChild('timestamp'),
      limitToLast(50),
    );
    const unsubHistory = onValue(
      historyQ,
      (snapshot) => {
        const list: HistoryEntry[] = [];
        snapshot.forEach((child) => {
          const val = child.val() as Partial<SensorReading> | null;
          if (val && typeof val.tankLevel === 'number' && typeof val.soilMoisture === 'number') {
            list.push({
              id: child.key || String(Math.random()),
              tankLevel: val.tankLevel,
              soilMoisture: val.soilMoisture,
              pumpStatus: val.pumpStatus === 'ON' ? 'ON' : 'OFF',
              mode: val.mode === 'Manual' ? 'Manual' : 'Automatic',
              timestamp: typeof val.timestamp === 'number' ? val.timestamp : Date.now(),
            });
          }
        });
        setHistory(list);
      },
      (err) => {
        setRtdbError((prev) => prev || `Unable to read sensor history (${err.message}).`);
      },
    );

    // Firestore: Farm Guidelines
    const guidelinesRef = collection(db, 'guidelines');
    const unsubGuidelines = onSnapshot(
      guidelinesRef,
      (snapshot) => {
        const items: FarmGuideline[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FarmGuideline, 'id'>),
        }));
        setGuidelines(items);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'guidelines');
      },
    );

    // Firestore: Private User Interactions
    setInteractionsLoading(true);
    const interactionsPath = `users/${user.uid}/interactions`;
    const interactionsQ = query(
      collection(db, interactionsPath),
      orderBy('createdAt', 'desc'),
    );
    const unsubInteractions = onSnapshot(
      interactionsQ,
      (snapshot) => {
        const items: WaterInteraction[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<WaterInteraction, 'id'>),
        }));
        setInteractions(items);
        setInteractionsLoading(false);
      },
      (err) => {
        setInteractionsLoading(false);
        handleFirestoreError(err, OperationType.LIST, interactionsPath);
      },
    );

    return () => {
      unsubReadings();
      unsubControl();
      unsubHistory();
      unsubGuidelines();
      unsubInteractions();
    };
  }, [authReady, user]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(message);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleUpdateControl = async (nextMode: DeviceMode, nextPump: PumpState) => {
    if (!user) return;
    await set(
      ref(rtdb, 'device/control'),
      stripUndefined({
        mode: nextMode,
        pumpCommand: nextPump,
        updatedBy: user.uid,
        updatedAt: Date.now(),
      }),
    );
  };

  const handleSimulateSensorData = async (sample: SensorReading) => {
    const cleanSample = stripUndefined({
      tankLevel: sample.tankLevel,
      soilMoisture: sample.soilMoisture,
      pumpStatus: sample.pumpStatus,
      mode: sample.mode,
      timestamp: sample.timestamp,
    });
    await set(ref(rtdb, 'device/readings'), cleanSample);
    await push(ref(rtdb, 'device/history'), cleanSample);
  };

  if (!isFirebaseConfigured) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-xl w-full bg-white border border-amber-300 rounded-2xl p-8 space-y-4">
          <h1 className="text-2xl font-bold text-slate-900">
            SmartAgri Water — Firebase Environment Setup Needed
          </h1>
          <p className="text-base text-slate-700 leading-relaxed">
            This app connects to your <strong>smartagri-water</strong> Firebase project using environment variables. Please configure the missing environment variables below in your project settings or <code className="font-mono text-sm">.env</code> file and reload:
          </p>
          <ul className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 font-mono text-sm text-slate-800">
            {missingFirebaseEnvVars.map((envName) => (
              <li key={envName}>{envName}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <p className="text-lg font-semibold text-slate-700">Loading SmartAgri Water...</p>
      </div>
    );
  }

  if (!user) {
    return <LandingPage onSignIn={handleSignIn} authError={authError} />;
  }

  const navItems: Array<{ id: AppTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'history', label: 'History', icon: HistoryIcon },
    { id: 'assistant', label: 'Water Assistant', icon: MessageSquareText },
    ...(isSuperAdmin ? [{ id: 'admin' as const, label: 'Admin', icon: ShieldCheck }] : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col pb-20 md:pb-0">
      {/* Top Navigation Bar: strict 3-zone contract */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 h-[52px] md:h-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            SmartAgri Water
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-teal-700 text-teal-800'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden lg:inline text-sm text-slate-600 truncate max-w-[180px]">
              {user.displayName || user.email}
            </span>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-100 inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'dashboard' && (
          <DashboardPage
            reading={reading}
            control={control}
            rtdbLoading={rtdbLoading}
            rtdbError={rtdbError}
            onUpdateControl={handleUpdateControl}
          />
        )}
        {activeTab === 'history' && (
          <HistoryPage history={history} loading={rtdbLoading} error={rtdbError} />
        )}
        {activeTab === 'assistant' && (
          <WaterAssistantPage
            user={user}
            reading={reading}
            guidelines={guidelines}
            interactions={interactions}
            interactionsLoading={interactionsLoading}
          />
        )}
        {activeTab === 'admin' && isSuperAdmin && (
          <AdminPage
            user={user}
            guidelines={guidelines}
            onSimulateSensorData={handleSimulateSensorData}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (Thumb-friendly >= 44px targets, keeps sticky cap <= 15%) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 h-16"
      >
        <div
          className={`h-full grid ${
            navItems.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
          } items-center`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 cursor-pointer ${
                  active ? 'text-teal-800 font-bold' : 'text-slate-600 font-medium'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="text-[11px] leading-tight whitespace-nowrap truncate max-w-full">
                  {item.label === 'Water Assistant' ? 'Assistant' : item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
