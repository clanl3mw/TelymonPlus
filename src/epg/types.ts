/** One TV programme. Times are epoch milliseconds. */
export interface Programme {
  start: number;
  stop: number;
  title: string;
  desc?: string;
  category?: string;
}

export interface NowNext {
  now?: Programme;
  next?: Programme;
}

export type EpgStatus =
  | { status: 'none' } // the playlist has no guide link
  | { status: 'loading' }
  | {
      status: 'ready';
      fetchedAt: number;
      channels: number;
      programmes: number;
      /** A refresh is running in the background */
      refreshing?: boolean;
    }
  | { status: 'error'; message: string };
