import * as Device from 'expo-device';
import { Platform } from 'react-native';

export type CurrentDeviceInfo = {
  displayName: string;
  manufacturer: string | null;
  modelName: string | null;
  osName: string;
  osVersion: string | null;
  deviceType: Device.DeviceType | null;
};

type DeviceNameFallbacks = {
  android: string;
  ios: string;
  unknown: string;
};

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function withManufacturer(manufacturer: string | null, model: string | null): string | null {
  if (!model) return null;
  if (!manufacturer) return model;

  const normalizedManufacturer = manufacturer.toLocaleLowerCase();
  const normalizedModel = model.toLocaleLowerCase();

  // Apple model names already include the consumer-facing brand (iPhone/iPad).
  if (normalizedManufacturer === 'apple' && /^(iphone|ipad|ipod)\b/.test(normalizedModel)) {
    return model;
  }

  return normalizedModel.startsWith(normalizedManufacturer)
    ? model
    : `${manufacturer} ${model}`;
}

export function getCurrentDeviceInfo(fallbacks: DeviceNameFallbacks): CurrentDeviceInfo {
  const manufacturer = clean(Device.manufacturer) ?? clean(Device.brand);
  const modelName = clean(Device.modelName);
  const designName = clean(Device.designName);
  const deviceName = clean(Device.deviceName);

  // modelName is human-friendly. designName is the next model-level fallback
  // exposed by expo-device, followed by the user's device name.
  const displayName =
    withManufacturer(manufacturer, modelName) ??
    withManufacturer(manufacturer, designName) ??
    deviceName ??
    (Platform.OS === 'android' ? fallbacks.android : Platform.OS === 'ios' ? fallbacks.ios : fallbacks.unknown);

  const osName = clean(Device.osName) ?? (Platform.OS === 'android' ? 'Android' : Platform.OS === 'ios' ? 'iOS' : Platform.OS);

  return {
    displayName,
    manufacturer,
    modelName,
    osName,
    osVersion: clean(Device.osVersion),
    deviceType: Device.deviceType,
  };
}
