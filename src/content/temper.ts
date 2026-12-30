// What creatures let out as their mind changes (seeing a foe, losing one, running), war cries and war horns: how far each carries and who answers
import type { TemperRules } from '../types';

export const TEMPER: TemperRules = {
  breath: 8,
  lost: 40,
  again: 14,
  loud: { wary: 5, hail: 12, roused: 12, lost: 8, afraid: 0 },
  cry: { loud: 30, call: 22, answer: [9, 30] },
  horn: { breath: 8, secs: 2.4, near: 62, broken: 0.5 },
};
