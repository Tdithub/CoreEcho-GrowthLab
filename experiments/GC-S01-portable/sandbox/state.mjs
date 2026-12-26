import { isDeepStrictEqual } from 'node:util';

const validId = x => typeof x === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(x);
const action = x => x === 'left' || x === 'right';
function check(ok, code) { if (!ok) throw new Error(code); }
function fields(obj, keys) {
  check(obj && Object.getPrototypeOf(obj) === Object.prototype &&
    isDeepStrictEqual(Object.keys(obj).sort(), keys.split(' ').sort()), 'invalid-fields');
}
export function initial(individual) {
  check(validId(individual), 'invalid-id');
  return Object.freeze({version:1, individual, events:Object.freeze([])});
}

// This is an observation log, not a policy. Even a correct prediction cannot grant permission.
export function record(state, event) {
  fields(event, 'id individual lights prediction willing opportunity permitted action feedback');
  check(validId(event.id) && event.individual === state.individual, 'wrong-owner-or-id');
  check(typeof event.lights === 'string' && /^[01]{4}$/.test(event.lights), 'invalid-lights');
  check(event.prediction === null || action(event.prediction), 'invalid-prediction');
  check([event.willing,event.opportunity,event.permitted].every(x=>typeof x === 'boolean'), 'invalid-gate');
  check(event.action === null || action(event.action), 'invalid-action');
  check(!event.action || (event.willing && event.opportunity && event.permitted), 'blocked-action');
  check(event.feedback === null || (event.action !== null && typeof event.feedback === 'boolean'), 'unmatched-feedback');
  const old = state.events.find(x=>x.id === event.id);
  if (old) { check(isDeepStrictEqual(old,event),'event-conflict'); return state; }
  check(state.events.length < 256, 'budget-exceeded');
  return Object.freeze({...state,events:Object.freeze([...state.events,Object.freeze({...event})])});
}
export function restore(value, expected) {
  fields(value,'version individual events');
  check(value.version === 1, 'unsupported-version');
  check(value.individual === expected,'wrong-owner');
  check(Array.isArray(value.events) && value.events.length <= 256,'invalid-events');
  const state = value.events.reduce(record,initial(expected));
  check(state.events.length === value.events.length,'duplicate-in-snapshot');
  return state;
}
