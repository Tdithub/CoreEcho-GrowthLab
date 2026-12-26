import {createHash} from 'node:crypto';
import {restore} from './state.mjs';

const digest = text => createHash('sha256').update(text,'utf8').digest('hex');
export function pack(state) {
  const payload = JSON.stringify(restore(state,state.individual));
  return JSON.stringify({payload,sha256:digest(payload)});
}
export function unpack(text, expected) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > 262144) throw new Error('invalid-size');
  const box = JSON.parse(text);
  if (!box || typeof box.payload !== 'string' || Object.keys(box).length !== 2 ||
      digest(box.payload) !== box.sha256) throw new Error('bad-checksum');
  return restore(JSON.parse(box.payload),expected);
}
