import { NativeModules } from 'react-native';

type DeviceNative = {
  getLastCrash(): Promise<string | null>;
  clearLastCrash(): void;
  copyText(text: string): void;
  readClipboard(): Promise<string>;
};

/** Android only (android/.../device/DeviceModule.kt) */
const Native: DeviceNative | undefined = NativeModules.TelymonDevice;

export const clipboardAvailable = !!Native;

export const lastCrash = async (): Promise<string | null> =>
  Native ? Native.getLastCrash() : null;
export const clearLastCrash = () => Native?.clearLastCrash();
export const copyText = (text: string) => Native?.copyText(text);
export const readClipboard = async (): Promise<string> =>
  Native ? Native.readClipboard() : '';
