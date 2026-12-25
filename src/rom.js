// Built-in programs (read-only) and the starter files every new turtle gets.
import * as P from './lua/programs/*.lua';
import * as S2 from './lua/samples/*.lua';
const collect = (m, pre) => Object.fromEntries(Object.entries(m).map(([k, v]) => [pre + k, v]));
export const ROM = collect(P.default || P, 'rom/programs/');
export const SAMPLES = collect(S2.default || S2, '');
