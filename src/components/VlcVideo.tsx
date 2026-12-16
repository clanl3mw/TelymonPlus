import React from 'react';
import {
  Platform,
  requireNativeComponent,
  type NativeSyntheticEvent,
  type ViewStyle,
  type StyleProp,
} from 'react-native';

type Props = {
  url: string;
  headers?: Record<string, string>;
  /** false = decode everything in software */
  hardware?: boolean;
  paused?: boolean;
  fit?: 'contain' | 'cover' | 'stretch';
  style?: StyleProp<ViewStyle>;
  onLoad?(size: { width: number; height: number }): void;
  onBuffer?(isBuffering: boolean): void;
  onError?(message: string): void;
};

type NativeProps = Omit<Props, 'onLoad' | 'onBuffer' | 'onError'> & {
  onVlcLoad?(e: NativeSyntheticEvent<{ width: number; height: number }>): void;
  onVlcBuffering?(e: NativeSyntheticEvent<{ isBuffering: boolean }>): void;
  onVlcError?(e: NativeSyntheticEvent<{ message: string }>): void;
};

/** libVLC exists only in the Android build (see android/.../vlc). */
export const vlcAvailable = Platform.OS === 'android';

const NativeVlc = vlcAvailable
  ? requireNativeComponent<NativeProps>('TPVlcPlayer')
  : null;

/** Fallback player: libVLC decodes in software what the device refuses. */
export function VlcVideo({ onLoad, onBuffer, onError, ...rest }: Props) {
  if (!NativeVlc) return null;
  return (
    <NativeVlc
      {...rest}
      onVlcLoad={e => onLoad?.(e.nativeEvent)}
      onVlcBuffering={e => onBuffer?.(e.nativeEvent.isBuffering)}
      onVlcError={e => onError?.(e.nativeEvent.message)}
    />
  );
}
