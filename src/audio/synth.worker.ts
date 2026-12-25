import { synthesize, toWav } from './synth';
onmessage = (e: MessageEvent<string>) => { const r = synthesize(e.data), buf = toWav(r); (postMessage as (m: unknown, t: Transferable[]) => void)({ spec: e.data, buf, duration: r.duration }, [buf]); };
