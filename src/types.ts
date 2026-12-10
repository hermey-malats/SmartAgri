export const SUPER_ADMIN_EMAIL = 'johnvincenttelmosa@gmail.com';

export const LIMITS = {
  UID_MAX: 128,
  DISPLAY_NAME_MAX: 100,
  EMAIL_MAX: 254,
  PHOTO_URL_MAX: 500,
  PROMPT_MAX: 2000,
  RESPONSE_MAX: 8000,
  SUMMARY_MAX: 300,
  GUIDELINE_TITLE_MAX: 120,
  GUIDELINE_CONTENT_MAX: 3000,
} as const;

export const GUIDELINE_CATEGORIES = [
  'Soil Moisture',
  'Irrigation Tips',
  'Tank Safety',
  'Crop Guide',
] as const;

export type GuidelineCategory = (typeof GUIDELINE_CATEGORIES)[number];
export type DeviceMode = 'Automatic' | 'Manual';
export type PumpState = 'ON' | 'OFF';
export type UserRole = 'farmer' | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SensorReading {
  tankLevel: number;
  soilMoisture: number;
  pumpStatus: PumpState;
  mode: DeviceMode;
  timestamp: number;
}

export interface DeviceControl {
  mode: DeviceMode;
  pumpCommand: PumpState;
  updatedBy?: string;
  updatedAt?: number;
}

export interface HistoryEntry extends SensorReading {
  id: string;
}

export interface FarmGuideline {
  id: string;
  title: string;
  category: GuidelineCategory;
  content: string;
  authorId: string;
  authorEmail: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WaterInteraction {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  prompt: string;
  response: string;
  summary: string;
  tankLevel: number;
  soilMoisture: number;
  pumpStatus: PumpState;
  mode: DeviceMode;
  createdAt?: unknown;
}

export type SemanticTone = 'green' | 'yellow' | 'red';

export interface StatusEvaluation {
  label: 'Low' | 'Sufficient' | 'Full' | 'Dry' | 'Moist' | 'Too Wet';
  tone: SemanticTone;
  toneWord: 'Good' | 'Warning' | 'Problem';
  helper: string;
}

export function getTankStatus(tankLevel: number): StatusEvaluation {
  if (tankLevel <= 20) {
    return {
      label: 'Low',
      tone: 'red',
      toneWord: 'Problem',
      helper: 'Tank is low (20% or below). Pump stops to protect motor.',
    };
  }
  if (tankLevel < 40) {
    return {
      label: 'Sufficient',
      tone: 'yellow',
      toneWord: 'Warning',
      helper: 'Enough water to irrigate, but refill your tank soon.',
    };
  }
  if (tankLevel < 80) {
    return {
      label: 'Sufficient',
      tone: 'green',
      toneWord: 'Good',
      helper: 'Tank has plenty of water for irrigation.',
    };
  }
  return {
    label: 'Full',
    tone: 'green',
    toneWord: 'Good',
    helper: 'Water tank is full and ready.',
  };
}

export function getSoilStatus(soilMoisture: number): StatusEvaluation {
  if (soilMoisture < 40) {
    return {
      label: 'Dry',
      tone: 'yellow',
      toneWord: 'Warning',
      helper: 'Soil is dry (below 40%) and needs water.',
    };
  }
  if (soilMoisture <= 70) {
    return {
      label: 'Moist',
      tone: 'green',
      toneWord: 'Good',
      helper: 'Soil moisture is healthy (40% to 70%).',
    };
  }
  return {
    label: 'Too Wet',
    tone: 'red',
    toneWord: 'Problem',
    helper: 'Soil is too wet (above 70%). Do not water now.',
  };
}

export function isDeviceOnline(timestampMs: number | undefined | null, nowMs: number = Date.now()): boolean {
  if (!timestampMs || !Number.isFinite(timestampMs)) return false;
  return nowMs - timestampMs <= 120_000;
}

export function getPlainStatusMessage(reading: SensorReading | null, online: boolean): {
  message: string;
  tone: SemanticTone;
  toneWord: 'Good' | 'Warning' | 'Problem';
} {
  if (!reading) {
    return {
      message: 'Waiting for readings from your farm water sensor.',
      tone: 'yellow',
      toneWord: 'Warning',
    };
  }
  if (!online) {
    return {
      message: 'Device is offline. Check power and Wi-Fi on your ESP32 controller.',
      tone: 'red',
      toneWord: 'Problem',
    };
  }
  if (reading.tankLevel <= 20) {
    return {
      message: 'Tank water is low. Pump stopped to protect it.',
      tone: 'red',
      toneWord: 'Problem',
    };
  }
  if (reading.soilMoisture > 70) {
    return {
      message: 'Soil is too wet. Pump stays off so crops do not get overwatered.',
      tone: 'red',
      toneWord: 'Problem',
    };
  }
  if (reading.mode === 'Manual') {
    return reading.pumpStatus === 'ON'
      ? {
          message: 'Manual mode is active. Water pump is currently ON.',
          tone: 'yellow',
          toneWord: 'Warning',
        }
      : {
          message: 'Manual mode is active. Water pump is OFF.',
          tone: 'green',
          toneWord: 'Good',
        };
  }
  if (reading.soilMoisture < 40 && reading.pumpStatus === 'ON') {
    return {
      message: 'Soil is dry. Irrigating now.',
      tone: 'yellow',
      toneWord: 'Warning',
    };
  }
  if (reading.soilMoisture < 40 && reading.pumpStatus === 'OFF') {
    return {
      message: 'Soil is dry and tank has water. Preparing to turn pump ON.',
      tone: 'yellow',
      toneWord: 'Warning',
    };
  }
  if (reading.pumpStatus === 'ON' && reading.soilMoisture < 60) {
    return {
      message: 'Watering crops until soil moisture reaches 60%.',
      tone: 'green',
      toneWord: 'Good',
    };
  }
  return {
    message: 'Soil is moist and tank water is healthy. Pump is OFF.',
    tone: 'green',
    toneWord: 'Good',
  };
}

/**
 * Computes active stage (1-5) for the step-by-step irrigation tracker:
 * 1) Check soil, 2) Check tank, 3) Pump ON, 4) Soil moist, 5) Pump OFF
 */
export function getIrrigationStage(reading: SensorReading | null): number {
  if (!reading) return 1;
  if (reading.tankLevel <= 20) {
    // Stopped at step 2 (Check tank) or 5 (Pump OFF for protection)
    return reading.pumpStatus === 'OFF' ? 2 : 3;
  }
  if (reading.pumpStatus === 'ON') {
    return reading.soilMoisture >= 60 ? 4 : 3;
  }
  if (reading.soilMoisture < 40) {
    return 2;
  }
  if (reading.soilMoisture >= 60) {
    return 5;
  }
  return 4;
}

export function formatTimestamp(ts: number | unknown): string {
  if (typeof ts === 'number' && Number.isFinite(ts)) {
    return new Date(ts).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }
  if (ts && typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate().toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Not recorded';
}
