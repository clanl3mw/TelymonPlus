import { useEffect, useRef, useState } from 'react';
import { NativeEventEmitter, NativeModules } from 'react-native';

/**
 * Phone -> TV pairing. While a screen uses this hook the TV runs a small web server
 * on the local network (native module "TelymonPairing"); the QR points the phone to it.
 */
interface PairingNative {
  start(): Promise<{ ip: string; port: number; token: string; url: string }>;
  stop(): void;
  respond(id: number, ok: boolean, message: string): void;
}

const Native: PairingNative | undefined = NativeModules.TelymonPairing;

/** False on platforms where the native part does not exist yet (iOS for now). */
export const pairingAvailable = !!Native;

export type PairingState =
  | { status: 'starting' }
  | { status: 'ready'; url: string; address: string }
  | { status: 'error'; message: string };

export interface IncomingRequest {
  name: string;
  url: string;
}

type Handler = (req: IncomingRequest) => Promise<string>;

export function usePhonePairing(onPlaylist: Handler) {
  const [state, setState] = useState<PairingState>({ status: 'starting' });
  const [receiving, setReceiving] = useState<IncomingRequest | null>(null);
  const handler = useRef(onPlaylist);
  handler.current = onPlaylist;

  useEffect(() => {
    if (!Native) {
      setState({
        status: 'error',
        message: 'No disponible en este dispositivo',
      });
      return;
    }
    let alive = true;
    const emitter = new NativeEventEmitter(NativeModules.TelymonPairing);
    const sub = emitter.addListener(
      'TelymonPairingRequest',
      async (e: { id: number; name: string; url: string }) => {
        if (alive) setReceiving({ name: e.name, url: e.url });
        try {
          const message = await handler.current({ name: e.name, url: e.url });
          Native.respond(e.id, true, message);
        } catch (err: any) {
          Native.respond(
            e.id,
            false,
            err?.message || 'No se pudo añadir la lista',
          );
        } finally {
          if (alive) setReceiving(null);
        }
      },
    );
    Native.start()
      .then(
        r =>
          alive &&
          setState({
            status: 'ready',
            url: r.url,
            address: `${r.ip}:${r.port}/${r.token}`,
          }),
      )
      .catch(
        (err: any) =>
          alive &&
          setState({
            status: 'error',
            message: err?.message || 'No se pudo activar',
          }),
      );
    return () => {
      alive = false;
      sub.remove();
      Native.stop();
    };
  }, []);

  return { state, receiving };
}
